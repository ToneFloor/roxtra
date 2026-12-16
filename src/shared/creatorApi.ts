// Creator dashboard network layer. GET only: nothing here changes the account or a community.
// Everything goes through the shared cached client (api.ts rbx: tab-wide cache, in-flight dedupe, 4-request cap), with
// a 5-minute TTL so reopening the dashboard or switching tabs within a few minutes costs no requests. No polling.
// Roblox hosts only. develop.roblox.com listings and the economy/transaction-records community endpoints need login (UNVERIFIED shapes, parsed tolerantly).
import { ApiError, rbx } from "./api";
import { chunk, mergeGames, needFavFallback, parseGroups, parseUniverseList, uniqIds, type Game, type GroupRef, type ListRow, type Period } from "./creator";
import { parseDevexInfo } from "./robuxconv";

const TTL = 300_000;
const LIST_PAGES = 4;      // 4 x 50 = 200 experiences per owner at most
const FAV_FALLBACK_MAX = 30;
const o = { ttl: TTL, retry429: false } as const;

export type Owner = { type: "user" | "group"; id: number };

/** null when Roblox answers 401/403 (logged out, or no permission for this community): the caller hides the section. */
export async function orHidden<T>(p: Promise<T>): Promise<T | null> {
  try { return await p; }
  catch (e) { if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null; throw e; }
}

async function pages(url: (cursor: string) => string): Promise<{ list: ListRow[]; capped: boolean }> {
  const list: ListRow[] = [];
  let cursor = "";
  for (let p = 0; p < LIST_PAGES; p++) {
    const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(url(cursor), o);
    list.push(...parseUniverseList(r));
    if (!r.nextPageCursor) return { list, capped: false };
    cursor = r.nextPageCursor;
  }
  return { list, capped: true };
}
const cur = (c: string) => (c ? `&cursor=${encodeURIComponent(c)}` : "");

/** Every experience of the owner. First the creator listing (develop.roblox.com: includes private experiences, needs the
 *  owner's session or a community role that can manage them), then the public listing when that is refused. */
export async function listUniverses(owner: Owner): Promise<{ list: ListRow[]; capped: boolean; publicOnly: boolean }> {
  const dev = owner.type === "user"
    ? (c: string) => `https://develop.roblox.com/v1/user/universes?limit=50&sortOrder=Desc${cur(c)}`
    : (c: string) => `https://develop.roblox.com/v1/groups/${owner.id}/universes?limit=50&sortOrder=Desc${cur(c)}`;
  try { return { ...(await pages(dev)), publicOnly: false }; }
  catch { /* not allowed or not reachable: public listing */ }
  const pub = (c: string) => `https://games.roblox.com/v2/${owner.type === "user" ? "users" : "groups"}/${owner.id}/games?accessFilter=2&limit=50&sortOrder=Asc${cur(c)}`;
  return { ...(await pages(pub)), publicOnly: true };
}

/** Details, votes and icons for the listed experiences, batched (50 ids per games call, 100 per thumbnails call). */
export async function loadGames(list: ListRow[]): Promise<Game[]> {
  const ids = uniqIds(list);
  if (!ids.length) return [];
  const soft = <T>(p: Promise<T>) => p.catch(() => ({ data: [] }) as unknown as T);
  const [details, votes, icons] = await Promise.all([
    Promise.all(chunk(ids, 50).map((c) => soft(rbx<unknown>(`https://games.roblox.com/v1/games?universeIds=${c.join(",")}`, o)))),
    Promise.all(chunk(ids, 50).map((c) => soft(rbx<unknown>(`https://games.roblox.com/v1/games/votes?universeIds=${c.join(",")}`, o)))),
    Promise.all(chunk(ids, 100).map((c) => soft(rbx<unknown>(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${c.join(",")}&size=50x50&format=Webp&isCircular=false`, o)))),
  ]);
  // games/v1/games carries favoritedCount; the per-game count is only asked for universes it left out (rare, capped)
  const fav = new Map<number, number>();
  const missing = needFavFallback(details, ids).slice(0, FAV_FALLBACK_MAX);
  await Promise.all(missing.map((id) => rbx<{ favoritesCount?: number }>(`https://games.roblox.com/v1/games/${id}/favorites/count`, o)
    .then((r) => { if (typeof r.favoritesCount === "number") fav.set(id, r.favoritesCount); }).catch(() => {})));
  return mergeGames(list, details, votes, icons, fav);
}

export const myGroups = (uid: number): Promise<GroupRef[]> =>
  rbx<unknown>(`https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, o).then((r) => parseGroups(r, uid));
export const membership = (gid: number) => orHidden(rbx<unknown>(`https://groups.roblox.com/v1/groups/${gid}/membership`, o));

// ── Community money (owner or a role with the spend / view-payouts permission; 401/403 -> null) ──
export const groupFunds = (gid: number) =>
  orHidden(rbx<{ robux?: number }>(`https://economy.roblox.com/v1/groups/${gid}/currency`, { ttl: 60_000, retry429: false }))
    .then((r) => (r && typeof r.robux === "number" ? r.robux : r ? 0 : null));
export const groupRevenue = (gid: number, p: Period) =>
  orHidden(rbx<unknown>(`https://economy.roblox.com/v1/groups/${gid}/revenue/summary/${p}`, { ttl: 120_000, retry429: false }));
export const groupTransactions = (gid: number, type = "Sale", limit = 25) =>
  orHidden(rbx<{ data?: import("./transactions").RawTx[]; nextPageCursor?: string | null }>(
    `https://apis.roblox.com/transaction-records/v1/groups/${gid}/transactions?transactionType=${encodeURIComponent(type)}&limit=${limit}`, { ttl: 60_000, retry429: false }));

/** Roblox's live DevEx rate (US dollars per Robux), or null (logged out, or the shape changed). One request per tab. */
export const devexRate = () =>
  rbx<unknown>("https://economy.roblox.com/v1/developer-exchange/info", { ttl: 600_000, retry429: false }).then(parseDevexInfo).catch(() => null);
