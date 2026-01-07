import {
  BaseClient,
  createAndConnect,
  type SynchronizerOptions,
} from "../../client";
import { PageApi } from "./api";
import { createPageStore, type PageStore } from "./store";

const actorType = "page";

export class PageClient extends BaseClient<PageApi, PageStore> {
  private constructor(args: any) {
    super(args);
  }

  static async get(instanceId: string, options: SynchronizerOptions) {
    const store = createPageStore();
    const connected = await createAndConnect({
      store,
      actorType,
      instanceId,
      options,
    });

    return new PageClient({
      actorType,
      instanceId,
      store,
      server: connected.server,
      api: connected.api,
      synchronizer: connected.synchronizer,
    });
  }
}
