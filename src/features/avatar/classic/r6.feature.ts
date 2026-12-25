// Your click on Roblox's R6 switch also answers its "are you sure". It changes the avatar without a second question, so it is off by default,
// and any doubt leaves Roblox's dialog open.
import type { Feature, Start } from "../../../core";
import { real } from "../../../ui";

const SWITCH = ".avatar-type-toggle-scale button[role=switch]", DIALOG = ".foundation-web-dialog-overlay", MAIN = "button.bg-action-emphasis";
export const feature: Feature = { on: "avatar.r6NoWarn", pages: ["avatar"], when: { near: SWITCH } };

/** ms. A slow page has asked by then, and few other dialogs can come between. */
const LATE = 1000;
/** Whatever wants more than a yes, or costs something. */
const MORE = "input,select,textarea,a,area,iframe,frame,object,embed,[contenteditable],[class*=robux i],[src*=robux i]," +
  ["checkbox", "switch", "radio", "textbox", "searchbox", "combobox", "listbox", "spinbutton", "slider", "link"].map((r) => `[role=${r}]`).join();

export function isR6Question(d: Element): boolean {
  const text = d.textContent ?? "", buttons = d.querySelectorAll("button,[role=button]").length;
  return /R6\b/.test(text) /* the title stands right before it: "WarningR6 characters have ..." */ && !/robux|R\$/i.test(text) && buttons >= 2 && buttons <= 3 && d.querySelectorAll(MAIN).length === 1 && !d.querySelector(MORE);
}
/** Also a dialog of another kind counts, when it can be seen. */
const alone = (d: Element) => [...document.querySelectorAll(`${DIALOG},[role=dialog],[role=alertdialog],dialog[open]`)].every((x) => d.contains(x) || (!x.matches(DIALOG) && !x.checkVisibility()));

export const start: Start = (ctx) => {
  let clicked = -Infinity, before: Element[] = []; // dialogs that were there at the click
  ctx.each(SWITCH, (el) => { ctx.on(el, "click", (e) => { if (real(e)) { clicked = performance.now(); before = [...document.querySelectorAll(DIALOG)].filter((d) => d.querySelector("button")); } }, { capture: true }); });
  // the button, not the dialog: Roblox may fill an empty one a moment later
  ctx.each<HTMLButtonElement>(`${DIALOG} ${MAIN}`, (yes) => {
    const d = yes.closest(DIALOG)!, mine = performance.now() - clicked < LATE && !before.includes(d);
    clicked = -Infinity; before = []; // the first question uses the click up, also when it is another one
    if (mine && alone(d) && isR6Question(d)) yes.click();
  });
};
