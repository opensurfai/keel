import {
  BaseActor,
  createAndRegister,
  type SynchronizerOptions,
} from "@opensurf/keel";
import { CounterApi } from "./api";
import { type CounterStore, createCounterStore } from "./store";

const actorType = "counter";

export class CounterActor extends BaseActor<CounterApi, CounterStore> {
  static async get(instanceId: string, options: SynchronizerOptions) {
    const store = createCounterStore();
    const api = new CounterApi(store);
    const { server, synchronizer } = await createAndRegister({
      store,
      api,
      actorType,
      instanceId,
      options,
    });

    return new CounterActor({
      actorType,
      instanceId,
      store,
      api,
      server,
      synchronizer,
    });
  }

  get counter() {
    return this.store.getValue("counter");
  }
}
