// The servers this account joined through ROXTRA, for each game, newest first: the saved form, its limits and every change to it.
import { isServerId, rows, type Srv } from "./model.shared";

export const RECENT_KEY = "roxtra.servers.recent";
/** The setting's text promises this number. */
export const RECENT_PER_PLACE = 15;
/** Lower would delete saved data. */
export const RECENT_PLACES = 40;
type Entry = { id: string; /** When it was joined, ms. */ t: number };
/** By place id. */
export type RecentState = Record<string, Entry[]>;

const plain = (v: unknown): v is object => !!v && typeof v === "object" && !Array.isArray(v);
function tidy(list: unknown): Entry[] {
  const all = new Map<string, Entry>();
  for (const { id, t } of rows(list)) if (isServerId(id) && !all.has(id) && typeof t === "number" && Number.isFinite(t)) all.set(id, { id, t });
  return [...all.values()].sort((a, b) => b.t - a.t).slice(0, RECENT_PER_PLACE);
}
/** For showing: what is damaged is left out. */
export const normalizeRecent = (raw: unknown): RecentState => plain(raw)
  ? Object.fromEntries(Object.entries(raw).filter(([place]) => /^\d+$/.test(place)).map(([place, list]) => [place, tidy(list)] as const).filter(([, list]) => list.length)
    .sort(([, a], [, b]) => b[0]!.t - a[0]!.t).slice(0, RECENT_PLACES)) : {};
/** For a change. Throws on what is no such list, so that nothing is written over it. */
export function openRecent(raw: unknown): RecentState {
  if (raw !== undefined && !plain(raw)) throw new Error("The recent servers can't be read");
  return normalizeRecent(raw);
}

// The same object back: nothing changed, and the store writes nothing.
/** It stands where its time belongs: "Undo" brings back an old one. */
export const addRecent = (state: RecentState, placeId: number, serverId: string, t: number): RecentState =>
  Number.isSafeInteger(placeId) && placeId > 0 && isServerId(serverId) && Number.isFinite(t) ? normalizeRecent({ ...state, [placeId]: [{ id: serverId, t }, ...state[placeId] ?? []] }) : state;
/** Without a server: the whole game. */
export function removeRecent(state: RecentState, placeId: number, serverId?: string): RecentState {
  const had = state[placeId], left = serverId === undefined ? [] : had?.filter((e) => e.id !== serverId) ?? [];
  if (!had || left.length === had.length) return state;
  const next: RecentState = { ...state, [placeId]: left };
  if (!left.length) delete next[placeId];
  return next;
}
/** `live` null: not in the loaded lists. It may still run, but nobody knows. */
export function recentRows(entries: readonly Entry[], pool: readonly Srv[]): (Entry & { live: Srv | null })[] {
  return entries.map(({ id, t }) => ({ id, t, live: pool.find((s) => s.id === id) ?? null }));
}
