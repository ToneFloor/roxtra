// Recently viewed items above the catalog's results.
import { h, type Feature, type Start } from "../../core";
import { mount } from "../../ui";
import { viewer } from "../../core/net";
import { recentList, RECENT_CSS } from "./recentList";

export const feature: Feature = { on: { all: ["items.extras", "items.recent"] }, pages: ["catalog"], when: { near: ".catalog-results, #catalog-container" } };
export const start: Start = (ctx) => {
  const me = viewer();
  if (!me) return;
  const host = h("div", { id: "rx-recent" });
  ctx.place(host, { at: ".catalog-results, #catalog-container", where: "before" });
  mount(host, { signal: ctx.signal, css: `:host{display:block;margin:12px 9px;padding:0 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1)}${RECENT_CSS}` }).box.append(recentList(ctx, me, Promise.resolve()));
};
