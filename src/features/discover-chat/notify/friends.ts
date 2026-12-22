// Friend activity: what changed between two presence answers, "last seen", and the activity log. No chrome.*, no network.
import { isObj } from "../lists/clean";
import { DAY, LOG_DAYS, noteId, plain, posInt, rowsOf, type Note } from "./model";

export const MAX_WATCH = 50, MAX_LOG = 500, MAX_NAMES = 300, MAX_LAST_SEEN = 200;
const AGAIN = 5 * 60_000; // a friend who drops in and out of one game is announced once in this time

/** Chosen friends first, then pinned ones, 50 in all. */
export function watchList(chosen: unknown, pins: unknown, usePins: boolean, cap = MAX_WATCH): number[] {
  const ids = [chosen, usePins ? pins : null].flatMap((v) => Array.isArray(v) ? v.map(posInt).filter(Boolean) : []);
  return [...new Set(ids)].slice(0, cap);
}
/** One presence request for everyone: me first (playtime needs it), then the friends. */
export const presenceIds = (self: number, watch: readonly number[]): number[] => [...(self > 0 ? [self] : []), ...watch.filter((id) => id !== self)];

export type PresSnap = Record<string, { t: number; k: string }>;
export type FriendEvent = { kind: "online" | "game"; id: number; game: string; rp: number; p: number; key: string; ttl: number };

/** The first sight of a friend is a silent baseline, and a friend who is not in the answer keeps the old one. Invisible (4) counts as offline. */
export function diffPresence(prev: unknown, answer: unknown, watch: readonly number[], o: { online: boolean }): { next: PresSnap; events: FriendEvent[] } {
  const next: PresSnap = {}, events: FriendEvent[] = [], wanted = new Set(watch);
  for (const [id, v] of Object.entries(isObj(prev) ? prev : {})) if (wanted.has(Number(id)) && isObj(v)) next[id] = v as PresSnap[string];
  for (const p of rowsOf(answer, "userPresences") ?? []) {
    const id = posInt(p["userId"]), raw = p["userPresenceType"];
    if (!wanted.has(id) || typeof raw !== "number") continue;
    const t = raw === 4 ? 0 : raw, rp = posInt(p["rootPlaceId"]) || posInt(p["placeId"]), k = t === 2 ? String(rp || "hidden") : "", was = next[id];
    next[id] = { t, k };
    if (!was) continue;
    if (t === 2 && was.k !== k) events.push({ kind: "game", id, game: plain(p["lastLocation"]), rp, p: posInt(p["placeId"]), key: `g:${id}:${k}`, ttl: AGAIN });
    else if (o.online && t >= 1 && t !== 2 && was.t === 0) events.push({ kind: "online", id, game: "", rp: 0, p: 0, key: `o:${id}`, ttl: AGAIN });
  }
  return { next, events };
}

export type LastSeen = Record<string, number>;
export const cleanLastSeen = (v: unknown): LastSeen =>
  Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter((e): e is [string, number] => !!posInt(Number(e[0])) && typeof e[1] === "number" && Number.isFinite(e[1]) && e[1] > 0));
export function recordLastSeen(prev: unknown, answer: unknown, watch: readonly number[], now: number): LastSeen {
  const wanted = new Set(watch), next = Object.fromEntries(Object.entries(cleanLastSeen(prev)).filter(([id]) => wanted.has(Number(id))));
  for (const p of rowsOf(answer, "userPresences") ?? []) {
    const id = posInt(p["userId"]), t = p["userPresenceType"];
    if (wanted.has(id) && typeof t === "number" && t >= 1 && t <= 3) next[id] = now;
  }
  return Object.fromEntries(Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, MAX_LAST_SEEN));
}
/** "Seen 3 h ago". Empty when it is not known. */
export function lastSeenText(at: number | undefined, now: number): string {
  if (!at || !Number.isFinite(at) || at > now + 60_000) return "";
  const m = Math.floor((now - at) / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return m < 3 ? "Seen just now" : m < 60 ? `Seen ${m} min ago` : h < 48 ? `Seen ${h} h ago` : d < 60 ? `Seen ${d} days ago` : `Seen ${new Date(at).toLocaleDateString()}`;
}

export type LogRow = { t: number; id: number; n: string; u: string; k: "online" | "game"; g: string; rp: number };
export type NameInfo = { n: string; u: string };
export type Names = Record<string, NameInfo>;
export const nameOf = (names: Names, id: number): NameInfo => names[id] ?? { n: `User ${id}`, u: "" };
export const logRowsFor = (events: readonly FriendEvent[], names: Names, now: number): LogRow[] =>
  events.map((e) => ({ t: now, id: e.id, ...nameOf(names, e.id), k: e.kind, g: e.game, rp: e.rp }));
/** Oldest first. Rows past 30 days and broken ones go, the newest 500 stay. */
export function appendLog(rows: unknown, add: readonly LogRow[], now: number): LogRow[] {
  const from = now - LOG_DAYS * DAY;
  return [...(Array.isArray(rows) ? rows : []), ...add].filter((r): r is LogRow => isObj(r) && typeof r["t"] === "number" && r["t"] >= from && r["t"] <= now + 60_000 && posInt(r["id"]) > 0).slice(-MAX_LOG);
}
/** Newest first; looks in the display name, the username and the game. */
export function searchLog(rows: readonly LogRow[], query: string): LogRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => [r.n, r.u, r.g].some((s) => s.toLowerCase().includes(q))).sort((a, b) => b.t - a.t);
}
/** `{ data: [{ id, name, displayName }] }` added to the names we know. The oldest go past 300. */
export function mergeNames(names: Names, answer: unknown): Names {
  const out: Names = { ...names };
  for (const r of rowsOf(answer) ?? []) {
    const id = posInt(r["id"]), u = plain(r["name"], 40);
    if (id) out[id] = { n: plain(r["displayName"], 40) || u || `User ${id}`, u };
  }
  return Object.fromEntries(Object.entries(out).slice(-MAX_NAMES));
}

export function friendNote(e: FriendEvent, names: Names, now: number): Note {
  const title = nameOf(names, e.id).n;
  return e.kind === "game" ? { id: noteId("g", e.rp, now, e.id), title, message: e.game ? `Playing ${e.game}` : "Started playing a game" } : { id: noteId("u", e.id, now), title, message: "Is online" };
}
