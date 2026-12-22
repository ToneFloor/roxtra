// Somebody the owner shares this account with (scripts/guests.mjs). The helper checked the call already; everything that protects the owner is checked
// again here: what is open to them, which account is signed in, and the Robux limit, in the same step that saves the payment.
import { NEVER_ARGS, SWITCHES, whyNot } from "../../../../scripts/tools/guest.mjs";
import { stepOp, targetOf, toolName } from "./calls";
import { host, use } from "./host";
import { linesOf } from "./log";
import type { Fetch } from "./roblox";
import { fail, type Failure, isObj, type Obj, robux } from "./value";
import { me } from "./who";

export type Guest = { name: string; account: number; robuxPerDay: number; allow: string[] };
export function guestOf(v: unknown): Guest | null {
  if (!isObj(v) || typeof v.name !== "string" || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(v.name) || !robux(v.account) || robux(v.robuxPerDay) === null) return null;
  return Array.isArray(v.allow) && v.allow.every((k) => typeof k === "string" && Object.hasOwn(SWITCHES, k)) ? { name: v.name, account: v.account as number, robuxPerDay: v.robuxPerDay as number, allow: v.allow as string[] } : null;
}
export const refused = (g: Guest, op: string, params: unknown): string | null => whyNot(g.allow, op, params, stepOp);

/** Null when the shared account is the one signed in. `f` is bound to one login, so what it allows holds for every request of this call. */
export async function wrongAccount(g: Guest, f: Fetch): Promise<Failure | null> {
  const id = await me(f);
  if (typeof id !== "number") return id;
  return id === g.account ? null : fail("wrong_account", "The browser is signed in to another account than the one the owner shares. Nothing was done.");
}

/** Payment records of calls that cost nothing: a new price for many items, and trades (a guest can't put Robux in one). */
const FREE = /^(?:bulk|trade(?:[_.]\w+)?)$/;
/** Runs one writing call. Every payment in it needs a known amount and room under the limit. Only while nothing else writes: queue.ts `alone`. */
export async function limited<T>(g: Guest, run: () => Promise<T>): Promise<T> {
  const h = host(), { ledger } = h;
  use({ ...h, ledger: { ...ledger, reserve: async (s, o) => {
    if (o?.community && !g.allow.includes("payouts")) throw fail("forbidden", "This is not the account's own item, so a community may pay for it. The owner has not turned on: payouts. Nothing was spent.");
    const amount = FREE.test(s.kind) ? 0 : robux(isObj(s.quote) ? s.quote.cost : s.quote);
    if (amount === null) throw fail("price_unknown", "A guest must pass the exact expected price. Nothing was spent.");
    return ledger.reserve(s, { ...o, guest: { name: g.name, robux: amount, perDay: g.robuxPerDay } });
  } } });
  try { return await run(); } finally { use(h); }
}

/** For the activity list: a guest's batch names its steps. */
export const guestTarget = (op: string, p: unknown): string => op === "batch" && isObj(p) && Array.isArray(p.steps)
  ? (p.steps as Obj[]).map((s) => { const of = stepOp(s) ?? "", what = targetOf(of, s.params); return toolName(of).replace("roxtra_", "") + (what ? ` ${what}` : ""); }).join("; ").slice(0, 400) : targetOf(op, p);

/** roxtra_status for a guest, and `guests.mjs list` for the owner. */
export async function guestStatus(g: Guest, f: Fetch): Promise<Obj> {
  const who = await wrongAccount(g, f), spent = await host().pay.guestSpent(g.name);
  return { ok: true, connected: true, live: true, guest: g.name, account: g.account, ready: !who, ...(who ? { problem: who.error } : {}),
    open: g.allow, closed: Object.keys(SWITCHES).filter((k) => !g.allow.includes(k)), neverArguments: NEVER_ARGS, robuxPerDay: g.robuxPerDay, robuxSpentToday: spent, day: "UTC", activity: await linesOf(g.name) };
}
