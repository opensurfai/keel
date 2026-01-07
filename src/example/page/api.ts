import { BaseApi } from "../../api";
import { type PageStore } from "./store";

export class PageApi extends BaseApi<PageStore> {
  getTitle(): string {
    return this.store.getValue("title") ?? "(untitled)";
  }

  setTitle(title: string): void {
    this.store.setValue("title", title);
  }
}
