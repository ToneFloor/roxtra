// How many Robux I may still send. Roblox limits what leaves in 24 hours and in 30 days, both counted back from now. Pure.
// Adapted from RoValra (GPL-3.0) src/content/core/utils/trackers/robuxTransfers.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
export const DAY = 86_400_000, MONTH = 30 * DAY;
export type Limits = { daily: number; monthly: number; /** null: Roblox gave none. */ once: number | null };
export type Sent = { at: number; /** What came back is taken off: 0 when all of it did. */ amount: number; /** Roblox's id for the transfer. */ id: string | null };

const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" ? v as Record<string, unknown> : {});
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
export function parseLimits(raw: unknown): Limits {
  const { dailyLimit, monthlyLimit, perTransferLimit } = obj(raw);
  if (!whole(dailyLimit) || !whole(monthlyLimit)) throw new Error("Not the transfer limits");
  return { daily: dailyLimit, monthly: monthlyLimit, once: whole(perTransferLimit) && perTransferLimit > 0 ? perTransferLimit : null };
}

/** My transfers, newest first, what came back taken off. Robux that left in a way we can't read is an error: a missing one would make the rest too high. */
export function parseSent(rows: readonly unknown[]): Sent[] {
  const all = new Map<string, Sent>();
  rows.forEach((row, i) => {
    const r = obj(row), d = obj(r["details"]), amount = obj(r["currency"])["amount"], at = Date.parse(String(r["created"])), role = d["transferRole"];
    if (typeof amount !== "number" || !Number.isFinite(amount) || Number.isNaN(at) || (amount < 0 && role !== "Sender")) throw new Error("A transfer that can't be read");
    if (role !== "Sender" && role !== "SenderRefund") return; // somebody sent it to me
    const id = d["transferRequestId"] == null ? null : String(d["transferRequestId"]), key = id ?? `row ${i}`, one = all.get(key) ?? { at, amount: 0 };
    all.set(key, { id, at: Math.min(one.at, at), amount: one.amount - amount });
  });
  return [...all.values()].sort((a, b) => b.at - a.at);
}

export type Room = { limit: number; used: number; left: number; /** When the oldest transfer stops counting, and what that gives back. */ next: Omit<Sent, "id"> | null };
export function room(sent: readonly Sent[], limit: number, span: number, now: number): Room {
  const mine = sent.filter((s) => s.amount > 0 && s.at > now - span), used = mine.reduce((n, s) => n + s.amount, 0), old = mine.reduce<Sent | null>((a, s) => (!a || s.at < a.at ? s : a), null);
  return { limit, used, left: Math.max(0, limit - used), next: old && { at: old.at + span, amount: old.amount } };
}

/** What was typed, as Robux to send: digits only, 1 or more. null: not an amount. */
export const amountOf = (typed: string): number | null => (/^\d{1,9}$/.test(typed.trim()) && Number(typed) > 0 ? Number(typed) : null);
