// Derived in part from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. (new-release watch, inbox notifications)
// What the background checks share: keys, repeats, quiet hours, pop-up texts and where a click goes. No chrome.*, no network.
import { grouped } from "../../../core/whole";
import { isObj } from "../lists/clean";

/** Per account (`@<user id>`), except names and meta. Shapes are 0.8.0's. */
export const K = {
  pres: "rx.nt.pres", lastSeen: "rx.nt.lastSeen", log: "rx.nt.log", seen: "rx.nt.seen", seenTrades: "rx.nt.seen.t", seenItems: "rx.nt.seen.i", seenReleases: "rx.nt.seen.r",
  extra: "rx.nt.friends", trades: "rx.nt.trades", items: "rx.nt.items", snaps: "rx.nt.isnap", creators: "rx.nt.creators", known: "rx.nt.csnap", alerts: "rx.nt.alerts", msg: "rx.nt.msg",
  names: "rx.nt.names", meta: "rx.nt.meta", pins: "roxtra.friends.pins",
} as const;

const MIN = 60_000, HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const LOG_DAYS = 30, MAX_SEEN = 400;

export const posInt = (v: unknown): number => typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0;
export const price = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
/** Roblox text for a pop-up or a list: one line, no control characters. */
export const plain = (v: unknown, max = 80): string => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
export const rowsOf = (v: unknown, key = "data"): Record<string, unknown>[] | null => isObj(v) && Array.isArray(v[key]) ? v[key].filter(isObj) : null;
export const parseCount = (v: unknown): number | null => { const c = isObj(v) ? v["count"] : null; return typeof c === "number" && Number.isInteger(c) && c >= 0 ? c : null; };

// ── time ──
const hour = (v: unknown, or: number) => typeof v === "number" && Number.isFinite(v) ? Math.min(23, Math.max(0, Math.floor(v))) : or;
/** Inside [from, to) in local time. 22 to 8 runs over midnight; the same hour twice means never. */
export function inQuietHours(now: number, from: unknown, to: unknown): boolean {
  const a = hour(from, 22), b = hour(to, 8), h = new Date(now).getHours();
  return a < b ? h >= a && h < b : a > b && (h >= a || h < b);
}
/** `gap` ms have passed, 30 s early is fine (the alarm is never exact). A clock that was set back counts as due. */
export const isDue = (last: number | undefined, now: number, gap: number, early = 30_000): boolean =>
  typeof last !== "number" || !Number.isFinite(last) || last <= 0 || now < last || now - last + early >= gap;

// ── never the same thing twice ──
export type Seen = Record<string, number>;
export type Keyed = { key: string; ttl: number };
export function dedupe<T extends Keyed>(events: readonly T[], seen: unknown, now: number): { fresh: T[]; seen: Seen } {
  const next: Seen = {};
  for (const [k, t] of Object.entries(isObj(seen) ? seen : {})) if (typeof t === "number" && t <= now + MIN && now - t < 30 * DAY) next[k] = t;
  const fresh = events.filter((e) => {
    const at = next[e.key];
    if (at !== undefined && now - at < e.ttl) return false;
    next[e.key] = now;
    return true;
  });
  const all = Object.entries(next);
  return { fresh, seen: all.length > MAX_SEEN ? Object.fromEntries(all.sort((a, b) => a[1] - b[1]).slice(-MAX_SEEN)) : next };
}

// ── pop-ups ──
export type Note = { id: string; title: string; message: string };
export const ID = "rxn:";
export const noteId = (kind: "g" | "u" | "t" | "i" | "b" | "pm", a: number, now: number, b?: number): string => `${ID}${kind}:${a}:${b === undefined ? "" : `${b}:`}${now}`;
/** Not the core's: that file brings the page's own code into the check that runs every minute. */
export const robux = (n: number): string => `R$ ${grouped(Math.round(n))}`;
/** While streaming: that something happened, and nothing else. The click still goes to the right page. */
export const hidden = (n: Note, title: "Friend activity" | "New message" | "Trade update"): Note => ({ id: n.id, title, message: "Hidden while streamer mode is on" });

/** At most `max` at once, the rest become one line without a click target. */
export function limitNotes(notes: readonly Note[], max: number, now: number): Note[] {
  if (notes.length <= max) return [...notes];
  const shown = notes.slice(0, Math.max(0, max - 1));
  return [...shown, { id: `${ID}m:0:${now}`, title: "ROXTRA", message: `${notes.length - shown.length} more notifications` }];
}

/** Always a normal roblox.com page, built from checked numbers. Never a join link. */
export function clickUrl(id: string): string | null {
  if (!id.startsWith(ID)) return null;
  const [kind, a = "", b = ""] = id.slice(ID.length).split(":"), ok = (s: string) => /^\d{1,15}$/.test(s) && Number(s) > 0, at = (path: string) => `https://www.roblox.com/${path}`;
  switch (kind) {
    case "g": return ok(a) ? at(`games/${a}`) : a === "0" && ok(b) ? at(`users/${b}/profile`) : null;
    case "u": return ok(a) ? at(`users/${a}/profile`) : null;
    case "i": return ok(a) ? at(`catalog/${a}`) : null;
    case "b": return ok(a) ? at(`bundles/${a}`) : null;
    case "t": return at("trades");
    case "pm": return at("my/messages/#!/inbox");
    default: return null;
  }
}
