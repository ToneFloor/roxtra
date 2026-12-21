// roxtra_group_payouts. Bodies as Roblox's own payout page sends them (GroupPayouts.js): names, not numbers.
import { type Fetch, request } from "../../worker/roblox";
import { priceGuard, priorSpend, shared, spend } from "../../worker/spend";
import { isObj, type Obj, posInt, qs, robux } from "../../worker/value";
import { type Action, check, dry, get, idList, idOf, me, objectOf, pages, reads, send, stop, str, type Tools, twoStep, wrong } from "../kit";

const base = (p: Obj): string => `https://groups.roblox.com/v1/groups/${idOf(p, "groupId")}`;
const EC = "https://economy.roblox.com/v1/groups";
const eligible = (g: number, users: number[], f: Fetch) => get(`${EC}/${g}/users-payout-eligibility${qs({ userIds: users })}`, f);
const people = (rows: Iterable<readonly [number, number]>) => [...rows].map(([recipientId, amount]) => ({ recipientId, recipientType: "User", amount }));
/** [user, value] of every recipient, or an error: one that is left out would silently get nothing. */
function recipients(p: Obj, field: "amount" | "percent"): [number, number][] {
  const given = Array.isArray(p.recipients) ? p.recipients as unknown[] : [];
  const rows = given.map((x) => isObj(x) ? [posInt(x.userId), field === "amount" ? posInt(x.amount) : robux(x.percent)] as const : [null, null] as const);
  if (!rows.length || rows.some(([u, v]) => !u || v === null || (field === "percent" && v > 100)) || new Set(rows.map(([u]) => u)).size !== rows.length)
    wrong(`recipients must be unique [{userId, ${field}}] with whole ${field === "amount" ? "Robux above 0" : "percents 0-100"}.`);
  return rows as [number, number][];
}

const oneTime: Action = async (p, f) => {
  const g = idOf(p, "groupId"), code = twoStep(p), rows = recipients(p, "amount"), total = rows.reduce((s, [, n]) => s + n, 0); await me(f); // signed in?
  // Keyed by the community alone: while one payout is open, another manager, order, amount or recipient does not make it a new one.
  const s = await shared({ since: Date.now(), kind: "payout", target: String(g), ids: { paid: rows.map((r) => r.join("=")) }, quote: total, check: `roxtra_wallet transactions (groupId ${g}, transactionType GroupPayout) and the community's funds.` });
  const prior = await priorSpend(s, p, async (job) => {
    const { rows: tx } = await pages(`https://apis.roblox.com/transaction-records/v1/groups/${g}/transactions${qs({ transactionType: "GroupPayout", limit: 100, sortOrder: "Desc" })}`, f, 1);
    // Guess: agent is the recipient. If it is not, nothing matches and the payout stays open.
    const seen = new Set(tx.filter((t) => Date.parse(str(t.created)) >= job.at && isObj(t.agent) && isObj(t.currency)).map((t) => `${(t.agent as Obj).id}=${Math.abs(Number((t.currency as Obj).amount))}`));
    const paid = job.ids?.paid;
    return Array.isArray(paid) && paid.length && paid.every((x) => seen.has(x)) ? { paid } : null;
  });
  if (prior) return prior;
  check(priceGuard(total, p.expectedTotal, "payout total", p.dryRun));
  const [funds, elig] = await Promise.all([get(`${EC}/${g}/currency`, f), eligible(g, rows.map(([u]) => u), f)]);
  const have = isObj(funds) ? robux(funds.robux) : null, status = isObj(elig) && isObj(elig.usersGroupPayoutEligibility) ? elig.usersGroupPayoutEligibility : null;
  if (have === null || !status) return stop("price_unknown", "Could not read the community's funds or the payout eligibility. Nothing was paid.", { funds, eligibility: elig });
  if (have < total) stop("insufficient_funds", `The community has ${have} Robux and the payout needs ${total}. Nothing was paid.`);
  const blocked = rows.filter(([u]) => status[u] !== "Eligible").map(([userId]) => ({ userId, status: status[userId] ?? "unknown" })); // Roblox's payout page takes "Eligible" only
  if (blocked.length) stop("not_eligible", "Some recipients cannot be paid now. Nothing was paid.", { blocked });
  const url = `${base(p)}/payouts`, body = { PayoutType: "FixedAmount", Recipients: people(rows) };
  if (p.dryRun === true) return dry("POST", url, body, { total, funds: have, eligibility: status });
  // Roblox documents IdempotencyKey, but not for how long it holds: the record is the real guard.
  const x = await spend(s, p, (IdempotencyKey) => request(url, { method: "POST", body: { ...body, IdempotencyKey }, ...code }, f));
  return x.ok ? { done: true, total, result: x.r.data } : x;
};

/** Roblox replaces the whole split, so: read, merge, write. A recipient that cannot be read would be dropped by that write. */
const recurring: Action = async (p, f) => {
  twoStep(p);
  const rows = recipients(p, "percent"), current = await get(`${base(p)}/payouts`, f), all = p.replaceAll === true;
  const list = isObj(current) && Array.isArray(current.data) && !current.nextPageCursor ? current.data as unknown[] : null;
  const before = new Map((list ?? []).flatMap((x) => {
    const user = isObj(x) ? objectOf({ ok: true, data: x.user }) : {}, id = posInt(user.userId) ?? posInt(user.id), percent = isObj(x) ? robux(x.percentage) : null;
    return id && percent !== null ? [[id, percent] as const] : [];
  }));
  const whole = before.size === list?.length;
  if (!whole && !all) stop("bad_response", "Could not read the whole current split, and writing would remove the missing recipients. Nothing was changed. replaceAll:true sets a new list on purpose.", { current });
  const after = new Map(all ? [] : before);
  for (const [u, n] of rows) if (n) after.set(u, n); else after.delete(u);
  const sum = [...after.values()].reduce((a, b) => a + b, 0);
  if (sum > 100) wrong(`The split would total ${sum}%; it must be 100% or less.`);
  return send(p, f, "POST", `${base(p)}/payouts/recurring`, { PayoutType: "Percentage", Recipients: people(after) },
    { before: Object.fromEntries(before), after: Object.fromEntries(after), removed: [...before.keys()].filter((u) => !after.has(u)), ...(whole ? {} : { note: "The old split was not fully readable, so before and removed are incomplete." }) });
};

export const payouts: Tools[string] = {
  restriction: reads((p) => `${base(p)}/payout-restriction`),
  recurring_get: reads((p) => `${base(p)}/payouts`),
  eligibility(p, f) { const users = idList(p, "userIds"); return users.length ? eligible(idOf(p, "groupId"), users, f) : wrong("userIds must list user ids."); },
  one_time: oneTime, set_recurring: recurring,
};
