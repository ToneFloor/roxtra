// Small Roblox request helpers shared by the background features (playtime tracker, notifications).
// Nothing is kept in worker memory: the CSRF token and the user id live in chrome.storage.session.
// Everything goes to roblox.com with the user's own session; nothing is sent anywhere else.

import { K_LAST_USER } from "../shared/userScope";

const S_UID = "rx.pt.uid";     // storage.session: { id, t }
const S_CSRF = "rx.pt.csrf";   // storage.session: token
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

export async function userId(f: typeof fetch, now: number): Promise<number> {
  const got = (await chrome.storage.session.get(S_UID))[S_UID] as { id: number; t: number } | undefined;
  if (got && got.id > 0 && now - got.t < UID_TTL) return got.id;
  const j = (await getJson(f, WHO, { method: "GET" })) as { id?: number };
  if (typeof j?.id !== "number" || j.id <= 0) throw new HttpError(401);
  await chrome.storage.session.set({ [S_UID]: { id: j.id, t: now } });
  return j.id;
}

/** Drops the cached id and the stored "last account" hint. The hint outlives a browser restart, the id does not, so listeners watch the hint. */
export const forgetUserId = async (): Promise<void> => { await chrome.storage.session.remove(S_UID); await chrome.storage.local.remove(K_LAST_USER); };
// A sign-out/in on roblox.com changes the session cookie: drop the cached id so the new account's data is not compared to the old one's.
chrome.cookies?.onChanged.addListener(({ cookie }) => { if (cookie.name === ".ROBLOSECURITY") void forgetUserId(); });

export const BACKOFF_MIN = [2, 4, 8, 16, 30];   // minutes, doubling, capped
export const LOGGED_OUT_MIN = 10;
