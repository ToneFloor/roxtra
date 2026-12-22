// create.roblox.com marks its dark mode on <html>, not on <body> as roblox.com does. Without this our controls and the confirm window are light there.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: { any: ["item.assetTools", "item.animPreview", "item.offSalePage", "item.storeFavorite"] }, pages: ["create"], when: "dom" };
export const start: Start = (ctx) => {
  const html = document.documentElement, draw = () => { document.body.classList.toggle("dark-theme", html.classList.contains("color-mode-dark")); };
  const mode = new MutationObserver(draw);
  mode.observe(html, { attributes: true, attributeFilter: ["class"] }); draw();
  ctx.undo(() => { mode.disconnect(); document.body.classList.remove("dark-theme"); });
};
