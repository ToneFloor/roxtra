// Every Roblox request this area only reads with. Loaded once per page, so Home's parts share one answer.
// People and statuses are asked 100 at a time. What failed stays unknown: nobody turns an error into an empty list.
import type { Ctx } from "../../../core";
import { read, thumb } from "../../../core/net";
import { parsePlaceNames, PlaceNames } from "../home/row-model";
import { presenceMap, type Presence } from "./presence";
import { chunk, isObj, num, text } from "./read";

type Live = Pick<Ctx, "signal">;
/** `name` is the @username. Empty strings when Roblox sent none. */
export type Person = { id: number; name: string; displayName: string; banned: boolean };
export type Game = { id: number; name: string; playing: number | null };

const all = async <T>(ids: readonly number[], size: number, load: (part: number[]) => Promise<ReadonlyMap<number, T>>): Promise<Map<number, T>> => {
  const out = new Map<number, T>(), done = await Promise.allSettled(chunk([...new Set(ids)], size).map(load));
  for (const d of done) if (d.status === "fulfilled") for (const [k, v] of d.value) out.set(k, v);
  const bad = done.find((d) => d.status === "rejected");
  if (bad && !out.size) throw (bad as PromiseRejectedResult).reason;
  return out;
};
const rows = (raw: unknown): Record<string, unknown>[] => { if (!isObj(raw) || !Array.isArray(raw["data"])) throw new Error("no list"); return raw["data"].filter(isObj); };

// ── people ──
export const parsePeople = (raw: unknown): Map<number, Person> => new Map(rows(raw).filter((r) => num(r["id"])).map((r) => [num(r["id"]), { id: num(r["id"]), name: text(r["name"]).trim(), displayName: text(r["displayName"]).trim(), banned: r["isBanned"] === true || r["isDeleted"] === true }]));
const known = new Map<number, Person>();
/** Names by id, from the users service: the friends list has sent empty names since December 2026. Someone Roblox left out is missing in the map. */
export async function people(ctx: Live, ids: readonly number[]): Promise<Map<number, Person>> {
  const need = ids.filter((i) => !known.has(i));
  if (need.length) for (const [i, p] of await all(need, 100, (part) => read(ctx, "https://users.roblox.com/v1/users", { body: { userIds: part, excludeBannedUsers: false }, parse: parsePeople }))) known.set(i, p);
  return new Map(ids.flatMap((i) => { const p = known.get(i); return p ? [[i, p]] : []; }));
}
/** "Ann (@ann)". The id when Roblox gives no name: never a made up one. */
export const fullName = (p: Person | undefined, id: number): string => !p || !(p.name || p.displayName) ? `User ${id}` : p.displayName && p.displayName !== p.name ? `${p.displayName}${p.name ? ` (@${p.name})` : ""}` : `@${p.name}`;

// ── what they are doing ──
export const presences = (ctx: Live, ids: readonly number[], fresh = false): Promise<Map<number, Presence>> =>
  all(ids, 100, (part) => read(ctx, "https://presence.roblox.com/v1/presence/users", { body: { userIds: part }, private: true, ttl: 20_000, fresh, parse: (raw) => { if (!isObj(raw) || !Array.isArray(raw["userPresences"])) throw new Error("no list"); return presenceMap([raw]); } }));

const places = new PlaceNames();
/** Names of places inside games. An unknown one is just missing. */
export async function placeNames(ctx: Live, ids: readonly number[]): Promise<Map<number, string>> {
  const need = places.missing(ids, Date.now());
  await Promise.all(chunk(need, 50).map((part) => read(ctx, `https://games.roblox.com/v1/games/multiget-place-details?${part.map((i) => `placeIds=${i}`).join("&")}`, { parse: parsePlaceNames }).then((got) => places.put(part, got, Date.now()), () => {})));
  return new Map(ids.flatMap((i) => { const n = places.get(i, Date.now()); return n ? [[i, n]] : []; }));
}

// ── games and pictures ──
const parseGames = (raw: unknown): Map<number, Game> => new Map(rows(raw).filter((r) => num(r["id"])).map((r) => [num(r["id"]), { id: num(r["id"]), name: text(r["name"]).trim(), playing: typeof r["playing"] === "number" && r["playing"] >= 0 ? r["playing"] : null }]));
export const games = (ctx: Live, universes: readonly number[]): Promise<Map<number, Game>> => all(universes, 50, (part) => read(ctx, `https://games.roblox.com/v1/games?universeIds=${part.join(",")}`, { parse: parseGames }));

export const headshot = (ctx: Ctx, user: number): Promise<string | null> => thumb(ctx, "users/avatar-headshot", user, "150x150").catch(() => null);
export const gameIcon = (ctx: Ctx, universe: number): Promise<string | null> => thumb(ctx, "games/icons", universe, "150x150").catch(() => null);

// ── the viewer's friends ──
/** The whole list. Rejects when Roblox's answer is not one. Names in it may be empty: use `people`. */
export const friendIds = (ctx: Live, me: number, fresh = false): Promise<{ id: number; name: string }[]> =>
  read(ctx, `https://friends.roblox.com/v1/users/${me}/friends`, { private: true, fresh, parse: (raw) => rows(raw).filter((r) => num(r["id"])).map((r) => ({ id: num(r["id"]), name: text(r["name"]).trim() || text(r["displayName"]).trim() })) });
