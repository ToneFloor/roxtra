// Pure maths for item market insights (no DOM, unit-testable).
export type Point = { value: number; date: string };
export type ResaleData = {
  recentAveragePrice: number | null; originalPrice: number | null; sales: number | null;
  assetStock: number | null; numberRemaining: number | null;
  priceDataPoints: Point[]; volumeDataPoints: Point[];
};
export type Window = { days: number; low: number; high: number; avg: number; volume: number; volPerDay: number };

// End on the latest reported day. Missing price samples must not widen a window.
const dayMs = 86_400_000;
const day = (p: Point) => p.date.slice(0, 10);
const start = (end: string, days: number) =>
  new Date(Date.parse(end) - (days - 1) * dayMs).toISOString().slice(0, 10);
const average = (rows: Point[]) => rows.reduce((s, p) => s + p.value, 0) / rows.length;

/** Prices are sorted oldest first once, for both the chart and all windows. */
export function windowStats(prices: Point[], volumes: Point[], days: number): Window | null {
  if (!prices.length) return null;
  const end = day(prices[prices.length - 1]), from = start(end, days);
  const rows = prices.filter(p => day(p) >= from);
  const vals = rows.map(p => p.value);
  const volume = volumes.reduce((s, v) => day(v) >= from && day(v) <= end ? s + v.value : s, 0);
  const span = Math.min(days, 1 + (Date.parse(end) - Date.parse(day(prices[0]))) / dayMs);
  return { days, low: Math.min(...vals), high: Math.max(...vals), avg: Math.round(average(rows)),
    volume, volPerDay: +(volume / span).toFixed(1) };
}

export function trendPct(prices: Point[], n = 14): number | null {
  if (!prices.length) return null;
  const end = day(prices[prices.length - 1]), from = start(end, n), prior = start(end, 2 * n);
  if (day(prices[0]) > prior) return null;
  const previous = prices.filter(p => day(p) >= prior && day(p) < from);
  const prev = previous.length && average(previous);
  return prev ? ((average(prices.filter(p => day(p) >= from)) - prev) / prev) * 100 : null;
}

export const premiumPct = (lowest: number, rap: number): number | null => (rap > 0 && lowest > 0 ? ((lowest - rap) / rap) * 100 : null);

export const fmtPct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
