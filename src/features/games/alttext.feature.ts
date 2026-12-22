// The description over the picture while its ALT button is open.
import { h, type Feature, type Start } from "../../core";
import { enter, exit, pageCss } from "../../ui";
import { usefulAlt } from "./logic/places";

export const feature: Feature = { on: "games.altText", pages: ["game"], when: { hover: ".rx-alt-btn" } };

export const start: Start = (ctx) => {
  pageCss(`.rx-alt-text{position:absolute;left:8px;right:8px;bottom:40px;z-index:11;max-height:60%;overflow:auto;padding:8px 12px;border-radius:var(--rx-r2);background:rgb(0 0 0/.88);color:#fff;font:400 14px/20px var(--rx-font);white-space:pre-wrap}`);
  ctx.each<HTMLElement>(".rx-alt-btn", (button) => {
    if (button.getAttribute("aria-expanded") !== "true") return;
    const text = h("div", { class: "rx-alt-text", role: "note" }, usefulAlt(button.parentElement?.querySelector<HTMLImageElement>(":scope > img[alt]")?.alt, ""));
    button.after(text);
    void enter(text);
    return () => { if (text.isConnected) void exit(text); };
  }, { attrs: ["aria-expanded"] });
};
