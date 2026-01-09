import {
  BaseClient,
  createAndConnect,
  type SynchronizerOptions,
} from "@opensurf/keel";
import { CounterApi } from "./api";
import { createCounterStore, type CounterStore } from "./store";

const actorType = "counter";

export class CounterClient extends BaseClient<CounterApi, CounterStore> {
  static async get(instanceId: string, options: SynchronizerOptions) {
    const store = createCounterStore();
    const connected = await createAndConnect({
      store,
      actorType,
      instanceId,
      options,
    });

    return new CounterClient({
      actorType,
      instanceId,
      store,
      synchronizer: connected.synchronizer,
      server: connected.server,
      api: connected.api,
    });
  }

  increment() {
    return this.api.increment();
  }

  get counter() {
    return this.store.getValue("counter");
  }
}
