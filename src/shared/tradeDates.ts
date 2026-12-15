// Adapted from RoValra (GPL-3.0) content/features/trading/tradeCompletedDate.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Pure helpers to work out WHEN a completed trade finished. The trades list only has the sent date, so the
// completion time is found from Roblox's own records, in RoValra's order:
//   1. the "Trade with X completed!" system message (sender id 1) in the inbox,
//   2. a TradeRobux transaction with the partner (only trades that moved Robux).
// RoValra's third source (inventory item "updated" times) needs v2 trade details plus several inventory
// pages per item and is left out on purpose (too many requests).
// No network or DOM here. Verified by test/unit/trade.test.mjs.

export const ROBLOX_SENDER_ID = 1;
export const MESSAGE_MATCH_WINDOW = 2 * 60 * 1000;
/** A trade stays open at most 5 days; allow the match window on top. */
export const TRADE_LIFETIME = 5 * 24 * 60 * 60 * 1000 + MESSAGE_MATCH_WINDOW;
export const COMPLETED_SUBJECT = /^Trade with (.+) completed!$/;
export const REQUEST_SUBJECT = /^You have a Trade request from (.+)\.$/;

export type InboxMessage = { subject?: string; created: string; sender?: { id?: number } };
export type BalanceTx = { created: string; agent?: { id?: number | string } };
export type CompletedDate = { completed: string; direction?: "sent" | "received" };

/** Is `date` between the trade's creation and the longest a trade can stay open? */
export function isWithinTrade(date: string, createdMs: number): boolean {
  const elapsed = new Date(date).getTime() - createdMs;
  return elapsed >= 0 && elapsed <= TRADE_LIFETIME;
}

/** `messages` are Roblox's inbox order (newest first). Takes the oldest matching "completed" message, like RoValra. */
export function matchMessage(messages: InboxMessage[], partnerName: string, createdMs: number): CompletedDate | null {
  const sys = messages.filter((m) => m.sender?.id === ROBLOX_SENDER_ID);
  const done = sys.filter((m) => m.subject?.match(COMPLETED_SUBJECT)?.[1] === partnerName && isWithinTrade(m.created, createdMs)).at(-1);
  if (!done) return null;
  const received = sys.some((m) => m.subject?.match(REQUEST_SUBJECT)?.[1] === partnerName && Math.abs(new Date(m.created).getTime() - createdMs) <= MESSAGE_MATCH_WINDOW);
  return { completed: done.created, direction: received ? "received" : "sent" };
}

/** `txs` newest first (TradeRobux transactions). The oldest one with the partner inside the trade window. */
export function matchRobux(txs: BalanceTx[], partnerId: number, createdMs: number): CompletedDate | null {
  const hit = txs.filter((x) => String(x.agent?.id) === String(partnerId) && isWithinTrade(x.created, createdMs)).at(-1);
  return hit ? { completed: hit.created } : null;
}

/** Keep at most `cap` remembered dates: drop the smallest (oldest) trade ids first. */
export function capDates(map: Record<string, CompletedDate>, cap = 1000): Record<string, CompletedDate> {
  const keys = Object.keys(map).sort((a, b) => Number(a) - Number(b));
  if (keys.length <= cap) return map;
  const out: Record<string, CompletedDate> = {};
  for (const k of keys.slice(keys.length - cap)) out[k] = map[k];
  return out;
}
