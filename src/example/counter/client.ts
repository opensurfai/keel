import {
  BaseClient,
  createAndConnect,
  type SynchronizerOptions,
} from "../../client";
import { CounterApi } from "./api";
import { createCounterStore, type CounterStore } from "./store";

const actorType = "counter";

export class CounterClient extends BaseClient<CounterApi, CounterStore> {
  private constructor(args: any) {
    super(args);
  }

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
}
