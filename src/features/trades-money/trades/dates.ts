// When a completed trade finished. The trades list only has the day it was sent. Order of the sources as in RoValra (GPL-3.0),
// content/features/trading/tradeCompletedDate.js @284a706, https://github.com/NotValra/RoValra. Written anew for ROXTRA:
// first Roblox's own "Trade with X completed!" message, then a Robux transaction with that partner.

const ROBLOX = 1, NEAR = 2 * 60_000;
/** A trade stays open for 5 days at most. */
export const TRADE_LIFETIME = 5 * 86_400_000 + NEAR;
export type InboxMessage = { subject?: string; created: string; sender?: { id?: number } };
export type BalanceTx = { created: string; agent?: { id?: number | string } };
export type CompletedDate = { completed: string; direction?: "sent" | "received" };

export function isWithinTrade(date: string, sentMs: number): boolean {
  const passed = Date.parse(date) - sentMs;
  return passed >= 0 && passed <= TRADE_LIFETIME;
}
/** `messages`: newest first, as Roblox sends them. The oldest one that fits is this trade's. */
export function matchMessage(messages: readonly InboxMessage[], partner: string, sentMs: number): CompletedDate | null {
  const mine = messages.filter((m) => m.sender?.id === ROBLOX);
  const done = mine.filter((m) => m.subject === `Trade with ${partner} completed!` && isWithinTrade(m.created, sentMs)).at(-1);
  if (!done) return null;
  const asked = mine.some((m) => m.subject === `You have a Trade request from ${partner}.` && Math.abs(Date.parse(m.created) - sentMs) <= NEAR);
  return { completed: done.created, direction: asked ? "received" : "sent" };
}
export function matchRobux(list: readonly BalanceTx[], partnerId: number, sentMs: number): CompletedDate | null {
  const hit = list.filter((x) => Number(x.agent?.id) === partnerId && isWithinTrade(x.created, sentMs)).at(-1);
  return hit ? { completed: hit.created } : null;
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
