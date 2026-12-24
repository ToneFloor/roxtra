// Votes and makers of the cards near the screen: asked together, then the exact rating goes on the card. Loaded when the first card comes near.
import { h, type Ctx } from "../../../core";
import { number } from "../../../core/format";
import { read, type ReadOptions } from "../../../core/net";
import { footerOf, ratingOf, universeOf } from "./gamecard.shared";
import { likeExact, likePercent, readMakers, readPercent, readVotes } from "./rules";
import { apply, getView, hasCreatorRules, makers, meet, onView, unrated, votes } from "./view.shared";

const GAMES = "https://games.roblox.com/v1/games", LIKE = "rx-dc-like";
/** Gives back: `see` a card that came near, `gone` for one that left, `again` after a setting changed. */
export function rates(ctx: Ctx): { see(card: Element): void; gone(card: Element): void; again(): void } {
  const likes = () => ctx.get("discover.likeRatio"), near = new Map<Element, number>(), changed = new Map<Element, { ours: string; theirs: string }>();
  ctx.style(`.${LIKE}{margin-right:6px}`);
  /** An id is asked once. A lost answer is asked again by itself (ctx.again), then left: a card that is drawn again must not ask without end. */
  const lookup = <T>(max: number, known: Map<number, T>, url: string, parse: ReadOptions<Map<number, T>>["parse"], got: () => void) => {
    const asked = new Set<number>();
    let next: number[] = [], timer: (() => void) | null = null;
    const send = () => {
      timer = null;
      const all = next; next = [];
      for (let i = 0; i < all.length; i += max) {
        const ids = all.slice(i, i + max);
        const done = () => { if (ctx.signal.aborted) return; if (known === votes) for (const id of ids) if (known.has(id)) unrated.delete(id); else unrated.add(id); got(); };
        void ctx.again(async () => { for (const [id, v] of await read(ctx, `${url}${ids.join(",")}`, { parse, maxAge: 600_000 })) known.set(id, v); done(); })
          .then(() => { if (ids.some((id) => !known.has(id))) done(); }); // after the last try: "unrated" hides a card
      }
    };
    return (id: number) => { if (known.has(id) || asked.has(id)) return; asked.add(id); next.push(id); timer ??= ctx.after(200, send); };
  };
  const rate = (card: Element, id: number) => {
    const v = votes.get(id), pct = v && likePercent(v.up, v.down);
    if (!v || pct == null) return;
    const tip = `${likeExact(v.up, v.down)} liked (${number(v.up)} up, ${number(v.down)} down)`, own = ratingOf(card), text = own?.textContent ?? "";
    if (own && !own.classList.contains(LIKE)) {
      own.title = tip;
      const shown = readPercent(text); // Roblox's number can be older than the votes: show what we sort by
      if (shown !== null && shown !== pct) { own.textContent = text.replace(/\d{1,3}\s*%/, `${pct}%`); changed.set(card, { ours: own.textContent, theirs: text }); }
    } else if (!card.querySelector(`.${LIKE}`)) footerOf(card)?.prepend(h("span", { class: LIKE, title: tip }, `${pct}%`));
  };
  const unrate = (card: Element, back: boolean) => {
    card.querySelector(`.${LIKE}`)?.remove();
    const own = ratingOf(card), was = changed.get(card);
    own?.removeAttribute("title"); changed.delete(card);
    if (back && own && was && own.textContent === was.ours) own.textContent = was.theirs; // else Roblox has written there since
  };
  const wantVotes = lookup(100, votes, `${GAMES}/votes?universeIds=`, readVotes, () => { if (likes()) for (const [card, id] of near) rate(card, id); if (getView().sort === "rating" || getView().filter.minRating) apply(); });
  const wantMakers = lookup(50, makers, `${GAMES}?universeIds=`, readMakers, () => { for (const card of near.keys()) meet(card); });
  ctx.undo(onView(() => { if (hasCreatorRules()) for (const id of near.values()) wantMakers(id); })); // a creator was blocked just now. Hiding off: no rules
  const see = (card: Element) => {
    const id = universeOf(card); // read now: the card may show another game than when it came
    if (!id) return;
    near.set(card, id);
    if (hasCreatorRules()) wantMakers(id);
    if (likes()) { if (votes.has(id)) rate(card, id); else wantVotes(id); }
  };
  return {
    see,
    gone(card) { near.delete(card); unrate(card, false); },
    again() { for (const card of [...near.keys()]) if (likes()) see(card); else unrate(card, true); },
  };
}
