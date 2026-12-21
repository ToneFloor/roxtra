// What happens to the cards themselves: hidden ones go before they are painted, and cards near the screen get their exact rating.
import { h, type Feature, type Start } from "../../../core";
import { read, type ReadOptions } from "../net";
import { hiddenList, onHiddenList } from "../lists/store.shared";
import { footerOf, ratingOf, UNIT, universeOf } from "./cards.shared";
import { likeExact, likePercent, readMakers, readPercent, readVotes } from "./rules";
import { apply, clear, getView, hasCreatorRules, HIDDEN, makers, meet, OFF, setHidden, votes } from "./view.shared";

export const feature: Feature = { on: { any: ["discover.playlists", "discover.chartTools", "discover.hide", "discover.likeRatio"] }, pages: ["charts"], when: { appears: UNIT } };

const GAMES = "https://games.roblox.com/v1/games", LIKE = "rx-dc-like";
export const start: Start = async (ctx) => {
  const hides = ctx.get("discover.hide"), likes = ctx.get("discover.likeRatio");
  ctx.style(`[${HIDDEN}],[${OFF}]{display:none!important}.${LIKE}{margin-right:6px}`);
  ctx.undo(clear);

  /** Ids of cards that come near the screen, asked together. An id is asked once; a failed one again when its card comes back. */
  const lookup = <T>(max: number, known: Map<number, T>, url: string, parse: ReadOptions<Map<number, T>>["parse"], got: () => void) => {
    const asked = new Set<number>();
    let next: number[] = [], timer: (() => void) | null = null;
    const send = async () => {
      timer = null;
      const all = next; next = [];
      for (let i = 0; i < all.length; i += max) {
        const ids = all.slice(i, i + max);
        try { for (const [id, v] of await read(ctx, `${url}${ids.join(",")}`, { parse, ttl: 600_000 })) known.set(id, v); } catch { for (const id of ids) asked.delete(id); }
        if (ctx.signal.aborted) return;
      }
      got();
    };
    return (id: number) => { if (known.has(id) || asked.has(id)) return; asked.add(id); next.push(id); timer ??= ctx.after(200, () => void send()); };
  };
  const near = new Map<Element, number>();
  const rate = (card: Element, id: number) => {
    const v = votes.get(id), pct = v && likePercent(v.up, v.down);
    if (!v || pct == null) return;
    const tip = `${likeExact(v.up, v.down)} liked (${v.up.toLocaleString("en-US")} up, ${v.down.toLocaleString("en-US")} down)`, own = ratingOf(card), text = own?.textContent ?? "";
    if (own && !own.classList.contains(LIKE)) {
      own.title = tip;
      const shown = readPercent(text); // Roblox's number can be older than the votes: show what we sort by
      if (shown !== null && shown !== pct) own.textContent = text.replace(/\d{1,3}\s*%/, `${pct}%`);
    } else if (!card.querySelector(`.${LIKE}`)) footerOf(card)?.prepend(h("span", { class: LIKE, title: tip }, `${pct}%`));
  };
  const wantVotes = lookup(100, votes, `${GAMES}/votes?universeIds=`, readVotes, () => { for (const [card, id] of near) rate(card, id); if (getView().sort === "rating") apply(); });
  const wantMakers = lookup(50, makers, `${GAMES}?universeIds=`, readMakers, () => { for (const card of near.keys()) meet(card); });

  if (hides) {
    try { setHidden(await hiddenList()); } catch { /* not readable: nothing is hidden, and the Hidden list says why */ }
    if (ctx.signal.aborted) return;
    ctx.undo(onHiddenList((s) => { setHidden(s, true); if (hasCreatorRules()) for (const id of near.values()) wantMakers(id); }));
  }
  ctx.each(UNIT, (card) => {
    meet(card);
    ctx.near(card, () => {
      const id = universeOf(card); // read now: the card may show another game than when it came
      if (!id) return;
      near.set(card, id);
      if (hides && hasCreatorRules()) wantMakers(id);
      if (likes) { if (votes.has(id)) rate(card, id); else wantVotes(id); }
    });
    return () => { near.delete(card); card.querySelector(`.${LIKE}`)?.remove(); ratingOf(card)?.removeAttribute("title"); };
  }, { attrs: ["href", "id"] });
};
