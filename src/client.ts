import type { Synchronizer } from "tinybase/synchronizers";
import type { BaseApi } from "./api";
import { buildActorWsUrl } from "./common";
import type { ServerStub } from "./server";
import { createClientRpcSynchronizer } from "./synchronizer";
import type { ActorStore, Remote } from "./types";

export type SynchronizerOptions = {
  port: number;
  hostname?: string;
  requestTimeoutSeconds?: number;
  onIgnoredError?: (error: any) => void;
  waitForActorMs?: number;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const waitFor = async (
  predicate: () => Promise<boolean> | boolean,
  timeoutMs: number,
  intervalMs: number = 20
) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) {
      return true;
    }
    await sleep(intervalMs);
  }
  return false;
};

export abstract class BaseClient<
  Api extends BaseApi<any>,
  Store extends ActorStore
> {
  readonly actorType: string;
  readonly instanceId: string;
  readonly store: Store;
  readonly api: Remote<Api>;
  readonly server: ServerStub;

  protected readonly synchronizer: Synchronizer;

  protected constructor(args: {
    actorType: string;
    instanceId: string;
    store: Store;
    synchronizer: Synchronizer;
    server: ServerStub;
    api: Remote<Api>;
  }) {
    this.actorType = args.actorType;
    this.instanceId = args.instanceId;
    this.store = args.store;
    this.synchronizer = args.synchronizer;
    this.api = args.api;
    this.server = args.server;
  }

  async sync() {
    await this.synchronizer.save();
    await this.synchronizer.load();
  }
}

export async function createAndConnect<Store extends ActorStore>(args: {
  store: Store;
  actorType: string;
  instanceId: string;
  options: SynchronizerOptions;
}) {
  const { store, actorType, instanceId, options } = args;

  const url = buildActorWsUrl(actorType, instanceId, options);
  const requestTimeoutSeconds = options.requestTimeoutSeconds ?? 1;
  const { synchronizer, server } = createClientRpcSynchronizer(
    store.untyped,
    url,
    requestTimeoutSeconds,
    undefined,
    undefined,
    options.onIgnoredError
  );

  await synchronizer.startSync();

  const waitForActorMs = options.waitForActorMs ?? 2_000;
  const ok = await waitFor(async () => {
    try {
      const actors = await server.listActors();
      return actors.some(
        (actor) =>
          actor.actorType === actorType && actor.instanceId === instanceId
      );
    } catch {
      return false;
    }
  }, waitForActorMs);

  if (!ok) {
    throw new Error(
      `Timed out waiting for actor registration: "${actorType}/${instanceId}"`
    );
  }

  const api = server.getActor(actorType, instanceId);

  return {
    url,
    synchronizer,
    server,
    api,
  };
}
