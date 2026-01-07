import { BaseApi } from "../../api";
import { type CounterStore } from "./store";

export class CounterApi extends BaseApi<CounterStore> {
  getCount(): number {
    return this.store.getValue("counter") ?? 0;
  }

  increment() {
    const next = this.getCount() + 1;
    this.store.setValue("counter", next);
    return next;
  }
}
