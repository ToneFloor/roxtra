// Badge lists: reading, sorting, who has what, and the hidden ones. Pure.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeSort.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// hiddenBadges derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
import { count, dataRows, positiveId, rec, str, time } from "./read";

export const badgeIdFromHref = (href: string): number | null => positiveId(/\/badges\/(\d+)/i.exec(href)?.[1]);

export type BadgeInfo = { id: number; name: string; description: string; created: string; updated: string; /** null: Roblox did not say. */ awarded: number | null; pastDay: number | null; winRate: number | null };
export type BadgeSort = "default" | "updated" | "newest" | "oldest" | "mostWon" | "leastWon" | "wonYesterday" | "rarest" | "easiest" | "name";
export const BADGE_SORTS: readonly { value: BadgeSort; label: string }[] = [
  { value: "default", label: "Default order" }, { value: "updated", label: "Recently updated" },
  { value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" },
  { value: "mostWon", label: "Most won" }, { value: "leastWon", label: "Least won" },
  { value: "wonYesterday", label: "Most won yesterday" }, { value: "rarest", label: "Rarest" },
  { value: "easiest", label: "Easiest" }, { value: "name", label: "Name (A-Z)" },
];
/** The saved sort; anything unknown is the default order. */
export const readSort = (saved: unknown): BadgeSort => BADGE_SORTS.find((s) => s.value === saved)?.value ?? "default";

/** Rows of `badges/v1/universes/{id}/badges`. */
export function normalizeBadges(rows: unknown): BadgeInfo[] {
  const out = new Map<number, BadgeInfo>();
  for (const raw of Array.isArray(rows) ? rows : []) {
    const r = rec(raw), id = positiveId(r?.id), s = rec(r?.statistics);
    if (!r || !id || out.has(id)) continue;
    out.set(id, {
      id, name: str(r.displayName) || str(r.name) || `Badge ${id}`, description: str(r.displayDescription ?? r.description),
      created: str(r.created), updated: str(r.updated),
      awarded: count(s?.awardedCount), pastDay: count(s?.pastDayAwardedCount), winRate: count(s?.winRatePercentage),
    });
  }
  return [...out.values()];
}

const at = (v: string): number => time(v) ?? 0;
/** Smallest first, unknown last either way. */
const up = (a: number | null, b: number | null): number => (a ?? Infinity) === (b ?? Infinity) ? 0 : (a ?? Infinity) - (b ?? Infinity), down = (a: number | null, b: number | null): number => up(a === null ? null : -a, b === null ? null : -b);
const ORDER: Record<Exclude<BadgeSort, "default">, (a: BadgeInfo, b: BadgeInfo) => number> = {
  updated: (a, b) => at(b.updated) - at(a.updated),
  newest: (a, b) => at(b.created) - at(a.created),
  oldest: (a, b) => at(a.created) - at(b.created),
  mostWon: (a, b) => down(a.awarded, b.awarded),
  leastWon: (a, b) => up(a.awarded, b.awarded),
  wonYesterday: (a, b) => down(a.pastDay, b.pastDay),
  rarest: (a, b) => up(a.winRate, b.winRate),
  easiest: (a, b) => down(a.winRate, b.winRate),
  name: (a, b) => a.name.localeCompare(b.name),
};
/** Stable; "default" and unknown names keep Roblox's order. Never mutates. */
export const sortBadges = (list: readonly BadgeInfo[], sort: BadgeSort): BadgeInfo[] => {
  const by = sort === "default" ? undefined : ORDER[sort];
  return by ? [...list].sort(by) : [...list];
};

/** Badge id -> earned date (null: confirmed not earned). Not in the map: not known. */
export type Known = ReadonlyMap<number, string | null>;
/** `badges/v1/users/{uid}/badges/awarded-dates`. null when the answer has another shape, so nothing is marked "not owned". */
export function parseAwardedDates(resp: unknown): Map<number, string> | null {
  const data = dataRows(resp);
  if (!data) return null;
  const out = new Map<number, string>();
  for (const raw of data) {
    const r = rec(raw), id = positiveId(r?.badgeId), date = str(r?.awardedDate);
    if (id && time(date) !== null) out.set(id, date);
  }
  return out;
}
/** "You have 12 of 40 badges". `complete`: these ids are every badge of the game. Until then it only speaks about the ones shown. */
export function badgeProgress(known: Known, ids: readonly number[], complete: boolean): string | null {
  const seen = [...new Set(ids)].filter((id) => known.has(id));
  if (!seen.length) return null;
  const have = seen.filter((id) => known.get(id) !== null).length;
  return complete ? `You have ${have} of ${seen.length} badges` : `You have ${have} of the ${seen.length} badges shown`;
}
/** May the line claim a total? Only when the list is whole and every badge in it is known. */
export const isComplete = (known: Known, ids: readonly number[], whole: boolean): boolean => whole && ids.every((id) => known.has(id));

/** Roblox's word for a win rate in percent. */
export function rarityLabel(pct: number): string {
  const tiers = [[90, "Freebie"], [80, "Cake Walk"], [50, "Easy"], [30, "Moderate"], [20, "Challenging"], [10, "Hard"], [5, "Extreme"], [1, "Insane"]] as const;
  return tiers.find(([min]) => pct >= min)?.[1] ?? "Impossible";
}
/** "0.3% (Insane)" -> "0.3%" with the word as a tooltip; "1569583" -> "1,569,583". null: leave it. */
export function compactBadgeStat(text: string | null | undefined, locale?: string): { text: string; title: string } | null {
  const t = (text ?? "").trim(), rare = /^(\d{1,3}(?:[.,]\d+)?\s?%)\s*\(([^()]{1,40})\)$/.exec(t);
  if (rare) return { text: rare[1]!, title: `${rare[2]} (${rare[1]})` };
  return /^\d{4,15}$/.test(t) ? { text: new Intl.NumberFormat(locale).format(Number(t)), title: t } : null;
}

export const PAGE_SIZE = 15;
export const pageCount = (n: number): number => Math.max(1, Math.ceil(n / PAGE_SIZE));

export type HiddenBadge = { id: number; name: string; enabled: boolean };
/** Your badges given by one of this game's places that the game's own list does not show. */
export function hiddenBadges(mine: readonly unknown[], listed: readonly unknown[], places: ReadonlySet<number>): HiddenBadge[] {
  const shown = new Set(listed.map((b) => rec(b)?.id)), out = new Map<number, HiddenBadge>();
  for (const raw of mine) {
    const b = rec(raw), by = rec(b?.awarder), id = positiveId(b?.id), place = positiveId(by?.id);
    if (!b || !by || !id || !place || out.has(id) || shown.has(id)) continue;
    if ((by.type !== undefined && by.type !== "Place") || !places.has(place)) continue;
    out.set(id, { id, name: str(b.displayName) || str(b.name) || `Badge ${id}`, enabled: b.enabled !== false });
  }
  return [...out.values()];
}
