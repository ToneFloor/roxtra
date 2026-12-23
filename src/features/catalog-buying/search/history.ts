// The last 50 searches of an account. Same key and shape as 0.8.0. Saving merges with what is stored at that moment, so neither a quick Enter
// (before the list was read) nor another tab can cut it.
import { adopt, readFor, updateFor } from "../../../core/store";
import type { Result } from "./results";
import { fold, matchScore } from "./text";

export const HISTORY_KEY = "roxtra.searchHistory";
const MAX = 50;
export type HistoryEntry = { q: string; at: number };
export function sanitizeHistory(raw: unknown, max = MAX): HistoryEntry[] {
  const out = new Map<string, HistoryEntry>();
  for (const e of Array.isArray(raw) ? raw as (Partial<HistoryEntry> | null)[] : []) {
    if (typeof e?.q !== "string" || !Number.isFinite(e.at)) continue;
    const q = e.q.trim().slice(0, 100);
    if (q.length >= 2 && !out.has(fold(q))) out.set(fold(q), { q, at: e.at as number });
  }
  return [...out.values()].slice(0, max);
}
/** Newest first, each text once. One character is not worth keeping. */
export function pushHistory(list: readonly HistoryEntry[], q: string, now = Date.now(), max = MAX): HistoryEntry[] {
  const t = q.trim().replace(/\s+/g, " ").slice(0, 100);
  return (t.length < 2 ? [...list] : [{ q: t, at: now }, ...removeHistory(list, t)]).slice(0, max);
}
export const removeHistory = (list: readonly HistoryEntry[], q: string): HistoryEntry[] => list.filter((e) => fold(e.q) !== fold(q));
export const historyResults = (list: readonly HistoryEntry[], query: string): Result[] => list.flatMap((e, i): Result[] => {
  const q = query.trim(), score = !q ? 30 - i / 100 : fold(e.q) === fold(q) ? 0 : matchScore(q, e.q) * 0.5; // while typing only a suggestion, never the lead
  return score > 0 ? [{ key: `history:${fold(e.q)}`, kind: "history", group: "history", title: e.q, score, fill: e.q }] : [];
});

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
