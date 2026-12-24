// Recently viewed items above the catalog's results.
import { type Feature, type Start } from "../../core";
import { mount } from "../../ui";
import { viewer } from "../../core/net";
import { recentList, RECENT_CSS } from "./recentList";

const RESULTS = ".catalog-results, #catalog-container";
export const feature: Feature = { on: { all: ["items.extras", "items.recent"] }, pages: ["catalog"], when: { near: RESULTS }, slot: { at: 'html:has(meta[name="user-data"]) :is(.catalog-results,#catalog-container)', where: "before", height: 72 } }; // signed out there is no list, so no room either
export const start: Start = (ctx) => {
  const me = viewer(), host = ctx.slot;
  if (!me || !host) return;
  host.id = "rx-recent";
  mount(host, { signal: ctx.signal, css: `:host{display:block;box-sizing:border-box;padding:12px 9px}.rx{padding:0 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1)}${RECENT_CSS}` }).box.append(recentList(ctx, me, Promise.resolve()));
};
