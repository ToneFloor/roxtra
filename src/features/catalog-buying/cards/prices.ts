// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant ("Paid Access Price").
// Adapted from RoValra (GPL-3.0) content/features/games/quickplay.js (paid-access part) @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Which games cost Robux to enter. Pure.
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v : []).filter((r) => r && typeof r === "object") as Record<string, unknown>[];

/** games.roblox.com/v1/games refuses more ids than this (error 9, seen live 2026-12-15). */
export const GAMES_BATCH = 50;
export function chunk<T>(a: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  if (n >= 1) for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}
/** From the link's `universeId`, or the id attribute of the logged-out card. A place id is not a universe id. */
export function universeIdOfCard(idAttr: string | null | undefined, href: string | null | undefined): number | null {
  const m = /[?&]universeId=(\d{1,15})(?:&|$|#)/.exec(href ?? "");
  return m ? Number(m[1]) : idAttr && /^\d{1,15}$/.test(idAttr) ? Number(idAttr) : null;
}
/** Universe id to price, only for games that cost something. */
export function paidPrices(v: unknown): Map<number, number> {
  const out = new Map<number, number>();
  for (const g of rows((v as { data?: unknown } | null)?.data)) if (isNum(g["id"]) && isNum(g["price"]) && g["price"] > 0) out.set(g["id"], Math.floor(g["price"]));
  return out;
}
/** What the viewer can play already: bought, or free for them. */
export const playableIds = (v: unknown): Set<number> => new Set(rows(v).flatMap((r) => (isNum(r["universeId"]) && r["isPlayable"] === true ? [r["universeId"]] : [])));

export type Known = Map<number, { price: number; at: number }>;
/** The tab's memory: `{ <universe>: [price, savedAt] }`. Old, future-dated and broken entries are dropped. */
export function freshPrices(raw: unknown, now: number, ttl: number): Known {
  const out: Known = new Map();
  for (const [k, v] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    if (Array.isArray(v) && isNum(v[0]) && isNum(v[1]) && /^\d+$/.test(k) && now - v[1] <= ttl && now >= v[1]) out.set(Number(k), { price: v[0], at: v[1] });
  }
  return out;
}
