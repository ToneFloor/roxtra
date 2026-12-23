// "Follows you" right after the @username of somebody who follows you.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { mask, tip } from "../../ui";
import { enter, pageCss, USERNAME } from "./page.shared";
import { parseFollows } from "./parse.shared";

export const feature: Feature = { on: "profile.followsYou", pages: ["profile"], when: { near: USERNAME } };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id, me = viewer();
  if (!uid || !me || me === uid) return;
  const yes = await read(ctx, "https://friends.roblox.com/v1/user/following-exists", { body: { targetUserIds: [uid] }, private: true, retry: false, parse: (v) => parseFollows(v, uid) });
  if (!yes || !await ctx.find(USERNAME)) return;
  pageCss(".rx-follows{display:inline-block;margin-inline-start:8px;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-muted)}");
  const el = tip(mask(h("span", { class: "rx-follows", "data-rx": "follows" }, "Follows you"), "friends"), "friends", "This player follows you");
  ctx.place(el, { at: USERNAME, where: "after" });
  void enter(el, { from: "fade" });
};
