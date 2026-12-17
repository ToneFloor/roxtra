import { ApiError, getAuthedUserId, rbx } from "./api";
import { parsePlusFlag } from "./plus";
export { metaUid as metaViewerId } from "./rcache";

const NO_USER = "rx.noUser";  // sessionStorage: this tab answered "logged out" once, skip the 401 next time
const PLUS_KEY = "rx.plus.flag"; // sessionStorage: {uid, v} hasRobloxSubscription for the viewer

const posId = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Read the current page on every call. Bundles share only concurrent fallback probes. */
export async function viewerId(o: { trustNoUser?: boolean } = {}): Promise<number | null> {
  const meta = document.querySelector<HTMLElement>('meta[name="user-data"]');
  if (meta) return posId(meta.dataset.userid);
  if (document.querySelector("#wrap.logged-out, body.logged-out")) return null;
  if (o.trustNoUser) { try { if (sessionStorage.getItem(NO_USER) === "1") return null; } catch { /* storage blocked */ } }
  try {
    const id = posId(await getAuthedUserId());
    const current = document.querySelector<HTMLElement>('meta[name="user-data"]');
    if (current && posId(current.dataset.userid) !== id) return null;
    if (document.querySelector("#wrap.logged-out, body.logged-out")) return null;
    try { sessionStorage.removeItem(NO_USER); } catch { /* storage blocked */ }
    return id;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      try { sessionStorage.setItem(NO_USER, "1"); } catch { /* storage blocked */ }
    }
    return null;
  }
}

/** `viewerId()` for code that cannot go on without an account: a number, or an ApiError 401 (what `users/authenticated` itself answers when logged out). */
export async function requireViewerId(): Promise<number> {
  const id = await viewerId();
  if (id == null) throw new ApiError(401, "401 not signed in");
  return id;
}

/** Who Roblox says is signed in RIGHT NOW (never the memoised or cached answer; the account may have been switched since this tab loaded).
 *  null when logged out or the lookup failed. One small request: only used before something acts on the account. */
export async function freshViewerId(): Promise<number | null> {
  try { return posId(await getAuthedUserId(true)); }
  catch { return null; }
}

/** hasRobloxSubscription for the viewer (true/false); null when logged out or the lookup failed. One lookup per tab session. */
export async function hasPlus(uid?: number | null): Promise<boolean | null> {
  const id = uid ?? (await viewerId());
  if (!id) return null;
  try {
    const c = JSON.parse(sessionStorage.getItem(PLUS_KEY) ?? "null") as { uid: number; v: boolean } | null;
    if (c && c.uid === id && typeof c.v === "boolean") return c.v;
  } catch { /* corrupt cache */ }
  const r = await rbx<unknown>("https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles", {
    method: "POST", body: { userIds: [id], fields: ["hasRobloxSubscription"] }, ttl: 600_000, retry429: false,
  }).catch(() => null);
  const v = parsePlusFlag(r, id);
  if (v !== null) { try { sessionStorage.setItem(PLUS_KEY, JSON.stringify({ uid: id, v })); } catch { /* storage blocked */ } }
  return v;
}
