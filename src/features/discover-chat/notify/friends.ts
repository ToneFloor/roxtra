// Watched friends: what changed between two presence answers, when each was last seen, the friend log and the pop-up. Pure.
import { isObj } from "../lists/clean";
import { DAY, LOG_DAYS, noteId, plain, posInt, rowsOf, type Note } from "./model";

export const MAX_WATCH = 50;
const MAX_LOG = 500, MAX_NAMES = 300;
const AHEAD = 2 * 60_000; // a clock that was set back a little
const REPEAT = 15 * 60_000; // dropping out of a game and back in, a few times in a row, is told once
const OFFLINE = 0, IN_GAME = 2, INVISIBLE = 4;

/** `game`: its name or "". `rp`: root place or 0. `p`: place or 0. The same `key` inside `ttl` ms is told once. */
export type FriendEvent = { kind: "online" | "game"; id: number; game: string; rp: number; p: number; key: string; ttl: number };
/** `k`: "" unless in a game, then the root place, or "hidden" when Roblox doesn't say which game. */
type State = { t: number; k: string };
type Seen = State & Pick<FriendEvent, "game" | "rp" | "p">;
export type LogRow = { t: number; id: number; n: string; u: string; k: FriendEvent["kind"]; g: string; rp: number };
/** Display name and username by user id. */
export type Names = Record<string, { n: string; u: string }>;

export function watchList(chosen: unknown, pins: unknown, usePins: boolean): number[] {
  const ids = [chosen, usePins ? pins : null].flatMap((v): unknown[] => (Array.isArray(v) ? v : []));
  return [...new Set(ids.map((v) => posInt(v)).filter(Boolean))].slice(0, MAX_WATCH);
}

/** What the answer says about each person. Who has no type we know is not in there. null: no presence answer. */
function readPresence(answer: unknown): Map<number, Seen> | null {
  const rows: Record<string, unknown>[] | null = rowsOf(answer, "userPresences");
  if (!rows) return null;
  const all = new Map<number, Seen>();
  for (const r of rows) {
    const id = posInt(r["userId"]), type = r["userPresenceType"];
    if (!id || !Number.isInteger(type) || (type as number) < OFFLINE || (type as number) > INVISIBLE) continue;
    const t = type === INVISIBLE ? OFFLINE : type as number, p = posInt(r["placeId"]), rp = posInt(r["rootPlaceId"]) || p;
    all.set(id, t === IN_GAME ? { t, k: rp ? String(rp) : "hidden", game: plain(r["lastLocation"], 100), rp, p } : { t, k: "", game: "", rp: 0, p: 0 });
  }
  return all;
}
const readState = (v: unknown): State | null => (isObj(v) && typeof v["t"] === "number" && typeof v["k"] === "string" ? { t: v["t"], k: v["k"] } : null);

export function diffPresence(prev: unknown, answer: unknown, watch: readonly number[], o: { online: boolean }): { next: Record<string, State>; events: FriendEvent[] } {
  const old: Record<string, unknown> = isObj(prev) ? prev : {}, seen = readPresence(answer), next: Record<string, State> = {}, events: FriendEvent[] = [];
  if (!seen) return { next: old as Record<string, State>, events };
  for (const id of watch) {
    const was = readState(old[id]), is = seen.get(id);
    if (is) next[id] = { t: is.t, k: is.k };
    else if (was) next[id] = was;
    if (!is || !was) continue; // first sight is only the starting point
    const { game, rp, p } = is;
    if (is.t === IN_GAME) { if (was.t !== IN_GAME || was.k !== is.k) events.push({ kind: "game", id, game, rp, p, key: `g:${id}:${is.k}`, ttl: REPEAT }); }
    else if (o.online && is.t !== OFFLINE && was.t === OFFLINE) events.push({ kind: "online", id, game, rp, p, key: `o:${id}:`, ttl: REPEAT });
  }
  return { next, events };
}

export function recordLastSeen(prev: unknown, answer: unknown, watch: readonly number[], now: number): Record<string, number> {
  const old: Record<string, unknown> = isObj(prev) ? prev : {}, seen = readPresence(answer), next: Record<string, number> = {};
  for (const id of watch) {
    const t = seen?.get(id)?.t ? now : old[id];
    if (typeof t === "number" && Number.isFinite(t) && t > 0) next[id] = t;
  }
  return next;
}

/** Without a known name the row keeps "": the page looks it up later. */
export const logRowsFor = (events: readonly FriendEvent[], names: Names, now: number): LogRow[] =>
  events.map((e) => ({ t: now, id: e.id, n: names[e.id]?.n || "", u: names[e.id]?.u || "", k: e.kind, g: e.game, rp: e.rp }));

/** Oldest first. */
export function appendLog(rows: unknown, add: readonly LogRow[], now: number): LogRow[] {
  const oldest = now - LOG_DAYS * DAY, latest = now + AHEAD;
  const good = (r: unknown): r is LogRow => {
    if (!isObj(r) || !posInt(r["id"])) return false;
    const t = r["t"];
    return typeof t === "number" && oldest <= t && t <= latest;
  };
  return [...(Array.isArray(rows) ? rows as unknown[] : []), ...add].filter(good).sort((a, b) => a.t - b.t).slice(-MAX_LOG);
}

export function mergeNames(names: Names, answer: unknown): Names {
  const fresh = new Map<string, Names[string]>(), rows: Record<string, unknown>[] = rowsOf(answer) ?? [];
  for (const r of rows) {
    const id = posInt(r["id"]), u = plain(r["name"], 50), n = plain(r["displayName"], 50) || u;
    if (id && n) fresh.set(String(id), { n, u: u || names[id]?.u || "" });
  }
  // the new ones first: an object keeps ids sorted by number, so cutting it could drop a name that was just learned
  return Object.fromEntries([...fresh, ...Object.entries(names).filter(([id]) => !fresh.has(id))].slice(0, MAX_NAMES));
}

/** The click opens the game's page or, when the game is hidden (0), the friend's profile. */
export function friendNote(e: FriendEvent, names: Names, now: number): Note {
  const title = names[e.id]?.n || `User ${e.id}`;
  if (e.kind === "online") return { id: noteId("u", e.id, now), title, message: "They came online." };
  return { id: noteId("g", e.rp, now, e.id), title, message: e.game ? `They are playing ${e.game}.` : "They are playing a game." };
}
