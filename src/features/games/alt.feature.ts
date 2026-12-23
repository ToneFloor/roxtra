// "ALT" on the pictures that have a real description. The text itself is alttext.feature.ts, which follows aria-expanded.
import { h, type Feature, type Start } from "../../core";
import { usefulAlt } from "./logic/places";

const BOX = "#game-details-carousel-container", PICTURE = `${BOX} .carousel-item:not(.carousel-video,:has(.carousel-video))>img[alt]`;
export const feature: Feature = { on: "games.altText", pages: ["game"], when: { appears: PICTURE } };

export const start: Start = (ctx) => {
  // white on nearly black reads on every picture; the text opens above it, the trailer's button has the other corner
  // :where: only a slide that Roblox gave no position of its own gets ours
  ctx.style(`:where(.carousel-item:has(>.rx-alt-btn)){position:relative}.rx-alt-btn{position:absolute;left:8px;bottom:8px;z-index:11;height:24px;padding:0 8px;border:0;border-radius:var(--rx-r1,6px);background:rgb(0 0 0/.72);color:#fff;font-size:12px;font-weight:700;line-height:24px;cursor:pointer}.rx-alt-btn:is(:hover,[aria-expanded=true]){background:#000}
.rx-alt-btn:focus-visible{outline:2px solid #fff;outline-offset:2px}.carousel-item:is(.carousel-video,:has(.carousel-video)) :is(.rx-alt-btn,.rx-alt-text){display:none!important}`);
  const gameName = () => document.getElementById("game-detail-meta-data")?.dataset.placeName ?? document.querySelector(".game-title-container h1")?.textContent;
  ctx.each<HTMLImageElement>(PICTURE, (img) => {
    const slide = img.parentElement;
    if (!slide || !usefulAlt(img.alt, gameName())) return;
    const b = h("button", { type: "button", class: "rx-alt-btn", "aria-label": "Picture description", "aria-expanded": "false" }, "ALT");
    for (const type of ["click", "dblclick", "pointerdown", "mousedown", "touchstart", "keydown"] as const) b.addEventListener(type, (e) => { e.stopPropagation(); }); // the carousel must not turn or open the picture
    b.addEventListener("click", (e) => { e.preventDefault(); b.setAttribute("aria-expanded", String(b.getAttribute("aria-expanded") !== "true")); });
    return ctx.place(b, { at: slide, where: "last" });
  }, { attrs: ["alt"] });
};
