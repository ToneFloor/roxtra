// Filter and order of the Friends grid. Rules only: the grid applies the result with CSS, Roblox's cards never move in the page.
import { isBest, type CategoryState } from "../data/cats";
import type { Kind } from "../data/presence";
import { id, isObj, list } from "../data/read";

/** One card of Roblox's grid. `idx`: its place in Roblox's own order. */
export type Card = { id: number; name: string; idx: number; banned: boolean };
const FILTERS = ["all", "pinned", "best", "online", "ingame", "trusted", "banned"] as const;
export type FilterKey = (typeof FILTERS)[number] | `cat:${string}`;
export const SORTS = [{ key: "pinned", label: "Pinned first" }, { key: "name", label: "Name" }, { key: "recent", label: "Recently online" }] as const;
export type SortKey = (typeof SORTS)[number]["key"];
/** null: not asked yet. Then those filters pass nobody and have no count. */
export type Data = { pins: readonly number[]; cats: CategoryState; presence: ReadonlyMap<number, Kind> | null; trusted?: ReadonlySet<number> | null };
export type View = { key: FilterKey; sort: SortKey };

export const needsPresence = (key: FilterKey, sort: SortKey): boolean => key === "online" || key === "ingame" || sort === "recent";
/** A saved or clicked filter that still exists, else "all". */
export function validKey(key: unknown, cats: CategoryState): FilterKey {
  const known = typeof key === "string" && ((FILTERS as readonly string[]).includes(key) || cats.defs.some((d) => `cat:${d.id}` === key));
  return known ? key as FilterKey : "all";
}
/** The view this tab had. The page can write it, so every part is checked. */
export function readView(raw: string | null, cats: CategoryState): View {
  let v: unknown = null;
  try { v = JSON.parse(raw ?? "null"); } catch { /* not ours */ }
  const o = isObj(v) ? v : {};
  return { key: validKey(o["key"], cats), sort: SORTS.find((s) => s.key === o["sort"])?.key ?? "pinned" };
}

export const isOnline = (k: Kind | undefined): boolean => k !== undefined && k !== "offline";
/** "Seen 3 h ago". "" when it is not known. */
export function seenText(at: unknown, now: number): string {
  if (typeof at !== "number" || !(at > 0) || at > now + 60_000) return "";
  const m = Math.floor((now - at) / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return m < 3 ? "Seen just now" : m < 60 ? `Seen ${m} min ago` : h < 48 ? `Seen ${h} h ago` : d < 60 ? `Seen ${d} days ago` : `Seen ${new Date(at).toLocaleDateString()}`;
}
export function matches(c: Card, key: FilterKey, d: Data): boolean {
  switch (key) {
    case "all": return true;
    case "pinned": return d.pins.includes(c.id);
    case "best": return isBest(d.cats, c.id);
    case "banned": return c.banned;
    case "online": return isOnline(d.presence?.get(c.id));
    case "ingame": return d.presence?.get(c.id) === "ingame";
    case "trusted": return !!d.trusted?.has(c.id);
    default: return !!d.cats.assign[c.id]?.includes(key.slice(4));
  }
}
export function countAll(cards: readonly Card[], d: Data): Partial<Record<FilterKey, number>> {
  const keys: FilterKey[] = ["all", "pinned", "best", "banned", ...d.cats.defs.map((c) => `cat:${c.id}` as const), ...(d.presence ? ["online", "ingame"] as const : []), ...(d.trusted ? ["trusted"] as const : [])];
  return Object.fromEntries(keys.map((k) => [k, cards.filter((c) => matches(c, k, d)).length]));
}

const RANK: Readonly<Record<Kind, number>> = { ingame: 0, studio: 1, online: 2, offline: 3 };
/** `order`: a CSS order for every card. `hidden`: the cards the filter hides. Ties stay in Roblox's order. */
export function plan(cards: readonly Card[], d: Data, key: FilterKey, sort: SortKey): { order: Map<number, number>; hidden: Set<number> } {
  const rank = (c: Card): number => {
    if (sort === "recent") { const k = d.presence?.get(c.id); return k ? RANK[k] : 4; }
    const i = d.pins.indexOf(c.id);
    return i < 0 ? d.pins.length : i;
  };
  const sorted = [...cards].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) : rank(a) - rank(b)) || a.idx - b.idx);
  return { order: new Map(sorted.map((c, i) => [c.id, i])), hidden: new Set(cards.filter((c) => !matches(c, key, d)).map((c) => c.id)) };
}

/** Ids from the Trusted friends answer: `{ data: [{ id | userId | targetId }] }` or a bare list. Null: not a list, so it says "could not load". */
export function parseTrusted(json: unknown): Set<number> | null {
  const rows = isObj(json) ? json["data"] : json;
  if (!Array.isArray(rows)) return null;
  return new Set(list(rows).map((r) => id(isObj(r) ? r["id"] ?? r["userId"] ?? r["targetId"] : r)).filter((n) => n !== null));
}
