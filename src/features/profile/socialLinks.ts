// The row of social links under a player's bio. Loaded only for somebody who has some (social.feature.ts).
import { h, type Ctx } from "../../core";
import { enter, MORE, pageCss } from "./page.shared";
import { PILL, PILLS } from "./pill.shared";
import { obj, text, type Obj } from "./parse.shared";

type SocialLink = { url: string; label: string; icon: string };
/** Site, its name, and Roblox's icon for it. This is also the order on the page: the sites most people know come first. */
const SITES: readonly (readonly [string, string, string])[] = [
  ["facebook", "Facebook", "facebook"], ["x", "X", "twitter"], ["twitter", "X", "twitter"], ["youtube", "YouTube", "youtube"],
  ["twitch", "Twitch", "twitch"], ["guilded", "Guilded", "guilded"], ["discord", "Discord", "discord"],
];
const MAX_LINKS = 10; // Roblox offers fewer sites than this, and more would push the header down
/** Roblox's `socialLinks`: only web addresses, each once. */
export function parseSocial(found: Obj): SocialLink[] {
  const seen = new Set<string>();
  return Object.entries(found).map(([key, link]) => {
    const at = SITES.findIndex(([site]) => site === key.toLowerCase());
    return { link, rank: at < 0 ? SITES.length : at };
  }).sort((a, b) => a.rank - b.rank).flatMap(({ link, rank }) => {
    const site = SITES[rank], to = typeof link === "string" ? link : obj(link)?.["url"], u = typeof to === "string" ? URL.parse(to) : null;
    if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || seen.has(u.href)) return [];
    seen.add(u.href);
    return [{ url: u.href, label: text(obj(link)?.["target"], 60) || (site?.[1] ?? u.hostname.replace(/^www\./, "")), icon: site ? `icon-regular-${site[2]}` : "" }];
  }).slice(0, MAX_LINKS);
}

const CSS = `
.rx-social{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.rx-social a.rx-sl{max-width:240px}
.rx-social a.rx-sl>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-social .icon{flex:none;width:16px;height:16px}`;

export async function socialLinks(ctx: Ctx, found: Obj): Promise<void> {
  const links = parseSocial(found);
  if (!links.length || !await ctx.find(MORE)) return;
  pageCss(PILLS); pageCss(CSS);
  const box = h("div", { class: "rx-social", "data-rx": "social", role: "group", "aria-label": "Social links" }, links.map((l) =>
    h("a", { class: `${PILL} rx-stat rx-sl`, href: l.url, target: "_blank", rel: "noopener noreferrer nofollow", title: l.url }, l.icon && h("span", { class: `icon ${l.icon}`, "aria-hidden": "true" }), h("span", null, l.label))));
  ctx.place(box, { at: () => document.querySelector("[data-rx=bubble]") ?? document.querySelector(MORE), where: "after" });
  void enter(box);
}
