// The price to get in, on the picture of a game card you still have to pay for. Only shown: nothing is bought or decided with it.
import { h, type Feature, type Start } from "../../../core";
import { passes } from "../../../core/again";
import { number, robux } from "../../../core/format";
import { experience } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { enter, onScreen, pageCss } from "../../../ui";
import { texts } from "../buy/texts";
import { THUMB } from "../tiles/logic";
import { chunk, freshPrices, GAMES_BATCH, paidPrices, playableIds, saysRobux, universeIdOfCard, type Known } from "./prices";

const LINK = "a.game-card-link,a.sdui-game-tile-primary", NAME = ".game-card-name,[data-sdui-text].text-title-medium,.rx-paid", CARD = ".game-card-container,.sdui-game-tile,li", BUY = '[data-testid="play-purchase-button"]' /* Roblox's own price: an icon and a bare number */;
const TTL = 600_000, GATHER = 200 /* one screen of cards is one request, and nobody sees the wait */, LATER = 30_000, TRIES = 3 /* a minute and a half: after that Roblox is really down */;
// :where: a box that Roblox places itself keeps its own position. Bottom left: our buttons over a picture come on hover only, and lie above it.
// BUY here too: Roblox often draws it after our tag, and on some cards only under the pointer
const CSS = `:where([data-rx-paid]){position:relative}.game-card-container:has(${BUY}) .rx-paid{display:none}
.rx-paid{position:absolute;left:8px;bottom:8px;z-index:2;padding:0 8px;border-radius:var(--rx-pill);background:var(--rx-surface-0);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-1);font:600 12px/20px var(--rx-font);font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none}`;

/** Roblox says a price on the card itself. The game's name does not count: "Robux Tycoon". */
function saysPrice(link: Element): boolean {
  const card = link.closest(CARD) ?? link, names = new Set(card.querySelectorAll(NAME));
  return !!card.querySelector(BUY) || saysRobux(texts(card, (part) => names.has(part)));
}
const place = (uid: number) => `rx.paid.v2@${uid}`;
function saved(uid: number | null): Known {
  try { return freshPrices(uid && JSON.parse(sessionStorage.getItem(place(uid)) ?? "null"), Date.now(), TTL); } catch { return new Map(); }
}
/** Another shape is no answer: it must not be remembered as "not yours". */
const PLAYABLE = (v: unknown): Set<number> => { if (!Array.isArray(v)) throw new Error("not a list of games"); return playableIds(v); };

export const feature: Feature = { on: "games.paidPrice", pages: ["home", "charts"], when: { near: LINK } };
export const start: Start = (ctx) => {
  pageCss(CSS);
  let me = viewer(), known = saved(me), waiting = false;
  const cards = new Map<HTMLElement, number>() /* those near the screen */, queue = new Set<number>(), asking = new Set<number>(), tries = new Map<number, number>(), maybe = new Map<number, number>() /* prices of games that may be yours: shown, never saved */;

  const tag = (link: HTMLElement, price: number) => {
    const box = link.querySelector<HTMLElement>(THUMB), title = `This game costs ${number(price)} Robux, paid once`, had = link.querySelector<HTMLElement>(".rx-paid");
    if (had) { if (had.title !== title) { had.title = title; had.textContent = robux(price); } return; }
    if (!box || saysPrice(link)) return; // no picture we know: no tag, it would lie over the text
    const el = h("span", { class: "rx-paid", title }, robux(price));
    box.setAttribute("data-rx-paid", ""); box.append(el);
    void enter(el, { from: "fade" });
  };
  const untag = (link: HTMLElement) => { const t = link.querySelector(".rx-paid"); t?.parentElement?.removeAttribute("data-rx-paid"); t?.remove(); };
  const look = (link: HTMLElement, id: number) => {
    const k = known.get(id), age = Date.now() - (k?.at ?? 0);
    if (k && age <= TTL) { if (k.price) tag(link, k.price); else untag(link); if (!k.price || age < 60_000) return; } // a price is asked about again after a minute: bought by now?
    const price = maybe.get(id);
    if (price) tag(link, price);
    if (queue.has(id) || asking.has(id) || (tries.get(id) ?? 0) >= TRIES || saysPrice(link)) return;
    queue.add(id);
    if (!waiting) { waiting = true; ctx.after(GATHER, flush); }
  };
  const lookAll = (ids: ReadonlySet<number>) => { for (const [link, id] of cards) if (ids.has(id)) look(link, id); };
  function flush() {
    waiting = false;
    const uid = viewer();
    if (uid !== me) { me = uid; known = saved(uid); maybe.clear(); }
    for (const ids of chunk([...queue], GAMES_BATCH)) void ask(ids, uid);
    queue.clear();
  }
  async function ask(ids: number[], uid: number | null) {
    const unsure = new Set<number>();
    for (const id of ids) asking.add(id);
    const lost = (e: unknown, which: Iterable<number>) => { for (const id of which) { unsure.add(id); tries.set(id, passes(e) ? (tries.get(id) ?? 0) + 1 : Infinity); } }; // a clear no is not asked again
    try {
      const rows = await Promise.all(ids.map((id) => experience(ctx, id))), prices = paidPrices(rows), paid = ids.filter((id) => prices.has(id));
      lost({}, ids.filter((_, i) => !rows[i])); // Roblox left it out: that is not "free"
      let playable = new Set<number>();
      if (paid.length) try { playable = await read(ctx, `https://games.roblox.com/v1/games/multiget-playability-status?universeIds=${paid.join(",")}`, { parse: PLAYABLE, private: true, retry: false, maxAge: 0 }); }
      catch (e) { if (uid) { lost(e, paid); for (const id of paid) maybe.set(id, prices.get(id)!); } } // signed out nothing is yours
      if (viewer() === uid && me === uid && !ctx.signal.aborted) {
        for (const id of ids) if (!unsure.has(id)) known.set(id, { price: playable.has(id) ? 0 : prices.get(id) ?? 0, at: Date.now() });
        if (uid) try { sessionStorage.setItem(place(uid), JSON.stringify(Object.fromEntries([...known].filter(([, k]) => Date.now() - k.at <= TTL).map(([id, k]) => [id, [k.price, k.at]])))); } catch { /* full or blocked: only a convenience */ }
      }
    } catch (e) { lost(e, ids); }
    const rest = () => { for (const id of unsure) asking.delete(id); }; // until then a card that comes near does not ask either
    for (const id of ids) if (!unsure.has(id)) { asking.delete(id); maybe.delete(id); }
    if (ctx.signal.aborted || viewer() !== uid) { rest(); return; }
    lookAll(new Set(ids));
    if (unsure.size) ctx.after(LATER, () => { rest(); lookAll(unsure); });
  }

  // a tag on the screen: bought by now? It stays until the answer. No tag: only where the answer got lost, because a free game is in `known`
  ctx.back(60_000, () => { for (const [link, id] of cards) if (link.querySelector(".rx-paid") ? onScreen(link.getBoundingClientRect()) : !known.has(id) && tries.get(id) !== Infinity) { tries.delete(id); look(link, id); } });
  ctx.each<HTMLElement>(LINK, (link) => {
    const id = universeIdOfCard(link.id, link.getAttribute("href"));
    if (!id) return;
    const off = ctx.near(link, () => { cards.set(link, id); look(link, id); });
    return () => { off(); cards.delete(link); untag(link); };
  }, { attrs: ["href", "id"] }); // Roblox puts another game into the same card
};
