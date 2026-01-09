import { BaseApi } from "@opensurf/keel";
import { type PageStore } from "./store";

export class PageApi extends BaseApi<PageStore> {
  setTitle(title: string): string {
    this.store.setValue("title", title);
    return title;
  }
}
