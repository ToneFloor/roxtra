// Where you became friends, as one quiet line on the cards of your own friends list.
import { h, type Feature, type Start } from "../../core";
import { batch } from "../../core/net";
import { enter, mask, pageCss, tip } from "../../ui";
import { CARD, cardId, isBanned, onFriends, owner, putLast } from "../home-friends/public";
import { manyInsights } from "./insights.shared";

export const feature: Feature = { on: "profile.friendedFrom", pages: ["friends"], when: { near: CARD } };

/** "" when Roblox names no source, so nobody is asked about twice. Somebody it said nothing about is left out. */
const source = batch<number, string>({ max: 100, maxAge: 600_000, load: async (life, ids) => {
  const first = await manyInsights(life, ids, "tc_info_boost"), rest = ids.filter((n) => !first.get(n)?.origin);
  const second = rest.length ? await manyInsights(life, rest, "profile_info_boost") : first;
  return new Map(ids.flatMap((n): [number, string][] => {
    const a = first.get(n), b = second.get(n), said = a?.origin ?? b?.origin ?? (a && b ? "" : null);
    return said === null ? [] : [[n, said]];
  }));
} });

const CSS = `
.rx-origin{height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.avatar-card-label a[data-rx-one]{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;

export const start: Start = async (ctx) => {
  if (!await owner(ctx)) return;
  pageCss(CSS);
  const cards = new Map<Element, () => void>();
  ctx.each<HTMLElement>(CARD, (li) => {
    const uid = cardId(li);
    let line: HTMLElement | null = null, turn = 0;
    const clear = () => { turn++; line?.remove(); line = null; };
    const look = () => {
      if (!onFriends()) return clear(); // on the other tabs the same cards are people who are no friends yet
      if (line || !uid || isBanned(li)) return;
      const mine = ++turn, el = line = mask(h("div", { class: "rx-origin" }), "friends"); // empty until the answer: the cards below stay where they are
      const words = li.querySelector(".rx-fc-tags"); // the user's own come first
      if (words) words.after(el); else putLast(li, el);
      void ctx.again(async () => {
        const said = mine === turn && await source(ctx, uid);
        if (mine !== turn) return;
        if (isBanned(li)) return clear();
        if (!said) return;
        el.textContent = said; tip(el, "friends", said);
        void enter(el, { from: "fade" });
      });
    };
    look(); cards.set(li, look);
    return () => { cards.delete(li); clear(); };
  }, { attrs: ["id", "data-rx-rv"] }); // Roblox reuses a card for somebody else; the other one marks a banned player
  ctx.url(() => { for (const look of cards.values()) look(); });
  // Roblox's status can take two lines and would hang over ours
  ctx.each<HTMLElement>(`${CARD} .avatar-card-label a`, (a) => {
    a.setAttribute("data-rx-one", "");
    const full = () => { tip(a, "friends", a.textContent?.trim() ?? ""); }; // pointerover comes before the pointerenter that `tip` waits for
    a.addEventListener("pointerover", full);
    return () => { a.removeEventListener("pointerover", full); a.onpointerenter = null; a.removeAttribute("title"); a.removeAttribute("data-rx-one"); };
  });
};
