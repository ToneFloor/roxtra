// Counts with the minutes of play kept on this device: the sums for the playtime line and the last day of each game. No page, no storage, no clock.
import type { DayMap } from "../../servers/public";
import { isObj, num } from "../data/read";

export type PlaytimeSummary = { today: number; week: number; month: number; top: { u: string; minutes: number }[] };
type Days = Readonly<Record<string, Readonly<DayMap[string]>>>;

const LOG = 400; // days the log keeps (KEEP_DAYS in servers/playtime/model.ts)
/** Whole days from `day` to `today`, 0 for today itself. Both are read as UTC, where every day has 24 hours. */
const daysAgo = (day: string, today: string): number => (Date.parse(day) - Date.parse(today)) / -86_400_000;
/** What was played on a day, without empty minutes. */
const played = (row: unknown): [string, number][] => (isObj(row) ? Object.entries(row).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > 0) : []);

/** null: nothing recorded in all the time the log keeps. `topN` 3: more names don't fit beside the sums in one line. */
export function playtimeSummary(days: Days, today: string, topN = 3): PlaytimeSummary | null {
  const sum: PlaytimeSummary = { today: 0, week: 0, month: 0, top: [] }, games = new Map<string, number>();
  let any = false;
  for (const [day, row] of Object.entries(days)) {
    const ago = daysAgo(day, today);
    if (!(ago >= 0 && ago < LOG)) continue;
    for (const [u, minutes] of played(row)) {
      any = true;
      if (ago < 1) sum.today += minutes;
      if (ago < 7) sum.week += minutes;
      if (ago >= 30) continue;
      sum.month += minutes;
      if (num(u)) games.set(u, (games.get(u) ?? 0) + minutes); // "-1" and "0" are no games
    }
  }
  sum.top = [...games].map(([u, minutes]) => ({ u, minutes })).sort((a, b) => b.minutes - a.minutes).slice(0, topN);
  return any ? sum : null;
}

/** Universe id to its latest day, back to exactly `window` days before today. */
export function lastPlayedDays(days: Days, today: string, window = 30): Map<number, string> {
  const last = new Map<number, string>();
  for (const [day, row] of Object.entries(days)) {
    const ago = daysAgo(day, today);
    if (!(ago >= 0 && ago <= window)) continue;
    for (const [u] of played(row)) if (num(u) && day > (last.get(num(u)) ?? "")) last.set(num(u), day);
  }
  return last;
}
