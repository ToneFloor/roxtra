// A pasted Roblox link in a description shows as the picture and name of what it leads to. The link itself stays Roblox's: same address,
// same clicks, and the hover cards (peek.*) and the right-click menu work on it as on any other.
// Derived from RoValra (GPL-3.0) @4c2206d, https://github.com/NotValra/RoValra: richRobloxLinks.js. Modified for ROXTRA.
import { h, type Feature, type Start } from "../../core";
import { thumb } from "../../core/lookups";
import { enter, mask, pageCss } from "../../ui";
import { nameOf, pasted } from "./richlink";

const LINK = 'a.text-link[href*="roblox.com/"]';
export const feature: Feature = { on: "ui.richLinks", pages: ["profile", "communities", "game", "item", "bundle", "pass"], when: { near: LINK } };

// As high as a line of text and on its baseline (the name's), so nothing around it moves up or down.
// Roblox's own words stay in the link, at size 0 while our pill is there: when Roblox writes the link again, or this goes off, they show
const CSS = `a.text-link:has(>.rx-rich){font-size:0!important;line-height:0;text-decoration:none!important}
.rx-rich{display:inline-flex;align-items:center;gap:var(--rx-s1);max-width:100%;height:20px;padding:0 8px 0 2px;border-radius:var(--rx-pill);background:color-mix(in srgb,currentColor 14%,transparent);color:var(--rx-text-strong);font:600 14px/20px var(--rx-font);vertical-align:baseline}
a:hover>.rx-rich{background:color-mix(in srgb,currentColor 22%,transparent)}.rx-rich img{width:16px;height:16px;border-radius:4px;flex:none}.rx-rich img.round{border-radius:50%}.rx-rich span{align-self:baseline;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;

export const start: Start = (ctx) => {
  pageCss(CSS);
  ctx.each(LINK, (el) => {
    const a = el as HTMLAnchorElement, target = pasted(a.textContent ?? "", a.href);
    if (!target) return;
    let pill: HTMLElement | null = null;
    ctx.near(a, () => void (async () => {
      const got = await nameOf(ctx, target);
      if (!got) return;
      const src = await thumb(ctx, got.picture, got.pictureId).catch(() => null);
      if (ctx.signal.aborted || !a.isConnected || pasted(a.textContent ?? "", a.href)?.url !== target.url) return; // Roblox used the element for something else
      pill = h("span", { class: "rx-rich", title: target.url }, src && h("img", { src, alt: "", class: target.kind === "user" && "round" }), h("span", null, got.name));
      if (got.part) mask(pill, got.part);
      a.append(pill);
      void enter(pill, { from: "fade" });
    })().catch(() => {})); // no name: the address stays
    return () => pill?.remove();
  });
};
