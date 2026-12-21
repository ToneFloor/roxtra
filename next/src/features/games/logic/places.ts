// Places of an experience, the creator's other games, tab order, songs, friends and the avatar note. Pure.
// Adapted from RoValra (GPL-3.0) content/features/games/tab/Subplaces.js and friendsPlayed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// orderTabs and songTime derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
import { count, dataRows, positiveId, rec, rows, str, time } from "./read";

export const placeIdFromPath = (path: string): number | null => positiveId(/\/games\/(\d+)/.exec(path)?.[1]);

export type Place = { id: number; name: string; isRootPlace: boolean; created: string; updated: string };
export type PlaceSort = "default" | "updated" | "created" | "name";
export type Order = "asc" | "desc";

/** Rows of `develop/v2/universes/{id}/places`: bad rows and double ids dropped. */
export function normalizePlaces(list: unknown): Place[] {
  const out = new Map<number, Place>();
  for (const raw of Array.isArray(list) ? list : []) {
    const r = rec(raw), id = positiveId(r?.id);
    if (r && id && !out.has(id)) out.set(id, { id, name: str(r.name) || `Place ${id}`, isRootPlace: r.isRootPlace === true, created: str(r.created), updated: str(r.updated) });
  }
  return [...out.values()];
}
/** "default" is the main place first, then Roblox's order; asc turns that around. Never mutates. */
export function sortPlaces(list: readonly Place[], sort: PlaceSort, order: Order): Place[] {
  const m = order === "asc" ? 1 : -1, at = (v: string) => time(v) ?? 0;
  if (sort === "updated" || sort === "created") return [...list].sort((a, b) => (at(a[sort]) - at(b[sort])) * m);
  if (sort === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name) * m);
  const out = [...list].sort((a, b) => Number(b.isRootPlace) - Number(a.isRootPlace));
  return order === "asc" ? out.reverse() : out;
}
export function filterPlaces(list: readonly Place[], q: string): Place[] {
  const t = q.trim().toLowerCase();
  return list.filter((p) => !t || p.name.toLowerCase().includes(t));
}
/** `thumbnails/v1/places/gameicons`: place id -> finished picture on Roblox's own file server. */
export function parseIcons(resp: unknown): Map<number, string> {
  return new Map((dataRows(resp) ?? []).flatMap((raw) => {
    const r = rec(raw), id = positiveId(r?.targetId), url = r?.imageUrl;
    return id && r?.state === "Completed" && typeof url === "string" && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(url) ? [[id, url] as const] : [];
  }));
}
/** `POST develop/v1/assets/latest-versions`: place id -> version number. */
export function parseVersions(resp: unknown): Map<number, number> {
  const out = new Map<number, number>();
  const list = rec(resp)?.results;
  for (const raw of Array.isArray(list) ? list : []) {
    const r = rec(raw), id = positiveId(r?.assetId), v = positiveId(r?.versionNumber);
    if (id && v) out.set(id, v);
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
/** `apis/music-discovery/v1/experience-songs`. */
export function parseSongs(resp: unknown, max = 6): Song[] {
  const out = new Map<number, Song>();
  for (const raw of rows(resp, "songs")) {
    const r = rec(raw), id = positiveId(r?.assetId);
    if (r && id && !out.has(id)) out.set(id, { id, title: str(r.title) || `Track ${id}`, artist: str(r.artist), seconds: count(r.duration) ?? 0, art: positiveId(r.albumArtAssetId) });
  }
  return [...out.values()].slice(0, max);
}
/** 237 -> "3:57". */
export const songTime = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

// ── tab order ──
/** What is saved, or nothing when a page script put something else there. */
export const readOrder = (saved: unknown): string[] => (Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string") : []);
/** Tab ids in the saved order; new tabs keep their page order after the known ones; ids not on this page are left out. */
export const orderTabs = (current: readonly string[], saved: readonly unknown[]): string[] =>
  [...new Set([...readOrder(saved).filter((id) => current.includes(id)), ...current])];
/** The order to save: the shown tabs as they are now, and every absent tab still behind the one it followed. */
export function keepAbsent(shown: readonly string[], saved: readonly unknown[]): string[] {
  const out = [...shown], old = readOrder(saved);
  old.forEach((id, i) => {
    if (out.includes(id)) return;
    const before = old.slice(0, i).reverse().find((x) => out.includes(x));
    out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, id);
  });
  return out;
}
/** `id` moved right before or right after `target`. */
export function moveTab(order: readonly string[], id: string, target: string, side: "before" | "after"): string[] {
  if (id === target || !order.includes(target)) return [...order];
  const out = order.filter((x) => x !== id);
  out.splice(out.indexOf(target) + (side === "after" ? 1 : 0), 0, id);
  return out;
}

// ── friends who played ──
export type FriendPlayed = { id: number; lastPlayed: string | null; ms: number };
/** `friends/v1/users/{uid}/friendsWhoPlayed`: newest first, undated last, bad and double rows dropped. */
export function normalizeFriendsPlayed(resp: unknown): FriendPlayed[] {
  const out = new Map<number, FriendPlayed>();
  for (const raw of dataRows(resp) ?? []) {
    const r = rec(raw), id = positiveId(r?.friendUserId ?? r?.FriendUserId);
    if (!id || out.has(id)) continue;
    const at = str(r?.lastPlayedTimestamp ?? r?.LastPlayedTimestamp), ms = time(at);
    out.set(id, { id, lastPlayed: ms === null ? null : at, ms: ms ?? 0 });
  }
  return [...out.values()].sort((a, b) => b.ms - a.ms || a.id - b.id);
}

/** `avatar/v1/game-start-info`: the type the game forces, or null when players choose or the answer is unreadable. */
export const parseStartType = (resp: unknown): "R6" | "R15" | null => { const t = rec(resp)?.gameAvatarType; return t === "MorphToR6" ? "R6" : t === "MorphToR15" ? "R15" : null; };
/** `avatar/v1/users/{id}/avatar`: only its type. */
export const parseAvatarType = (resp: unknown): string | null => str(rec(resp)?.playerAvatarType) || null;
/** Only when the game forces a type and yours is the other one. */
export function avatarTypeNote(game: string | null, mine: string | null): string | null {
  const known = (t: string | null) => t === "R6" || t === "R15";
  return known(game) && known(mine) && game !== mine ? `This game uses ${game}, so your ${mine} avatar will change while you play.` : null;
}

/** A picture's description worth showing: not empty and not just the game's own name. */
export function usefulAlt(alt: string | null | undefined, gameName: string | null | undefined): string {
  const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim(), a = clean(alt);
  return a.toLowerCase() === clean(gameName).toLowerCase() ? "" : a.slice(0, 1000);
}
