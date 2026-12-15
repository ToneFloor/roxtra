// Pure maths for item market insights (no DOM, unit-testable).
export type Point = { value: number; date: string };
export type ResaleData = {
  recentAveragePrice: number | null; originalPrice: number | null; sales: number | null;
  assetStock: number | null; numberRemaining: number | null;
  priceDataPoints: Point[]; volumeDataPoints: Point[];
};
export type Window = { days: number; low: number; high: number; avg: number; volume: number; volPerDay: number };

const byDate = (a: Point, b: Point) => a.date.localeCompare(b.date);

export function windowStats(prices: Point[], volumes: Point[], days: number): Window | null {
  const p = [...prices].sort(byDate).slice(-days);
  if (!p.length) return null;
  const from = p[0].date;
  const vol = volumes.filter((v) => v.date >= from).reduce((s, v) => s + v.value, 0);
  const vals = p.map((x) => x.value);
  return {
    days, low: Math.min(...vals), high: Math.max(...vals),
    avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    volume: vol, volPerDay: +(vol / p.length).toFixed(1),
  };
}

/** % change of the average price over the last `n` days vs the `n` days before. null if not enough data. */
export function trendPct(prices: Point[], n = 14): number | null {
  const p = [...prices].sort(byDate).map((x) => x.value);
  if (p.length < n * 2) return null;
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const recent = avg(p.slice(-n)), prev = avg(p.slice(-2 * n, -n));
  return prev ? ((recent - prev) / prev) * 100 : null;
}

/** Positive = listed above RAP, negative = below (a potential deal). */
export const premiumPct = (lowest: number, rap: number): number | null => (rap > 0 && lowest > 0 ? ((lowest - rap) / rap) * 100 : null);

export const fmtPct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
