// A Limited's sales history in numbers. A window counts calendar days back from the last day with a sale, not rows: days without a sale
// must not pull older sales in.

export type Point = { value: number; date: string };
export type Window = { days: number; low: number; high: number; avg: number; volume: number; volPerDay: number };

const DAY = 86_400_000;
const day = (p: Point) => p.date.slice(0, 10);
const back = (end: string, days: number) => new Date(Date.parse(end) - (days - 1) * DAY).toISOString().slice(0, 10);
const mean = (rows: readonly Point[]) => rows.reduce((n, p) => n + p.value, 0) / rows.length;

/** `prices`: oldest first. */
export function windowStats(prices: readonly Point[], volumes: readonly Point[], days: number): Window | null {
  const last = prices.at(-1), first = prices[0];
  if (!last || !first) return null;
  const end = day(last), from = back(end, days), rows = prices.filter((p) => day(p) >= from), v = rows.map((p) => p.value);
  const volume = volumes.reduce((n, p) => (day(p) >= from && day(p) <= end ? n + p.value : n), 0);
  const span = Math.min(days, 1 + (Date.parse(end) - Date.parse(day(first))) / DAY);
  return { days, low: Math.min(...v), high: Math.max(...v), avg: Math.round(mean(rows)), volume, volPerDay: Number((volume / span).toFixed(1)) };
}
/** The last `n` days against the `n` before, in percent. null when the history is too short. */
export function trendPct(prices: readonly Point[], n = 14): number | null {
  const last = prices.at(-1), first = prices[0];
  if (!last || !first) return null;
  const from = back(day(last), n), before = back(day(last), 2 * n);
  if (day(first) > before) return null;
  const old = prices.filter((p) => day(p) >= before && day(p) < from), base = old.length ? mean(old) : 0;
  return base ? ((mean(prices.filter((p) => day(p) >= from)) - base) / base) * 100 : null;
}
export const premiumPct = (lowest: number, rap: number): number | null => (lowest > 0 && rap > 0 ? ((lowest - rap) / rap) * 100 : null);

/** Sales data that stopped, or that never was enough, says nothing about today. */
export const FRESH_DAYS = 30;
export function isFresh(prices: readonly Point[], now: number): boolean {
  const at = Math.max(0, ...prices.map((p) => Date.parse(p.date)).filter(Number.isFinite));
  return at > 0 && now - at <= FRESH_DAYS * DAY;
}
