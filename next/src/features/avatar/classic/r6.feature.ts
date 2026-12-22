// "Skip the R6 warning": your own click on Roblox's R6 switch also answers the question Roblox asks right after it. Off by default: that click is then
// the only confirmation. Only a dialog that appears after the click and looks exactly like that question is answered. Any doubt: it stays open.
// Derived from RoValra (GPL-3.0) src/content/features/avatar/R6Warning.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import type { Feature, Start } from "../../../core";
import { real } from "../../../ui";

const SWITCH = ".avatar-type-toggle-scale button[role=switch]", DIALOG = ".foundation-web-dialog-overlay", YES = "button.bg-action-emphasis";
export const feature: Feature = { on: "avatar.r6NoWarn", pages: ["avatar"], when: { hover: SWITCH } };

/** The question names R6, has one main button and one or two others, and nothing to fill in, follow, or pay. */
export function isR6Question(d: Element): boolean {
  const buttons = d.querySelectorAll("button, [role=button]").length;
  return /\bR6\b/.test(d.textContent ?? "") && d.querySelectorAll(YES).length === 1 && buttons >= 2 && buttons <= 3
    && !d.querySelector("input, select, textarea, a[href], iframe, [role=checkbox], [role=switch], [class*=robux i]");
}

export const start: Start = (ctx) => {
  let until = 0;
  ctx.each(SWITCH, (sw: HTMLElement) => { ctx.on(sw, "click", (e) => { if (real(e)) until = performance.now() + 1500; }, { capture: true }); });
  // a dialog that was already there is met now, before any click. A new one is met before it is painted: no flash
  ctx.each(`${DIALOG} ${YES}`, (yes: HTMLElement) => {
    const d = yes.closest(DIALOG);
    if (performance.now() > until || !d || document.querySelectorAll(DIALOG).length !== 1 || !isR6Question(d)) return;
    until = 0; // one click, one answer
    yes.click();
  });
};
