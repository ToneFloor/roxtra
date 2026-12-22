// An ALT button on the game's pictures that carry a real description. Nothing is requested; alttext.feature.ts shows the text.
// Adapted from RoValra (GPL-3.0) src/content/features/games/thumbnails/altText.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { usefulAlt } from "./logic/places";

const PICTURE = "#game-details-carousel-container .carousel-item:not(.carousel-video) > img[alt]";
export const feature: Feature = { on: "games.altText", pages: ["game"], when: { appears: PICTURE } };

export const start: Start = (ctx) => {
  ctx.style(`.rx-alt-btn{position:absolute;left:8px;bottom:8px;z-index:11;min-width:32px;height:24px;padding:0 8px;border:0;border-radius:6px;background:rgb(0 0 0/.7);color:#fff;font:inherit;font-weight:700;font-size:12px;line-height:24px;cursor:pointer}
.rx-alt-btn:is(:hover,[aria-expanded=true]){background:rgb(0 0 0/.88)}.rx-alt-btn:focus-visible{outline:2px solid #fff;outline-offset:2px}
#game-details-carousel-container:has(.btn-alt-text) :is(.rx-alt-btn,.rx-alt-text){display:none}`); // Roblox has its own on some pages
  const name = () => document.getElementById("game-detail-meta-data")?.dataset.placeName ?? document.querySelector(".game-title-container h1")?.textContent;
  ctx.each<HTMLImageElement>(PICTURE, (img) => {
    const item = img.parentElement;
    if (!item || !usefulAlt(img.alt, name())) return;
    const moved = getComputedStyle(item).position === "static";
    if (moved) item.style.position = "relative";
    const button = h("button", { type: "button", class: "rx-alt-btn", "aria-expanded": "false", "aria-label": "Picture description" }, "ALT");
    ctx.on(button, "click", (e) => {
      e.preventDefault(); e.stopPropagation(); // the carousel must not page
      button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") !== "true"));
    });
    const out = ctx.place(button, { at: item, where: "last" });
    return () => { void out(); if (moved) item.style.position = ""; };
  }, { attrs: ["alt"] });
};
