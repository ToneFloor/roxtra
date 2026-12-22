// Puts the full editor in place of Roblox's on /my/avatar. Roblox's editor is only hidden, never removed or changed: "Use Roblox's editor", an error or
// 30 seconds of silence bring it back at once. This starts with the page, so it only hides; seat.ts does the rest.
import type { Feature, Start } from "../../../core";
import { ATTR, BACK, type Mark, ROBLOX } from "./open";

export const feature: Feature = { on: "avatar.studio", pages: ["avatar"], when: "now" };

// the button of tools/tab.feature.ts would push the editor down; the editor has those tools itself
const CSS = `html[${ATTR}] :is(#${ROBLOX},[data-rx=studio-bar]),html[${ATTR}=all] #content>:not(#rx-avapp,:has(#rx-avapp)){display:none!important}
html[${ATTR}] .content:has(>#rx-avapp){max-width:none!important;width:100%!important}#rx-avapp{display:block;margin:0}`;
const mark: Mark = (v) => {
  if (v !== null) return document.documentElement.setAttribute(ATTR, v);
  document.documentElement.removeAttribute(ATTR);
  dispatchEvent(new Event("resize")); // Roblox's 3D avatar measured itself while hidden: 0 by 0 until it looks again
};

export const start: Start = async (ctx) => {
  ctx.style(CSS);
  ctx.undo(() => mark(null));
  const back = sessionStorage.getItem(BACK);
  if (back) sessionStorage.removeItem(BACK); else mark("");
  try {
    const m = await import("./seat");
    if (!ctx.signal.aborted) await (back ? m.stay : m.open)(ctx, mark);
  } catch (e) { mark(null); throw e; }
};
