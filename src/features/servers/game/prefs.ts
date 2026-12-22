// How you like the list, kept in the page's own storage as 0.8.0 did: page scripts can change it, so it only ever changes what is shown.
import { parseCount, type Filters, type FriendServer, type SortKey, friendIdSet } from "./model.shared";

export const PREFS_KEY = "rx.servers.prefs";
export type Prefs = { sort: SortKey; hideFull: boolean; hideNearEmpty: boolean; hideLaggy: boolean; min: string; max: string; friendsOnly: boolean };
export const SORTS = [["fewest", "Fewest players"], ["most", "Most players"], ["ping", "Best ping"], ["fps", "Best fps"], ["health", "Best health"]] as const satisfies readonly (readonly [SortKey, string])[];

export function readPrefs(raw: string | null): Prefs {
  let o: Record<string, unknown> = {};
  try { const v: unknown = JSON.parse(raw ?? "{}"); if (v && typeof v === "object") o = v as Record<string, unknown>; } catch { /* start clean */ }
  const count = (v: unknown) => typeof v === "string" && parseCount(v) !== null ? v.trim() : "";
  return { sort: SORTS.find(([k]) => k === o["sort"])?.[0] ?? "fewest", hideFull: o["hideFull"] === true, hideNearEmpty: o["hideNearEmpty"] === true, hideLaggy: o["hideLaggy"] === true, min: count(o["min"]), max: count(o["max"]), friendsOnly: o["friendsOnly"] === true };
}
/** `health` off: the two filters that need it are gone, so they don't count. "Friends only" without a known friend would empty the list for no reason. */
export const filtersOf = (p: Prefs, health: boolean, friends: readonly FriendServer[]): Filters => ({
  hideFull: p.hideFull, hideNearEmpty: health && p.hideNearEmpty, hideLaggy: health && p.hideLaggy, min: parseCount(p.min), max: parseCount(p.max), friendIds: p.friendsOnly && friends.length ? friendIdSet(friends) : null,
});
/** How many choices in the Filters window are on. */
export const filterCount = (f: Filters): number => [f.hideFull, f.hideNearEmpty, f.hideLaggy, f.min !== null, f.max !== null].filter(Boolean).length;
