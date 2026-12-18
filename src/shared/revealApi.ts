// Network + cache side of "show banned friends' real names and avatars" (logic in reveal.ts, DOM in revealDom.ts / revealRun.ts).
//  - lookupIdentities: ONE users.roblox.com batch per 200 ids (rbx() keeps the CSRF handshake, a 5 minute tab-wide cache and dedupe).
//  - revealImage: the picture of one banned user. Cached per account for a day (storage.local, userScope) and per tab (sessionStorage), keyed by
//    user id + hash of the avatar definition; otherwise rebuilt with POST avatar.roblox.com/v1/avatar/render (2D), polled while Pending.
//    Renders are SERIALIZED across every ROXTRA bundle in the tab (one chain in shared.ts facts): never two in flight.
import { ApiError, getUser, getUsersByIds, rbx } from "./api";
import { shared } from "./shared";
import { viewerId } from "./session";
import { readMine, writeMine } from "./userData";
import type { V2Avatar } from "./avatar3d";
import {
  IMG_BASE, IMG_SESSION, RENDER_GAP_MS, RENDER_TRIES, avatarKey, cleanImgStore, freshImage, lookupBatches, parseIdentities, putImage,
  renderBody2d, renderOutcome, sameDefinition, type Identity, type ImgStore,
} from "./reveal";

const RENDER_URL = "https://avatar.roblox.com/v1/avatar/render";
const CHAIN = "rx.reveal.chain";   // shared facts: tail of the render queue
const COOL = "rx.reveal.cool";     // shared facts: ms timestamp until which no render is tried (rate limit)
const RETRY_MS = 90_000;           // a failed picture is asked for again no sooner than this
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** "Unavailable" cards: one cached users GET per id, in turn. 400/403/404 = that id is unavailable; any other failure stops the round (`failed`).
 *  An answer counts only when it is for that id, has a real name and a boolean isBanned; anything else leaves the id out of `found`. */
export async function checkUsers(ids: number[]): Promise<{ found: Map<number, Identity & { banned: boolean }>; failed: boolean }> {
  const found = new Map<number, Identity & { banned: boolean }>();
  for (const id of ids) {
    let u: { id?: unknown; isBanned?: unknown };
    try { u = await getUser(id); } catch (e) { if (e instanceof ApiError && [400, 403, 404].includes(e.status)) continue; return { found, failed: true }; } // this id only; else an outage or rate limit: stop
    const ident = Number(u?.id) === id && typeof u.isBanned === "boolean" ? parseIdentities({ data: [u] }).get(id) : undefined;
    if (ident) found.set(id, { ...ident, banned: u.isBanned === true });
  }
  return { found, failed: false };
}

/** Real names for these ids. `failed` = a request failed (try again later); an id that Roblox does not return is simply missing from `found`. No request when `ids` is empty. */
export async function lookupIdentities(ids: Iterable<number>): Promise<{ found: Map<number, Identity>; failed: boolean }> {
  const found = new Map<number, Identity>();
  let failed = false;
  await Promise.all(lookupBatches(ids).map(async (batch) => {
    try { for (const [id, v] of parseIdentities(await getUsersByIds(batch))) found.set(id, v); } catch { failed = true; }
  }));
  return { found, failed };
}

// ── picture cache ────────────────────────────────────────────────────────────
function readSession(now: number): ImgStore {
  try { return cleanImgStore(JSON.parse(sessionStorage.getItem(IMG_SESSION) ?? "null"), now); } catch { return {}; }
}
function writeSession(s: ImgStore) { try { sessionStorage.setItem(IMG_SESSION, JSON.stringify(s)); } catch { /* storage blocked */ } }
const readLocal = async (now: number): Promise<ImgStore> => cleanImgStore(await readMine(IMG_BASE).catch(() => undefined), now);

async function remember(uid: number, key: string, url: string): Promise<void> {
  const now = Date.now();
  writeSession(putImage(readSession(now), uid, key, url, now));
  // re-read right before writing: another tab may have added entries since this tab started
  await writeMine(IMG_BASE, putImage(await readLocal(now), uid, key, url, now)).catch(() => false);
}

async function build(uid: number): Promise<string | null> {
  if (!(await viewerId())) return null; // Roblox only renders for a signed-in viewer: no point asking
  const now = Date.now();
  const hit = freshImage(readSession(now), uid, now);
  if (hit) return hit;
  const local = await readLocal(now);
  const old = freshImage(local, uid, now);
  if (old) { writeSession(putImage(readSession(now), uid, local[String(uid)].k, old, local[String(uid)].t)); return old; }
  if (Number(await (shared().facts.get(COOL) ?? 0)) > Date.now()) return null; // Roblox said "slow down" recently
  try {
    const av = await rbx<V2Avatar>(`https://avatar.roblox.com/v2/avatar/users/${uid}/avatar`, { ttl: 300_000, retry429: false });
    const body = renderBody2d(av);
    const key = avatarKey(body);
    const same = sameDefinition(local, uid, key); // stale (over a day) but the avatar is the same: no new render needed
    if (same) { await remember(uid, key, same); return same; }
    for (let attempt = 0; attempt < RENDER_TRIES; attempt++) {
      const r = renderOutcome(await rbx<unknown>(RENDER_URL, { method: "POST", body, ttl: 0, retry429: false }));
      if (r.kind === "done") { await remember(uid, key, r.url); return r.url; }
      if (r.kind === "fail") return null;
      await sleep(RENDER_GAP_MS);
    }
    return null;
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) shared().facts.set(COOL, Promise.resolve(Date.now() + Math.max(30, e.retryAfter || 60) * 1000));
    return null; // 401/403 (logged out), network, bad data: the placeholder stays
  }
}

/** One render at a time across every bundle of the tab. */
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const F = shared().facts;
  const run = ((F.get(CHAIN) as Promise<unknown> | undefined) ?? Promise.resolve()).then(job);
  F.set(CHAIN, run.catch(() => {}));
  return run;
}

/** The picture of this banned user, or null (not logged in, rate limited, render failed). One answer per user id per tab; a failure is asked again after 90 s. Never rejects. */
export function revealImage(uid: number): Promise<string | null> {
  const F = shared().facts, key = `rx.reveal.img.${uid}`;
  let p = F.get(key) as Promise<string | null> | undefined;
  if (!p) {
    p = enqueue(() => build(uid)).catch(() => null);
    F.set(key, p);
    void p.then((u) => { if (!u) setTimeout(() => { if (F.get(key) === p) F.delete(key); }, RETRY_MS); });
  }
  return p;
}
