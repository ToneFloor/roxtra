// Pure maths for the Limited value card on item pages (src/content/itemValue.ts): chart series, ranges, value vs RAP, reseller
// summary, K/M figures. No DOM, no network. Verified by test/unit/itemvalue.test.mjs.
import type { Point } from "./market";

const dayMs = 86_400_000;
const dayOf = (iso: string) => iso.slice(0, 10);

/** One chart day: average sale price (null = no sale that day), units sold, estimated RAP after that day's sales. */
export type Day = { day: string; price: number | null; volume: number; rap: number };

/** Roblox moves RAP 10% of the way to each sale price (the widely documented rule; Roblox publishes no formula). */
export const RAP_STEP = 0.1;

/**
 * Merge Roblox's resale price and volume points into one row per day, oldest first, with a RAP estimate: every sale that day
 * moves the estimate RAP_STEP of the way to that day's average price (n sales = n steps). Days with a volume but no price keep
 * the estimate. The estimate starts at the first price. Duplicate days: the last price wins, volumes add up.
 */
export function mergeSeries(prices: Point[], volumes: Point[]): Day[] {
  const by = new Map<string, { price: number | null; volume: number }>();
  const ok = (p: Point) => !!p && Number.isFinite(Date.parse(p.date)) && Number.isFinite(p.value) && p.value >= 0;
  for (const p of prices) if (ok(p)) { const d = dayOf(new Date(p.date).toISOString()); by.set(d, { price: p.value, volume: by.get(d)?.volume ?? 0 }); }
  for (const v of volumes) if (ok(v)) { const d = dayOf(new Date(v.date).toISOString()); const e = by.get(d) ?? { price: null, volume: 0 }; e.volume += Math.round(v.value); by.set(d, e); }
  const days = [...by.keys()].sort();
  let rap = NaN;
  const out: Day[] = [];
  for (const day of days) {
    const e = by.get(day)!;
    if (e.price !== null && e.price > 0) {
      if (!Number.isFinite(rap)) rap = e.price;
      else rap = e.price + (rap - e.price) * Math.pow(1 - RAP_STEP, Math.max(1, e.volume));
    }
    out.push({ day, price: e.price && e.price > 0 ? e.price : null, volume: e.volume, rap: Number.isFinite(rap) ? Math.round(rap) : 0 });
  }
  // leading volume-only days before the first price have no estimate yet: give them the first one
  const first = out.find((d) => d.rap > 0)?.rap ?? 0;
  for (const d of out) { if (d.rap > 0) break; d.rap = first; }
  return out;
}

/** The last `days` calendar days of the series, counted back from its last day (0 / Infinity = everything). */
export function lastDays(rows: Day[], days: number): Day[] {
  if (!rows.length || !(days > 0) || !Number.isFinite(days)) return rows.slice();
  const end = Date.parse(rows[rows.length - 1].day);
  const from = new Date(end - (days - 1) * dayMs).toISOString().slice(0, 10);
  return rows.filter((r) => r.day >= from);
}

/** Calendar days the series spans (first to last day, inclusive). */
export const spanDays = (rows: Day[]): number => rows.length ? 1 + Math.round((Date.parse(rows[rows.length - 1].day) - Date.parse(rows[0].day)) / dayMs) : 0;

/** Range buttons worth showing: 30 / 90 / 180 days, plus "All" when the data covers more than 180 days. */
export function ranges(rows: Day[]): { days: number; label: string }[] {
  const out = [{ days: 30, label: "30D" }, { days: 90, label: "90D" }, { days: 180, label: "180D" }];
  return spanDays(rows) > 185 ? [...out, { days: 0, label: "All" }] : out;
}

/** Y range for a chart: prices and RAP inside robust fences (quartiles +- 3 IQR, so one "R$ 1" sale or a fat-finger spike does not
 *  flatten the chart; the tooltip still has the exact numbers), plus the extra lines (value), padded 6%, never negative or zero-height. */
export function yRange(rows: Day[], extra: (number | null | undefined)[] = []): { lo: number; hi: number } {
  let vals = rows.flatMap((r) => [r.price ?? NaN, r.rap || NaN]).filter(Number.isFinite).sort((a, b) => a - b);
  if (vals.length >= 8) {
    const q = (f: number) => vals[Math.round(f * (vals.length - 1))];
    const q1 = q(0.25), q3 = q(0.75), iqr = Math.max(q3 - q1, (q1 + q3) * 0.05);
    vals = vals.filter((v) => v >= q1 - 3 * iqr && v <= q3 + 3 * iqr);
  }
  vals.push(...extra.filter((v): v is number => !!v && v > 0 && Number.isFinite(v)));
  if (!vals.length) return { lo: 0, hi: 1 };
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { lo = lo * 0.9; hi = hi * 1.1 || 1; }
  const pad = (hi - lo) * 0.06;
  return { lo: Math.max(0, lo - pad), hi: hi + pad };
}

// ── value math ───────────────────────────────────────────────────────────────
export type Diff = { abs: number; pct: number };
/** a vs b: a - b and (a - b) / b in percent. null when either side is missing. */
export const diff = (a: number | null | undefined, b: number | null | undefined): Diff | null =>
  a && b && a > 0 && b > 0 ? { abs: a - b, pct: ((a - b) / b) * 100 } : null;

export type ValueFacts = {
  /** Rolimons value vs Roblox RAP */
  valueVsRap: Diff | null;
  /** best (lowest) price vs the value, or vs RAP when not valued */
  bestVsWorth: Diff | null;
  worthBasis: "value" | "rap" | null;
};
export function valueFacts(value: number | null, rap: number, best: number | null): ValueFacts {
  const worth = value && value > 0 ? value : rap > 0 ? rap : 0;
  return { valueVsRap: diff(value, rap), bestVsWorth: diff(best, worth), worthBasis: value && value > 0 ? "value" : rap > 0 ? "rap" : null };
}

// ── resellers ────────────────────────────────────────────────────────────────
export type Resellers = { count: number; more: boolean; best: number | null };
/** GET apis.roblox.com/marketplace-sales/v1/item/{collectibleItemId}/resellers?limit=100 -> listing count (more = another page) and lowest price. */
export function resellerSummary(resp: unknown): Resellers | null {
  const r = resp as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!r || !Array.isArray(r.data)) return null;
  let best: number | null = null, count = 0;
  for (const x of r.data) {
    const p = (x as { price?: unknown } | null)?.price;
    if (typeof p !== "number" || !Number.isFinite(p) || p <= 0) continue;
    count++;
    if (best === null || p < best) best = p;
  }
  return { count, more: typeof r.nextPageCursor === "string" && r.nextPageCursor.length > 0, best };
}
export const resellerText = (r: Resellers): string =>
  r.count === 0 ? "No resellers" : `${r.count.toLocaleString("en-US")}${r.more ? "+" : ""} reseller${r.count === 1 && !r.more ? "" : "s"}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isCollectibleId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// ── figures ──────────────────────────────────────────────────────────────────
/** Exact Robux: "R$ 1,234,567". */
export const robux = (n: number): string => `R$ ${Math.round(n).toLocaleString("en-US")}`;
/** Short figure: 950, 1.2K, 12.5K, 125K, 1.25M, 12.5M, 1.2B (3 significant digits, trailing zeros dropped). */
export function short(n: number): string {
  const a = Math.abs(n), sign = n < 0 ? "-" : "";
  if (a < 1000) return sign + Math.round(a).toLocaleString("en-US");
  const [d, u] = a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : [1e3, "K"];
  const v = a / d;
  const s = v >= 100 ? Math.round(v).toString() : v >= 10 ? (Math.round(v * 10) / 10).toString() : (Math.round(v * 100) / 100).toString();
  // 999.95K rounds to "1000K": say 1M instead
  if (Number(s) >= 1000 && u !== "B") return sign + "1" + (u === "K" ? "M" : "B");
  return sign + s + u;
}
/** Signed percent with one decimal: "+8.2%", "-3.0%", "0.0%". */
export const pct = (n: number): string => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
/** Signed short Robux: "+R$ 1.2K". */
export const signedShort = (n: number): string => `${n > 0 ? "+" : n < 0 ? "−" : ""}R$ ${short(Math.abs(n))}`;

/** Demand 0..4 as filled segments of 5 (null = unassigned = 0 filled). */
export const demandBars = (n: number | null): number => (n === null ? 0 : Math.max(0, Math.min(4, n)) + 1);
