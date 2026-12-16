// Session facts about the viewer, answered once per tab for every content bundle (memoised in shared.ts).
import { ApiError, getAuthedUserId, rbx } from "./api";
import { parsePlusFlag } from "./plus";
import { shared } from "./shared";

const NO_USER = "rx.noUser";  // sessionStorage: this tab answered "logged out" once, skip the 401 next time
const PLUS_KEY = "rx.plus.flag"; // sessionStorage: {uid, v} hasRobloxSubscription for the viewer

function memo<T>(key: string, make: () => Promise<T>): Promise<T> {
  const f = shared().facts;
  let p = f.get(key) as Promise<T> | undefined;
  if (!p) { p = make(); f.set(key, p); }
  return p;
}

const posId = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Viewer id from the page's own `<meta name="user-data">` only (no request). null when absent. */
export function metaViewerId(): number | null {
  return posId(document.querySelector<HTMLElement>('meta[name="user-data"]')?.dataset.userid);
}

/** Signed-in user id: meta tag first (free); a logged-out page -> null; otherwise ONE `users/authenticated` call per
 *  page, shared by every bundle. `trustNoUser`: also answer null when this tab already got "logged out" once
 *  (the game-page extras' old shortcut; the first caller's choice is the one memoised for the page). */
export function viewerId(o: { trustNoUser?: boolean } = {}): Promise<number | null> {
  return memo("viewerId", async () => {
    const meta = document.querySelector<HTMLElement>('meta[name="user-data"]');
    if (meta) return posId(meta.dataset.userid);
    if (document.querySelector("#wrap.logged-out, body.logged-out")) return null;
    if (o.trustNoUser) { try { if (sessionStorage.getItem(NO_USER) === "1") return null; } catch { /* storage blocked */ } }
    try { return posId(await getAuthedUserId()); }
    catch { try { sessionStorage.setItem(NO_USER, "1"); } catch { /* storage blocked */ } return null; }
  });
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
  try { return posId((await rbx<{ id: number }>("https://users.roblox.com/v1/users/authenticated", { fresh: true, retry429: false })).id); }
  catch { return null; }
}

/** hasRobloxSubscription for the viewer (true/false); null when logged out or the lookup failed. One lookup per tab session. */
export function hasPlus(uid?: number | null): Promise<boolean | null> {
  return memo("hasPlus", async () => {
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
  });
}
