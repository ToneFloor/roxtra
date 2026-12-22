// A game's events: reading Roblox's answers and putting them in order. Pure.
// Derived from RoValra (GPL-3.0) src/content/features/games/about/events.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { count, positiveId, rec, rows, str, time } from "./read";

export type GameEvent = {
  /** Goes into addresses, so only letters, digits and "-". */
  readonly id: string;
  readonly title: string; readonly text: string; readonly category: string;
  readonly start: number | null; readonly end: number | null;
  readonly picture: number | null; readonly placeId: number | null;
  /** You said you are going. */
  going: boolean;
};
const cut = (max: number, ...options: unknown[]) => options.map((v) => str(v).trim()).find(Boolean)?.slice(0, max) ?? "";
const first = (v: unknown) => rec(Array.isArray(v) ? v[0] : null);

/** Throws when the answer has no list: that is not "no events". */
export const parseEvents = (raw: unknown): GameEvent[] => rows(raw).flatMap((x) => {
  const r = rec(x), id = String(r?.id ?? ""), when = rec(r?.eventTime);
  if (!r || !/^[\w-]{1,40}$/.test(id)) return [];
  const kind = cut(40, first(r.eventCategories)?.category).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(); // "newContent"
  return [{ id, title: cut(200, r.title, r.displayTitle) || "Event", text: cut(300, r.subtitle, r.displaySubtitle, r.description), category: kind.charAt(0).toUpperCase() + kind.slice(1),
    start: time(when?.startUtc), end: time(when?.endUtc), picture: positiveId(first(r.thumbnails)?.mediaId), placeId: positiveId(r.placeId) ?? positiveId(r.rootPlaceId), going: r.userRsvpStatus === "going" }];
});
export const parseGoing = (raw: unknown): number | null => count(rec(rec(raw)?.counters)?.going);

const ended = (e: GameEvent, now: number) => e.end !== null && e.end <= now;
export const isLive = (e: GameEvent, now: number): boolean => e.start !== null && e.start <= now && !ended(e, now);
/** The running ones first, then the soonest. */
export const upcoming = (active: readonly GameEvent[], now: number): GameEvent[] => active.filter((e) => !ended(e, now))
  .sort((a, b) => Number(isLive(b, now)) - Number(isLive(a, now)) || (a.start ?? Infinity) - (b.start ?? Infinity) || 0);
/** The latest first. What just ended may still be in the answer about upcoming ones. */
export const past = (old: readonly GameEvent[], active: readonly GameEvent[], now: number): GameEvent[] =>
  [...new Map([...active.filter((e) => ended(e, now)), ...old].map((e) => [e.id, e])).values()].sort((a, b) => (b.end ?? 0) - (a.end ?? 0));
