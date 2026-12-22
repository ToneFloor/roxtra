// This person's role under each community on their profile.
import { h, type Feature, type Start } from "../../core";
import { communityId, parseRoles } from "./aboutParse";
import { enter, memberships, pageCss } from "./page.shared";

// a link to a community, not only the section: without one there is nobody to ask about
const TILE = '#collection-carousel-item a:is([href*="/communities/"],[href*="/groups/"]),[class*="-carouselItem"] .base-tile a[href*="/communities/"]';
export const feature: Feature = { on: "profile.communityRoles", pages: ["profile"], when: { near: TILE } };

export const start: Start = async (ctx) => {
  if (!ctx.page.id) return;
  const roles = parseRoles(await memberships(ctx, ctx.page.id));
  if (!roles.size) return;
  pageCss(`.rx-crole{display:block;margin-top:2px;color:var(--rx-text-muted);font:400 12px/16px var(--rx-font);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`);
  // tiles come and are reused while the row scrolls: `href` tells
  ctx.each<HTMLAnchorElement>(TILE, (a) => {
    const role = roles.get(communityId(a.getAttribute("href")) ?? 0);
    if (!role || a.querySelector(".user-community-role")) return; // RoSeal's
    if ([...a.querySelectorAll(".base-tile-metadata>div>div")].some((e) => e.textContent?.trim() === role)) return; // Roblox says it itself now
    const el = h("span", { class: "rx-crole", title: `Their role: ${role}` }, role);
    (a.querySelector(".base-tile-metadata>div") ?? a.querySelector(".base-tile-metadata") ?? a).append(el);
    void enter(el, { from: "fade" });
    return () => el.remove();
  }, { attrs: ["href"] });
};
