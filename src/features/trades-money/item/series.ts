// The numbers behind the value card of a Limited: one row per day for the chart, value against RAP, resellers. No DOM, no requests.
import { robux, short } from "../money/format";
import type { Point } from "../money/market";

const DAY = 86_400_000;
/** price: null when nothing was sold that day. rap: our estimate after that day's sales. */
export type Day = { day: string; price: number | null; volume: number; rap: number };
/** RAP moves a tenth of the way to each sale. Widely documented; Roblox publishes no formula. */
export const RAP_STEP = 0.1;

/** The UTC day of a date. Roblox writes them as 2026-01-31T00:00:00Z: reading that as a time and writing it back, for every point, is slow. */
const dayOf = (date: string): string | null => {
  if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(date)) return date.slice(0, 10);
  const at = Date.parse(date);
  return Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : null;
};
/** Oldest first. A doubled day keeps its last price and adds up its sales. */
export function mergeSeries(prices: readonly Point[], volumes: readonly Point[]): Day[] {
  const by = new Map<string, { price: number | null; volume: number }>();
  const put = (list: readonly Point[], set: (d: { price: number | null; volume: number }, v: number) => void) => {
    for (const p of list) {
      const key = dayOf(p?.date);
      if (!key || !Number.isFinite(p.value) || p.value < 0) continue;
      const d = by.get(key) ?? { price: null, volume: 0 };
      set(d, p.value);
      by.set(key, d);
    }
  };
  put(prices, (d, v) => { d.price = v || null; });
  put(volumes, (d, v) => { d.volume += Math.round(v); });
  let rap = 0;
  const out = [...by].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, d]): Day => {
    if (d.price) rap = rap ? d.price + (rap - d.price) * (1 - RAP_STEP) ** Math.max(1, d.volume) : d.price;
    return { day, ...d, rap: Math.round(rap) };
  });
  const first = out.find((d) => d.rap)?.rap ?? 0;
  for (const d of out) { if (d.rap) break; d.rap = first; }
  return out;
}

/** Counted back from the last day we have. 0: everything. */
export function lastDays(rows: readonly Day[], days: number): Day[] {
  const end = rows.at(-1);
  if (!end || !(days > 0) || !Number.isFinite(days)) return [...rows];
  const from = new Date(Date.parse(end.day) - (days - 1) * DAY).toISOString().slice(0, 10);
  return rows.filter((r) => r.day >= from);
}
export const spanDays = (rows: readonly Day[]): number => (rows.length ? 1 + Math.round((Date.parse(rows.at(-1)!.day) - Date.parse(rows[0]!.day)) / DAY) : 0);
/** "All" only when there is clearly more than 180 days. */
export const ranges = (rows: readonly Day[]): { days: number; label: string }[] =>
  [30, 90, 180, ...(spanDays(rows) > 185 ? [0] : [])].map((days) => ({ days, label: days ? `${days}D` : "All" }));

/** The height of the chart. One sale far outside the rest is left out, so that it can't flatten the line; `extra` always fits. */
export function yRange(rows: readonly Day[], extra: readonly (number | null | undefined)[] = []): { lo: number; hi: number } {
  let v = rows.flatMap((r) => [r.price ?? 0, r.rap]).filter((n) => n > 0).sort((a, b) => a - b);
  if (v.length >= 8) {
    const at = (f: number) => v[Math.round(f * (v.length - 1))]!, q1 = at(0.25), q3 = at(0.75), out = 3 * Math.max(q3 - q1, (q1 + q3) * 0.05);
    v = v.filter((n) => n >= q1 - out && n <= q3 + out);
  }
  v.push(...extra.filter((n): n is number => !!n && n > 0 && Number.isFinite(n)));
  if (!v.length) return { lo: 0, hi: 1 };
  let lo = Math.min(...v), hi = Math.max(...v);
  if (hi === lo) { lo *= 0.9; hi *= 1.1; }
  const pad = (hi - lo) * 0.06;
  return { lo: Math.max(0, lo - pad), hi: hi + pad };
}

export type Diff = { abs: number; pct: number };
/** a against b; null when one of them is missing. */
export const diff = (a: number | null | undefined, b: number | null | undefined): Diff | null => (a && b && a > 0 && b > 0 ? { abs: a - b, pct: ((a - b) / b) * 100 } : null);
/** The lowest price is compared with the value, or with RAP when Rolimons doesn't value the item. */
export type ValueFacts = { valueVsRap: Diff | null; bestVsWorth: Diff | null; worthBasis: "value" | "rap" | null };
export function valueFacts(value: number | null, rap: number, best: number | null): ValueFacts {
  const valued = !!value && value > 0;
  return { valueVsRap: diff(value, rap), bestVsWorth: diff(best, valued ? value : rap), worthBasis: valued ? "value" : rap > 0 ? "rap" : null };
}

/** more: there is another page. */
export type Resellers = { count: number; more: boolean; best: number | null };
export function resellerSummary(json: unknown): Resellers | null {
  const j = json as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(j?.data)) return null;
  const prices = j.data.map((r) => (r as { price?: unknown } | null)?.price).filter((p): p is number => typeof p === "number" && Number.isFinite(p) && p > 0);
  return { count: prices.length, more: !!j.nextPageCursor && typeof j.nextPageCursor === "string", best: prices.length ? Math.min(...prices) : null };
}
export const resellerText = (r: Resellers): string => (r.count ? `${r.count.toLocaleString("en-US")}${r.more ? "+" : ""} reseller${r.count === 1 && !r.more ? "" : "s"}` : "No resellers");
export const isCollectibleId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

/** "+R$ 1.2K" */
export const signedShort = (n: number): string => `${n > 0 ? "+" : n < 0 ? "-" : ""}R$ ${short(Math.abs(n))}`;
/** Demand 0 to 4 as filled parts of 5; not set is none. */
export const demandBars = (n: number | null): number => (n === null ? 0 : Math.max(0, Math.min(4, n)) + 1);
export { robux };
