// The social links a player added, under their bio. Roblox sends them to signed-in viewers only.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { parseSocial } from "./parse.shared";
import { enter, MORE, pageCss, PILL, PILLS } from "./page.shared";

export const feature: Feature = { on: "profile.socialLinks", pages: ["profile"], when: "now" }; // it pushes the page: asked long before Roblox draws it

const CSS = `
.rx-social{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.rx-social a.rx-sl{max-width:240px}
.rx-social a.rx-sl>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-social .icon{flex:none;width:16px;height:16px}`;

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid || !await ctx.find("body") || !viewer()) return; // the head says who is logged in
  const links = await read(ctx, "https://apis.roblox.com/profile-platform-api/v1/profiles/get", { maxAge: 300_000, retry: false, parse: parseSocial,
    body: { profileId: String(uid), profileType: "User", components: [{ component: "About" }], includeComponentOrdering: false } });
  if (!links.length || !await ctx.find(MORE)) return;
  pageCss(PILLS); pageCss(CSS);
  const box = h("div", { class: "rx-social", "data-rx": "social", role: "group", "aria-label": "Social links" }, links.map((l) =>
    h("a", { class: `${PILL} rx-stat rx-sl`, href: l.url, target: "_blank", rel: "noopener noreferrer nofollow", title: l.url }, l.icon && h("span", { class: `icon ${l.icon}`, "aria-hidden": "true" }), h("span", null, l.label))));
  ctx.place(box, { at: () => document.querySelector("[data-rx=bubble]") ?? document.querySelector(MORE), where: "after" });
  void enter(box);
};
