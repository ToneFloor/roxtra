// The role somebody has in each community, as one more line on its tile.
import { h, type Feature, type Start } from "../../core";
import { communityId, parseRoles } from "./aboutParse";
import { enter, memberships, pageCss } from "./page.shared";

const TILE = `:is(#collection-carousel-item,[class*="-carouselItem"])`, LINK = `${TILE} a:is([href*="/communities/" i],[href*="/groups/" i])`; // rows of games use the same tiles
export const feature: Feature = { on: "profile.communityRoles", pages: ["profile"], when: { near: LINK } };

/** Roblox's own lines on a tile, without the first: that is the community's name, which can be a word like "Member" too. */
const nativeLines = (link: Element): string[] => [...link.querySelectorAll(".base-tile-metadata :not(:has(*))")].filter((e) => !e.closest(".rx-crole")).map((e) => e.textContent?.trim() ?? "").filter(Boolean).slice(1);

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const roles = parseRoles(await memberships(ctx, uid));
  if (!roles.size) return;
  pageCss(".rx-crole{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;font-size:12px;line-height:16px;color:var(--rx-text-muted)}");
  ctx.each<HTMLAnchorElement>(LINK, (link) => {
    const n = communityId(link.getAttribute("href")), role = n ? roles.get(n) : undefined, tile = link.closest(TILE) ?? link;
    if (!role) return;
    const line = h("div", { class: "rx-crole", title: `Their role: ${role}` }, role);
    const said = () => !!tile.querySelector(".user-community-role") || nativeLines(link).includes(role); // another extension can write it too
    const put = () => {
      if (said()) line.remove();
      else if (!link.contains(line)) (link.querySelector(".base-tile-metadata>div") ?? link.querySelector(".base-tile-metadata") ?? link).append(line);
    };
    put();
    if (line.isConnected) void enter(line, { from: "fade" });
    const later = new MutationObserver(put); // it may be written after us
    later.observe(tile, { childList: true, characterData: true, subtree: true });
    return () => { later.disconnect(); line.remove(); };
  }, { attrs: ["href"] });
};
