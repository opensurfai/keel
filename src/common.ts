import type { ServerWebSocket } from "bun";
import type { RpcTransport } from "capnweb";
import { RpcTarget } from "capnweb";
import type { Id, IdOrNull } from "tinybase";
import type { Message, Receive } from "tinybase/synchronizers";
import type { SynchronizerOptions } from "./client";
import { toActorPath } from "./keys";

export const getPathIdFromRequest = (request: Request): string => {
  const url = new URL(request.url);
  const pathname = url.pathname;
  return pathname.length > 1 ? pathname.slice(1) : "";
};

export interface ClientReceiveApi {
  receive(
    fromClientId: Id,
    requestId: IdOrNull,
    message: Message,
    body: any
  ): void;
}

export class ReceiveRpcTarget extends RpcTarget implements ClientReceiveApi {
  #onReceive: Receive;

  constructor(onReceive: Receive) {
    super();
    this.#onReceive = onReceive;
  }

  receive(fromClientId: Id, requestId: IdOrNull, message: Message, body: any) {
    this.#onReceive(fromClientId, requestId, message, body);
  }
}

export class BunServerWebSocketTransport implements RpcTransport {
  #ws: ServerWebSocket<any>;
  #receiveQueue: string[] = [];
  #receiveResolver?: (message: string) => void;
  #receiveRejecter?: (err: any) => void;
  #error?: any;

  constructor(ws: ServerWebSocket<any>) {
    this.#ws = ws;
  }

  onMessage(message: string) {
    if (this.#error) {
      return;
    }
    if (this.#receiveResolver) {
      this.#receiveResolver(message);
      this.#receiveResolver = undefined;
      this.#receiveRejecter = undefined;
    } else {
      this.#receiveQueue.push(message);
    }
  }

  onClose(reason?: any) {
    this.#receivedError(
      reason ?? new Error("Peer closed WebSocket"),
      /*closeSocket*/ false
    );
  }

  async send(message: string): Promise<void> {
    if (this.#error) {
      throw this.#error;
    }
    try {
      this.#ws.send(message);
    } catch (error) {
      this.#receivedError(error);
      throw error;
    }
  }

  async receive(): Promise<string> {
    if (this.#receiveQueue.length > 0) {
      return this.#receiveQueue.shift()!;
    }
    if (this.#error) {
      throw this.#error;
    }
    return new Promise<string>((resolve, reject) => {
      this.#receiveResolver = resolve;
      this.#receiveRejecter = reject;
    });
  }

  abort(reason: any): void {
    this.#receivedError(reason);
  }

  #receivedError(reason: any, closeSocket: boolean = true) {
    if (this.#error) {
      return;
    }
    this.#error = reason;
    if (this.#receiveRejecter) {
      this.#receiveRejecter(reason);
      this.#receiveResolver = undefined;
      this.#receiveRejecter = undefined;
    }
    if (closeSocket) {
      try {
        const message =
          reason instanceof Error
            ? reason.message
            : reason != null
            ? `${reason}`
            : "";
        this.#ws.close(3000, message);
      } catch {
        // ignore
      }
    }
  }
}

export const buildActorWsUrl = (
  actorType: string,
  instanceId: string,
  options: Pick<SynchronizerOptions, "port" | "hostname">
): string => {
  const host = options.hostname ?? "localhost";
  return `ws://${host}:${options.port}${toActorPath(actorType, instanceId)}`;
};
