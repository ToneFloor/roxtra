// The servers you joined through ROXTRA, per game, newest first: the saved shape, its limits and every change. No page, no network.
import { isServerId, rows, type Srv } from "./model.shared";

export const RECENT_KEY = "roxtra.servers.recent", RECENT_PER_PLACE = 15, RECENT_PLACES = 40;
export type RecentEntry = { id: string; t: number };
export type RecentState = Record<string, RecentEntry[]>;

const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** The games joined last. */
const newest = (games: readonly [string, RecentEntry[]][]): RecentState => Object.fromEntries([...games].sort((a, b) => b[1][0]!.t - a[1][0]!.t).slice(0, RECENT_PLACES));

export function normalizeRecent(raw: unknown): RecentState {
  if (!isPlain(raw)) return {};
  return newest(Object.entries(raw).flatMap(([place, saved]): [string, RecentEntry[]][] => {
    const kept = new Map<string, RecentEntry>();
    for (const { id, t } of rows(saved)) if (isServerId(id) && typeof t === "number" && Number.isFinite(t) && !kept.has(id)) kept.set(id, { id, t });
    const list = [...kept.values()].sort((a, b) => b.t - a.t).slice(0, RECENT_PER_PLACE);
    return /^\d+$/.test(place) && list.length ? [[place, list]] : [];
  }));
}
/** For a change: what we don't understand is never written over. */
export function openRecent(raw: unknown): RecentState {
  if (raw !== undefined && !isPlain(raw)) throw new Error("Recent servers can't be read");
  return normalizeRecent(raw);
}

export function addRecent(state: RecentState, placeId: number, serverId: string, t: number): RecentState {
  if (!Number.isSafeInteger(placeId) || placeId <= 0 || !isServerId(serverId)) return state;
  const list = [{ id: serverId, t }, ...(state[placeId] ?? []).filter((e) => e.id !== serverId)].sort((a, b) => b.t - a.t).slice(0, RECENT_PER_PLACE);
  return newest(Object.entries({ ...state, [placeId]: list }));
}
export function removeRecent(state: RecentState, placeId: number, serverId?: string): RecentState {
  const { [placeId]: list, ...others } = state;
  if (!list) return state;
  const left = serverId === undefined ? [] : list.filter((e) => e.id !== serverId);
  return left.length === list.length ? state : left.length ? { ...state, [placeId]: left } : others;
}
export function recentRows(entries: readonly RecentEntry[], pool: readonly Srv[]): (RecentEntry & { live: Srv | null })[] {
  const loaded = new Map(pool.map((s) => [s.id, s]));
  return entries.map((e) => ({ ...e, live: loaded.get(e.id) ?? null }));
}
