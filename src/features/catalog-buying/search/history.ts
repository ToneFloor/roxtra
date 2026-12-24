// The last 50 searches of an account. Same key and shape as 0.8.0. Saving merges with what is stored at that moment, so neither a quick Enter
// (before the list was read) nor another tab can cut it.
import { adopt, readFor, updateFor } from "../../../core/store";
import { MIN } from "./query";
import type { Result } from "./results";
import { cut, fold, matchScore, tidy } from "./text";

export const HISTORY_KEY = "roxtra.searchHistory";
/** The box takes no more than `LENGTH` characters. */
const MAX = 50, LENGTH = 100;
export type HistoryEntry = { q: string; at: number };
/** Reads a saved list: what is no search goes, and the second of two that are the same. */
export function sanitizeHistory(raw: unknown, max = MAX): HistoryEntry[] {
  const out = new Map<string, HistoryEntry>();
  for (const e of Array.isArray(raw) ? raw as (Partial<Record<keyof HistoryEntry, unknown>> | null)[] : []) {
    if (out.size >= max) break;
    if (typeof e?.q !== "string" || typeof e.at !== "number" || !Number.isFinite(e.at)) continue;
    const q = cut(e.q.trim(), LENGTH).trim(), same = fold(q);
    if (q.length >= MIN && !out.has(same)) out.set(same, { q, at: e.at });
  }
  return Array.from(out.values());
}
export function pushHistory(list: readonly HistoryEntry[], q: string, now = Date.now(), max = MAX): HistoryEntry[] {
  const text = tidy(q);
  return text.length < MIN ? [...list] : sanitizeHistory([{ q: text, at: now }, ...list], max);
}
export function removeHistory(list: readonly HistoryEntry[], q: string): HistoryEntry[] {
  const gone = fold(q);
  return list.flatMap((e) => fold(e.q) === gone ? [] : e);
}
/** An empty box lists all, below bookmarks and recently viewed (50 to 60). While typing they are only suggestions: under 1, below every other match. */
export function historyResults(list: readonly HistoryEntry[], query: string): Result[] {
  const row = ({ q }: HistoryEntry, score: number): Result => ({ key: `history:${fold(q)}`, kind: "history", group: "history", title: q, fill: q, score });
  if (!query.trim()) return list.map((e, i) => row(e, 40 / (i + 1)));
  return list.map((e) => row(e, matchScore(query, e.q) / 100)).filter((r) => r.score > 0 && r.score < 1).sort((a, b) => b.score - a.score); // 1: already typed
}

/** What is stored; rejects when it is not a list, so nothing writes over it. */
const checked = (v: unknown): HistoryEntry[] => { if (v !== undefined && !Array.isArray(v)) throw new Error("the search history can't be read"); return sanitizeHistory(v); };
/** The list 0.7 kept without an account moves to this one first. */
export const readHistory = async (uid: number): Promise<HistoryEntry[]> => (await adopt(uid, "ps"), checked((await readFor(uid, [HISTORY_KEY]))[HISTORY_KEY]));
/** Resolves to the new list. `back`: a removed one, in its old place. `at` in clear: what was searched later in another tab stays. */
export async function changeHistory(uid: number, change: { add: string } | { remove: string } | { back: HistoryEntry } | { clear: number }): Promise<HistoryEntry[]> {
  let next: HistoryEntry[] = [];
  await adopt(uid, "ps");
  await updateFor(uid, [HISTORY_KEY], (have) => {
    const list = checked(have[HISTORY_KEY]);
    next = "add" in change ? pushHistory(list, change.add) : "remove" in change ? removeHistory(list, change.remove) : "back" in change ? sanitizeHistory([...list, change.back].sort((a, b) => b.at - a.at)) : list.filter((e) => e.at > change.clear);
    return { [HISTORY_KEY]: next };
  });
  return next;
}
