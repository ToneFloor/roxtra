// The switcher's cookie API. Other features only consume loginMark and sessionRevision.
import { COOKIE_NAME } from "../shared/accounts";

export const WWW = "https://www.roblox.com/";
export type Cur = { userId: number; name: string; displayName: string } | null;
export class AcctError extends Error { constructor(public code: string, message: string, public current: Cur = null) { super(message); } }

export const changed = () => new AcctError("changed", "The browser login changed. Check Manage accounts before trying again.");
export type Live = chrome.cookies.Cookie;
function needCookies() { if (!chrome.cookies) throw new AcctError("perm", "The cookies permission is missing. Reload the extension."); }
export const getLive = async (): Promise<Live | null> => { needCookies(); return (await chrome.cookies.get({ url: WWW, name: COOKIE_NAME })) ?? null; };
/** The attributes for the new login cookie. With an original (`like`), its shape is kept: a host-only cookie stays host-only (no
 *  domain), a domain cookie keeps its domain, the path and sameSite are its own, and its expiry is kept while it is still ahead
 *  (a session cookie stays one). Without one: Roblox's own shape (.roblox.com, every subdomain needs it), sameSite lax, one year. */
export function cookieShape(like: Live | null | undefined, now = Date.now()): Omit<chrome.cookies.SetDetails, "url" | "name" | "value"> {
  const base = { secure: true, httpOnly: true };
  if (!like) return { ...base, domain: ".roblox.com", path: "/", sameSite: "lax", expirationDate: now / 1000 + 365 * 86400 };
  const exp = like.session ? undefined : like.expirationDate != null && like.expirationDate > now / 1000 + 60 ? like.expirationDate : now / 1000 + 365 * 86400;
  return {
    ...base, path: like.path || "/", ...(like.hostOnly ? {} : { domain: like.domain || ".roblox.com" }),
    ...(like.sameSite && like.sameSite !== "unspecified" ? { sameSite: like.sameSite } : {}),
    ...(exp != null ? { expirationDate: exp } : {}),
  };
}
export async function setLive(value: string, like?: Live | null): Promise<void> {
  needCookies();
  const c = await chrome.cookies.set({ url: WWW, name: COOKIE_NAME, value, ...cookieShape(like) });
  if (c && c.value !== value && c.value !== like?.value) throw changed();
  if (c?.value !== value) throw new AcctError("cookie", "The browser refused to set the Roblox session.");
}
export async function removeLive(expected: string | undefined) {
  needCookies();
  await chrome.cookies.remove({ url: WWW, name: COOKIE_NAME });
  const remaining = await getLive();
  if (remaining && remaining.value !== expected) throw changed();
  if (remaining) throw new AcctError("cookie", "The browser did not remove the Roblox session.");
}

// Serialized by the switcher. A complete preview can restore the same login inside one identity request.
export let sessionRevision = 0;
export let recovering = false;
export function beginSwap() { recovering = true; sessionRevision++; }
export function endSwap() { recovering = false; sessionRevision++; }

export async function sessionDigest(value: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A short hash for identity caches. Empty means signed out, null means unsafe or unavailable. */
export async function loginMark(): Promise<string | null> {
  if (recovering) return null;
  const revision = sessionRevision;
  try {
    const c = await getLive();
    if (!c?.value) return revision === sessionRevision ? "" : null;
    const digest = await sessionDigest(c.value);
    return revision === sessionRevision ? digest.slice(0, 24) : null;
  } catch { return null; }
}
