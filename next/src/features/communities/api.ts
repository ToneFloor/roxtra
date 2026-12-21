// Every request of this area, once. Each says what it needs and how long the answer is good. A refusal is an ApiError with its status; an
// answer that can't be read is an error too, never an empty list.
import type { Ctx } from "../../core";
import { ApiError, read } from "./net";
import { hiddenOnly, merge, noFavorites, parseList, type Game, type Listed } from "./games";
import { parsePending, type Pending } from "./folders";
import { parseMine, type Mine } from "./list";
import { parseMe, parseRoles, type Me, type Role } from "./members";
import { count, id, image, listed, obj, rows, str } from "./parse";

const GROUPS = "https://groups.roblox.com/v1", GAMES = "https://games.roblox.com", THUMBS = "https://thumbnails.roblox.com/v1", ECONOMY = "https://economy.roblox.com/v1";
const MINUTE = 60_000;
export const statusOf = (e: unknown): number => (e instanceof ApiError ? e.status : 0);
/** Not for this viewer: logged out, or their role may not see it. */
export const isRefused = (e: unknown): boolean => [401, 403].includes(statusOf(e));
export const isAbort = (e: unknown): boolean => (e as Error | null)?.name === "AbortError";
export const sorry = (e: unknown, what = "this"): string => isRefused(e) ? "Your role cannot see this." : statusOf(e) === 429 ? "Roblox is limiting requests. Try again in a minute."
  : statusOf(e) ? `Roblox returned an error (${statusOf(e)}).` : `Could not load ${what} from Roblox.`;
/** null when Roblox refuses; every other problem stays an error. */
export const orHidden = async <T>(p: Promise<T>): Promise<T | null> => { try { return await p; } catch (e) { if (isRefused(e)) return null; throw e; } };

export const chunks = <T>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
export type Page = { readonly raw: unknown; readonly next: string | null };
const page = (raw: unknown): Page => ({ raw: listed(raw), next: str(obj(raw)["nextPageCursor"]) || null });
/** One page of a cursor list. */
export const readPage = (ctx: Ctx, url: string, cursor: string, o: { ttl?: number; private?: boolean } = {}): Promise<Page> =>
  read(ctx, cursor ? `${url}&cursor=${encodeURIComponent(cursor)}` : url, { parse: page, ttl: MINUTE, ...o });
/** Up to `max` pages. `capped`: there was more. A cursor that comes back ends the list instead of looping. */
export async function readAll<T>(ctx: Ctx, url: string, parse: (raw: unknown) => T[], max: number, o: { ttl?: number; private?: boolean; seen?(n: number): void } = {}): Promise<{ list: T[]; capped: boolean }> {
  const list: T[] = [], seen = new Set<string>();
  for (let cursor = "", n = 0; n < max; n++) {
    const p = await readPage(ctx, url, cursor, o);
    list.push(...parse(p.raw)); o.seen?.(list.length);
    if (!p.next || seen.has(p.next)) return { list, capped: false };
    seen.add(cursor = p.next);
  }
  return { list, capped: true };
}

// ── one community ──
export const created = (ctx: Ctx, gid: number): Promise<string> => read(ctx, `https://groups.roblox.com/v2/groups?groupIds=${gid}`, { ttl: 10 * MINUTE, keep: true, parse: (r) => str(rows(listed(r)).find((g) => id(g["id"]) === gid)?.["created"]) });
/** null: Roblox refuses, or sent something else. */
export const membership = async (ctx: Ctx, gid: number, me: number): Promise<Me | null> => orHidden(read(ctx, `${GROUPS}/groups/${gid}/membership`, { private: true, parse: (r) => parseMe(r, me) }));
export const roles = (ctx: Ctx, gid: number): Promise<Role[]> => read(ctx, `${GROUPS}/groups/${gid}/roles`, { ttl: 5 * MINUTE, parse: (r) => { const l = parseRoles(r); if (!l.length) throw new Error("No roles"); return l; } });
export const usersUrl = (gid: number, role = 0): string => `${GROUPS}/groups/${gid}/${role ? `roles/${role}/` : ""}users?limit=100&sortOrder=Desc`;
export const memberUrl = (gid: number, user: number): string => `${GROUPS}/groups/${gid}/users/${user}`;
/** null: this role may not see the funds. */
export const funds = (ctx: Ctx, gid: number): Promise<number | null> => orHidden(read(ctx, `${ECONOMY}/groups/${gid}/currency`, { private: true, ttl: MINUTE, parse: (r) => { const n = count(obj(r)["robux"]); if (n == null) throw new Error("No funds in the answer"); return n; } }));
/** Are the funds shown to every member? null: unknown. */
export const fundsPublic = (ctx: Ctx, gid: number): Promise<boolean | null> => read(ctx, `${GROUPS}/groups/${gid}/settings`, { private: true, parse: (r) => { const v = obj(r)["areGroupFundsVisible"]; return typeof v === "boolean" ? v : null; } }).catch(() => null);

// ── communities of a user ──
export const myCommunities = (ctx: Ctx, me: number, fresh = false): Promise<Map<number, Mine>> => read(ctx, `${GROUPS}/users/${me}/groups/roles?includeLocked=true`, { private: true, fresh, parse: (r) => parseMine(listed(r), me) });

/** Join requests the viewer is still waiting on. */
export const pendingRequests = (ctx: Ctx): Promise<Pending[]> => read(ctx, `${GROUPS}/user/groups/pending`, { private: true, parse: parsePending });

// ── experiences ──
const groupGames = (ctx: Ctx, gid: number, access: 1 | 2, pages: number, seen?: (n: number) => void) => readAll(ctx, `${GAMES}/v2/groups/${gid}/gamesV2?accessFilter=${access}&limit=50&sortOrder=Desc`, parseList, pages, { ttl: 2 * MINUTE, seen });
/** Up to 500. */
export const publicGames = (ctx: Ctx, gid: number) => groupGames(ctx, gid, 2, 10);
/** Up to 1,000 of each list. `seen` counts while it loads. */
export async function allGames(ctx: Ctx, gid: number, seen: (n: number) => void): Promise<{ all: Listed[]; hidden: Listed[]; capped: boolean }> {
  const [all, pub] = await Promise.all([groupGames(ctx, gid, 1, 20, seen), groupGames(ctx, gid, 2, 20)]);
  return { all: all.list, hidden: hiddenOnly(all.list, pub.list), capped: all.capped || pub.capped };
}
/** Pictures by id. Ids without one are left out; a failed request gives none. */
export async function pictures(ctx: Ctx, what: "games/icons?universeIds" | "groups/icons?groupIds" | "users/avatar-headshot?userIds", ids: readonly number[], size = "150x150", format = "Webp"): Promise<Map<number, string>> {
  const parts = await Promise.all(chunks(ids, 100).map((c) => read(ctx, `${THUMBS}/${what}=${c.join(",")}&size=${size}&format=${format}&isCircular=false`, { ttl: 5 * MINUTE, keep: true,
    parse: (r) => rows(listed(r)).flatMap((x) => { const url = x["state"] === "Completed" ? image(x["imageUrl"]) : null; return url ? [[id(x["targetId"]), url] as const] : []; }) }).catch(() => [])));
  return new Map(parts.flat());
}
/** Players now, visits, favourites and votes. What Roblox did not give stays null. Icons are loaded apart, for the rows on screen. */
export async function stats(ctx: Ctx, list: readonly Listed[], favorites = false): Promise<Game[]> {
  const parts = chunks([...new Set(list.map((g) => g.id))], 50), ask = (path: string, ids: readonly number[]) => read(ctx, `${GAMES}/v1/games${path}?universeIds=${ids.join(",")}`, { ttl: 2 * MINUTE, parse: listed }).catch((e) => { if (isAbort(e)) throw e; return null; });
  const [details, votes] = await Promise.all([Promise.all(parts.map((c) => ask("", c))), Promise.all(parts.map((c) => ask("/votes", c)))]);
  const extra = new Map<number, number>();
  if (favorites) await Promise.all(noFavorites(details, parts.flatMap((c, i) => (details[i] ? c : []))).slice(0, 30).map((x) => // rare: details without a count
    read(ctx, `${GAMES}/v1/games/${x}/favorites/count`, { ttl: 5 * MINUTE, parse: (r) => count(obj(r)["favoritesCount"]) }).then((n) => { if (n != null) extra.set(x, n); }, () => {})));
  return merge(list, details, votes, [], extra);
}

// ── views ──
/** The same feature, but what it asks for ends with `signal`: closing a window cancels its requests. */
export const within = (ctx: Ctx, signal: AbortSignal): Ctx => ({ ...ctx, signal: AbortSignal.any([ctx.signal, signal]) });
/** Pictures for rows as they are drawn. Everything asked for within one moment goes in one request. */
export function lazyPictures(ctx: Ctx, what: Parameters<typeof pictures>[1], size?: string): (id: number) => Promise<string | null> {
  const asked = new Map<number, Promise<string | null>>();
  let ids: number[] = [], batch: Promise<Map<number, string>> | null = null;
  return (x) => {
    let p = asked.get(x);
    if (!p) {
      ids.push(x);
      batch ??= new Promise((r) => { setTimeout(r, 40); }).then(() => { const now = ids; ids = []; batch = null; return pictures(ctx, what, now, size); });
      asked.set(x, p = batch.then((m) => m.get(x) ?? null));
    }
    return p;
  };
}
