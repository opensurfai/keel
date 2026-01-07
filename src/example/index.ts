import type { SynchronizerOptions } from "../client";
import { createCapnwebWsServer } from "../server";

import { CounterActor } from "./counter/actor";
import { CounterClient } from "./counter/client";
import { PageActor } from "./page/actor";
import { PageClient } from "./page/client";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const waitFor = async (
  predicate: () => boolean,
  timeoutMs: number,
  intervalMs: number = 20
) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) {
      return true;
    }
    await sleep(intervalMs);
  }
  return false;
};

export async function main() {
  const port = 8080;
  const server = createCapnwebWsServer({ port });
  const options: SynchronizerOptions = { port, waitForActorMs: 2_000 };

  // Example pair #1: PageActor/PageClient
  const pageActor = await PageActor.get("default", options);
  const pageClient = await PageClient.get("default", options);

  console.log("page (initial title):", pageClient.store.getValue("title"));
  await pageClient.api.setTitle("Hello from PageActor/default");
  console.log("page (rpc getTitle):", await pageClient.api.getTitle());
  await waitFor(
    () => pageClient.store.getValue("title") === "Hello from PageActor/default",
    2_000
  );
  console.log("page (synced title):", pageClient.store.getValue("title"));

  // Example pair #2: CounterActor/CounterClient
  const counterActor = await CounterActor.get("main", options);
  const counterClient = await CounterClient.get("main", options);

  console.log(
    "counter (initial):",
    counterClient.store.getValue("counter") ?? 0
  );
  const next = await counterClient.api.increment();
  console.log("counter (rpc increment returned):", next);
  await waitFor(
    () => (counterClient.store.getValue("counter") ?? 0) === next,
    2_000
  );
  console.log(
    "counter (synced):",
    counterClient.store.getValue("counter") ?? 0
  );

  try {
    (server as any).stop?.(true);
    (server as any).stop?.();
  } catch {
    // ignore
  }
}

if (import.meta.main) {
  void main();
}
