// "Friends who own this". Roblox has no single question for it, so each friend's inventory is asked, only after a press: 100 friends at most, eight at a
// time, and it stops when Roblox says "too many". The answer stays in this tab for 10 minutes (sessionStorage `rx.itm.friends`, shape as in 0.8.0).
import { statusOf, type Ask } from "./ask";
import { itemKey, posId, type ItemRef } from "./parse.shared";

export const FRIEND_CAP = 100;
const AT_ONCE = 8, TTL = 10 * 60_000, KEY = "rx.itm.friends";
/** `checked`: friends whose inventory answered. `hidden`: private ones. `failed`: no answer. `stopped`: Roblox asked us to slow down. */
export type FriendOwners = { owners: { id: number; name: string }[]; checked: number; total: number; hidden?: number; failed?: number; stopped?: boolean };

export const friendsOwnText = (n: number): string => (n <= 0 ? "No friend owns this" : n === 1 ? "1 friend owns this" : `${n.toLocaleString("en-US")} friends own this`);
/** The headline. "No friend" only when every friend answered: an unknown is never a no. */
export function friendsHeadline(f: FriendOwners): string {
  if (!f.total) return "No friends yet";
  if (f.owners.length || f.checked >= f.total) return friendsOwnText(f.owners.length);
  return f.checked ? `None of the ${f.checked.toLocaleString("en-US")} checked` : "Unknown";
}
/** Up to three names. Friends' names are private: always drawn with the "friends" mask. */
export const ownerNames = (f: Pick<FriendOwners, "owners">): string => (f.owners.length ? `${f.owners.slice(0, 3).map((o) => o.name).join(", ")}${f.owners.length > 3 ? ` and ${f.owners.length - 3} more` : ""}.` : "");
/** What the number does not cover, and why. */
export function friendsNote(f: FriendOwners): string {
  const asked = Math.min(f.total, FRIEND_CAP), closed = f.stopped ? f.hidden ?? 0 : asked - f.checked - (f.failed ?? 0);
  return [f.total === 0 ? "You have no friends to check." : "",
    f.stopped ? `Checked ${f.checked} of ${f.total} friends. Roblox asked us to slow down, so the rest were not checked.` : f.total > asked ? `Asked ${asked} of your ${f.total} friends.` : "",
    closed > 0 ? `${closed} ${closed === 1 ? "has a private inventory" : "have a private inventory"}.` : "", f.failed ? `${f.failed} did not answer.` : ""].filter(Boolean).join(" ");
}

type Cache = { uid: number; v: Record<string, FriendOwners & { at: number }> };
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
function entries(raw: string | null, uid: number): Cache["v"] {
  try { const c = JSON.parse(raw ?? "null") as Cache | null; return c && c.uid === uid && c.v && typeof c.v === "object" ? c.v : {}; } catch { return {}; }
}
export function readFriendsCache(raw: string | null, uid: number, key: string, now: number): FriendOwners | null {
  const e = entries(raw, uid)[key];
  if (!e || !num(e.at) || now - e.at > TTL || now < e.at || !Array.isArray(e.owners) || !num(e.checked) || !num(e.total)) return null;
  return { owners: e.owners.filter((o) => o && posId(o.id) && typeof o.name === "string").slice(0, 200), checked: e.checked, total: e.total };
}
export function writeFriendsCache(raw: string | null, uid: number, key: string, { owners, checked, total }: FriendOwners, now: number, cap = 40): string {
  const { [key]: _old, ...v } = entries(raw, uid);
  const all = Object.entries({ ...v, [key]: { owners, checked, total, at: now } });
  return JSON.stringify({ uid, v: Object.fromEntries(all.slice(-cap)) } satisfies Cache);
}
// the page's own scripts can read and change sessionStorage: this holds nothing they could not ask Roblox themselves, and nothing acts on it
const stored = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
export const cachedFriends = (uid: number, item: ItemRef): FriendOwners | null => readFriendsCache(stored(), uid, itemKey(item), Date.now());

type Friend = { id: number; name: string };
export function parsePeople(json: unknown): Friend[] {
  const rows = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) throw new Error("not a list of people");
  return rows.flatMap((r: Record<string, unknown> | null) => { const id = posId(r?.id); return id ? [{ id, name: String(r?.displayName || r?.name || "").trim() }] : []; });
}
const yesNo = (json: unknown): boolean => { if (typeof json !== "boolean") throw new Error("not yes or no"); return json; };

/** Rejects when nothing could be learned; then nothing is kept. */
export async function friendsOwn(ask: Ask, uid: number, item: ItemRef, signal: AbortSignal, nameOf: (id: number) => Promise<string | null>): Promise<FriendOwners> {
  const all = await ask(`https://friends.roblox.com/v1/users/${uid}/friends`, { parse: parsePeople, private: true, maxAge: 60_000, retry: false });
  const list = all.slice(0, FRIEND_CAP), own = new Set<number>();
  let checked = 0, hidden = 0, failed = 0, stopped = false;
  for (let i = 0; i < list.length && !stopped; i += AT_ONCE) {
    signal.throwIfAborted();
    await Promise.all(list.slice(i, i + AT_ONCE).map(async (f) => {
      try { if (await ask(`https://inventory.roblox.com/v1/users/${f.id}/items/${item.type}/${item.id}/is-owned`, { parse: yesNo, private: true, maxAge: TTL, retry: false })) own.add(f.id); checked++; }
      catch (e) { signal.throwIfAborted(); const s = statusOf(e); if (s === 429) stopped = true; else if (s === 403) hidden++; else failed++; }
    }));
  }
  if (!checked && failed) throw new Error("no friend's inventory answered");
  const owners = list.filter((f) => own.has(f.id)); // the order of the friends list
  // Roblox often leaves the names out of a friends list: the ones we show are looked up
  const names = await Promise.all(owners.slice(0, 3).map((o) => o.name || nameOf(o.id).catch(() => null)));
  const res: FriendOwners = { owners: owners.map((o, i) => ({ id: o.id, name: names[i] || o.name || "a friend" })), checked, total: all.length, ...(stopped ? { stopped, hidden } : {}), ...(failed ? { failed } : {}) };
  signal.throwIfAborted();
  if (!stopped && !failed && names.every(Boolean)) try { sessionStorage.setItem(KEY, writeFriendsCache(stored(), uid, itemKey(item), res, Date.now())); } catch { /* full or blocked: ask again next time */ }
  return res;
}
