// Playtime on Home, from the minutes kept on this device: `{ "2026-12-15": { "<game>": minutes } }`, local days. Rules only.
import { num } from "../data/read";

export type DayMap = Readonly<Record<string, Readonly<Record<string, number>>>>;
const back = (day: string, n: number): string => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10);
/** The rows of the last `n` days, today included. */
const since = (days: DayMap, today: string, n: number) => Object.entries(days).filter(([d]) => d > back(today, n) && d <= today);
const minutes = (rows: readonly (readonly [string, Readonly<Record<string, number>>])[]): number => rows.flatMap(([, r]) => Object.values(r ?? {})).reduce((n, m) => n + (m > 0 ? m : 0), 0);

export type PlaytimeSummary = { today: number; week: number; month: number; top: { u: string; minutes: number }[] };
/** null: nothing recorded lately, so there is no strip. Minutes without a known game count, but never as a top game. */
export function playtimeSummary(days: DayMap, today: string, topN = 3): PlaytimeSummary | null {
  if (!minutes(since(days, today, 400))) return null;
  const by = new Map<string, number>();
  for (const [, r] of since(days, today, 30)) for (const [u, m] of Object.entries(r ?? {})) if (num(u) && m > 0) by.set(u, (by.get(u) ?? 0) + m);
  return {
    today: minutes(since(days, today, 1)), week: minutes(since(days, today, 7)), month: minutes(since(days, today, 30)),
    top: [...by].map(([u, m]) => ({ u, minutes: m })).sort((a, b) => b.minutes - a.minutes).slice(0, topN),
  };
}
/** Each game's last day played, in the last `window` days. */
export function lastPlayedDays(days: DayMap, today: string, window = 30): Map<number, string> {
  const out = new Map<number, string>();
  for (const [d, r] of since(days, today, window + 1)) for (const [u, m] of Object.entries(r ?? {})) if (num(u) && m > 0 && (out.get(num(u)) ?? "") < d) out.set(num(u), d);
  return out;
}
