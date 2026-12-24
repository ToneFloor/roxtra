// The once-a-minute check: am I in a game? One request, also for the riders' friends. The worker sleeps in between, so nothing is kept in
// memory. Without a known account nothing is written.
import { account, ApiError, forget, known, login, read, remember, type Snapshot } from "../../../core/worker";
import { dayKey, K_META, monthOf, parsePresence, type Meta } from "./model";
import type { Rider } from "./riders";
import { addMinute, adoptPlaytime, prune, readMeta } from "./store";

const PRESENCE = "https://presence.roblox.com/v1/presence/users", MIN = 60_000, TOO_SOON = 45_000, WAITS = [2, 4, 8, 16, 30], SIGNED_OUT = 10, LONGEST = 60;
export type Status = "off" | "backoff" | "offline" | "toosoon" | "busy" | "loggedout" | "ratelimited" | "error" | "idle" | "playing" | "watching" | "switched";
export type Deps = { get: Snapshot["get"]; riders: readonly Rider[]; now?: number; online?: boolean };

type Group = { rider: Rider; ids: readonly number[] };
async function groups(uid: number, { riders, get }: Deps): Promise<Group[]> {
  const all = await Promise.all(riders.map(async (rider) => { try { return { rider, ids: rider.wants(get) ? (await rider.ids(uid, get)).slice(0, 50) : [] }; } catch { return { rider, ids: [] }; } }));
  return all.filter((g) => g.ids.length);
}
/** Is the check needed at all? Costs no request: with an account nobody knows yet, one check finds out. */
export async function needed(d: Deps): Promise<boolean> {
  if (d.get("playtime.track")) return true;
  if (!d.riders.some((r) => { try { return r.wants(d.get); } catch { return false; } })) return false;
  const uid = await known();
  return !uid || (await groups(uid, d)).length > 0;
}

let running = false;
export async function check(d: Deps): Promise<Status> {
  if (running) return "busy";
  running = true;
  try { return await go(d); } finally { running = false; }
}
async function go(d: Deps): Promise<Status> {
  const now = d.now ?? Date.now(), track = d.get("playtime.track") === true;
  if (!await needed(d)) return "off";
  let meta = await readMeta();
  const save = (patch: Meta) => chrome.storage.local.set({ [K_META]: meta = { ...meta, ...patch } });
  if (meta.backoffUntil && now < meta.backoffUntil && meta.backoffUntil - now <= LONGEST * MIN) return "backoff"; // further away: the clock was changed
  if (!(d.online ?? navigator.onLine !== false)) return "offline";
  if (meta.lastTick && now >= meta.lastTick && now - meta.lastTick < TOO_SOON) return "toosoon";
  await save({ lastTick: now }); // this minute is taken before the first request

  const life = { signal: AbortSignal.timeout(50_000) }, turn = login.revision(), mark = await login.mark();
  /** Another login since then, also there and back again: an answer from meanwhile, also a 401, can be about that one. */
  const moved = async () => await login.mark() !== mark || login.revision() !== turn;
  let uid: number, answer: unknown, watch: Group[], me: ReturnType<typeof parsePresence> = { inGame: false };
  try {
    uid = await account(life, now); await remember(uid);
    watch = await groups(uid, d);
    if (!track && !watch.length) return "off";
    const ids = [...new Set([...(track ? [uid] : []), ...watch.flatMap((g) => g.ids)])].slice(0, 100);
    answer = await read(life, PRESENCE, { body: { userIds: ids }, fresh: true, retry: false, parse: (v) => {
      if (!Array.isArray((v as { userPresences?: unknown } | null)?.userPresences)) throw new ApiError(0, "Unreadable presence");
      return v;
    } });
    if (track && !(me = parsePresence(answer, uid))) throw new ApiError(0, "My own presence is missing");
    if (await moved()) return "switched";
  } catch (e) {
    if (await moved()) return "switched"; // no fault, so no pause
    const { status, retryAfter } = e instanceof ApiError ? e : { status: 0, retryAfter: null };
    if (status === 401) { await forget(); await save({ backoffUntil: now + SIGNED_OUT * MIN, status: "loggedout", statusAt: now }); return "loggedout"; }
    const step = Math.min(meta.backoffStep ?? 0, WAITS.length - 1), result = status === 429 ? "ratelimited" : "error";
    await save({ backoffStep: step + 1, backoffUntil: now + Math.min(LONGEST * MIN, Math.max(WAITS[step]! * MIN, (retryAfter ?? 0) * 1000)), status: result, statusAt: now });
    return result;
  }

  const today = dayKey(now), month = monthOf(today);
  let shards = meta.shards;
  if (track) {
    if (!shards) await adoptPlaytime(uid, now); // the first good answer here
    if (me?.inGame) { const key = await addMinute(uid, me, now); if (shards && !shards.includes(key)) shards = [...shards, key]; }
  }
  const patch: Meta = { backoffStep: 0, backoffUntil: 0, lastOk: now, status: me?.inGame ? "playing" : "idle", statusAt: now };
  if (meta.lastPrune !== today || !shards || meta.shardScan !== month) {
    const r = await prune(today, meta.shardScan === month ? shards : undefined);
    shards = r.shards; patch.lastPrune = today; if (r.scanned) patch.shardScan = month;
  }
  await save({ ...patch, shards });
  for (const { rider, ids } of watch) try { await rider.handle({ answer, ids, uid, now, get: d.get }); } catch { /* playtime is saved already */ }
  return !track ? "watching" : me?.inGame ? "playing" : "idle";
}
