import { BaseApi } from "@opensurf/keel";
import { type CounterStore } from "./store";

export class CounterApi extends BaseApi<CounterStore> {
  increment() {
    const counter = this.store.getValue("counter");
    const next = counter + 1;
    this.store.setValue("counter", next);
    return next;
  }
}
