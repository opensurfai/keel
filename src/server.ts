import type { RpcStub } from "capnweb";
import { RpcSession, RpcTarget } from "capnweb";
import type { Id, IdOrNull, MergeableStore } from "tinybase";
import { createMergeableStore } from "tinybase";
import {
  createCustomSynchronizer,
  type Message,
  type Receive,
  type Synchronizer,
} from "tinybase/synchronizers";

import {
  BunServerWebSocketTransport,
  getPathIdFromRequest,
  type ClientReceiveApi,
} from "./common";
import { toActorKeyString } from "./keys";

const serverClientId = "server";

type BufferedClientMessage = {
  fromClientId: Id;
  toClientId: IdOrNull;
  requestId: IdOrNull;
  message: Message;
  body: any;
};

enum ServerClientState {
  Starting = "starting",
  Ready = "ready",
}

type ServerClient<PathPersister> = {
  state: ServerClientState;
  store: MergeableStore;
  persister?: PathPersister;
  synchronizer: Synchronizer;
  receive: Receive;
  buffer: BufferedClientMessage[];
  then: (store: MergeableStore) => void;
  startPromise?: Promise<void>;
};

type PathState<PathPersister> = {
  clients: Map<Id, RpcStub<ClientReceiveApi>>;
  serverClient?: ServerClient<PathPersister>;
  preServerBuffer: BufferedClientMessage[];
};

export type CreatePersisterForPath<PathPersister> = (
  pathId: Id
) =>
  | PathPersister
  | [PathPersister, (store: MergeableStore) => void]
  | Promise<PathPersister>
  | Promise<[PathPersister, (store: MergeableStore) => void]>
  | undefined;

export type CapnwebWsServerOptions<PathPersister> = {
  port?: number;
  hostname?: string;
  requestTimeoutSeconds?: number;
  createPersisterForPath?: CreatePersisterForPath<PathPersister>;
  onIgnoredError?: (error: any) => void;
};

type ServerPathApi = {
  handleClientSend: (
    fromClientId: Id,
    toClientId: IdOrNull,
    requestId: IdOrNull,
    message: Message,
    body: any
  ) => void;
  listClientIds: () => string[];

  // Global directory methods (cross-path).
  registerActor: (
    actorType: string,
    instanceId: string,
    actor: unknown
  ) => void;
  unregisterActor: (actorType: string, instanceId: string) => void;
  listActors: () => Array<{ actorType: string; instanceId: string }>;
  getActor: (actorType: string, instanceId: string) => unknown;
};

type ServerConnectionState = {
  clientId: Id;
};

export class ServerApi extends RpcTarget {
  #server: ServerPathApi;
  #connection: ServerConnectionState;

  constructor(server: ServerPathApi, connection: ServerConnectionState) {
    super();
    this.#server = server;
    this.#connection = connection;
  }

  send(toClientId: IdOrNull, requestId: IdOrNull, message: Message, body: any) {
    this.#server.handleClientSend(
      this.#connection.clientId,
      toClientId,
      requestId,
      message,
      body
    );
  }

  listClientIds(): string[] {
    return this.#server.listClientIds();
  }

  registerActor(actorType: string, instanceId: string, actor: unknown) {
    this.#server.registerActor(actorType, instanceId, actor);
  }

  unregisterActor(actorType: string, instanceId: string) {
    this.#server.unregisterActor(actorType, instanceId);
  }

  listActors(): Array<{ actorType: string; instanceId: string }> {
    return this.#server.listActors();
  }

  getActor(actorType: string, instanceId: string): unknown {
    return this.#server.getActor(actorType, instanceId);
  }
}

export type ServerStub = RpcStub<ServerApi>;

const ensurePathState = <PathPersister>(
  byPath: Map<Id, PathState<PathPersister>>,
  pathId: Id
): PathState<PathPersister> => {
  const existing = byPath.get(pathId);
  if (existing) {
    return existing;
  }
  const created: PathState<PathPersister> = {
    clients: new Map(),
    preServerBuffer: [],
  };
  byPath.set(pathId, created);
  return created;
};

const toUtf8String = (data: string | Uint8Array): string =>
  typeof data === "string" ? data : new TextDecoder().decode(data);

export function createCapnwebWsServer<PathPersister = any>(
  options: CapnwebWsServerOptions<PathPersister>
) {
  const {
    port = 8080,
    hostname,
    requestTimeoutSeconds = 1,
    createPersisterForPath,
    onIgnoredError,
  } = options;

  const byPath = new Map<Id, PathState<PathPersister>>();

  // Global, cross-path actor directory state (keyed by "actorType/instanceId").
  //
  // This is intentionally maintained at the server level (not per path) so any
  // client can fetch an actor stub regardless of which sync room they are in.
  const actorsByKey = new Map<
    string,
    {
      ownerClientId: Id;
      actorType: string;
      instanceId: string;
      // Populated in Step 3 when we implement register/get methods.
      actorStub?: unknown;
    }
  >();

  // Track which actor keys were registered by each websocket connection for cleanup.
  const actorKeysByConnection = new Map<Id, Set<string>>();

  const trackActorKeyForConnection = (
    connectionClientId: Id,
    actorKey: string
  ) => {
    let keys = actorKeysByConnection.get(connectionClientId);
    if (!keys) {
      keys = new Set();
      actorKeysByConnection.set(connectionClientId, keys);
    }
    keys.add(actorKey);
  };

  const disposeMaybe = (value: unknown) => {
    try {
      (value as any)?.[Symbol.dispose]?.();
    } catch {
      // ignore
    }
  };

  const untrackActorKeyForConnection = (
    connectionClientId: Id,
    actorKey: string
  ) => {
    const keys = actorKeysByConnection.get(connectionClientId);
    if (!keys) {
      return;
    }
    keys.delete(actorKey);
    if (keys.size === 0) {
      actorKeysByConnection.delete(connectionClientId);
    }
  };

  const untrackAllActorsForConnection = (connectionClientId: Id) => {
    const keys = actorKeysByConnection.get(connectionClientId);
    if (!keys) {
      return;
    }
    actorKeysByConnection.delete(connectionClientId);
    for (const key of keys) {
      const existing = actorsByKey.get(key);
      if (existing?.ownerClientId === connectionClientId) {
        disposeMaybe(existing.actorStub);
        actorsByKey.delete(key);
      }
    }
  };

  const routeFromServer = (
    pathState: PathState<PathPersister>,
    toClientId: IdOrNull,
    requestId: IdOrNull,
    message: Message,
    body: any
  ) => {
    if (toClientId == null) {
      for (const client of pathState.clients.values()) {
        void client.receive(serverClientId, requestId, message, body);
      }
      return;
    }
    if (toClientId === serverClientId) {
      return;
    }
    void pathState.clients
      .get(toClientId)
      ?.receive(serverClientId, requestId, message, body);
  };

  const routeFromClient = (
    pathState: PathState<PathPersister>,
    fromClientId: Id,
    toClientId: IdOrNull,
    requestId: IdOrNull,
    message: Message,
    body: any
  ) => {
    if (toClientId == null) {
      if (fromClientId !== serverClientId) {
        pathState.serverClient?.receive(fromClientId, requestId, message, body);
      }
      for (const [otherClientId, client] of pathState.clients.entries()) {
        if (otherClientId !== fromClientId) {
          void client.receive(fromClientId, requestId, message, body);
        }
      }
      return;
    }

    if (toClientId === serverClientId) {
      pathState.serverClient?.receive(fromClientId, requestId, message, body);
      return;
    }

    void pathState.clients
      .get(toClientId)
      ?.receive(fromClientId, requestId, message, body);
  };

  const configureServerClient = async (
    pathState: PathState<PathPersister>,
    pathId: Id
  ) => {
    if (pathState.serverClient) {
      return;
    }

    let persister: PathPersister | undefined;
    let then: (store: MergeableStore) => void = () => {};

    if (createPersisterForPath) {
      const persisterMaybeThen = await createPersisterForPath(pathId);
      if (Array.isArray(persisterMaybeThen)) {
        persister = persisterMaybeThen[0];
        then = persisterMaybeThen[1];
      } else {
        persister = persisterMaybeThen;
      }
    }

    const store: MergeableStore =
      persister && typeof (persister as any).getStore === "function"
        ? ((persister as any).getStore() as MergeableStore)
        : createMergeableStore(pathId);

    let receiveFn: Receive = () => {};
    const registerReceive = (receive: Receive) => {
      receiveFn = receive;
    };

    const synchronizer = createCustomSynchronizer(
      store,
      (toClientId, requestId, message, body) =>
        routeFromServer(pathState, toClientId, requestId, message, body),
      registerReceive,
      () => {},
      requestTimeoutSeconds,
      undefined,
      undefined,
      onIgnoredError
    );

    pathState.serverClient = {
      state: ServerClientState.Starting,
      store,
      persister,
      synchronizer,
      receive: receiveFn,
      buffer: [],
      then,
    };

    if (pathState.preServerBuffer.length > 0) {
      pathState.serverClient.buffer.push(...pathState.preServerBuffer);
      pathState.preServerBuffer = [];
    }
  };

  const startServerClient = async (
    serverClient: ServerClient<PathPersister>
  ) => {
    if (serverClient.state === ServerClientState.Ready) {
      return;
    }

    try {
      if (serverClient.persister) {
        const persisterAny = serverClient.persister as any;
        if (typeof persisterAny.schedule === "function") {
          await persisterAny.schedule(
            persisterAny.startAutoLoad,
            persisterAny.startAutoSave,
            serverClient.synchronizer.startSync
          );
        } else {
          await persisterAny.startAutoLoad?.();
          await persisterAny.startAutoSave?.();
          await serverClient.synchronizer.startSync();
        }
        serverClient.then(
          (persisterAny.getStore?.() ?? serverClient.store) as MergeableStore
        );
      } else {
        await serverClient.synchronizer.startSync();
        serverClient.then(serverClient.store);
      }
      serverClient.state = ServerClientState.Ready;
    } catch (error) {
      onIgnoredError?.(error);
      throw error;
    }
  };

  const ensureServerClientStarted = (pathState: PathState<PathPersister>) => {
    const serverClient = pathState.serverClient;
    if (!serverClient) {
      return;
    }
    if (!serverClient.startPromise) {
      serverClient.startPromise = startServerClient(serverClient).then(() => {
        const buffer = serverClient.buffer;
        serverClient.buffer = [];
        for (const item of buffer) {
          routeFromClient(
            pathState,
            item.fromClientId,
            item.toClientId,
            item.requestId,
            item.message,
            item.body
          );
        }
      });
      serverClient.startPromise.catch(() => {});
    }
  };

  const stopServerClient = async (
    serverClient: ServerClient<PathPersister>
  ) => {
    try {
      await (serverClient.persister as any)?.destroy?.();
    } catch (error) {
      onIgnoredError?.(error);
    }
    try {
      await serverClient.synchronizer.destroy();
    } catch (error) {
      onIgnoredError?.(error);
    }
  };

  const server = Bun.serve<{
    pathId: string;
    clientId: string;
    transport?: BunServerWebSocketTransport;
  }>({
    port,
    hostname,
    fetch(request, bunServer) {
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected websocket upgrade", { status: 400 });
      }
      const pathId = getPathIdFromRequest(request);
      const clientId = request.headers.get("sec-websocket-key");
      if (!clientId) {
        return new Response("Missing sec-websocket-key", { status: 400 });
      }
      const ok = bunServer.upgrade(request, { data: { pathId, clientId } });
      return ok ? undefined : new Response("Upgrade failed", { status: 400 });
    },
    websocket: {
      open(ws) {
        const { pathId, clientId } = ws.data;
        const pathState = ensurePathState(byPath, pathId);

        ws.data.transport = new BunServerWebSocketTransport(ws);

        const connection: ServerConnectionState = { clientId };
        const serverApi: ServerPathApi = {
          handleClientSend: (
            fromClientId,
            toClientId,
            requestId,
            message,
            body
          ) => {
            const serverClient = pathState.serverClient;
            if (
              !serverClient ||
              serverClient.state !== ServerClientState.Ready
            ) {
              (serverClient?.buffer ?? pathState.preServerBuffer).push({
                fromClientId,
                toClientId,
                requestId,
                message,
                body,
              });
              ensureServerClientStarted(pathState);
              return;
            }
            routeFromClient(
              pathState,
              fromClientId,
              toClientId,
              requestId,
              message,
              body
            );
          },
          listClientIds: () => Array.from(pathState.clients.keys()),

          registerActor: (actorType, instanceId, actor) => {
            const actorKey = toActorKeyString(actorType, instanceId);
            const existing = actorsByKey.get(actorKey);

            // Single owner policy: reject if another connection already owns this key.
            if (existing && existing.ownerClientId !== clientId) {
              throw new Error(
                `Actor already registered for key "${actorKey}" (owned by another client)`
              );
            }

            // Cap'n Web stubs passed as params are automatically disposed after the call
            // completes unless the callee `dup()`s them. We MUST dup() if we plan to store
            // and use/forward the capability later.
            const actorToStore =
              typeof (actor as any)?.dup === "function"
                ? (actor as any).dup()
                : actor;

            // If re-registering (same owner), release the old stub to avoid leaks.
            if (existing?.actorStub) {
              disposeMaybe(existing.actorStub);
            }

            actorsByKey.set(actorKey, {
              ownerClientId: clientId,
              actorType,
              instanceId,
              actorStub: actorToStore,
            });
            trackActorKeyForConnection(clientId, actorKey);
          },

          unregisterActor: (actorType, instanceId) => {
            const actorKey = toActorKeyString(actorType, instanceId);
            const existing = actorsByKey.get(actorKey);
            if (!existing) {
              return;
            }
            if (existing.ownerClientId !== clientId) {
              throw new Error(
                `Cannot unregister actor "${actorKey}" (not owned by this client)`
              );
            }
            disposeMaybe(existing.actorStub);
            actorsByKey.delete(actorKey);
            untrackActorKeyForConnection(clientId, actorKey);
          },

          listActors: () =>
            Array.from(actorsByKey.values()).map(
              ({ actorType, instanceId }) => ({
                actorType,
                instanceId,
              })
            ),

          getActor: (actorType, instanceId) => {
            const actorKey = toActorKeyString(actorType, instanceId);
            const existing = actorsByKey.get(actorKey);
            if (!existing?.actorStub) {
              throw new Error(`No actor registered for key "${actorKey}"`);
            }
            return existing.actorStub;
          },
        };

        const localMain = new ServerApi(serverApi, connection);

        const session = new RpcSession<ClientReceiveApi>(
          ws.data.transport,
          localMain
        );
        const clientMain = session.getRemoteMain();
        pathState.clients.set(clientId, clientMain);

        configureServerClient(pathState, pathId)
          .then(() => ensureServerClientStarted(pathState))
          .catch((error) => onIgnoredError?.(error));
      },
      message(ws, data) {
        const transport = ws.data.transport;
        if (!transport) {
          return;
        }
        try {
          transport.onMessage(toUtf8String(data));
        } catch (error) {
          onIgnoredError?.(error);
        }
      },
      close(ws, code, reason) {
        ws.data.transport?.onClose(
          new Error(`Peer closed WebSocket: ${code} ${reason ?? ""}`)
        );

        const { pathId, clientId } = ws.data;

        // Global directory cleanup: remove any actor keys registered by this connection.
        untrackAllActorsForConnection(clientId);

        const pathState = byPath.get(pathId);
        if (!pathState) {
          return;
        }
        pathState.clients.delete(clientId);
        if (pathState.clients.size === 0) {
          const serverClient = pathState.serverClient;
          byPath.delete(pathId);
          if (serverClient) {
            void stopServerClient(serverClient);
          }
        }
      },
    },
  });

  return server;
}
