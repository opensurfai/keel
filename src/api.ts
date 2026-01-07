import { RpcTarget } from "capnweb";
import { type StoreSchema, type TypedStore } from "tinybase-zod";

export class BaseApi<
  Store extends TypedStore<StoreSchema> = TypedStore<StoreSchema>
> extends RpcTarget {
  protected readonly store: Store;

  #receive: ((...args: any[]) => void) | undefined;

  constructor(store: Store) {
    super();
    this.store = store;
  }

  setReceive(receive: (...args: any[]) => void) {
    this.#receive = receive;
  }

  receive(fromClientId: any, requestId: any, message: any, body: any): void {
    this.#receive?.(fromClientId, requestId, message, body);
  }

  ping(): string {
    return "pong";
  }
}
