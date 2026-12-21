// The only file that touches the browser's cookie API. Other code gets loginMark(): a short hash, never the login.
import { AcctError } from "../vault/format";

export const WWW = "https://www.roblox.com/";
const NAME = ".ROBLOSECURITY";
export type Live = chrome.cookies.Cookie;
export const changed = (): AcctError => new AcctError("changed", "The browser login changed. Check Manage accounts before trying again.");

export const getLive = async (): Promise<Live | null> => (await chrome.cookies.get({ url: WWW, name: NAME })) ?? null;
/** The shape of the login it replaces: host-only stays host-only, and domain, path, sameSite and an expiry still ahead are kept.
 *  With nothing to copy: .roblox.com (every subdomain needs it), lax, one year. */
function shape(like: Live | null | undefined): Omit<chrome.cookies.SetDetails, "url" | "name" | "value"> {
  const now = Date.now() / 1000, year = now + 365 * 86_400, base = { secure: true, httpOnly: true };
  if (!like) return { ...base, domain: ".roblox.com", path: "/", sameSite: "lax", expirationDate: year };
  return {
    ...base, path: like.path || "/", ...(like.hostOnly ? {} : { domain: like.domain || ".roblox.com" }),
    ...(like.sameSite && like.sameSite !== "unspecified" ? { sameSite: like.sameSite } : {}),
    ...(like.session ? {} : { expirationDate: like.expirationDate && like.expirationDate > now + 60 ? like.expirationDate : year }),
  };
}
export async function setLive(value: string, like?: Live | null): Promise<void> {
  const c = await chrome.cookies.set({ url: WWW, name: NAME, value, ...shape(like) });
  if (c && c.value !== value && c.value !== like?.value) throw changed();
  if (c?.value !== value) throw new AcctError("cookie", "The browser refused to set the Roblox session.");
}
export async function removeLive(expected: string | undefined): Promise<void> {
  await chrome.cookies.remove({ url: WWW, name: NAME });
  const left = await getLive();
  if (left && left.value !== expected) throw changed();
  if (left) throw new AcctError("cookie", "The browser did not remove the Roblox session.");
}
export async function mustBe(expected: string | undefined): Promise<void> { if ((await getLive())?.value !== expected) throw changed(); }

// ── while a login is being checked, the browser holds somebody else's for a moment ──
// Starts as true: after a crash the marker in storage must be looked at first (start() in ops.ts).
let swapping = true, turn = 0; // turn: a whole check can start and end during one request of somebody else
export const isSwapping = (): boolean => swapping;
export const swapTurn = (): number => turn;
export function beginSwap(): void { swapping = true; turn++; }
export function endSwap(): void { swapping = false; turn++; }

export async function digest(value: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** Which login this is, for caches of "who is signed in". "": signed out. null: unknown, or a check is running. */
export async function loginMark(): Promise<string | null> {
  if (swapping) return null;
  const was = turn;
  try {
    const c = await getLive(), mark = c?.value ? (await digest(c.value)).slice(0, 24) : "";
    return was === turn ? mark : null;
  } catch { return null; }
}

// ── the queue: one swap at a time, readers side by side in between ──
let writer: Promise<unknown> = Promise.resolve();
const readers = new Set<Promise<unknown>>();
const quiet = (p: Promise<unknown>) => p.then(() => undefined, () => undefined);
export function alone<T>(run: () => Promise<T>): Promise<T> {
  const p = Promise.all([writer, ...readers]).then(run);
  writer = quiet(p);
  return p;
}
export function together<T>(run: () => Promise<T>): Promise<T> {
  const p = writer.then(run), done = quiet(p).then(() => { readers.delete(done); });
  readers.add(done);
  return p;
}
