// Never pay twice for one item. A purchase is remembered before it is sent, and forgotten only when Roblox clearly refuses it. For 10 minutes
// after it a "not owned" is not believed, in every window, tab and after a reload; an unclear one also blocks for as long as ownership can't be read.
// One storage key per account and item, so tabs can't overwrite each other's: "rx.pay.<user>.<Asset|Bundle>:<id>" -> when it was sent, or
// { done: when it was bought }.
import { readOutcome, type Outcome } from "./quickbuy";

/** How long Roblox gets to finish a purchase before "not owned" is believed. */
const SETTLE = 10 * 60_000, DAY = 86_400_000;
export const OWNED_UNREAD = "Couldn't check whether you already own this. Nothing was bought.";
const STILL_UNCLEAR = "An earlier payment for this had no clear answer and may still go through. Nothing was bought now; try again in about 10 minutes.";
const BOUGHT = "You bought this a moment ago. Nothing was bought now.";
const PRE = "rx.pay.", keyOf = (uid: number, item: string) => `${PRE}${uid}.${item}`;
type Paid = { at: number; done: boolean };
type McpJob = { kind?: string; creator?: string; state?: string; at: number; sent?: number; ids?: { target?: unknown } };
const paidOf = (v: unknown): Paid => typeof v === "number" ? { at: v, done: false } : { at: (v as { done: number }).done, done: true };

/** The last purchase of this item from a page, or null. `item`: "Asset:1" or "Bundle:1". */
export async function pagePaid(uid: number, item: string): Promise<Paid | null> {
  const k = keyOf(uid, item), v = (await chrome.storage.local.get(k))[k];
  return v === undefined ? null : paidOf(v);
}
/** The last one by MCP that is open or finished. */
async function mcpPaid(uid: number, item: string): Promise<Paid | null> {
  const jobs = Object.values(((await chrome.storage.local.get("mcp.jobs"))["mcp.jobs"] ?? {}) as Record<string, McpJob>)
    .filter((j) => j.kind === "buy" && j.creator === `user:${uid}` && j.ids?.target === item && (j.state === "sending" || j.state === "unknown" || (j.state === "done" && j.sent)))
    .map((j) => ({ at: j.sent ?? j.at, done: j.state === "done" }));
  return jobs.sort((a, b) => b.at - a.at)[0] ?? null;
}
export async function lastPaid(uid: number, item: string): Promise<Paid | null> {
  const [a, b] = await Promise.all([pagePaid(uid, item), mcpPaid(uid, item)]);
  return a && b ? (a.at > b.at ? a : b) : a ?? b;
}
/** May a "not owned" that was read at `readAt` be believed after this purchase? */
export const settled = (last: Paid | null, readAt: number): boolean => !last || readAt - last.at >= SETTLE;
export const whyNot = (last: Paid): string => last.done ? BOUGHT : STILL_UNCLEAR;

async function dropOld(): Promise<void> {
  const all = await chrome.storage.local.get(null);
  await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith(PRE) && Date.now() - paidOf(all[k]).at > DAY));
}

/** Sends one purchase, once. `readAt`: when the ownership read that said "not owned" began. */
export async function payOnce(uid: number, item: string, readAt: number, send: () => Promise<{ status: number; body: unknown }>): Promise<Outcome> {
  const k = keyOf(uid, item);
  try {
    // the lock: two tabs that reach this line together
    const last = await navigator.locks.request(k, async () => {
      const before = await lastPaid(uid, item);
      if (!settled(before, readAt)) return before;
      await dropOld().catch(() => {});
      await chrome.storage.local.set({ [k]: Date.now() });
      // MCP can't share the lock. It saves its job and then looks at this key, so at least one of the two sees the other.
      const mcp = await mcpPaid(uid, item);
      if (settled(mcp, readAt)) return null;
      await chrome.storage.local.remove(k);
      return mcp;
    });
    if (last) return last.done ? { kind: "refused", code: "Paid", message: BOUGHT, owned: true } : { kind: "unknown", message: STILL_UNCLEAR };
  } catch { return { kind: "refused", code: "NotSaved", message: "Could not save that this payment starts. Nothing was bought." }; }
  let out: Outcome;
  try { const r = await send(); out = readOutcome(r.status, r.body); } catch { out = readOutcome(0, null); }
  if (out.kind === "refused") await chrome.storage.local.remove(k).catch(() => {});
  else if (out.kind === "bought" && !out.pending) await chrome.storage.local.set({ [k]: { done: Date.now() } }).catch(() => {});
  return out;
}
