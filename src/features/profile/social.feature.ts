// The social links a player added, under their bio. Roblox sends them to signed-in viewers only.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { parseSocial } from "./parse.shared";
import { enter, MORE, pageCss } from "./page.shared";

export const feature: Feature = { on: "profile.socialLinks", pages: ["profile"], when: { near: MORE } };

const CSS = `
.rx-social{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.rx-social a.rx-sl{display:inline-flex;align-items:center;gap:6px;height:32px;max-width:240px;padding:0 12px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text-strong)!important;font:600 13px/1 var(--rx-font);text-decoration:none!important;transition:background-color var(--rx-dur-1) var(--rx-ease)}
.rx-social a.rx-sl:hover{background:var(--rx-press)}.rx-social a.rx-sl:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
.rx-social a.rx-sl>span:last-child{line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-social .icon{flex:none;width:16px;height:16px}`;

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid || !viewer()) return;
  const links = await read(ctx, "https://apis.roblox.com/profile-platform-api/v1/profiles/get", { maxAge: 300_000, retry: false, parse: parseSocial,
    body: { profileId: String(uid), profileType: "User", components: [{ component: "About" }], includeComponentOrdering: false } });
  if (!links.length || !await ctx.find(MORE)) return;
  pageCss(CSS);
  const box = h("div", { class: "rx-social", "data-rx": "social", role: "group", "aria-label": "Social links" }, links.map((l) =>
    h("a", { class: "rx-sl", href: l.url, target: "_blank", rel: "noopener noreferrer nofollow", title: l.url }, l.icon && h("span", { class: `icon ${l.icon}`, "aria-hidden": "true" }), h("span", null, l.label))));
  ctx.place(box, { at: () => document.querySelector("[data-rx=bubble]") ?? document.querySelector(MORE), where: "after" });
  void enter(box);
};
