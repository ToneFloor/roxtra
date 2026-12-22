// A game's past events: reading Roblox's answers and putting them in order. Pure.
// Derived from RoValra (GPL-3.0) src/content/features/games/about/events.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { count, positiveId, rec, rows, str, time } from "./read";

export type GameEvent = {
  /** Goes into addresses, so only letters, digits and "-". */
  readonly id: string;
  readonly title: string; readonly text: string; readonly category: string;
  readonly end: number | null; readonly picture: number | null;
};
const cut = (max: number, ...options: unknown[]) => options.map((v) => str(v).trim()).find(Boolean)?.slice(0, max) ?? "";
const first = (v: unknown) => rec(Array.isArray(v) ? v[0] : null);

/** Throws when the answer has no list: that is not "no events". */
export const parseEvents = (raw: unknown): GameEvent[] => rows(raw).flatMap((x) => {
  const r = rec(x), id = String(r?.id ?? "");
  if (!r || !/^[\w-]{1,40}$/.test(id)) return [];
  const kind = cut(40, first(r.eventCategories)?.category).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(); // "newContent"
  return [{ id, title: cut(200, r.title, r.displayTitle) || "Event", text: cut(300, r.subtitle, r.displaySubtitle, r.description), category: kind.charAt(0).toUpperCase() + kind.slice(1),
    end: time(rec(r.eventTime)?.endUtc), picture: positiveId(first(r.thumbnails)?.mediaId) }];
});
export const parseGoing = (raw: unknown): number | null => count(rec(rec(raw)?.counters)?.going);

/** Only what is over, the latest first: a running or coming event is Roblox's to show. */
export const past = (events: readonly GameEvent[], now: number): GameEvent[] => events.filter((e) => e.end !== null && e.end <= now).sort((a, b) => b.end! - a.end!);
