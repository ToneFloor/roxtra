// Roblox's Kids or Select look on any account, and the small label beside the logo: your words, or none. Only what you see changes.
// Adapted from RoValra (GPL-3.0) src/content/features/sitewide/{kidsTheme,kidsThemeText}.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { AGE_CLASSES, ageBadge, ageClass } from "./facts";

export const feature: Feature = { on: { any: ["bar.ageTheme", "bar.ageBadge"] }, pages: "*", when: "now" };

const BOX = "#age-badge-container";
export const start: Start = (ctx) => {
  const put = ctx.style(""), own = h("span", { class: "rx-agebadge" });
  let theirs: string[] = [];
  const dress = (body: Element, cls: string) => { body.classList.remove(...AGE_CLASSES); body.classList.add(...(cls ? [cls] : theirs)); };
  const draw = () => {
    const text = ageBadge(ctx.get("bar.ageBadge"), ctx.get("bar.ageBadgeText"), ctx.get("bar.ageTheme"));
    own.textContent = text;
    // Roblox's own label stays in the page, only not shown
    put(ctx.get("bar.ageBadge") === "hide" ? `${BOX}{display:none!important}` : text
      ? `${BOX}>:not(.rx-agebadge){display:none!important}.rx-agebadge{margin-left:6px;padding:0 6px;border-radius:var(--rx-r1);background:var(--rx-text-strong);color:var(--rx-surface-1);font:600 12px/20px var(--rx-font);white-space:nowrap}` : ".rx-agebadge{display:none}");
    if (document.body) dress(document.body, ageClass(ctx.get("bar.ageTheme")));
  };
  ctx.each("body", (body) => { theirs = AGE_CLASSES.filter((c) => body.classList.contains(c)); draw(); return () => dress(body, ""); });
  ctx.watch(["bar.ageTheme", "bar.ageBadge", "bar.ageBadgeText"], draw);
  draw();
  ctx.place(own, { at: BOX, where: "last" });
};
