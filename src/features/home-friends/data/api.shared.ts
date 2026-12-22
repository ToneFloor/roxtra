// What this area reads from Roblox beyond core's shared lookups. Loaded once per page, so Home's parts share one answer.
import type { Ctx } from "../../../core";
import { experience, person, presence, thumb, type Person, type Presence as Doing } from "../../../core/lookups";
import { read, type Life } from "../../../core/net";
import { normalizeFriends } from "../friends/bulk-run";
import { parsePlaceNames, PlaceNames } from "../home/row-model";
import { presenceMap, type Presence } from "./presence";
import { chunk, isObj, num, text } from "./read";

export type { Person } from "../../../core/lookups";
/** Core sends single questions in groups of 100. What Roblox left out, or what failed, is missing in the map: unknown, never "gone". */
const many = async <T>(ids: readonly number[], ask: (id: number) => Promise<T | null>): Promise<Map<number, T>> => {
  const got = await Promise.all(ids.map((i) => ask(i).catch(() => null)));
  return new Map(ids.flatMap((i, n) => { const v = got[n]; return v == null ? [] : [[i, v] as const]; }));
};
export const people = (life: Life, ids: readonly number[]): Promise<Map<number, Person>> => many(ids, (i) => person(life, i));
/** "Ann (@ann)". The id when Roblox gives no name: never a made up one. */
export const fullName = (p: Person | null | undefined, id: number): string => !p ? `User ${id}` : p.displayName !== p.name ? `${p.displayName} (@${p.name})` : `@${p.name}`;

const plain = (p: Doing): Presence => ({ ...p, placeId: p.placeId ?? 0, rootPlaceId: p.rootPlaceId ?? 0, universeId: p.universeId ?? 0, gameId: p.gameId ?? "", lastOnline: p.lastOnline ?? "" });
export const presences = (life: Life, ids: readonly number[]): Promise<Map<number, Presence>> => many(ids, (i) => presence(life, i).then((p) => p && plain(p)));
/** The same without the shared answer of the last 20 seconds: for when we know it is out of date. */
export const presencesNow = (life: Life, ids: readonly number[]): Promise<Map<number, Presence>> =>
  read(life, "https://presence.roblox.com/v1/presence/users", { body: { userIds: ids }, parse: (v) => presenceMap([v]), maxAge: 0 });

const places = new PlaceNames();
/** Names of places inside games. An unknown one is just missing. */
export async function placeNames(life: Life, ids: readonly number[]): Promise<Map<number, string>> {
  const need = places.missing(ids, Date.now());
  await Promise.all(chunk(need, 50).map((part) => read(life, `https://games.roblox.com/v1/games/multiget-place-details?${part.map((i) => `placeIds=${i}`).join("&")}`, { parse: parsePlaceNames }).then((got) => places.put(part, got, Date.now()), () => {})));
  return new Map(ids.flatMap((i) => { const n = places.get(i, Date.now()); return n ? [[i, n]] : []; }));
}

export type Game = { name: string; playing: number | null };
export const games = (life: Life, universes: readonly number[]): Promise<Map<number, Game>> =>
  many(universes, (u) => experience(life, u).then((r) => r && { name: text(r["name"]).trim(), playing: typeof r["playing"] === "number" && r["playing"] >= 0 ? r["playing"] : null }));

export const headshot = (ctx: Ctx, user: number): Promise<string | null> => thumb(ctx, "users/avatar-headshot", user).catch(() => null);
export const gameIcon = (ctx: Ctx, universe: number): Promise<string | null> => thumb(ctx, "games/icons", universe).catch(() => null);

export const parseFriends = (raw: unknown): { id: number; name: string }[] => {
  if (!isObj(raw) || !Array.isArray(raw["data"])) throw new Error("no friends list");
  return normalizeFriends(raw["data"]).map((f) => ({ id: f.id, name: f.displayName.trim() }));
};
/** The viewer's whole friends list. Rejects when Roblox's answer is not one. Names in it have been empty since December 2026: use `people`. */
export const friendsOf = (life: Life, me: number, fresh = false): Promise<{ id: number; name: string }[]> =>
  read(life, `https://friends.roblox.com/v1/users/${me}/friends`, { private: true, fresh, parse: parseFriends });
