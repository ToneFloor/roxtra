// Profit and loss over completed trades. A trade without a known price is counted, but never summed.
import type { Summary } from "../money/sum";

export type Tally = { count: number; wins: number; losses: number; fair: number; unknown: number; total: number; best: number; worst: number };
export const emptyTally = (): Tally => ({ count: 0, wins: 0, losses: 0, fair: 0, unknown: 0, total: 0, best: 0, worst: 0 });
/** null: its details did not load; not counted. */
export function tally(list: readonly (Summary | null)[]): Tally {
  const t = emptyTally(), field = { win: "wins", loss: "losses", fair: "fair", unknown: "unknown" } as const;
  for (const s of list) {
    if (!s) continue;
    t.count++; t[field[s.verdict]]++;
    if (s.verdict === "unknown") continue;
    t.total += s.diff; t.best = Math.max(t.best, s.diff); t.worst = Math.min(t.worst, s.diff);
  }
  return t;
}

export type HistoryPoint = { id: number; at: string; diff: number | null; partner: string };
export type History = { count: number; counted: number; net: number; wins: number; losses: number; best: HistoryPoint | null; worst: HistoryPoint | null; series: { t: number; cum: number }[] };
export function history(points: readonly HistoryPoint[]): History {
  const h: History = { count: points.length, counted: 0, net: 0, wins: 0, losses: 0, best: null, worst: null, series: [] };
  const known = points.flatMap((p) => { const t = Date.parse(p.at); return p.diff !== null && Number.isFinite(t) ? [{ p, t, diff: p.diff }] : []; }).sort((a, b) => a.t - b.t);
  for (const { p, t, diff } of known) {
    h.counted++; h.net += diff;
    if (diff > 0) h.wins++; else if (diff < 0) h.losses++;
    if (diff > (h.best?.diff ?? -Infinity)) h.best = p;
    if (diff < (h.worst?.diff ?? Infinity)) h.worst = p;
    h.series.push({ t, cum: h.net });
  }
  return h;
}
/** The running total as an SVG path in a w x h box, with the height of its zero line. */
export function sparkPath(series: readonly { t: number; cum: number }[], w: number, height: number): { d: string; zero: number } {
  const first = series[0], last = series.at(-1);
  if (!first || !last || series.length < 2) return { d: "", zero: height / 2 };
  const all = series.map((p) => p.cum), lo = Math.min(0, ...all), hi = Math.max(0, ...all), span = last.t - first.t, r = (n: number) => Math.round(n * 10) / 10;
  const x = (t: number, i: number) => r((span > 0 ? (t - first.t) / span : i / (series.length - 1)) * w), y = (v: number) => r(hi > lo ? height - ((v - lo) / (hi - lo)) * height : height / 2);
  return { d: series.map((p, i) => `${i ? "L" : "M"}${x(p.t, i)} ${y(p.cum)}`).join(""), zero: y(0) };
}
