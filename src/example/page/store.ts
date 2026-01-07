import { createMergeableStore, type MergeableStore } from "tinybase";
import { createTypedStore, type TypedStore } from "tinybase-zod";
import z from "zod";

const schema = {
  tables: {},
  values: z.object({
    title: z.string(),
  }),
} as const;

export type PageStore = TypedStore<typeof schema, MergeableStore>;

export function createPageStore(): PageStore {
  return createTypedStore(createMergeableStore(), schema);
}
