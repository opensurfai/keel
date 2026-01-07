import type { RpcTarget } from "capnweb";
import { newWebSocketRpcSession } from "capnweb";
import type { MergeableStore } from "tinybase";
import {
  createCustomSynchronizer,
  type Receive,
  type Send,
} from "tinybase/synchronizers";
import { ReceiveRpcTarget } from "./common";
import type { ServerApi, ServerStub } from "./server";

type ReceiveWiring = {
  setReceive: (receive: Receive) => void;
};

function connectActor(
  url: string,
  localMain: RpcTarget,
  onIgnoredError?: (error: any) => void
) {
  const stub = newWebSocketRpcSession(url, localMain);
  if (onIgnoredError) {
    stub.onRpcBroken(onIgnoredError);
  }
  const dispose = () => {
    try {
      stub[Symbol.dispose]();
    } catch (error) {
      onIgnoredError?.(error);
    }
  };
  return { stub, dispose };
}

export function createRpcActorSynchronizer<TLocalMain extends RpcTarget>(
  store: MergeableStore,
  url: string,
  localMain: TLocalMain,
  requestTimeoutSeconds: number = 1,
  onSend?: Send,
  onReceive?: Receive,
  onIgnoredError?: (error: any) => void
) {
  let server: ServerStub | undefined;

  const send: Send = (toClientId, requestId, message, body) => {
    void (server as any)?.send?.(toClientId, requestId, message, body);
  };

  const registerReceive = (receive: Receive) => {
    const wiring = localMain as unknown as Partial<ReceiveWiring>;
    if (typeof wiring.setReceive === "function") {
      wiring.setReceive(receive);
    } else {
      throw new Error(
        "createCapnwebActorSynchronizer requires `localMain` to implement setReceive(receive). " +
          "Tip: make your actor implementation extend a base RpcTarget impl that wires TinyBase receive()."
      );
    }
    const conn = connectActor(url, localMain, onIgnoredError);
    server = conn.stub as ServerStub;
  };

  const destroy = () => {};

  const synchronizer = createCustomSynchronizer(
    store,
    send,
    registerReceive,
    destroy,
    requestTimeoutSeconds,
    onSend,
    onReceive,
    onIgnoredError
  );

  if (!server) {
    throw new Error("Capnweb server API stub was not initialized.");
  }

  return { synchronizer, server };
}

export function createClientRpcSynchronizer(
  store: MergeableStore,
  url: string,
  requestTimeoutSeconds: number = 1,
  onSend?: Send,
  onReceive?: Receive,
  onIgnoredError?: (error: any) => void
) {
  let server: ServerStub | undefined;

  const send: Send = (toClientId, requestId, message, body) => {
    void server?.send(toClientId, requestId, message, body);
  };

  const registerReceive = (receive: Receive) => {
    const localMain = new ReceiveRpcTarget(receive);
    server = newWebSocketRpcSession<ServerApi>(url, localMain);
    if (onIgnoredError) {
      server.onRpcBroken(onIgnoredError);
    }
  };

  const destroy = () => {
    try {
      server?.[Symbol.dispose]();
    } catch (error) {
      onIgnoredError?.(error);
    }
  };

  const synchronizer = createCustomSynchronizer(
    store,
    send,
    registerReceive,
    destroy,
    requestTimeoutSeconds,
    onSend,
    onReceive,
    onIgnoredError
  );

  if (!server) {
    throw new Error("Capnweb server API stub was not initialized.");
  }

  return { synchronizer, server };
}
