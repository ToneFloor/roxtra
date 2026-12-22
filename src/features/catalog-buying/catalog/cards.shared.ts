// The Marketplace's cards, for the features that draw on them. They share one list of facts and its requests.
import type { Ctx } from "../../../core";
import { item } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { ownedUrl } from "../buy/offer";
import { cardItem, createFacts, itemKey, readFacts, type Facts, type Need } from "./facts";

export const CARD = ".catalog-item-container", PICTURE = ".item-card-thumb-container";
export const linkOf = (card: Element): HTMLAnchorElement | null => card.querySelector<HTMLAnchorElement>('a[href*="/catalog/"],a[href*="/bundles/"]');
/** The grid cell: Roblox wraps each card in a list item. */
export const cellOf = (card: HTMLElement): HTMLElement => card.closest("li") ?? card;

const runs = new Set<(keys: readonly string[]) => void>();
let life = new AbortController();
const reads = { get signal() { return life.signal; } } as Ctx; // ends when the last feature stops
const facts = createFacts({
  // the shared lookup: other areas on the page get the same answer, up to 120 items in one request
  ask: async (items) => readFacts({ data: (await Promise.all(items.map((i) => item(reads, `${i.itemType}:${i.id}` as `Asset:${number}`)))).filter((r) => r !== null) }),
  owns: (uid, key) => { const [kind, id] = key.split(":"); return read(reads, ownedUrl(uid, kind as "Asset", Number(id)), { private: true, retry: false, parse: (v) => { if (typeof v !== "boolean") throw new Error("not a yes or no"); return v; } }); },
  now: Date.now, after: (ms, run) => { setTimeout(run, ms); },
  store: { get: () => { try { return sessionStorage.getItem("rx.btr.owned"); } catch { return null; } }, set: (v) => { try { sessionStorage.setItem("rx.btr.owned", v); } catch { /* full or blocked */ } } },
}, (keys) => { for (const run of [...runs]) run(keys); });

/** Whose ticks the cards show; null when logged out. */
export async function signedIn(): Promise<number | null> { const id = await viewer(); facts.user(id); return id; }
export const bought = (key: string): void => facts.bought(key);

export type Drawn = { card: HTMLElement; key: string; facts: Facts };
/** `draw` gets every card that is new, reused for another item, redrawn by Roblox, or has new facts: put your marks on it, or take them off.
 *  `need`: what to look up when a card comes near the screen; null: nothing. The result draws all of them again.
 *  `on`: which cards, and the part of a card your marks are in. */
export function onCards(ctx: Ctx, need: () => Need | null, draw: (list: readonly Drawn[]) => void, clear: (card: HTMLElement) => void, on: { cards: string; part: string } = { cards: CARD, part: PICTURE }): () => void {
  const cards = new Map<HTMLElement, string>(), dirty = new Set<HTMLElement>();
  const flush = () => {
    const list = [...dirty].flatMap((card) => { const key = cards.get(card); return key ? [{ card, key, facts: facts.get(key) }] : []; });
    dirty.clear();
    if (list.length && !ctx.signal.aborted) draw(list);
  };
  const soon = (card: HTMLElement) => { if (cards.has(card) && dirty.add(card).size === 1) queueMicrotask(flush); };
  const ask = (card: HTMLElement) => { const n = need(), key = cards.get(card); if (n && key) facts.want(key, n); };
  const seen = new WeakSet<HTMLElement>();
  const again = () => { for (const card of cards.keys()) { soon(card); if (seen.has(card)) ask(card); } };
  const run = (keys: readonly string[]) => { const set = new Set(keys); for (const [card, key] of cards) if (set.has(key)) soon(card); };
  if (!runs.size) life = new AbortController();
  runs.add(run);
  ctx.undo(() => { runs.delete(run); if (!runs.size) life.abort(); });
  ctx.each<HTMLElement>(on.cards, (card) => {
    const ref = cardItem(linkOf(card)?.getAttribute("href"));
    if (!ref) return;
    const key = itemKey(ref);
    cards.set(card, key); card.dataset["rxKey"] = key;
    soon(card);
    let off = () => {};
    if (seen.has(card)) ask(card); else off = ctx.near(card, () => { seen.add(card); ask(card); });
    return () => { off(); cards.delete(card); delete card.dataset["rxKey"]; clear(card); };
  }, { attrs: ["href"] });
  // Roblox can swap just the picture box or the price, with our marks in it
  ctx.each<HTMLElement>(`:is(${on.cards}) ${on.part}`, (box) => { const card = box.closest<HTMLElement>(on.cards); if (card) soon(card); });
  return again;
}
