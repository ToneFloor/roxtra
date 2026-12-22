// "Follows you" after the @username of somebody who follows you.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { parseFollows } from "./parse.shared";
import { enter, pageCss, USERNAME } from "./page.shared";

export const feature: Feature = { on: "profile.followsYou", pages: ["profile"], when: { near: USERNAME } };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id, me = viewer();
  if (!uid || !me || me === uid) return;
  const yes = await read(ctx, "https://friends.roblox.com/v1/user/following-exists", { body: { targetUserIds: [uid] }, private: true, retry: false, parse: (r) => parseFollows(r, uid) });
  if (yes !== true || !await ctx.find(USERNAME)) return;
  pageCss(`.rx-follows{margin-left:8px;color:var(--rx-text-muted);font:500 13px/20px var(--rx-font);white-space:nowrap}`);
  const tag = h("span", { class: "rx-follows", "data-rx": "follows", title: "This player follows you" }, "Follows you");
  ctx.place(tag, { at: USERNAME, where: "after" });
  void enter(tag);
};
