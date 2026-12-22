// The servers you joined with ROXTRA's buttons. Shape and limits are 0.8.0's: { "<place>": [{ id, t }] }, newest first.
// Adapted from RoValra (GPL-3.0) content/features/games/serverlist/recentservers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { isServerId, rows, type Srv } from "./model.shared";

export const RECENT_KEY = "roxtra.servers.recent", RECENT_PER_PLACE = 15, RECENT_PLACES = 40;
export type RecentEntry = { id: string; t: number };
export type RecentState = Record<string, RecentEntry[]>;

export function normalizeRecent(raw: unknown): RecentState {
  const out: RecentState = {};
  for (const [place, list] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    if (!/^\d+$/.test(place)) continue;
    const seen = new Map<string, RecentEntry>();
    for (const { id, t } of rows(list)) if (isServerId(id) && typeof t === "number" && Number.isFinite(t) && !seen.has(id)) seen.set(id, { id, t });
    if (seen.size) out[place] = [...seen.values()].sort((a, b) => b.t - a.t).slice(0, RECENT_PER_PLACE);
  }
  return out;
}
export function addRecent(state: RecentState, placeId: number, serverId: string, now: number): RecentState {
  if (!Number.isInteger(placeId) || placeId <= 0 || !isServerId(serverId)) return state;
  const next: RecentState = { ...state, [placeId]: [{ id: serverId, t: now }, ...(state[placeId] ?? []).filter((e) => e.id !== serverId)].slice(0, RECENT_PER_PLACE) };
  const keep = Object.entries(next).sort(([, a], [, b]) => (b[0]?.t ?? 0) - (a[0]?.t ?? 0)).slice(0, RECENT_PLACES);
  return Object.keys(next).length > RECENT_PLACES ? Object.fromEntries(keep) : next;
}
/** Without a server: all of this game. */
export function removeRecent(state: RecentState, placeId: number, serverId?: string): RecentState {
  const { [placeId]: list, ...rest } = state;
  if (!list) return state;
  const left = serverId === undefined ? [] : list.filter((e) => e.id !== serverId);
  return left.length ? { ...rest, [placeId]: left } : rest;
}
/** `live`: the server as loaded now. Without it there is no Rejoin: it may be gone. */
export function recentRows(entries: readonly RecentEntry[], pool: readonly Srv[]): (RecentEntry & { live: Srv | null })[] {
  const by = new Map(pool.map((s) => [s.id, s]));
  return entries.map((e) => ({ ...e, live: by.get(e.id) ?? null }));
}
/** What is stored, for a change to it. Something we can't read is never saved over. */
export function openRecent(raw: unknown): RecentState {
  if (raw !== undefined && (raw === null || typeof raw !== "object" || Array.isArray(raw))) throw new Error("Recent servers can't be read");
  return normalizeRecent(raw);
}
