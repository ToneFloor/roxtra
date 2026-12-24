// The box on top of Roblox's Store tab, or in our own tab. Its parts are features of their own: store.feature.ts, storespent.feature.ts.
// Starts when the tab is first shown; nothing is asked before that.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { mount } from "../../ui";
import { PIC } from "./pic";
import { setStoreBox, type StoreBox } from "./storebox.shared";
import { TILE } from "./storetile.shared";

export const feature: Feature = { on: { any: ["store.passes", "store.spent"] }, pages: ["game"], when: { near: "#store, #rx-store-tools" }, slot: { at: "#store", where: "first", height: 101 } }; // as high as the bar and its margin: Roblox's cards stand still

const CSS = `:host([hidden]){display:none!important}:host{display:block;margin:0 0 16px;padding-bottom:16px;border-bottom:1px solid var(--rx-line)}
.bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.bar>.find{flex:1 1 200px;max-width:320px}.bar>.tools{display:flex;flex-wrap:wrap;margin-left:auto}
.count{margin:8px 0!important}.chips{display:flex;flex-wrap:wrap;gap:8px;padding-top:12px}.offers{margin:0 0 16px!important}.offers li{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;padding:8px 0}.offers li+li{border-top:1px solid var(--rx-line)}.bad{color:var(--rx-neg)}
.part{margin-top:24px}.part h3{margin-bottom:12px}.more{display:flex;align-items:center;gap:12px;margin-top:12px}
.sum{font:700 28px/36px var(--rx-font);color:var(--rx-text-strong)}.items{max-width:480px;margin-top:8px!important}.items li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--rx-line)}${PIC}${TILE}`;

export const start: Start = (ctx) => {
  const store = document.getElementById("store") ?? document.getElementById("rx-store-tools");
  if (!store) return;
  const host = h("div", { id: "rx-store", hidden: true }), tools = h("div", { class: "tools" }), bar = h("div", { class: "bar" }, tools), main = h("div"), below = h("div");
  mount(host, { signal: ctx.signal, css: CSS }).box.append(bar, main, below);
  const room = store.id === "store" ? ctx.slot : null, high = room?.style.minHeight;
  if (room && !ctx.get("store.passes")) room.style.minHeight = viewer() ? "65px" : "0"; // only the line with what you spent, and that for an account
  const b: StoreBox = { store, host, tools, main, below,
    home() { bar.append(tools); },
    fit() { bar.hidden = !bar.contains(tools); host.hidden = !tools.childElementCount && !main.childElementCount; if (room) room.style.minHeight = main.childElementCount ? high! : "0"; } };
  if (room) { room.append(host); ctx.after(15_000, b.fit); } else ctx.place(host, { at: `#${store.id}`, where: "first" }); // no part came: no room
  ctx.undo(setStoreBox(b));
};
