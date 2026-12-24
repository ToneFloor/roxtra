// "Customize Home": right beside Roblox's heading, or a thin line above the sections when something else shares the heading's row.
import { h, type Feature, type Start } from "../../../core";
import { openLayout } from "../../look/public";

export const feature: Feature = { on: { all: ["layout.editor", "home.customizeButton"] }, pages: ["home"], when: { appears: "#HomeContainer .game-home-page-container" } };

// A plain button in the page: the kit would cost 65 KB for one button at page start. Same tokens, same sizes, same feedback.
const CSS = `
[data-rx-hh]{display:flex;align-items:center;gap:16px}[data-rx-hh]>h1{min-width:0}[data-rx-hh]::before,[data-rx-hh]::after{content:none}
#rx-hl-bar{margin:0 0 8px}
#rx-hl-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:var(--rx-r2,8px);cursor:pointer;white-space:nowrap;
font:600 13px/1 var(--rx-font,inherit);color:var(--rx-text-strong,inherit);background-color:var(--color-action-standard-background,var(--rx-press,rgba(128,128,128,.16)));transition:scale var(--rx-dur-1,.12s) var(--rx-ease,ease)}
#rx-hl-btn:hover{background-image:linear-gradient(var(--rx-hover,rgba(128,128,128,.12)) 0 0)}#rx-hl-btn:active{scale:.97}
#rx-hl-btn:focus-visible{outline:2px solid var(--rx-focus,currentColor);outline-offset:2px}
#rx-hl-btn svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
@media(prefers-reduced-motion:reduce){#rx-hl-btn{transition:none}}`;

export const start: Start = (ctx) => {
  ctx.style(CSS);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); line.setAttribute("d", "M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0"); svg.append(line);
  const button = h("button", { id: "rx-hl-btn", type: "button", title: "Arrange or hide Home sections", "aria-haspopup": "dialog" }, svg, "Customize Home");
  ctx.on(button, "click", (e) => { if (e.isTrusted) openLayout("home"); });

  // only when the heading is alone in its row and outside the sections: nothing of Roblox's is rearranged
  const title = document.querySelector("#HomeContainer h1"), row = title?.parentElement;
  if (title && row && row.children.length === 1 && !row.closest(".game-home-page-container")) {
    // a mark and no :has(): that froze a Home with 300 tiles once. Set again with the button, because Roblox draws this row again
    const mark = () => { const h1 = document.querySelector("#HomeContainer h1"); h1?.parentElement?.setAttribute("data-rx-hh", ""); return h1; };
    ctx.undo(() => { for (const el of document.querySelectorAll("[data-rx-hh]")) el.removeAttribute("data-rx-hh"); });
    ctx.place(button, { at: mark, where: "after" });
  } else ctx.place(h("div", { id: "rx-hl-bar" }, button), { at: "#HomeContainer .game-home-page-container", where: "before" });
};
