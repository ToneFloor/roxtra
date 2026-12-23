// "Friended from an experience" under the cards of your own friends list. About has the same words (about.feature.ts).
// Adapted from RoValra (GPL-3.0) src/content/features/profile/friends/friendsSince.js, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { batch } from "../../core/net";
import { enter, mask, pageCss, tip } from "../../ui";
import { CARD, cardId, isBanned, onFriends, owner, putLast } from "../home-friends/public";
import { manyInsights } from "./insights.shared";

export const feature: Feature = { on: "profile.friendedFrom", pages: ["friends"], when: { near: CARD } };

/** The second list of insights knows some that the first leaves out. */
const origin = /* @__PURE__ */ batch<number, string>({ max: 100, maxAge: 600_000, async load(life, ids) {
  const out = new Map<number, string>();
  for (const kind of ["tc_info_boost", "profile_info_boost"] as const) {
    const left = ids.filter((n) => !out.has(n));
    if (left.length) for (const [uid, i] of await manyInsights(life, left, kind)) if (i.origin) out.set(uid, i.origin);
  }
  return out;
} });

export const start: Start = async (ctx) => {
  if (!await owner(ctx)) return;
  pageCss(`.rx-origin{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-muted);font:400 12px/16px var(--rx-font)}${CARD} .avatar-card-label>a{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`); // the game they play: on two lines, or as an inline link, it hangs over our line
  ctx.each(`${CARD} .avatar-card-label>a`, (a) => void tip(a, "friends", a.textContent!.trim()));
  ctx.each<HTMLElement>(CARD, (li) => {
    const uid = cardId(li);
    if (!uid || !onFriends() || isBanned(li)) return; // people who ask, or whom you follow, are no friends yet
    let el: HTMLElement | null = null, live = true;
    void ctx.again(async () => { // cards that were lost together ask again together: still one request
      const words = live && await origin(ctx, uid);
      if (!words || !live || isBanned(li)) return; // a banned card can be marked while we asked
      el = mask(h("div", { class: "rx-origin" }, words), "friends");
      const tags = li.querySelector(".rx-fc-tags"); // the user's own words come first, whoever was faster
      if (tags) tags.after(el); else putLast(li, el);
      void enter(el, { from: "fade" });
    });
    return () => { live = false; el?.remove(); };
  }, { attrs: ["id"] });
};
