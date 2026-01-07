import { BaseActor, createAndRegister } from "../../actor";
import { type SynchronizerOptions } from "../../client";
import { PageApi } from "./api";
import { createPageStore, type PageStore } from "./store";

const actorType = "page";

export class PageActor extends BaseActor<PageApi, PageStore> {
  private constructor(args: any) {
    super(args);
  }

  static async get(instanceId: string, options: SynchronizerOptions) {
    const store = createPageStore();
    const api = new PageApi(store);
    const { server, synchronizer } = await createAndRegister({
      store,
      api,
      actorType,
      instanceId,
      options,
    });
    return new PageActor({
      actorType,
      instanceId,
      store,
      api,
      server,
      synchronizer,
    });
  }
}
