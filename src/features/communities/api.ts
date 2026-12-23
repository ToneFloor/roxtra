// Every request of this area, once. Each says what it needs and how long the answer is good. A refusal is an ApiError with its status; an
// answer that can't be read is an error too, never an empty list.
import { passes } from "../../core/again";
import { ApiError, pages, read, type Life } from "../../core/net";
import { hiddenOnly, merge, noFavorites, parseList, type Game, type Listed } from "./games";
import { parsePending, type Pending } from "./folders";
import { parseMine, type Mine } from "./list";
import { parseMe, parseOnline, parseRoles, type Me, type Role } from "./members";
import { outgoing } from "./money";
import { count, id, isObj, listed, obj, rows, str } from "./parse";
import { parseRevenue, type Revenue } from "./public";
import { flatten, type Perms } from "./roles";

const GROUPS = "https://groups.roblox.com/v1", GAMES = "https://games.roblox.com", ECONOMY = "https://economy.roblox.com/v1";
const MINUTE = 60_000;
export const statusOf = (e: unknown): number => (e instanceof ApiError ? e.status : 0);
/** Not for this viewer: logged out, or their role may not see it. */
export const isRefused = (e: unknown): boolean => [401, 403].includes(statusOf(e));
export const isAbort = (e: unknown): boolean => (e as Error | null)?.name === "AbortError";
export const sorry = (e: unknown, what = "this"): string => isRefused(e) ? "Your role cannot see this." : statusOf(e) === 429 ? "Roblox is limiting requests. Try again in a minute."
  : statusOf(e) ? `Roblox returned an error (${statusOf(e)}).` : `Couldn't load ${what} from Roblox.`;
/** null when Roblox refuses; every other problem stays an error. */
export const orHidden = async <T>(p: Promise<T>): Promise<T | null> => { try { return await p; } catch (e) { if (isRefused(e)) return null; throw e; } };

export const chunks = <T>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
export type Page = { readonly raw: unknown; readonly next: string | null };
const page = (raw: unknown): Page => ({ raw: listed(raw), next: str(obj(raw)["nextPageCursor"]) || null });
/** One page of a cursor list. */
export const readPage = (life: Life, url: string, cursor: string, o: { maxAge?: number; private?: boolean; retry?: boolean } = {}): Promise<Page> =>
  read(life, cursor ? `${url}&cursor=${encodeURIComponent(cursor)}` : url, { parse: page, maxAge: MINUTE, ...o });
/** Up to `max` pages. `capped`: there may be more. A page that fails makes the whole list fail: half a list would look like all of it. */
export async function readAll<T>(life: Life, url: string, parse: (raw: unknown) => T[], max: number, o: { maxAge?: number; private?: boolean; seen?(n: number): void } = {}): Promise<{ list: T[]; capped: boolean }> {
  const { seen, ...rest } = o;
  let n = 0;
  const r = await pages<T>(life, (c) => (c ? `${url}&cursor=${encodeURIComponent(c)}` : url), { maxAge: MINUTE, ...rest, max, parse: (raw) => { const p = page(raw); return { items: parse(p.raw), next: p.next }; }, onPage: (items) => seen?.(n += items.length) });
  if (r.error) throw r.error;
  return { list: r.items, capped: !r.complete };
}

// ── one community ──
export const created = (life: Life, gid: number): Promise<string> => read(life, `https://groups.roblox.com/v2/groups?groupIds=${gid}`, { maxAge: 10 * MINUTE, keep: true, parse: (r) => str(rows(listed(r)).find((g) => id(g["id"]) === gid)?.["created"]) });
/** null: Roblox refuses, or sent something else. */
export const membership = async (life: Life, gid: number, me: number): Promise<Me | null> => orHidden(read(life, `${GROUPS}/groups/${gid}/membership`, { private: true, parse: (r) => parseMe(r, me) }));
export const roles = (life: Life, gid: number): Promise<Role[]> => read(life, `${GROUPS}/groups/${gid}/roles`, { maxAge: 5 * MINUTE, parse: (r) => { const l = parseRoles(r); if (!l.length) throw new Error("No roles"); return l; } });
export const usersUrl = (gid: number, role = 0): string => `${GROUPS}/groups/${gid}/${role ? `roles/${role}/` : ""}users?limit=100&sortOrder=Desc`;
export const memberUrl = (gid: number, user: number): string => `${GROUPS}/groups/${gid}/users/${user}`;
/** What a role may do. null: Roblox does not show it to this viewer, or there was nothing in it. */
export const permissions = (life: Life, gid: number, role: number): Promise<Perms | null> => orHidden(read(life, `${GROUPS}/groups/${gid}/roles/${role}/permissions`, { private: true, maxAge: 5 * MINUTE, retry: false, parse: flatten })).then((p) => (p && Object.keys(p).length ? p : null));
/** The audit log, newest first. `type`: one kind of action. */
export const auditPage = (life: Life, gid: number, type: string, cursor: string): Promise<Page> => readPage(life, `${GROUPS}/groups/${gid}/audit-log?limit=100&sortOrder=Desc${type ? `&actionType=${encodeURIComponent(type)}` : ""}`, cursor, { private: true, retry: false });
/** An answer without a single amount is unreadable, never "R$ 0". */
const amounts = (r: unknown): Record<string, unknown> => { if (!isObj(r) || !Object.values(r).some(Number.isFinite)) throw new Error("No amounts in the answer"); return r; };
/** null: this role may not see it. */
export const groupRevenue = (life: Life, gid: number, period: "Day" | "Week" | "Month" | "Year"): Promise<Revenue | null> => orHidden(read(life, `${ECONOMY}/groups/${gid}/revenue/summary/${period.toLowerCase()}`, { private: true, maxAge: MINUTE, parse: (r) => parseRevenue(outgoing(amounts(r))) }));
/** The viewer's own totals: every kind of income and spending with its Robux. */
export const myTotals = (life: Life, me: number, period: string): Promise<Record<string, unknown>> => read(life, `https://apis.roblox.com/transaction-records/v1/users/${me}/transaction-totals?timeFrame=${period}&transactionType=summary`, { private: true, maxAge: 2 * MINUTE, retry: false, parse: (r) => outgoing(amounts(r)) });
/** One page of the community's transactions, as Roblox sends it (`limit`: 10, 25, 50 or 100). null: this role may not see them. */
export const groupTransactions = (life: Life, gid: number, type: string, cursor: string, limit = 100): Promise<Page | null> => orHidden(readPage(life, `https://apis.roblox.com/transaction-records/v1/groups/${gid}/transactions?transactionType=${encodeURIComponent(type)}&limit=${limit}&sortOrder=Desc`, cursor, { private: true, retry: false }));
/** User id to ISO time, for the ones Roblox tells. */
export const lastOnline = async (life: Life, ids: readonly number[]): Promise<Map<number, string>> => new Map((await Promise.all(chunks(ids, 100).map((c) =>
  read(life, "https://presence.roblox.com/v1/presence/users", { body: { userIds: c }, retry: false, parse: parseOnline })))).flatMap((m) => [...m]));
/** null: this role may not see the funds. */
export const funds = (life: Life, gid: number): Promise<number | null> => orHidden(read(life, `${ECONOMY}/groups/${gid}/currency`, { private: true, maxAge: MINUTE, parse: (r) => { const n = count(obj(r)["robux"]); if (n == null) throw new Error("No funds in the answer"); return n; } }));
/** Are the funds shown to every member? null: Roblox does not say. */
export const fundsPublic = (life: Life, gid: number): Promise<boolean | null> => read(life, `${GROUPS}/groups/${gid}/settings`, { private: true, parse: (r) => { const v = obj(r)["areGroupFundsVisible"]; return typeof v === "boolean" ? v : null; } }).catch((e: unknown) => { if (passes(e)) throw e; return null; });

// ── communities of a user ──
export const myCommunities = (life: Life, me: number, fresh = false): Promise<Map<number, Mine>> => read(life, `${GROUPS}/users/${me}/groups/roles?includeLocked=true`, { private: true, fresh, parse: (r) => parseMine(listed(r), me) });

/** Join requests the viewer is still waiting on. */
export const pendingRequests = (life: Life): Promise<Pending[]> => read(life, `${GROUPS}/user/groups/pending`, { private: true, parse: parsePending });

// ── experiences ──
const groupGames = (life: Life, gid: number, access: 1 | 2, pages: number, seen?: (n: number) => void) => readAll(life, `${GAMES}/v2/groups/${gid}/gamesV2?accessFilter=${access}&limit=50&sortOrder=Desc`, parseList, pages, { maxAge: 2 * MINUTE, seen });
/** Up to 500. */
export const publicGames = (life: Life, gid: number) => groupGames(life, gid, 2, 10);
/** Up to 1,000 of each list. `seen` counts while it loads. */
export async function allGames(life: Life, gid: number, seen: (n: number) => void): Promise<{ all: Listed[]; hidden: Listed[]; capped: boolean }> {
  const [all, pub] = await Promise.all([groupGames(life, gid, 1, 20, seen), groupGames(life, gid, 2, 20)]);
  return { all: all.list, hidden: hiddenOnly(all.list, pub.list), capped: all.capped || pub.capped };
}
export type Owner = { readonly type: "user" | "group"; readonly id: number };
/** Up to 200 experiences of an owner. The creator list has the private ones too; when Roblox refuses it, the public list. Any other problem is an error: "public only" would be a wrong answer. */
export async function owned(life: Life, o: Owner): Promise<{ list: Listed[]; capped: boolean; publicOnly: boolean }> {
  try { return { ...(await readAll(life, `https://develop.roblox.com/v1/${o.type === "user" ? "user" : `groups/${o.id}`}/universes?limit=50&sortOrder=Desc`, parseList, 4, { maxAge: 5 * MINUTE, private: true })), publicOnly: false }; }
  catch (e) { const s = statusOf(e); if (s < 400 || s >= 500 || s === 429) throw e; }
  return { ...(await readAll(life, `${GAMES}/v2/${o.type}s/${o.id}/games?accessFilter=2&limit=50&sortOrder=Asc`, parseList, 4, { maxAge: 5 * MINUTE })), publicOnly: true };
}
/** Players now, visits, favourites and votes. What Roblox did not give stays null; `lost` hears of each request that failed. Icons are loaded apart, for the rows on screen. */
export async function stats(life: Life, list: readonly Listed[], favorites = false, lost?: (e: unknown) => void): Promise<Game[]> {
  const parts = chunks([...new Set(list.map((g) => g.id))], 50), ask = (path: string, ids: readonly number[]) => read(life, `${GAMES}/v1/games${path}?universeIds=${ids.join(",")}`, { maxAge: 2 * MINUTE, parse: listed }).catch((e) => { if (isAbort(e)) throw e; lost?.(e); return null; });
  const [details, votes] = await Promise.all([Promise.all(parts.map((c) => ask("", c))), Promise.all(parts.map((c) => ask("/votes", c)))]);
  const extra = new Map<number, number>();
  if (favorites) await Promise.all(noFavorites(details, parts.flatMap((c, i) => (details[i] ? c : []))).slice(0, 30).map((x) => // rare: details without a count
    read(life, `${GAMES}/v1/games/${x}/favorites/count`, { maxAge: 5 * MINUTE, parse: (r) => count(obj(r)["favoritesCount"]) }).then((n) => { if (n != null) extra.set(x, n); }, (e) => lost?.(e))));
  return merge(list, details, votes, [], extra);
}
