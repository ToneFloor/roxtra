// The box on top of Roblox's Store tab, or in our own tab. Its parts are features of their own: store.feature.ts, storespent.feature.ts.
// Starts when the tab is first shown; nothing is asked before that.
import { h, type Feature, type Start } from "../../core";
import { mount } from "../../ui";
import { PIC } from "./pic";
import { setStoreBox, type StoreBox } from "./storebox.shared";

export const feature: Feature = { on: { any: ["store.passes", "store.spent"] }, pages: ["game"], when: { near: "#store, #rx-store-tools" } };

const CSS = `:host([hidden]){display:none!important}:host{display:block;margin:0 0 16px;padding-bottom:16px;border-bottom:1px solid var(--rx-line)}
.bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.bar>.find{flex:1 1 200px;max-width:320px}.bar>.tools{display:flex;flex-wrap:wrap;margin-left:auto}
.count{margin:8px 0!important}.k-cd{height:100%;padding:12px}.in{display:flex;align-items:center;gap:12px;min-width:0}.in>div{min-width:0}.in b,.in small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.price{font-variant-numeric:tabular-nums}.price s{color:var(--rx-text-muted);font-size:12px}.good{color:var(--rx-pos)}.bad{color:var(--rx-neg)}
.part{margin-top:24px}.part h3{margin-bottom:12px}.more{display:flex;align-items:center;gap:12px;margin-top:12px}
.sum{font:700 28px/36px var(--rx-font);color:var(--rx-text-strong)}.items{max-width:480px;margin-top:8px!important}.items li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--rx-line)}${PIC}`;

export const start: Start = (ctx) => {
  const store = document.getElementById("store") ?? document.getElementById("rx-store-tools");
  if (!store) return;
  const host = h("div", { id: "rx-store", hidden: true }), tools = h("div", { class: "tools" }), bar = h("div", { class: "bar" }, tools), main = h("div"), below = h("div");
  mount(host, { signal: ctx.signal, css: CSS }).box.append(bar, main, below);
  const b: StoreBox = { store, host, tools, main, below,
    home() { bar.append(tools); },
    fit() { bar.hidden = !bar.contains(tools); host.hidden = !tools.childElementCount && !main.childElementCount; } };
  ctx.place(host, { at: `#${store.id}`, where: "first" });
  ctx.undo(setStoreBox(b));
};
