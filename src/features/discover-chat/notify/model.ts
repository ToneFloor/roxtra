// What all background checks share: storage keys, reading foreign data, when a check may run, never telling twice, and the pop-ups.
// It only computes. The worker loads it at every start: import nothing heavy.
import { grouped } from "../../../core/whole";
import { isObj, posId } from "../lists/clean";

/** ../lists/keep adds "@<user id>" to each, except to `names` and `meta`: those are for the whole device. */
export const K = {
  pres: "rx.nt.pres", lastSeen: "rx.nt.lastSeen", log: "rx.nt.log", extra: "rx.nt.friends", pins: "roxtra.friends.pins",
  seen: "rx.nt.seen", seenTrades: "rx.nt.seen.t", seenItems: "rx.nt.seen.i", seenReleases: "rx.nt.seen.r",
  trades: "rx.nt.trades", msg: "rx.nt.msg", items: "rx.nt.items", snaps: "rx.nt.isnap", creators: "rx.nt.creators", known: "rx.nt.csnap", alerts: "rx.nt.alerts",
  names: "rx.nt.names", meta: "rx.nt.meta",
} as const;
export const DAY = 86_400_000, LOG_DAYS = 30, MAX_SEEN = 500;
/** A time further ahead than this is not a slow clock but a changed one. */
const AHEAD = 60_000;
/** Is `t` a time of the last `span` ms? */
export const recent = (t: unknown, now: number, span: number): t is number => typeof t === "number" && t <= now + AHEAD && now - t < span;
const EARLY = 30_000; // the browser's alarm is never exact
const REMEMBER = 30 * DAY; // longer than every ttl

// ── reading foreign data ──
export const posInt = (v: unknown): number => Number.isSafeInteger(v) && (v as number) > 0 ? v as number : 0;
export const price = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
/** Text from Roblox for one line. */
export const plain = (v: unknown, max = 100): string => typeof v === "string" ? v.split(/[\x00-\x1f\x7f]/).join(" ").trim().slice(0, max) : "";
/** The list in an answer. null: there is none, so the answer failed; never read that as an empty list. */
export function rowsOf(v: unknown, key = "data"): Record<string, unknown>[] | null {
  const list = isObj(v) ? v[key] : null;
  return Array.isArray(list) ? list.filter(isObj) : null;
}
export function parseCount(v: unknown): number | null {
  const n = isObj(v) ? v["count"] : null;
  return Number.isSafeInteger(n) ? price(n) : null;
}

// ── time ──
const hour = (v: unknown, normal: number): number => {
  const h = Number.isFinite(v) ? Math.floor(v as number) : normal;
  return h < 0 ? 0 : h > 23 ? 23 : h;
};
/** Local time. The first hour is in, the last is out; the same hour twice is never quiet. */
export function inQuietHours(now: number, from: unknown, to: unknown): boolean {
  const start = hour(from, 22), after = (h: number) => (h - start + 24) % 24; // hours since the start, also over midnight
  return after(new Date(now).getHours()) < after(hour(to, 8));
}
export const isDue = (last: number | undefined, now: number, gap: number): boolean =>
  typeof last !== "number" || !(last > 0) || last > now || now - last >= gap - EARLY;

// ── never the same thing twice ──
/** Event key to the time it was told. */
export type Seen = Record<string, number>;
export type Keyed = { key: string; ttl: number };
/** Which events may be told, and the memory to save. Being left out does not renew an event's time. */
export function dedupe<T extends Keyed>(events: readonly T[], seen: unknown, now: number): { fresh: T[]; seen: Seen } {
  const told = new Map<string, number>(), fresh: T[] = [];
  if (isObj(seen)) for (const key of Object.keys(seen)) { const t = seen[key]; if (recent(t, now, REMEMBER)) told.set(key, t); }
  for (const e of events) {
    if (now - (told.get(e.key) ?? -Infinity) < e.ttl) continue;
    told.set(e.key, now);
    fresh.push(e);
  }
  const newest = [...told.keys()].sort((a, b) => told.get(b)! - told.get(a)!);
  for (const key of newest.slice(MAX_SEEN)) told.delete(key);
  return { fresh, seen: Object.fromEntries(told) };
}

// ── pop-ups ──
export type Note = { id: string; title: string; message: string };
/** The start of every pop-up id of ours: the worker ignores clicks on others. */
export const ID = "rxn:";
export const noteId = (kind: "g" | "u" | "t" | "i" | "b" | "pm", a: number, now: number, b?: number): string => ID + [kind, a, ...(b === undefined ? [] : [b]), now].join(":");
/** By kind of pop-up. {id}: the number the page needs. */
const PAGES = new Map([["g", "games/{id}"], ["u", "users/{id}/profile"], ["i", "catalog/{id}"], ["b", "bundles/{id}"], ["t", "trades"], ["pm", "my/messages/#!/inbox"]]);
/** Where a click leads: always a normal page, never a link that joins or starts a game. */
export function clickUrl(id: string): string | null {
  const [start, kind = "", a, b, time] = id.split(":");
  const friend = kind === "g" && a === "0" && time !== undefined; // a hidden game: to the friend. With three parts `b` is the time
  const page = `${start}:` === ID ? PAGES.get(friend ? "u" : kind) : undefined, n = posId(friend ? b : a);
  return page && (n || !page.includes("{id}")) ? `https://www.roblox.com/${page.replace("{id}", String(n))}` : null;
}
/** As in core/format, which would bring page code into a check that runs all the time. */
export const robux = (n: number): string => `R$ ${grouped(Math.round(n))}`;
/** The pop-up while streaming: only that something happened. A click still works. */
export const hidden = (n: Note, title: "Friend activity" | "New message" | "Trade update"): Note => ({ id: n.id, title, message: "Details are hidden while streamer mode is on." });
/** Never more than `max`: with too many, the last place says how many are not shown. */
export const limitNotes = (notes: readonly Note[], max: number, now: number): Note[] => notes.length <= max ? [...notes]
  : [...notes.slice(0, max - 1), { id: `${ID}m:0:${now}`, title: "ROXTRA", message: `${notes.length - max + 1} more notifications are not shown.` }];
