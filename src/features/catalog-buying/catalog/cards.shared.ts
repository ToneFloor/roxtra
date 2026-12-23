// The Marketplace's cards, for the features that draw on them. They share one watcher, one list of facts and its requests.
import type { Ctx } from "../../../core";
import { item } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { ownedUrl } from "../buy/offer";
import { cardItem, createFacts, itemKey, readFacts, type Facts, type Need } from "./facts";

export const CARD = ".catalog-item-container", PICTURE = ".item-card-thumb-container", PRICE = ".item-card-price";
/** Also the small item cards in other rows and on other pages. */
export const CARDS = `${CARD},.item-card:not(${CARD} .item-card)`;
export const linkOf = (card: Element): HTMLAnchorElement | null => card.querySelector<HTMLAnchorElement>('a[href*="/catalog/"],a[href*="/bundles/"]');
/** The grid cell: Roblox wraps each card in a list item. */
export const cellOf = (card: HTMLElement): HTMLElement => card.closest("li") ?? card;

type User = { readonly ctx: Ctx; soon(card: HTMLElement): void; ask(card: HTMLElement): void; clear(card: HTMLElement): void };
const users = new Set<User>(), cards = new Map<HTMLElement, string>(), seen = new WeakSet<HTMLElement>(); // seen: was near the screen
const soon = (card: HTMLElement): void => { for (const u of users) u.soon(card); };
let life = new AbortController(), eyes: Ctx | undefined; // eyes: the feature that watches for all of them
const reads = { get signal() { return life.signal; } } as Ctx; // ends when the last feature stops
const facts = createFacts({
  // the shared lookup: other areas on the page get the same answer, up to 120 items in one request
  ask: async (items) => readFacts({ data: (await Promise.all(items.map((i) => item(reads, `${i.itemType}:${i.id}` as `Asset:${number}`)))).filter((r) => r !== null) }),
  owns: (uid, key) => { const [kind, id] = key.split(":"); return read(reads, ownedUrl(uid, kind as "Asset", Number(id)), { private: true, retry: false, parse: (v) => { if (typeof v !== "boolean") throw new Error("not a yes or no"); return v; } }); },
  now: Date.now, after: (ms, run) => { setTimeout(run, ms); },
  store: { get: () => { try { return sessionStorage.getItem("rx.btr.owned"); } catch { return null; } }, set: (v) => { try { sessionStorage.setItem("rx.btr.owned", v); } catch { /* full or blocked */ } } },
}, (keys) => { const set = new Set(keys); for (const [card, key] of cards) if (set.has(key)) soon(card); });

/** Whose ticks the cards show; null when logged out. */
export async function signedIn(): Promise<number | null> { const id = await viewer(); facts.user(id); return id; }
export const bought = (key: string): void => facts.bought(key);

/** Looks for cards as long as `ctx` lives, and tells everybody. */
function watch(ctx: Ctx): void {
  eyes = ctx; cards.clear();
  ctx.each<HTMLElement>(CARDS, (card) => {
    const ref = cardItem(linkOf(card)?.getAttribute("href"));
    if (!ref) return;
    cards.set(card, itemKey(ref));
    soon(card);
    const ask = () => { seen.add(card); for (const u of users) u.ask(card); };
    let off = () => {};
    if (seen.has(card)) ask(); else off = ctx.near(card, ask);
    return () => { off(); if (ctx.signal.aborted) return; cards.delete(card); for (const u of users) u.clear(card); }; // stopped: everybody takes off their own marks, see onCards
  }, { attrs: ["href"] });
  // Roblox can swap just the picture box or the price, with our marks in it
  ctx.each<HTMLElement>(`:is(${CARDS}) :is(${PICTURE},${PRICE})`, (box) => { const card = box.closest<HTMLElement>(CARDS); if (card) soon(card); });
}

export type Drawn = { card: HTMLElement; key: string; facts: Facts };
/** `draw` gets every card that is new, reused for another item, redrawn by Roblox, or has new facts: put your marks on it, or take them off.
 *  `need`: what to look up when a card comes near the screen; null: nothing. The result draws all of them again.
 *  `every`: also the cards of CARDS that are not the Marketplace's own. */
export function onCards(ctx: Ctx, need: () => Need | null, draw: (list: readonly Drawn[]) => void, clear: (card: HTMLElement) => void, every = false): () => void {
  const dirty = new Set<HTMLElement>(), mine = (card: HTMLElement) => cards.has(card) && (every || card.matches(CARD)), blind = () => !eyes || eyes.signal.aborted;
  const flush = () => {
    const list = [...dirty].flatMap((card) => { const key = cards.get(card); return key ? [{ card, key, facts: facts.get(key) }] : []; });
    dirty.clear();
    if (list.length && !ctx.signal.aborted) draw(list);
  };
  const me: User = { ctx, clear,
    soon(card) { if (mine(card) && dirty.add(card).size === 1) queueMicrotask(flush); },
    ask(card) { const n = need(); if (n && mine(card)) facts.want(cards.get(card)!, n); } };
  const again = () => { for (const card of cards.keys()) { me.soon(card); if (seen.has(card)) me.ask(card); } };
  if (!users.size) life = new AbortController();
  users.add(me);
  ctx.undo(() => {
    users.delete(me);
    for (const card of cards.keys()) clear(card);
    if (!users.size) { life.abort(); cards.clear(); }
    queueMicrotask(() => { const [next] = users; if (next && blind()) watch(next.ctx); }); // a moment later: when the page is left, all of them stop in one go
  });
  if (blind()) watch(ctx); else again();
  return again;
}
