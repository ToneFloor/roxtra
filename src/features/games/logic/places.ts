// Places of an experience, the creator's other games, tab order, songs, friends and the avatar note. Pure.
import { byName } from "../../../core/format";
import { clip, count, dataRows, positiveId, rec, rows, str, time } from "./read";

export const placeIdFromPath = (path: string): number | null => positiveId(/\/games\/(\d+)/.exec(path)?.[1]);

export type Place = { id: number; name: string; isRootPlace: boolean; created: string; updated: string };
export type PlaceSort = "default" | "updated" | "created" | "name";
export type Order = "asc" | "desc";
/** `develop/v2/universes/{id}/places`. */
export function normalizePlaces(list: unknown): Place[] {
  const out = new Map<number, Place>();
  for (const raw of Array.isArray(list) ? list : []) {
    const p = rec(raw), id = positiveId(p?.id);
    if (p && id && !out.has(id)) out.set(id, { id, name: str(p.name) || `Place ${id}`, isRootPlace: p.isRootPlace === true, created: str(p.created), updated: str(p.updated) });
  }
  return [...out.values()];
}
export function sortPlaces(list: readonly Place[], sort: PlaceSort, order: Order): Place[] {
  if (sort === "default") return [...list].sort((a, b) => Number(b.isRootPlace) - Number(a.isRootPlace)); // the main place, then Roblox's order; it has no other way round
  const up = (a: Place, b: Place) => (sort === "name" ? byName(a.name, b.name) : (time(a[sort]) ?? 0) - (time(b[sort]) ?? 0));
  return [...list].sort(order === "asc" ? up : (a, b) => up(b, a));
}
export function filterPlaces(list: readonly Place[], q: string): Place[] {
  const find = q.trim().toLowerCase();
  return list.filter((p) => p.name.toLowerCase().includes(find));
}
/** `develop/v1/assets/latest-versions`. */
export function parseVersions(resp: unknown): Map<number, number> {
  const out = new Map<number, number>(), list = rec(resp)?.results;
  for (const raw of Array.isArray(list) ? list : []) {
    const r = rec(raw), id = positiveId(r?.assetId), version = positiveId(r?.versionNumber);
    if (id && version) out.set(id, version);
  }
  return out;
}

export type MiniGame = { universeId: number; placeId: number; name: string; visits: number };
/** The creator's other experiences, most visited first. */
export function creatorGames(resp: unknown, exceptUniverse: number, max = 12): MiniGame[] {
  const out: MiniGame[] = [];
  for (const raw of dataRows(resp) ?? []) {
    const r = rec(raw), universeId = positiveId(r?.id), placeId = positiveId(rec(r?.rootPlace)?.id);
    if (r && universeId && placeId && universeId !== exceptUniverse) out.push({ universeId, placeId, name: str(r.name), visits: count(r.placeVisits) ?? 0 });
  }
  return out.sort((a, b) => b.visits - a.visits).slice(0, max);
}

export type Song = { id: number; title: string; artist: string; seconds: number; art: number | null };
/** `music-discovery/v1/experience-songs`. The address says how many it wants; `max` only stops an answer that ignores it. */
export function parseSongs(resp: unknown, max = 20): Song[] {
  const known = new Set<number>();
  return rows(resp, "songs").flatMap((raw): Song[] => {
    const { assetId, title, artist, duration, albumArtAssetId } = rec(raw) ?? {}, id = positiveId(assetId);
    if (id === null || known.has(id)) return [];
    known.add(id);
    return [{ id, title: str(title) || `Song ${id}`, artist: str(artist), seconds: count(duration) ?? 0, art: positiveId(albumArtAssetId) }];
  }).slice(0, max);
}
export function songTime(sec: number): string {
  const all = Math.trunc(sec), rest = all % 60;
  return `${(all - rest) / 60}:${rest < 10 ? "0" : ""}${rest}`;
}

export function readOrder(saved: unknown): string[] {
  const ids: string[] = [];
  if (Array.isArray(saved)) for (const entry of saved) if (typeof entry === "string") ids.push(entry);
  return ids;
}
/** The tabs of this page: saved ones in the saved order, then the others as they stand. */
export function orderTabs(current: readonly string[], saved: readonly unknown[]): string[] {
  const wish = readOrder(saved), rank = (id: string) => { const at = wish.indexOf(id); return at < 0 ? wish.length : at; };
  return [...new Set(current)].sort((a, b) => rank(a) - rank(b)); // equal ranks keep the page's order
}
/** What to save: the order shown, and each saved tab this page lacks still behind the one it followed. */
export function keepAbsent(shown: readonly string[], saved: readonly unknown[]): string[] {
  const here = new Set(shown), front: string[] = [], behind = new Map([...here].map((id) => [id, [id]]));
  let group = front;
  for (const id of new Set(readOrder(saved))) { const own = behind.get(id); if (own) group = own; else group.push(id); }
  return [...front, ...[...behind.values()].flat()];
}
export function moveTab(order: readonly string[], id: string, target: string, side: "before" | "after"): string[] {
  const row = order.filter((tab) => tab !== id), at = row.indexOf(target); // moved to itself, it finds no target either
  if (at < 0) return order.slice();
  row.splice(side === "after" ? at + 1 : at, 0, id);
  return row;
}

export type FriendPlayed = { id: number; lastPlayed: string | null; ms: number };
/** `friends/v1/users/{id}/friendsWhoPlayed`, the latest first. Roblox writes its field names both ways. */
export function normalizeFriendsPlayed(resp: unknown): FriendPlayed[] {
  const out = new Map<number, FriendPlayed>();
  for (const raw of dataRows(resp) ?? []) {
    const r = rec(raw), id = positiveId(r?.friendUserId ?? r?.FriendUserId), at = str(r?.lastPlayedTimestamp ?? r?.LastPlayedTimestamp), ms = time(at);
    if (id && !out.has(id)) out.set(id, { id, lastPlayed: ms === null ? null : at, ms: ms ?? 0 });
  }
  return [...out.values()].sort((a, b) => b.ms - a.ms || a.id - b.id);
}

/** `avatar/v1/game-start-info`: the avatar type the game forces, null when players choose. */
export function parseStartType(resp: unknown): "R6" | "R15" | null {
  const type = rec(resp)?.gameAvatarType;
  return type === "MorphToR6" ? "R6" : type === "MorphToR15" ? "R15" : null;
}
/** `avatar/v1/users/{id}/avatar` */
export function parseAvatarType(resp: unknown): string | null {
  const { playerAvatarType: type } = rec(resp) ?? {};
  return typeof type === "string" && type !== "" ? type : null;
}
/** Only when both types are known and differ. */
export function avatarTypeNote(game: string | null, mine: string | null): string | null {
  const clash = (game === "R6" && mine === "R15") || (game === "R15" && mine === "R6");
  return clash ? `This game turns every avatar into ${game}. Yours is ${mine}, so it looks different, but only while you play.` : null;
}

/** A picture's description in one line, "" when it says nothing: Roblox puts the game's name there when the creator wrote none. */
export function usefulAlt(alt: string | null | undefined, gameName: string | null | undefined): string {
  const line = (alt ?? "").replace(/\s+/g, " ").trim(), bare = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  return bare(line) === bare(gameName ?? "") ? "" : clip(line, 1000); // a long paragraph; more would cover the picture
}
