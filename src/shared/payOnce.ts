// Never pay twice for one item. A purchase is remembered before it is sent and forgotten when Roblox answers clearly; one without a clear
// answer blocks that item for that account in every window, tab and after a reload, until a later ownership read settles it.
// One storage key per account and item, "rx.pay.<user>.<Asset|Bundle>:<id>" -> when it was sent: tabs can't overwrite each other's.
import { readOutcome, type Outcome } from "./quickbuy";

/** How long Roblox gets to finish an unclear purchase before "not owned" is believed. */
const SETTLE = 10 * 60_000;
export const OWNED_UNREAD = "Couldn't check whether you already own this. Nothing was bought.";
export const STILL_UNCLEAR = "An earlier payment for this had no clear answer and may still go through. Nothing was bought now; try again in about 10 minutes.";
const keyOf = (uid: number, item: string) => `rx.pay.${uid}.${item}`;
type McpJob = { kind?: string; creator?: string; state?: string; at: number; ids?: { target?: unknown } };

/** When the last purchase of this item without a clear answer was sent (from a page or by MCP), or null. `item`: "Asset:1" or "Bundle:1". */
export async function sentAt(uid: number, item: string): Promise<number | null> {
  const k = keyOf(uid, item), got = await chrome.storage.local.get([k, "mcp.jobs"]);
  const jobs = Object.values((got["mcp.jobs"] ?? {}) as Record<string, McpJob>)
    .filter((j) => j.kind === "buy" && j.creator === `user:${uid}` && j.ids?.target === item && (j.state === "sending" || j.state === "unknown"));
  const all = [...(got[k] === undefined ? [] : [got[k] as number]), ...jobs.map((j) => j.at)];
  return all.length ? Math.max(...all) : null;
}
/** May a "not owned" that was read at `readAt` be believed after a purchase sent at `sent`? */
export const settled = (sent: number | null, readAt: number): boolean => sent === null || readAt - sent >= SETTLE;

/** Sends one purchase, once. `readAt`: when the ownership read that said "not owned" began. */
export async function payOnce(uid: number, item: string, readAt: number, send: () => Promise<{ status: number; body: unknown }>): Promise<Outcome> {
  const k = keyOf(uid, item);
  try {
    // the lock: two tabs that reach this line together
    const free = await navigator.locks.request(k, async () => {
      if (!settled(await sentAt(uid, item), readAt)) return false;
      await chrome.storage.local.set({ [k]: Date.now() });
      return true;
    });
    if (!free) return { kind: "unknown", message: STILL_UNCLEAR };
  } catch { return { kind: "refused", code: "NotSaved", message: "Could not save that this payment starts. Nothing was bought." }; }
  let out: Outcome;
  try { const r = await send(); out = readOutcome(r.status, r.body); } catch { out = readOutcome(0, null); }
  if (out.kind === "refused" || (out.kind === "bought" && !out.pending)) await chrome.storage.local.remove(k).catch(() => {});
  return out;
}
