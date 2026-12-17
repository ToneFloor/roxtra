// The switcher's cookie API. Other features only consume loginMark and sessionRevision.
import { COOKIE_NAME } from "../shared/accounts";

export const WWW = "https://www.roblox.com/";
export type Cur = { userId: number; name: string; displayName: string } | null;
export class AcctError extends Error { constructor(public code: string, message: string, public current: Cur = null) { super(message); } }

export const changed = () => new AcctError("changed", "The browser login changed. Check Manage accounts before trying again.");
export type Live = chrome.cookies.Cookie;
function needCookies() { if (!chrome.cookies) throw new AcctError("perm", "The cookies permission is missing. Reload the extension."); }
export const getLive = async (): Promise<Live | null> => { needCookies(); return (await chrome.cookies.get({ url: WWW, name: COOKIE_NAME })) ?? null; };
export async function setLive(value: string, like?: Live | null): Promise<void> {
  needCookies();
  const c = await chrome.cookies.set({
    url: WWW, name: COOKIE_NAME, value, domain: like?.domain ?? ".roblox.com", path: like?.path ?? "/", secure: true, httpOnly: true,
    sameSite: like?.sameSite ?? "no_restriction", expirationDate: Date.now() / 1000 + 365 * 86400,
  });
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
