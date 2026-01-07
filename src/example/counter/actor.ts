import { BaseActor, createAndRegister } from "../../actor";
import { type SynchronizerOptions } from "../../client";
import { CounterApi } from "./api";
import { type CounterStore, createCounterStore } from "./store";

const actorType = "counter";

export class CounterActor extends BaseActor<CounterApi, CounterStore> {
  private constructor(args: any) {
    super(args);
  }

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
}
