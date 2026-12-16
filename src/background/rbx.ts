// Small Roblox request helpers shared by the background features (playtime tracker, notifications).
// Nothing is kept in worker memory: the CSRF token and the user id live in chrome.storage.session.
// Everything goes to roblox.com with the user's own session; nothing is sent anywhere else.

import { K_LAST_USER, lastUser, rememberUser } from "../shared/userScope";

const S_UID = "rx.pt.uid";     // storage.session: { id, t, c } (c = loginMark() when the id was looked up)
const S_CSRF = "rx.pt.csrf";   // storage.session: token
const K_MARK = "rx.us.mark";   // storage.local: { id, c } = the account in rx.us.last and loginMark() when it was seen (outlives a restart, like the hint)
const UID_TTL = 10 * 60_000;
const WHO = "https://users.roblox.com/v1/users/authenticated";

export class HttpError extends Error { constructor(public status: number, public retryAfter = 0) { super("http " + status); } }

export async function getJson(f: typeof fetch, url: string, init: RequestInit & { body?: string }): Promise<unknown> {
  const headers: Record<string, string> = {};
  if (init.method === "POST") {
    headers["content-type"] = "application/json";
    const t = (await chrome.storage.session.get(S_CSRF))[S_CSRF];
    if (typeof t === "string" && t) headers["x-csrf-token"] = t;
  }
  let res = await f(url, { ...init, credentials: "include", headers });
  const fresh = res.status === 403 ? res.headers.get("x-csrf-token") : null;
  if (fresh) {
    await chrome.storage.session.set({ [S_CSRF]: fresh });
    res = await f(url, { ...init, credentials: "include", headers: { ...headers, "x-csrf-token": fresh } });
  }
  if (!res.ok) throw new HttpError(res.status, Number(res.headers.get("retry-after")) || 0);
  return res.json();
}

/** A short hash of the live Roblox session cookie (never the cookie itself): "" = no cookie (signed out), null = cannot tell. */
export async function loginMark(): Promise<string | null> {
  if (!chrome.cookies?.get || !globalThis.crypto?.subtle) return null;
  try {
    const c = await chrome.cookies.get({ url: "https://www.roblox.com/", name: ".ROBLOSECURITY" });
    if (!c?.value) return "";
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(c.value)));
    return Array.from(d.subarray(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

export async function userId(f: typeof fetch, now: number): Promise<number> {
  const got = (await chrome.storage.session.get(S_UID))[S_UID] as { id: number; t: number; c?: string } | undefined;
  const mark = await loginMark();
  // A sign-out/in on roblox.com changes the session cookie: drop the cached id so the new account's data is not compared to the old one's.
  // Checked here, each time the id is used, instead of a cookies.onChanged listener: Chrome cannot filter that event, so it woke the
  // worker for every cookie written on every site. Every per-account read and write goes through this function first.
  if (got && mark !== null && typeof got.c === "string" && got.c !== mark) await forgetUserId();
  else if (got && got.id > 0 && now - got.t < UID_TTL) { seen = mark !== null ? { id: got.id, c: mark } : null; return got.id; }
  const j = (await getJson(f, WHO, { method: "GET" })) as { id?: number };
  if (typeof j?.id !== "number" || j.id <= 0) throw new HttpError(401);
  await chrome.storage.session.set({ [S_UID]: { id: j.id, t: now, ...(mark !== null ? { c: mark } : {}) } });
  seen = mark !== null ? { id: j.id, c: mark } : null;
  return j.id;
}
let seen: { id: number; c: string } | null = null; // the last userId() answer and the login it was for (rememberLogin saves it)

/** After a userId() answer: save it as the "last account" hint, with the login it belongs to, so knownUser() can trust it later. */
export async function rememberLogin(uid: number): Promise<void> {
  await rememberUser(chrome.storage.local, uid);
  if (!seen || seen.id !== uid) return;
  const m = (await chrome.storage.local.get(K_MARK))[K_MARK] as { id?: number; c?: string } | undefined;
  if (m?.id !== seen.id || m?.c !== seen.c) await chrome.storage.local.set({ [K_MARK]: seen });
}

/** The last account, but only while the live login is still the one it was seen with; null = unknown, so the caller polls once and
 *  userId() finds out. No network: one cookie read and a hash. Alarm decisions use this, never rx.us.last alone: with no cookie
 *  listener, a sign-in as another account leaves the hint on the old one, and its empty watch lists would keep the alarms off. */
export async function knownUser(): Promise<number | null> {
  const hint = await lastUser(chrome.storage.local);
  if (!hint) return null;
  const mark = await loginMark();
  if (mark === null) return hint; // cannot tell (no cookies API): the hint as before
  const m = (await chrome.storage.local.get(K_MARK))[K_MARK] as { id?: number; c?: string } | undefined;
  return m?.id === hint && m.c === mark ? hint : null;
}

const forgotten: (() => void)[] = [];
/** `cb` runs after forgetUserId (playtime and notify decide their alarms again for whoever is signed in now). */
export const onForget = (cb: () => void): void => { forgotten.push(cb); };
/** Drops the cached id and the stored "last account" hint (which outlives a browser restart; the id does not). */
export const forgetUserId = async (): Promise<void> => {
  await chrome.storage.session.remove(S_UID); await chrome.storage.local.remove([K_LAST_USER, K_MARK]);
  for (const cb of forgotten) { try { cb(); } catch { /* one listener must not stop the others */ } }
};
(globalThis as { __rxRbx?: unknown }).__rxRbx = { userId, forgetUserId, loginMark };

export const BACKOFF_MIN = [2, 4, 8, 16, 30];   // minutes, doubling, capped
export const LOGGED_OUT_MIN = 10;
