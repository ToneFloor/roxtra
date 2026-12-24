// Recently viewed items: `roxtra.recentItems` in chrome.storage.local, { "<user id>": Recent[] }. Same shape as 0.8.0. Nothing is read or written while
// signed out, and one account never touches another's list (old versions also left an "anon" list: it stays as it is).
// Every change goes through the core's update(), so two tabs never erase each other's items.
import { readKeys, update } from "../../core/store";
import type { ItemRef, ItemType } from "./parse.shared";

export const RECENT_KEY = "roxtra.recentItems";
export const RECENT_MAX = 30;
/** `price`: a number = when you last looked, null = it was off sale, missing = never looked up. `at`: when you opened it. */
export type Recent = { id: number; type: ItemType; name: string; price?: number | null; at: number };

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function sanitizeRecent(raw: unknown): Recent[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e): e is Recent => !!e && num(e.id) && (e.type === "Asset" || e.type === "Bundle") && typeof e.name === "string" && num(e.at))
    .map((e) => ({ id: e.id, type: e.type, name: e.name.slice(0, 120), price: num(e.price) ? e.price : e.price === null ? null : undefined, at: e.at }))
    .slice(0, RECENT_MAX);
}
const same = (a: ItemRef, b: ItemRef) => a.id === b.id && a.type === b.type;
/** Newest first, one entry per item. */
export const pushRecent = (list: readonly Recent[], e: Recent, max = RECENT_MAX): Recent[] => [e, ...list.filter((x) => !same(x, e))].slice(0, max);
export const removeRecent = (list: readonly Recent[], id: number, type: ItemType): Recent[] => list.filter((x) => !same(x, { id, type }));

export type PriceChange = { kind: "same" | "cheaper" | "pricier" | "offSale" | "backOnSale"; diff: number };
/** `saved`: when you last looked. `now`: today. null = off sale. */
export function priceChange(saved: number | null, now: number | null): PriceChange {
  if (saved === null || now === null) return { kind: saved === now ? "same" : saved === null ? "backOnSale" : "offSale", diff: 0 };
  return { kind: now === saved ? "same" : now < saved ? "cheaper" : "pricier", diff: Math.abs(now - saved) };
}

export type RecentChange =
  | { do: "view"; item: ItemRef; name: string; at: number }
  | { do: "price"; item: ItemRef; price: number | null }
  | { do: "remove"; item: ItemRef }
  /** Undo of "remove": at its old place, unless it was opened again meanwhile. */
  | { do: "back"; entry: Recent }
  /** Clears what the list held when you pressed it: an item opened later in another tab stays. */
  | { do: "clear"; until: number };
/** For "Clear": now, or later when the clock was ahead while an item was saved. */
export const clearUntil = (shown: readonly Recent[], now: number): number => Math.max(now, ...shown.map((e) => e.at));
export function applyChange(list: readonly Recent[], c: RecentChange): Recent[] {
  switch (c.do) {
    case "view": return pushRecent(list, { id: c.item.id, type: c.item.type, name: c.name.slice(0, 120), price: list.find((e) => same(e, c.item))?.price, at: c.at });
    case "price": return list.map((e) => (same(e, c.item) ? { ...e, price: c.price } : e));
    case "remove": return removeRecent(list, c.item.id, c.item.type);
    case "back": return list.some((e) => same(e, c.entry)) ? [...list] : [...list.filter((e) => e.at > c.entry.at), c.entry, ...list.filter((e) => e.at <= c.entry.at)].slice(0, RECENT_MAX);
    case "clear": return list.filter((e) => e.at > c.until);
  }
}

type Store = Record<string, unknown>;
/** What is stored, or a throw: writing over something we can't read would erase it. */
function checked(all: unknown, user: number): { all: Store; mine: Recent[] } {
  if (all === undefined) return { all: {}, mine: [] };
  const mine = all && typeof all === "object" && !Array.isArray(all) ? (all as Store)[String(user)] : null;
  if (mine !== undefined && !Array.isArray(mine)) throw new Error("the saved history can't be read");
  return { all: all as Store, mine: sanitizeRecent(mine) };
}
export const readRecent = async (user: number): Promise<Recent[]> => checked((await readKeys([RECENT_KEY]))[RECENT_KEY], user).mine;

/** Resolves to the new list. Rejects, and changes nothing, when what is stored can't be read or written. */
export async function changeRecent(user: number, change: RecentChange): Promise<Recent[]> {
  let next: Recent[] = [];
  await update([RECENT_KEY], (have) => {
    const { all, mine } = checked(have[RECENT_KEY], user);
    next = applyChange(mine, change);
    return JSON.stringify(next) === JSON.stringify(mine) ? null : { [RECENT_KEY]: { ...all, [String(user)]: next } };
  });
  return next;
}
