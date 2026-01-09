import {
  createCapnwebWsServer,
  type SynchronizerOptions,
} from "@opensurf/keel";

import { CounterActor } from "./counter/actor";
import { CounterClient } from "./counter/client";
import { PageActor } from "./page/actor";
import { PageClient } from "./page/client";

const log = (msg: string, value: any) => {
  const output = typeof value === "string" ? `"${value}"` : value;
  console.log(msg, output);
};

async function runPageExample(options: SynchronizerOptions) {
  const actor = await PageActor.get("default", options);
  const client = await PageClient.get("default", options);
  const title = "Hello World";

  console.group("initial state");
  log("actor.title", actor.title);
  log("client.title", client.title);
  console.groupEnd();

  console.group("RPC executed on the actor from client");
  log(`await client.setTitle("${title}")`, await client.setTitle(title));
  console.groupEnd();

  console.group("actor and client stores are updated");
  log("actor.title", actor.title);
  log("client.title", client.title);
  console.groupEnd();

  return { actor, client };
}

export async function runCounterExample(options: SynchronizerOptions) {
  const actor = await CounterActor.get("main", options);
  const client = await CounterClient.get("main", options);

  console.group("initial state");
  log("actor.counter", actor.counter);
  log("client.counter", client.counter);
  console.groupEnd();

  console.group("RPC executed on the actor from client");
  log("await client.increment()", await client.increment());
  console.groupEnd();

  console.group("actor and client stores are updated");
  log("actor.counter", actor.counter);
  log("client.counter", client.counter);
  console.groupEnd();
}

export async function main() {
  const port = 8080;
  const server = createCapnwebWsServer({ port });
  const options: SynchronizerOptions = { port, waitForActorMs: 2_000 };
  console.group("page example");
  await runPageExample(options);
  console.groupEnd();
  console.group("counter example");
  await runCounterExample(options);
  console.groupEnd();
  await server.stop(true);
}

if (import.meta.main) {
  void main();
}
