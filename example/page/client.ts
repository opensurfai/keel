import {
  BaseClient,
  createAndConnect,
  type SynchronizerOptions,
} from "@opensurf/keel";
import { PageApi } from "./api";
import { createPageStore, type PageStore } from "./store";

const actorType = "page";

export class PageClient extends BaseClient<PageApi, PageStore> {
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

  get title() {
    return this.store.getValue("title");
  }

  setTitle(title: string) {
    return this.api.setTitle(title);
  }
}
