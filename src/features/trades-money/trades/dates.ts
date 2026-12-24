// When a completed trade finished. The trades list only has the day it was sent. First Roblox's own message about it, then a Robux
// transaction with that partner.

/** How far the message "you have a request" may lie from the moment the trade was sent: a minute for a slow inbox, half a minute for clocks that differ. */
export const ASKED_NEAR = 90_000;
/** Roblox closes a trade after five days. A yes in the very last moment is written down a little later. */
const OPEN_FOR = 5 * 86_400_000, LAST_YES = 2 * 60_000;
export type InboxMessage = { subject?: string; created: string; sender?: { id?: number } };
export type BalanceTx = { created: string; agent?: { id?: number | string } };
export type CompletedDate = { completed: string; direction?: "sent" | "received" };

/** Can this be the end of a trade sent at `sentMs`? Never for a date nobody can read. */
const couldEnd = (date: string, sentMs: number): boolean => { const at = Date.parse(date); return at >= sentMs && at <= sentMs + OPEN_FOR + LAST_YES; };

/** `messages` newest first, walked from the oldest on: the first end that fits is this trade's, a later one more likely a later trade's.
 *  Anybody can write a message with these words, so only those of Roblox's own account count. */
export function matchMessage(messages: readonly InboxMessage[], partner: string, sentMs: number): CompletedDate | null {
  let asked = false;
  for (let i = messages.length; i--;) {
    const { subject, created, sender } = messages[i]!, words = sender?.id === 1 ? subject?.trim() : "";
    if (words === `You have a Trade request from ${partner}.`) asked ||= Math.abs(Date.parse(created) - sentMs) <= ASKED_NEAR;
    else if (words === `Trade with ${partner} completed!` && couldEnd(created, sentMs)) return { completed: created, direction: asked ? "received" : "sent" };
  }
  return null;
}
/** `list` newest first, walked the same way. A Robux record doesn't say who sent the trade. */
export function matchRobux(list: readonly BalanceTx[], partnerId: number, sentMs: number): CompletedDate | null {
  for (let i = list.length; i--;) {
    const { created, agent } = list[i]!;
    if (String(agent?.id) === String(partnerId) && couldEnd(created, sentMs)) return { completed: created };
  }
  return null;
}
/** Remembered dates: the oldest trades go first. */
export function capDates(map: Readonly<Record<string, CompletedDate>>, cap = 1000): Record<string, CompletedDate> {
  return Object.fromEntries(Object.entries(map).sort(([a], [b]) => Number(a) - Number(b)).slice(-cap));
}
/** What is stored, checked. */
export function parseDates(raw: unknown): Record<string, CompletedDate> {
  const out: Record<string, CompletedDate> = {};
  for (const [id, v] of Object.entries(raw !== null && typeof raw === "object" ? raw : {})) {
    const d = v as { completed?: unknown; direction?: unknown } | null;
    if (!/^\d+$/.test(id) || typeof d?.completed !== "string" || !Number.isFinite(Date.parse(d.completed))) continue;
    out[id] = { completed: d.completed, ...(d.direction === "sent" || d.direction === "received" ? { direction: d.direction } : {}) };
  }
  return out;
}
