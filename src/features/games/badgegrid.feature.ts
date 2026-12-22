// List or Grid for the badge list, Roblox's own and our sorted one. CSS on the rows that are there: nothing is asked for.
// Derived from RoValra (GPL-3.0) src/content/features/games/badgeLayoutToggle.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { mount } from "../../ui";
import { reorder, segments } from "../../ui/flow.shared";
import { BOX, inHeader } from "./badgedata.shared";

export const feature: Feature = { on: { all: ["games.badges", "games.badgeGrid"] }, pages: ["game"], when: { near: `${BOX} .badge-row` } };
const KEY = "rx.badgeLayout", G = `${BOX}[data-rx-grid]`, ROW = `${G} .badge-row`;

export const start: Start = (ctx) => {
  let view: "list" | "grid" = "list";
  try { if (localStorage.getItem(KEY) === "grid") view = "grid"; } catch { /* blocked: a list */ }
  ctx.style(`${G} ul.stack-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:12px}
${ROW}{display:flex;flex-direction:column;align-items:center;min-width:0;margin:0;padding:12px;text-align:center}
${ROW} :is(.badge-image,.badge-content,.badge-data-container,.badge-stats-container){float:none;width:100%;min-width:0;margin:0;padding:0}
${ROW} .badge-image{margin-bottom:8px}${ROW} .badge-image>a{display:block;max-width:112px;margin:0 auto}
${ROW} .badge-content{display:flex;flex:1;flex-direction:column}${ROW} .badge-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}${ROW} .para-overflow{display:none}
${ROW} .badge-stats-container{display:block;margin-top:auto;padding-top:8px}${ROW} .badge-stats-container>li{display:flex;justify-content:space-between;gap:8px;width:100%;font-size:12px}`);
  const box = () => document.querySelector(BOX), draw = () => box()?.toggleAttribute("data-rx-grid", view === "grid");
  const host = h("div"), pick = segments({ label: "Badge view", value: view, choices: [{ value: "list", label: "List" }, { value: "grid", label: "Grid" }], onChange: (v) => {
    view = v;
    try { localStorage.setItem(KEY, v); } catch { /* lasts for this page */ }
    const ul = [...box()?.querySelectorAll<HTMLElement>("ul.stack-list") ?? []].find((x) => x.offsetParent);
    if (ul) void reorder(ul, draw); else draw();
  } });
  mount(host, { signal: ctx.signal }).box.append(pick.el);
  inHeader(ctx, host, 2);
  ctx.each(BOX, (el) => { draw(); return () => el.removeAttribute("data-rx-grid"); }); // Roblox draws the box again
};
