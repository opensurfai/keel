import { createMergeableStore, type MergeableStore } from "tinybase";
import { createTypedStore, type TypedStore } from "tinybase-zod";
import z from "zod";

const schema = {
  tables: {},
  values: z.object({
    counter: z.number(),
  }),
} as const;

export type CounterStore = TypedStore<typeof schema, MergeableStore>;

export function createCounterStore(): CounterStore {
  const store = createTypedStore(createMergeableStore(), schema);
  store.setValue("counter", 0);
  return store;
}
