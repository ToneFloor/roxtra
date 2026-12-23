// Badge lists: reading, sorting, who has what, and the hidden ones. Pure.
// hiddenBadges derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
import { byName, many, number } from "../../../core/format";
import { count, dataRows, positiveId, rec, str, time } from "./read";

export type BadgeInfo = { id: number; name: string; description: string; created: string; updated: string; awarded: number | null; pastDay: number | null; winRate: number | null };
export const badgeIdFromHref = (href: string): number | null => positiveId(/\/badges\/(\d+)/.exec(href)?.[1]);

/** The values are saved on people's devices: never rename one. */
export const BADGE_SORTS = [
  { value: "default", label: "Roblox order" },
  { value: "name", label: "Name: A to Z" },
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "updated", label: "Last updated" },
  { value: "rarest", label: "Rarest" },
  { value: "easiest", label: "Easiest" },
  { value: "mostWon", label: "Most won" },
  { value: "wonYesterday", label: "Most won yesterday" },
  { value: "leastWon", label: "Least won" },
] as const;
export type BadgeSort = (typeof BADGE_SORTS)[number]["value"];
export const readSort = (saved: unknown): BadgeSort => BADGE_SORTS.find((s) => s.value === saved)?.value ?? "default";

/** `badges/v1/universes/{id}/badges`. winRate is Roblox's own fraction: 0.13 is 13%. */
export function normalizeBadges(rows: unknown): BadgeInfo[] {
  const out = new Map<number, BadgeInfo>();
  for (const raw of Array.isArray(rows) ? rows : []) {
    const b = rec(raw), id = positiveId(b?.id), won = rec(b?.statistics);
    if (!b || !id || out.has(id)) continue;
    out.set(id, {
      id, name: str(b.displayName) || str(b.name) || `Badge ${id}`, description: str(b.displayDescription) || str(b.description), created: str(b.created), updated: str(b.updated),
      awarded: count(won?.awardedCount), pastDay: count(won?.pastDayAwardedCount), winRate: count(won?.winRatePercentage),
    });
  }
  return [...out.values()];
}

type By = (a: BadgeInfo, b: BadgeInfo) => number;
const latest = (key: "created" | "updated"): By => (a, b) => (time(b[key]) ?? 0) - (time(a[key]) ?? 0);
/** dir 1: lowest first, -1: highest first. Unknown is last both ways. */
const amount = (key: "awarded" | "pastDay" | "winRate", dir: 1 | -1): By => (a, b) => {
  const x = a[key], y = b[key];
  return x === null || y === null ? Number(x === null) - Number(y === null) : dir * (x - y);
};
/** Roblox rounds the rate, so big games have many alike. It is made of yesterday's wins: those decide then, and after them all wins. */
const rate = (dir: 1 | -1): By => (a, b) => amount("winRate", dir)(a, b) || amount("pastDay", dir)(a, b) || amount("awarded", dir)(a, b);
const ORDER: Record<BadgeSort, By> = {
  default: () => 0, updated: latest("updated"), newest: latest("created"), oldest: (a, b) => latest("created")(b, a),
  mostWon: amount("awarded", -1), leastWon: amount("awarded", 1), wonYesterday: amount("pastDay", -1),
  rarest: rate(1), easiest: rate(-1), name: (a, b) => byName(a.name, b.name),
};
export const sortBadges = (list: readonly BadgeInfo[], sort: BadgeSort): BadgeInfo[] => [...list].sort(ORDER[readSort(sort)]);

/** Badge id to the date you got it, null when you don't have it. A badge we know nothing about is not in here. */
export type Known = ReadonlyMap<number, string | null>;
/** Only badges you have are in the answer. null: unreadable, which says nothing about any badge. */
export function parseAwardedDates(resp: unknown): Map<number, string> | null {
  const data = dataRows(resp), out = new Map<number, string>();
  if (!data) return null;
  for (const raw of data) {
    const r = rec(raw), id = positiveId(r?.badgeId), date = str(r?.awardedDate);
    if (id && time(date) !== null) out.set(id, date);
  }
  return out;
}
export function badgeProgress(known: Known, ids: readonly number[], complete: boolean): string | null {
  const seen = [...new Set(ids)].filter((id) => known.has(id)), have = seen.filter((id) => known.get(id) !== null).length;
  if (!seen.length) return null;
  const all = many(seen.length, "badge");
  return complete ? `You have ${have} of ${all}` : `You have ${have} of the ${all} shown`;
}
/** Only then may we claim a total. */
export const isComplete = (known: Known, ids: readonly number[], whole: boolean): boolean => whole && ids.every((id) => known.has(id));

/** Roblox's words, each from this percentage up. */
const RARITY: readonly (readonly [number, string])[] = [[90, "Freebie"], [80, "Cake Walk"], [50, "Easy"], [30, "Moderate"], [20, "Challenging"], [10, "Hard"], [5, "Extreme"], [1, "Insane"]];
export const rarityLabel = (pct: number): string => RARITY.find(([from]) => pct >= from)?.[1] ?? "Impossible";
/** 0.13 -> "13.0% (Hard)", as Roblox writes it. `winRate` is the fraction Roblox sends. */
export const rarityText = (winRate: number): string => `${(winRate * 100).toFixed(1)}% (${rarityLabel(winRate * 100)})`;
/** "0.3% (Insane)" -> "0.3%" with the word as a tooltip; "1569583" -> "1,569,583". null: leave it. */
export function compactBadgeStat(text: string | null | undefined): { text: string; title: string } | null {
  const t = (text ?? "").trim(), rare = /^(\d{1,3}(?:[.,]\d+)?\s?%)\s*\(([^()]{1,40})\)$/.exec(t);
  if (rare) return { text: rare[1]!, title: `${rare[2]} (${rare[1]})` };
  return /^\d{4,15}$/.test(t) ? { text: number(Number(t)), title: t } : null;
}

/** What the title of games.badgePaging promises. */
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
