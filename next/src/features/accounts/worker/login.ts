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
/** Shared by the two copies of this file: worker.ts, which is always there, and ops.ts, which loads when it is needed (useState).
 *  `swapping` starts as true: after a crash the marker in storage must be looked at first. `turn`: a whole check can start and end during one
 *  request of somebody else. `running`: operations at work. */
export type LoginState = { swapping: boolean; turn: number; running: number };
let S: LoginState = { swapping: true, turn: 0, running: 0 };
export const state = (): LoginState => S;
export const useState = (s: LoginState): void => { S = s; };
export const isSwapping = (): boolean => S.swapping;
export const swapTurn = (): number => S.turn;
export function beginSwap(): void { S.swapping = true; S.turn++; }
export function endSwap(): void { S.swapping = false; S.turn++; }
/** The way back to the login that was there before (swap.ts). */
export const K_MARKER = "rx.accounts.restore";

export async function digest(value: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** Which login this is, for caches of "who is signed in". "": signed out. null: unknown, or a check is running. */
export async function loginMark(): Promise<string | null> {
  if (S.swapping) return null;
  const was = S.turn;
  try {
    const c = await getLive(), mark = c?.value ? (await digest(c.value)).slice(0, 24) : "";
    return was === S.turn ? mark : null;
  } catch { return null; }
}

// ── one swap at a time, readers side by side in between: the browser's own lock, first come first served ──
const queue = <T>(mode: LockMode, run: () => Promise<T>): Promise<T> => navigator.locks.request("rx.login", { mode }, async () => {
  S.running++;
  try { return await run(); } finally { S.running--; }
}) as Promise<T>;
export const alone = <T>(run: () => Promise<T>): Promise<T> => queue("exclusive", run);
export const together = <T>(run: () => Promise<T>): Promise<T> => queue("shared", run);
