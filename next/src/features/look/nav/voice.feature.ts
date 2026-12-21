// "Voice banned until ..." under your name in the left menu, while Roblox says your voice chat is suspended.
import { h, type Feature, type Start } from "../../../core";
import { read, whoIs } from "../../../core/net";
import { enter, mask, pageCss } from "../../../ui";
import { voiceBan, voiceBanText, voiceBanTitle } from "./facts";

export const feature: Feature = { on: "bar.voiceBan", pages: "*", when: "idle" };

const CSS = ".rx-vb{display:block;margin-top:2px;font:600 12px/1.3 var(--rx-font);color:var(--rx-warn);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}";
export const start: Start = async (ctx) => {
  if (!await whoIs(ctx)) return;
  const ban = await read(ctx, "https://voice.roblox.com/v1/settings", { parse: (raw) => voiceBan(raw, Date.now()), private: true, maxAge: 600_000, retry: false }).catch(() => null); // no answer: say nothing
  if (!ban || ctx.signal.aborted) return;
  pageCss(CSS);
  const line = mask(h("span", { class: "rx-vb", role: "status", title: voiceBanTitle(ban) }, voiceBanText(ban, Date.now())), "personal");
  ctx.place(line, { at: '#left-navigation-container nav>ul>li:first-child>a[href$="/users/profile"]>div', where: "last" });
  void enter(line, { from: "fade" });
};
