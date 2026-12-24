// "List" or "Grid" for a game's badges. Only CSS changes, so Roblox's rows and our sorted ones keep everything that is on them.
import { h, type Feature, type Start } from "../../core";
import { mount } from "../../ui";
import { reorder, segments } from "../../ui/flow.shared";
import { BOX, inHeader } from "./badgedata.shared";

export const feature: Feature = { on: { all: ["games.badges", "games.badgeGrid"] }, pages: ["game"], when: { near: `${BOX} .badge-row` } };

type Look = "list" | "grid";
const KEY = "rx.badgeLayout", MARK = "data-rx-grid";
const saved = (): Look => { try { return localStorage.getItem(KEY) === "grid" ? "grid" : "list"; } catch { return "list"; } };
const save = (look: Look) => { try { localStorage.setItem(KEY, look); } catch { /* blocked: it lasts for this page */ } };

const G = `${BOX}[${MARK}]`, ROW = `${G}${G} .badge-row`; // twice: Roblox's own sizes and floats for these parts are just as exact
// 180 px: four or five beside each other in Roblox's column, and a number and its label still fit on one line
const CSS = `${G} ul.stack-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}
${ROW}{display:flex;flex-direction:column;align-items:center;gap:8px;width:auto;height:auto;min-width:0;margin:0;padding:12px}
${ROW}::before,${ROW}::after,${ROW} .badge-stats-container::before,${ROW} .badge-stats-container::after,${ROW} li::before,${ROW} li::after{display:none}
${ROW} .badge-image{float:none;flex:none;width:96px;height:96px;margin:0}${ROW} .badge-image>*,${ROW} .badge-image .badge-image-container,${ROW} .badge-image .badge-image-container>img{display:block;width:100%;height:100%}
${ROW} .badge-content{display:flex;flex-direction:column;gap:8px;float:none;flex:1;width:100%;min-width:0;height:auto;margin:0;padding:0}
${ROW} .badge-data-container{float:none;width:100%;min-width:0;height:auto;margin:0;padding:0;text-align:center}
${ROW} .badge-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}${ROW} .para-overflow{display:none}
${ROW} .badge-stats-container{display:flex;flex-direction:column;gap:2px;float:none;width:100%;height:auto;margin:auto 0 0;padding:0}
${ROW} .badge-stats-container>li{display:flex;justify-content:space-between;gap:8px;float:none;width:100%;height:auto;margin:0;padding:0;font-size:12px;line-height:18px}
${ROW} .badge-stats-container>li>*{float:none;width:auto;margin:0;padding:0;font-size:inherit;line-height:inherit;white-space:nowrap}`;

export const start: Start = (ctx) => {
  let look = saved();
  ctx.style(CSS);
  const host = h("div"), box = () => document.querySelector<HTMLElement>(BOX);
  mount(host, { signal: ctx.signal }).box.append(segments<Look>({ label: "Badge view", size: "s", value: look, choices: [{ value: "list", label: "List" }, { value: "grid", label: "Grid" }], onChange: (next) => {
    look = next; save(look);
    const at = box(), list = [...at?.querySelectorAll<HTMLElement>("ul.stack-list") ?? []].filter((l) => l.checkVisibility()).at(-1), change = () => { at?.toggleAttribute(MARK, look === "grid"); };
    if (list) void reorder(list, change); else change();
  } }).el);
  inHeader(ctx, host, 2);
  ctx.each(BOX, (el) => { el.toggleAttribute(MARK, look === "grid"); return () => el.removeAttribute(MARK); });
};
