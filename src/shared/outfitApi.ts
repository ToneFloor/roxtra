// Network layer for the outfit gallery. All reads are public (no login needed) and go through rbx()
// (cached, deduped, 4-at-a-time). Logged-out, avatar.roblox.com allows about 1 request per minute per IP,
// so list calls (and the v1 detail fallback) fail fast on 429 (retry429:false), reports the wait, and lets the UI offer a retry.
import { ApiError, rbx, type AvatarAsset } from "./api";
import type { Scale } from "./outfitMath";

export type OutfitRef = { id: number; name: string; isEditable?: boolean };
export type OutfitsPage = { data: OutfitRef[]; nextToken: string };
export type OutfitFull = {
  id: number; name: string; assets: AvatarAsset[];
  /** v3 gives exact colours as hex strings ("FFCC99"); v1 gave BrickColor ids. One of the two is set. */
  bodyColor3s?: Record<string, string>; bodyColors?: Record<string, number>;
  scale?: Scale; playerAvatarType: string;
};

const PAGE_SIZE = 50;

/** Current endpoint: v2 + paginationToken (the old v1 `total` field is unreliable: it said 500 for a user with 5). */
export async function getOutfitsPage(uid: number, token = ""): Promise<OutfitsPage> {
  const url = `https://avatar.roblox.com/v2/avatar/users/${uid}/outfits?outfitType=Avatar&page=1&itemsPerPage=${PAGE_SIZE}&isEditable=true`
    + (token ? `&paginationToken=${encodeURIComponent(token)}` : "");
  try {
    const r = await rbx<{ data?: OutfitRef[]; paginationToken?: string }>(url, { ttl: 300_000, retry429: false });
    return { data: r.data ?? [], nextToken: r.paginationToken ?? "" };
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) throw e;
    if (token) throw e;
    // v2 refused (shape change?): fall back to the first v1 page
    const r = await rbx<{ data?: OutfitRef[] }>(
      `https://avatar.roblox.com/v1/users/${uid}/outfits?page=1&itemsPerPage=${PAGE_SIZE}&isEditable=true`, { ttl: 300_000, retry429: false });
    return { data: r.data ?? [], nextToken: "" };
  }
}

/** Details of outfits already loaded (for item counts on cards and in-outfit search). */
export const knownOutfits = new Map<number, OutfitFull>();

export async function getOutfitFull(id: number): Promise<OutfitFull> {
  const hit = knownOutfits.get(id);
  if (hit) return hit;
  let r: OutfitFull;
  try {
    // v3: public, ~1000 req/min logged out (v1 allows about 1/min logged out) and carries exact hex body colours
    r = await rbx<OutfitFull>(`https://avatar.roblox.com/v3/outfits/${id}/details`, { ttl: 600_000, retry429: false });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 429 || e.status === 404)) throw e;
    r = await rbx<OutfitFull>(`https://avatar.roblox.com/v1/outfits/${id}/details`, { ttl: 600_000, retry429: false });
  }
  const full: OutfitFull = { ...r, assets: r.assets ?? [] };
  knownOutfits.set(id, full);
  return full;
}

/** Seconds the UI should tell the user to wait, or 0 when the error is not a rate limit. */
export const rateLimitWait = (e: unknown) => (e instanceof ApiError && e.status === 429 ? Math.min(Math.max(e.retryAfter || 30, 5), 120) : 0);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Load details for many outfits, one at a time (never parallel), so "search inside outfits" can see items.
 * Rate limited: waits the advised time and retries; gives up after 3 waits in a row. Cancel via `ctl.cancelled`.
 */
export async function indexOutfits(
  ids: number[], ctl: { cancelled: boolean },
  onProgress: (done: number, total: number, waitingSec: number) => void,
): Promise<void> {
  const todo = ids.filter((id) => !knownOutfits.has(id));
  const total = ids.length;
  let done = total - todo.length;
  onProgress(done, total, 0);
  let strikes = 0;
  for (let i = 0; i < todo.length && !ctl.cancelled;) {
    try {
      await getOutfitFull(todo[i]);
      strikes = 0; i++; done++;
      onProgress(done, total, 0);
    } catch (e) {
      const w = rateLimitWait(e);
      if (!w) { i++; continue; }          // a single broken outfit is skipped
      if (++strikes > 3) break;           // a hard rate limit stops us
      for (let left = w; left > 0 && !ctl.cancelled; left--) { onProgress(done, total, left); await sleep(1000); }
    }
  }
  onProgress(done, total, 0);
}
