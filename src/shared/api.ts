// Minimal, polite Roblox web-API client used from content scripts.
// Efficiency rules: cache with TTL, dedupe identical in-flight calls, cap concurrency,
// batch thumbnails, back off on 429. Requests go out with the user's own session cookie.

// Cache, in-flight map, CSRF token and the 4 concurrency slots are TAB-wide (shared.ts): every content bundle on the
// page shares them, so two bundles asking for the same URL make one request and only one CSRF handshake is paid.
import { shared } from "./shared";
import { MIN_TTL, csrfLoad, csrfSave, metaUid, persistGet, persistSet } from "./rcache";
import { isRobloxUrl } from "../background/mcpRoblox"; // pure helper; esbuild keeps only this function in content bundles

const MAX_CONCURRENT = 4;
const S = shared();
const slots = S.slots;
const cache = S.cache;
const inflight = S.inflight;

async function acquire() {
  while (slots.active >= MAX_CONCURRENT) await new Promise<void>((r) => slots.waiters.push(r));
  slots.active++;
}
function release() {
  slots.active--;
  slots.waiters.shift()?.();
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Opts = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  ttl?: number;
  mirror?: boolean; // false for data the user expects to change on the next page
  retry429?: boolean;
  fresh?: boolean; // bypass storage, memory and in-flight results
  private?: boolean; // share only within the current viewer's page, never in site storage
  expectedViewer?: number; // caller verified this account before writing; verify again on retries
};

export class ApiError extends Error {
  constructor(public status: number, msg: string, public retryAfter = 0, public body?: unknown) { super(msg); }
}

async function doFetch(url: string, o: Opts, body: string | undefined): Promise<unknown> {
  const unsafe = !!o.method && o.method !== "GET";
  // Host guard: the session cookie and CSRF token only ever go to https://*.roblox.com. Any other URL is read without
  // credentials, and a write to it is refused outright (every write ROXTRA makes is to Roblox).
  const trusted = !!isRobloxUrl(url);
  if (!trusted && unsafe) throw new ApiError(0, `refused: not a Roblox URL: ${url}`);
  const headers: Record<string, string> = { ...o.headers };
  if (body !== undefined) headers["content-type"] = "application/json";
  for (let attempt = 0; attempt < 4; attempt++) {
    // Recheck outside the request pool: the identity probe needs its own slot.
    if (attempt && o.expectedViewer !== undefined && await getAuthedUserId(true) !== o.expectedViewer)
      throw new ApiError(401, "Account changed");
    if (unsafe && !S.csrf.token) { const v = metaUid(); if (v) S.csrf.token = csrfLoad(v); } // the token the last page of this tab learned
    // No token yet and another POST (any bundle) is already doing the 403 handshake: wait for its token instead of
    // paying a second handshake. The first tokenless POST of the tab becomes that handshake.
    if (unsafe && !S.csrf.token && S.csrf.wait) await S.csrf.wait;
    let handshake: (() => void) | undefined;
    if (unsafe && !S.csrf.token && !S.csrf.wait) S.csrf.wait = new Promise<void>((r) => { handshake = r; });
    await acquire();
    let res: Response;
    try {
      if (o.expectedViewer !== undefined) {
        const id = metaUid();
        if (!Number.isSafeInteger(o.expectedViewer) || o.expectedViewer <= 0 || (id && id !== o.expectedViewer))
          throw new ApiError(401, "Account changed");
      }
      if (unsafe && S.csrf.token) headers["x-csrf-token"] = S.csrf.token; // unsafe implies trusted (checked above)
      res = await fetch(url, {
        method: o.method ?? "GET", credentials: trusted ? "include" : "omit", headers, body,
        cache: o.fresh ? "no-store" : "default", // fresh: not from the browser's own cache either
        signal: AbortSignal.timeout(15_000), // a hung request must not hold one of the 4 slots forever
      });
    } finally {
      release();
      if (handshake) {
        const t = handshake; handshake = undefined;
        // the token (if any) is stored below before waiters run: they resume on a later microtask
        queueMicrotask(() => { S.csrf.wait = null; t(); });
      }
    }

    if (trusted && res.status === 403 && res.headers.get("x-csrf-token")) {
      S.csrf.token = res.headers.get("x-csrf-token")!; // refresh token (for every bundle) and retry
      const v = metaUid(); if (v) csrfSave(v, S.csrf.token);
      if (attempt < 3) continue; // the fourth 403 is the answer: nothing was done
    }
    if (res.status === 429) {
      const ra = Number(res.headers.get("retry-after") || res.headers.get("x-ratelimit-reset"));
      if (o.retry429 === false || attempt === 3) throw new ApiError(429, `rate limited: ${url}`, ra > 0 ? ra : 30);
      await sleep((ra > 0 ? ra * 1000 : 1500 * 2 ** attempt) + Math.random() * 300);
      continue;
    }
    if (!res.ok) throw new ApiError(res.status, `${res.status} ${url}`, 0, await res.json().catch(() => undefined));
    if (!unsafe) return res.json();
    const text = await res.text();
    return text.trim() ? JSON.parse(text) : {}; // writes may answer with an empty body; a timeout or bad JSON must still fail
  }
  throw new ApiError(0, `gave up: ${url}`);
}

const CACHE_MAX = 500;
export function rbx<T>(url: string, o: Opts = {}): Promise<T> {
  const body = o.body === undefined ? undefined : JSON.stringify(o.body);
  const owner = o.private ? metaUid() : null;
  if (o.expectedViewer !== undefined || (o.private && !owner)) o = { ...o, fresh: true };
  const key = (owner ? owner + ":" : "") + (o.method ?? "GET") + " " + url + (body ?? "") + (o.headers ? JSON.stringify(o.headers) : "");
  const hit = o.fresh ? undefined : cache.get(key);
  if (hit && hit.exp > Date.now()) return Promise.resolve(hit.val as T);
  if (hit) cache.delete(key); // expired
  const pending = o.fresh ? undefined : inflight.get(key);
  if (pending) return pending as Promise<T>;
  const ttl = o.ttl ?? 120_000;
  // Long-lived GETs also survive a page load (sessionStorage, keyed by the signed-in viewer: see rcache.ts)
  // friendsWhoPlayed varies by universe. Never put arbitrary request headers in page storage.
  const mirrorKey = o.headers ? key : url;
  const viewer = !o.private && !o.fresh && o.mirror !== false && !o.method && body === undefined && ttl >= MIN_TTL &&
    (!o.headers || Object.keys(o.headers).every(h => h === "Roblox-Universe-Id")) ? metaUid() : null;
  if (viewer) {
    const old = persistGet(viewer, mirrorKey);
    if (old) { cache.set(key, old); return Promise.resolve(old.val as T); }
  }
  const p = doFetch(url, o, body)
    .then((v) => {
      if (o.private && metaUid() !== owner) throw new ApiError(401, "Account changed");
      if (!o.fresh && ttl > 0) { // ttl 0 = never reused, so never stored
        const exp = Date.now() + ttl;
        cache.set(key, { exp, val: v });
        if (viewer) persistSet(viewer, mirrorKey, exp, v);
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!); // oldest first (Map keeps insertion order)
      }
      return v as T;
    })
    .finally(() => { if (inflight.get(key) === p) inflight.delete(key); });
  if (!o.fresh) inflight.set(key, p);
  return p;
}

// ── Types (only the fields we use) ────────────────────────────────────────────
export type AvatarAsset = { id: number; name: string; assetType: { id: number; name: string } };
export type Avatar = {
  playerAvatarType: "R6" | "R15";
  bodyColors: Record<string, number>;
  scales: Record<string, number>;
  assets: AvatarAsset[];
};
export type Outfit = { id: number; name: string; isEditable?: boolean };
export type OutfitDetails = { id: number; name: string; assets: AvatarAsset[]; bodyColors: Record<string, number>; playerAvatarType: string };
export type CatalogItem = {
  id: number; name: string; price?: number; lowestPrice?: number; lowestResalePrice?: number;
  priceStatus?: string; itemRestrictions?: string[]; creatorName?: string; totalQuantity?: number;
};

// ── Endpoints ─────────────────────────────────────────────────────────────────
export const getAvatar = (uid: number) =>
  rbx<Avatar>(`https://avatar.roblox.com/v1/users/${uid}/avatar`, { ttl: 300_000, mirror: false });

export const getUser = (uid: number) =>
  rbx<{ id: number; name: string; displayName: string; hasVerifiedBadge: boolean; created: string }>(
    `https://users.roblox.com/v1/users/${uid}`, { ttl: 600_000 });

export const getOutfits = (uid: number, page = 1) =>
  rbx<{ data: Outfit[]; total: number }>(
    `https://avatar.roblox.com/v1/users/${uid}/outfits?page=${page}&itemsPerPage=50&isEditable=true`, { ttl: 300_000, mirror: false });

export const getOutfitDetails = (id: number) =>
  rbx<OutfitDetails>(`https://avatar.roblox.com/v1/outfits/${id}/details`, { ttl: 600_000 });

export async function getCatalogDetails(ids: number[]): Promise<Map<number, CatalogItem>> {
  const out = new Map<number, CatalogItem>();
  const uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += 120) {
    const chunk = uniq.slice(i, i + 120);
    const r = await rbx<{ data: CatalogItem[] }>("https://catalog.roblox.com/v1/catalog/items/details", {
      method: "POST", body: { items: chunk.map((id) => ({ itemType: "Asset", id })) }, ttl: 300_000,
    }).catch(() => ({ data: [] as CatalogItem[] }));
    for (const it of r.data ?? []) out.set(it.id, it);
  }
  return out;
}

// ── Batched thumbnails ───────────────────────────────────────────────────────
type ThumbKind = "assets" | "users/avatar" | "users/avatar-headshot" | "users/outfits" | "games/icons" | "badges/icons";
const PARAM: Record<ThumbKind, string> = { assets: "assetIds", "users/avatar": "userIds", "users/avatar-headshot": "userIds", "users/outfits": "userOutfitIds", "games/icons": "universeIds", "badges/icons": "badgeIds" };
type ThumbBatch = Map<number, (u: string | null) => void>;
const THUMB_MAX = 500;
const thumbCache = S.thumbCache; // tab-wide like the API cache: two bundles asking for the same picture share one request
const thumbQueue = S.thumbQueue; // by kind and size: one request has one size

async function flushThumbs(kind: ThumbKind, size: string, q: ThumbBatch) {
  const batch = [...q.entries()];
  for (let i = 0; i < batch.length; i += 100) {
    const chunk = batch.slice(i, i + 100);
    let todo = chunk;
    for (let attempt = 0; attempt < 4 && todo.length; attempt++) {
      const ids = todo.map(([id]) => id).join(",");
      const url = `https://thumbnails.roblox.com/v1/${kind}?${PARAM[kind]}=${ids}&size=${size}&format=Webp`;
      const r = await rbx<{ data: { targetId: number; state: string; imageUrl: string | null }[] }>(url, { ttl: 0 })
        .catch(() => ({ data: [] }));
      const byId = new Map<number, (typeof r.data)[number]>();
      if (Array.isArray(r?.data)) for (const d of r.data) if (d) byId.set(d.targetId, d);
      const again: typeof todo = [];
      for (const entry of todo) {
        const d = byId.get(entry[0]);
        if (d?.state === "Completed" && typeof d.imageUrl === "string" && d.imageUrl) entry[1](d.imageUrl);
        else if (d?.state === "Pending" && attempt < 3) again.push(entry); // still rendering
        else entry[1](null);
      }
      todo = again;
      if (todo.length) await sleep(900);
    }
  }
}

export function thumb(kind: ThumbKind, id: number, size = "150x150"): Promise<string | null> {
  const key = `${kind}:${id}:${size}`;
  // Only completed images can be evicted. Replacing a queued resolver strands the first caller.
  const hit = thumbCache.get(key) ?? inflight.get(key);
  if (hit) return hit as Promise<string | null>;
  const qKey = `${kind}:${size}`;
  let q = thumbQueue.get(qKey);
  if (!q) {
    const batch: ThumbBatch = q = new Map();
    thumbQueue.set(qKey, batch);
    setTimeout(() => { thumbQueue.delete(qKey); void flushThumbs(kind, size, batch); }, 30);
  }
  const p = new Promise<string | null>((resolve) => q.set(id, resolve));
  inflight.set(key, p);
  void p.then((url) => {
    inflight.delete(key);
    if (!url) return;
    thumbCache.set(key, p);
    if (thumbCache.size > THUMB_MAX) thumbCache.delete(thumbCache.keys().next().value!);
  });
  return p;
}

// ── Servers ──────────────────────────────────────────────────────────────────
export type Server = { id: string; maxPlayers: number; playing: number; fps: number; ping: number };
/** Tight limit (~3 calls/min): never auto-retry, cache for a minute. */
export const getServers = (placeId: number, order: "Asc" | "Desc", cursor = "") =>
  rbx<{ data: Server[]; nextPageCursor: string | null }>(
    `https://games.roblox.com/v1/games/${placeId}/servers/Public?sortOrder=${order}&limit=100&excludeFullGames=false${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    { ttl: 60_000, retry429: false });
/** Same endpoint and limit as getServers, but Roblox skips full servers (for "join the fullest server with room" and "random server"). */
export const getJoinableServers = (placeId: number, order: "Asc" | "Desc", cursor = "") =>
  rbx<{ data: unknown[]; nextPageCursor: string | null }>(
    `https://games.roblox.com/v1/games/${placeId}/servers/Public?sortOrder=${order}&limit=100&excludeFullGames=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    { ttl: 60_000, retry429: false });
/** Logged in only (401 otherwise). Rows have `players` with the friends' names; a different route from Public, so it has its own limit. */
export const getFriendServers = (placeId: number) =>
  rbx<{ data: unknown[] }>(`https://games.roblox.com/v1/games/${placeId}/servers/Friend?limit=100`, { private: true, ttl: 60_000, retry429: false });
/** Logged in only. Private servers the user can see on this game (own and shared). */
export const getGamePrivateServers = (placeId: number, cursor = "") =>
  rbx<{ data: unknown[]; nextPageCursor?: string | null }>(
    `https://games.roblox.com/v1/games/${placeId}/private-servers?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, ttl: 60_000, retry429: false });

export const getResaleData =(assetId: number) =>
  rbx<import("./market").ResaleData>(`https://economy.roblox.com/v1/assets/${assetId}/resale-data`, { ttl: 600_000 });
/** Current resale history (prices, volumes, RAP). economy's resale-data stopped updating on 2025-01-31 (checked 2026-12-19), so
 *  collectibles read marketplace-sales' resale-data (what Roblox's own chart uses) by collectibleItemId; economy stays the fallback. */
export async function getResaleHistory(assetId: number): Promise<import("./market").ResaleData> {
  const cid = await rbx<{ collectibleItemId?: unknown }>(`https://catalog.roblox.com/v1/catalog/items/${assetId}/details?itemType=Asset`, { ttl: 300_000, retry429: false })
    .then((d) => d?.collectibleItemId).catch(() => null);
  if (typeof cid === "string" && /^[0-9a-f-]{36}$/i.test(cid)) {
    const m = await rbx<Partial<import("./market").ResaleData>>(`https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resale-data`, { ttl: 600_000, retry429: false }).catch(() => null);
    if (m?.priceDataPoints?.length) return { assetStock: null, sales: null, numberRemaining: null, originalPrice: null, recentAveragePrice: m.recentAveragePrice ?? null, priceDataPoints: m.priceDataPoints, volumeDataPoints: m.volumeDataPoints ?? [] };
  }
  return getResaleData(assetId);
}

// ── Friends (needs the user's logged-in session) ─────────────────────────────
/** Inbound friend requests, newest first, one page (<=100). Read-only. */
export const getFriendRequests = (cursor = "") =>
  rbx<{ data: import("./friends").RawRequest[]; nextPageCursor: string | null }>(
    `https://friends.roblox.com/v1/my/friends/requests?limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, ttl: 60_000 });
/** The full friends list of a user (not paged by Roblox). */
export const getFriends = (uid: number) =>
  rbx<{ data: { id: number; name: string; displayName?: string }[] }>(`https://friends.roblox.com/v1/users/${uid}/friends`, { ttl: 60_000 });
/** STATE-CHANGING. Only call from the confirmed bulk-unfriend flow (see content/friends.ts). Fails fast on 429 so the caller can back off. */
export const unfriend = (uid: number, expectedViewer?: number) =>
  rbx<unknown>(`https://friends.roblox.com/v1/users/${uid}/unfriend`, { expectedViewer, method: "POST", body: {}, ttl: 0, retry429: false });

/** Live relationship between you and `uid` (ttl 0: never a cached answer). Read by cancelIfPending (shared/friendactions.ts) right before a cancel. */
export const getFriendStatus = (me: number, uid: number) =>
  rbx<unknown>(`https://friends.roblox.com/v1/users/${me}/friends/statuses?userIds=${uid}`, { private: true, ttl: 0, retry429: false });
/** STATE-CHANGING. Withdraws a friend request YOU sent. UNVERIFIED (Guess): the same unfriend call removes a pending outgoing request.
 *  On an accepted request it would REMOVE A FRIEND, so call it only through cancelIfPending (content/friendactions.ts does). */
export const cancelFriendRequest = unfriend;

// ── Blocked users (settings > privacy). Endpoints from RoGold main-1.js:203081-203098 and chunk-257.js:148-168 ──
/** Response shape is read tolerantly (see shared/unblock.ts parseBlockedPage). ttl 0: always the live list. */
export const getBlockedUsersPage = (count = 50, cursor = "") =>
  rbx<unknown>(`https://apis.roblox.com/user-blocking-api/v1/users/get-blocked-users?count=${count}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, ttl: 0, retry429: false });
/** STATE-CHANGING. Only call from the confirmed bulk-unblock flow (see content/unblock.ts). Fails fast on 429 so the caller can back off. */
export const unblockUser = (uid: number, expectedViewer?: number) =>
  rbx<unknown>(`https://apis.roblox.com/user-blocking-api/v1/users/${uid}/unblock-user`, { expectedViewer, method: "POST", ttl: 0, retry429: false });
/** Display names for ids (<= 200 per call). Read-only POST (lookup). */
export const getUsersByIds = (ids: number[]) =>
  rbx<{ data?: { id: number; name: string; displayName?: string }[] }>("https://users.roblox.com/v1/users",
    { method: "POST", body: { userIds: ids, excludeBannedUsers: false }, ttl: 300_000, retry429: false });

// ── Trades (read-only; needs the user's logged-in session) ───────────────────
export type TradeRow = { id: number; user: { id: number; name: string; displayName?: string }; created: string; expiration?: string; status: string };
export const getAuthedUserId = (fresh = false) =>
  rbx<{ id: number }>("https://users.roblox.com/v1/users/authenticated", { ttl: 0, fresh, retry429: !fresh }).then((u) => u.id);
export const getTrades = (type: "Inbound" | "Outbound" | "Completed" | "Inactive", cursor = "") =>
  rbx<{ data: TradeRow[]; nextPageCursor: string | null }>(
    `https://trades.roblox.com/v1/trades/${type}?limit=25&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, ttl: 60_000 });
export const getTrade = (id: number) =>
  rbx<import("./trade").TradeDetail>(`https://trades.roblox.com/v1/trades/${id}`, { private: true, ttl: 300_000 });
/** STATE-CHANGING. Only call from an explicit, confirmed user click (see content/trades.ts). */
export const declineTrade = (id: number, expectedViewer?: number) =>
  rbx<unknown>(`https://trades.roblox.com/v1/trades/${id}/decline`, { expectedViewer, method: "POST", body: {}, ttl: 0, retry429: false });
// User blocking (endpoints as RoGold's Block From Trades uses them: chunk-265.js:6635-6700, schemas main-1.js:203063-203098).
/** Read-only check (POST because Roblox takes a body): is any of `ids` blocked by `requester`? */
export const checkBlocked = (requester: number, ids: number[]) =>
  rbx<{ users: { userId: number; isBlocked: boolean; isBlockingViewer: boolean }[] }>(
    "https://apis.roblox.com/user-blocking-api/v1/users/batch-check-reciprocal-block", { method: "POST", body: { userIds: ids, requesterUserId: requester }, private: true, ttl: 0, retry429: false });
/** STATE-CHANGING. Only call from the confirmed Block button in content/trades.ts. */
export const blockUser = (uid: number, expectedViewer?: number) =>
  rbx<unknown>(`https://apis.roblox.com/user-blocking-api/v1/users/${uid}/block-user`, { expectedViewer, method: "POST", body: {}, ttl: 0, retry429: false });

// ── Transactions (read-only GETs; needs the user's logged-in session). See docs/port/specs/transactions.md ──
export type TxTimeFrame = "Day" | "Week" | "Month" | "Year";
/** sortOrder=Desc: without it Roblox answers OLDEST first ([RUN] 2026-12-18). */
export const getTransactions = (uid: number, type = "Purchase", cursor = "", limit = 100) =>
  rbx<{ data: import("./transactions").RawTx[]; nextPageCursor?: string | null }>(
    `https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions?transactionType=${encodeURIComponent(type)}&limit=${limit}&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    { private: true, ttl: 60_000, retry429: false });
export const getTransactionTotals = (uid: number, timeFrame: TxTimeFrame = "Month", type = "summary") =>
  rbx<Record<string, number | null>>(
    `https://apis.roblox.com/transaction-records/v1/users/${uid}/transaction-totals?timeFrame=${timeFrame}&transactionType=${encodeURIComponent(type)}`,
    { private: true, ttl: 120_000, retry429: false });
/** Which transaction types the user has any of: `{ HasSale: true, ... }` (RoGold main-1.js:104922). */
export const getTransactionTypes = (uid: number) =>
  rbx<Record<string, boolean>>(`https://apis.roblox.com/transaction-records/v1/users/${uid}/transaction-types`, { private: true, ttl: 300_000, retry429: false });
export type PrivateServerSub = { privateServerId: number; placeId: number; name: string; universeName?: string; ownerId?: number; priceInRobux?: number | null; expirationDate?: string; willRenew?: boolean; active?: boolean };
/** tab meaning (0 vs 1) is UNVERIFIED, so the Spending panel asks for both. */
export const getMyPrivateServers = (tab: 0 | 1, cursor = "") =>
  rbx<{ data: PrivateServerSub[]; nextPageCursor?: string | null }>(
    `https://games.roblox.com/v1/private-servers/my-private-servers?privateServersTab=${tab}&itemsPerPage=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    { private: true, ttl: 120_000, retry429: false });
