// The sums behind sending Robux: Roblox's limits, what I sent, what is left of it, and the typed amount. It stands behind a payment, so whatever it
// can't read is an error. Never a 0, and never "no limit".

export const DAY = 86_400_000, MONTH = 30 * DAY;
/** `once`: the most per transfer; null: Roblox gave none. */
export type Limits = { daily: number; monthly: number; once: number | null };
/** `amount`: what really left, 0 when all of it came back. `id`: Roblox's own, the only proof that an unclear transfer went through. */
export type Sent = { at: number; amount: number; id: string | null };

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export function parseLimits(raw: unknown): Limits {
  const o = raw as Record<string, unknown> | null, daily = o?.["dailyLimit"], monthly = o?.["monthlyLimit"], once = o?.["perTransferLimit"] ?? 0; // left out, null or 0: Roblox gave none
  if (!whole(daily) || !whole(monthly) || !whole(once)) throw new Error("Not the transfer limits");
  return { daily, monthly, once: once || null };
}

type Row = { created?: unknown; currency?: { amount?: unknown } | null; details?: { transferRole?: unknown; transferRequestId?: unknown } | null } | null;
/** Newest first. One row nobody can read spoils the list: without it, more would seem to be left than Roblox allows. */
export function parseSent(rows: readonly unknown[]): Sent[] {
  const all: Sent[] = [], byId = new Map<string, Sent>();
  for (const r of rows as readonly Row[]) {
    const at = typeof r?.created === "string" ? Date.parse(r.created) : NaN, amount = r?.currency?.amount, role = r?.details?.transferRole, given = r?.details?.transferRequestId;
    if (!Number.isFinite(at) || !Number.isSafeInteger(amount)) throw new Error("A transfer without a date or an amount");
    const out = -(amount as number), mine = role === "Sender";
    if (mine ? out < 0 : out > 0) throw new Error("Robux moved in a way we don't know");
    if (!mine && role !== "SenderRefund") continue; // Robux I received
    // a number too long to be exact would be another transfer's id
    const id = typeof given === "string" && given ? given : Number.isSafeInteger(given) ? String(given) : null, same = id === null ? undefined : byId.get(id);
    if (same) { same.amount += out; same.at = Math.min(same.at, at); continue; }
    const s: Sent = { at, amount: out, id };
    all.push(s);
    if (id !== null) byId.set(id, s);
  }
  for (const s of all) s.amount = Math.max(0, s.amount) || 0; // a refund whose transfer is not in the list; and no -0
  return all.sort((a, b) => b.at - a.at);
}

/** `next`: when the oldest counted transfer stops counting, and what that gives back. */
export type Room = { limit: number; used: number; left: number; next: { at: number; amount: number } | null };
/** What may still be sent, `span` ms back from `now`. */
export function room(sent: readonly Sent[], limit: number, span: number, now: number): Room {
  const counted = sent.filter((s) => s.amount > 0 && s.at > now - span), used = counted.reduce((n, s) => n + s.amount, 0);
  const oldest = counted.reduce<Sent | null>((a, s) => (a && a.at <= s.at ? a : s), null);
  return { limit, used, left: Math.max(0, limit - used), next: oldest && { at: oldest.at + span, amount: oldest.amount } };
}

/** Plain digits only, else null. Anything else is refused and not repaired: a wrong guess sends another amount than the user meant. */
export function amountOf(typed: string): number | null {
  const n = /^[0-9]{1,9}$/.test(typed.trim()) ? Number(typed.trim()) : 0;
  return n > 0 ? n : null;
}
