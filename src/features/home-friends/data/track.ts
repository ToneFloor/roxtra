// Who is no longer your friend: `roxtra.friends.track@<account>` = { snapshot, gone }. Each visit is compared with the last one.
import { id, isObj, list, text, Unreadable } from "./read";

export const TRACK = "roxtra.friends.track";
export type FriendRef = { id: number; name: string };
export type GoneEntry = FriendRef & { at: number };
/** `held`: people missing in the last answer, when so many were missing at once that the answer itself is in doubt. 0.8.0 ignores it. */
export type Tracking = { snapshot: FriendRef[]; gone: GoneEntry[]; held?: number[] };
export const EMPTY_TRACKING: Tracking = { snapshot: [], gone: [] };
const GONE_MAX = 200;

export function openTracking(v: unknown): Tracking {
  if (v === undefined) return EMPTY_TRACKING;
  if (!isObj(v) || (v["snapshot"] !== undefined && !Array.isArray(v["snapshot"])) || (v["gone"] !== undefined && !Array.isArray(v["gone"]))) throw new Unreadable("friend list");
  const rows = (key: string) => list(v[key]).filter(isObj).filter((r) => id(r["id"]));
  const held = list(v["held"]).map(id).filter((n) => n !== null);
  return {
    snapshot: rows("snapshot").map((r) => ({ id: r["id"] as number, name: text(r["name"]) })),
    gone: rows("gone").map((r) => ({ id: r["id"] as number, name: text(r["name"]), at: typeof r["at"] === "number" ? r["at"] : 0 })),
    ...(held.length ? { held } : {}),
  };
}

/** Who was in `prev` but is not in `current`, in `prev` order. */
export function diffFriends(prev: readonly FriendRef[], current: readonly { id: number }[]): FriendRef[] {
  const now = new Set(current.map((f) => f.id));
  return prev.filter((f) => !now.has(f.id));
}

/** Fold a freshly loaded friends list in. The first visit reports nobody. An empty answer is ignored. Roblox often sends no names: a name
 *  we know is never replaced by an empty one. */
export function updateTracking(state: Tracking, current: readonly FriendRef[], now: number, cap = GONE_MAX): Tracking {
  if (!current.length && state.snapshot.length) return state;
  const known = new Map([...state.gone, ...state.snapshot].map((f) => [f.id, f.name])), here = new Set(current.map((f) => f.id)), seen = new Set<number>();
  const gone = [...diffFriends(state.snapshot, current).map((m) => ({ ...m, at: now })), ...state.gone].filter((g) => !here.has(g.id) && !seen.has(g.id) && seen.add(g.id));
  return { snapshot: current.map((f) => ({ id: f.id, name: f.name || known.get(f.id) || "" })), gone: gone.slice(0, cap) };
}

/** What a visit does: the same, but when a big part of the list is missing at once, nothing is reported until the next visit says so too.
 *  Five people and a tenth of the list at once is more likely half an answer than half your friends. */
export function checkFriends(state: Tracking, current: readonly FriendRef[], now: number): Tracking {
  const missing = current.length ? diffFriends(state.snapshot, current).map((m) => m.id) : [];
  const doubtful = missing.length >= 5 && missing.length * 10 > state.snapshot.length && !missing.every((m) => state.held?.includes(m));
  return doubtful ? { snapshot: state.snapshot, gone: state.gone, held: missing } : updateTracking(state, current, now);
}

/** People you removed yourself never show up as "no longer your friend". */
export function forgetFriends(state: Tracking, ids: readonly number[]): Tracking {
  const drop = new Set(ids);
  return { ...state, snapshot: state.snapshot.filter((f) => !drop.has(f.id)), gone: state.gone.filter((g) => !drop.has(g.id)) };
}
export const dismissGone = (state: Tracking, user: number): Tracking => ({ ...state, gone: state.gone.filter((g) => g.id !== user) });
/** Undoes that. The list is newest first. */
export const restoreGone = (state: Tracking, entry: GoneEntry): Tracking => ({ ...state, gone: [...dismissGone(state, entry.id).gone, entry].sort((a, b) => b.at - a.at) });
