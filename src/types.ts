import type { MergeableStore } from "tinybase";
import type { StoreSchema, TypedStore } from "tinybase-zod";

export type Remote<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => infer R
    ? (...args: A) => Promise<Awaited<R>>
    : Promise<Awaited<T[K]>>;
};

export type ActorStore = TypedStore<StoreSchema, MergeableStore>;
