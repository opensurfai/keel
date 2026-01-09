import { type Synchronizer } from "tinybase/synchronizers";
import type { BaseApi } from "./api";
import type { SynchronizerOptions } from "./client";
import { buildActorWsUrl } from "./common";
import type { ServerApi, ServerStub } from "./server";
import { createRpcActorSynchronizer } from "./synchronizer";
import type { ActorStore, Remote } from "./types";

export abstract class BaseActor<Api extends BaseApi, Store extends ActorStore> {
  readonly actorType: string;
  readonly instanceId: string;
  readonly store: Store;
  readonly api: Api;
  readonly server: Remote<ServerApi>;
  readonly synchronizer: Synchronizer;

  protected constructor(args: {
    actorType: string;
    instanceId: string;
    store: Store;
    api: Api;
    server: ServerStub;
    synchronizer: Synchronizer;
  }) {
    this.actorType = args.actorType;
    this.instanceId = args.instanceId;
    this.store = args.store;
    this.api = args.api;
    this.server = args.server;
    this.synchronizer = args.synchronizer;
  }

  async sync() {
    await this.synchronizer.save();
    await this.synchronizer.load();
  }
}

export async function createAndRegister<
  Api extends BaseApi,
  Store extends ActorStore
>(args: {
  actorType: string;
  instanceId: string;
  store: Store;
  api: Api;
  options: SynchronizerOptions;
}) {
  const { actorType, instanceId, store, api, options } = args;

  const url = buildActorWsUrl(actorType, instanceId, options);
  const requestTimeoutSeconds = options.requestTimeoutSeconds ?? 1;
  const { synchronizer, server } = createRpcActorSynchronizer(
    store.untyped as any,
    url,
    api,
    requestTimeoutSeconds,
    undefined,
    undefined,
    options.onIgnoredError
  );

  await synchronizer.startSync();

  // Cap'n Web returns thenables; `ServerSendApi` types these as void, so we `await` via any.
  await server.registerActor(actorType, instanceId, api);

  return {
    url,
    store,
    server,
    synchronizer,
  };
}
