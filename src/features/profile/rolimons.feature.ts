// What Rolimon's says this player's Limiteds are worth, in one line under the counts. The worker asks them, at most once per 10 minutes.
import { h, type Feature, type Start } from "../../core";
import { COUNTS, enter, pageCss } from "./page.shared";

export const feature: Feature = { on: { all: ["profileExtras.enabled", "profile.rolimons"] }, pages: ["profile"], when: "dom" };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const { rolimonsPlayer, rolimonsPlayerLink } = await import("../trades-money/public");
  const [p, there] = await Promise.all([rolimonsPlayer(uid), ctx.find(COUNTS)]);
  if (!p || !there) return; // private, or no answer: say nothing
  const says = [p.value > 0 && `value ${p.value.toLocaleString()}`, p.rap > 0 && `RAP ${p.rap.toLocaleString()}`].filter(Boolean).join(" · "); // RAP alone is never called value
  if (!says) return;
  pageCss(`a.rx-stat[data-rx=rolimons]{display:block;width:fit-content;margin-top:8px;font:400 14px/20px var(--rx-font);color:var(--rx-text);text-decoration:none}a.rx-stat[data-rx=rolimons]:hover{text-decoration:underline}`);
  const line = h("a", { class: "rx-stat", "data-rx": "rolimons", href: rolimonsPlayerLink(uid), title: "View graph on Rolimon's", target: "_blank", rel: "noopener noreferrer" }, `Rolimon's ${says}`);
  ctx.place(line, { at: () => document.querySelector(COUNTS)?.parentElement ?? null, where: "after" });
  void enter(line);
};
