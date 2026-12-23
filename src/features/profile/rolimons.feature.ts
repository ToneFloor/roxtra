// What Rolimon's says this player's Limiteds are worth, in one line under the counts. The Limiteds section at the end of the profile says the
// same, so the line is there only when that section is off or has nothing to show. The worker asks them, at most once per 10 minutes.
import { h, type Feature, type Start } from "../../core";
import { number } from "../../core/format";
import { read, viewer } from "../../core/net";
import { mask } from "../../ui";
import { COUNTS, enter, pageCss } from "./page.shared";
import { obj } from "./parse.shared";

export const feature: Feature = { on: { all: ["profileExtras.enabled", "profile.rolimons"] }, pages: ["profile"], when: { near: COUNTS } };

export const start: Start = (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  let gone = false, turn = 0, take: (() => unknown) | undefined;
  /** An unknown answer waits for the section itself: a line that has to go again would flash. */
  const alone = async () => !ctx.get("profile.limiteds") || gone
    || await read(ctx, `https://inventory.roblox.com/v1/users/${uid}/can-view-inventory`, { maxAge: 300_000, retry: false, parse: (v) => obj(v)?.["canView"] === false }).catch(() => false);
  const draw = async () => {
    const my = ++turn;
    if (!await alone()) { if (my === turn) { take?.(); take = undefined; } return; }
    const { rolimonsPlayer, rolimonsPlayerLink } = await import("../trades-money/public");
    const p = await rolimonsPlayer(uid);
    if (!p || take || my !== turn || ctx.signal.aborted) return; // private, or no answer: say nothing
    const says = [p.value > 0 && `value ${number(p.value)}`, p.rap > 0 && `RAP ${number(p.rap)}`].filter(Boolean).join(" · "); // RAP alone is never called value
    if (!says) return;
    pageCss(`a.rx-stat[data-rx=rolimons]{display:block;width:fit-content;margin-top:8px;font:400 14px/20px var(--rx-font);color:var(--rx-text);text-decoration:none}a.rx-stat[data-rx=rolimons]:hover{text-decoration:underline}`);
    const line = h("a", { class: "rx-stat", "data-rx": "rolimons", href: rolimonsPlayerLink(uid), title: "View graph on Rolimon's", target: "_blank", rel: "noopener noreferrer" }, `Rolimon's ${says}`);
    if (viewer() === uid) mask(line, "robux"); // as on your own inventory
    take = ctx.place(line, { at: () => document.querySelector(COUNTS)?.parentElement ?? null, where: "after" });
    void enter(line);
  };
  // the section takes its box away when it has nothing to show. When Roblox only redraws the page, the box is back at once
  ctx.each('[data-rx-slot="trades-money/end"]', (box) => {
    if (gone) { gone = false; void draw(); }
    return () => { if (!ctx.signal.aborted) ctx.after(300, () => { if (!box.isConnected) { gone = true; void draw(); } }); };
  });
  ctx.watch(["profile.limiteds"], () => { gone = false; void draw(); });
  void draw();
};
