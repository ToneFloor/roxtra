// roxtra_wallet, without DevEx (devex.ts).
import { normalise, normaliseAll, type RawTx } from "../../areas";
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isObj, type Obj, posInt, qs } from "../../worker/value";
import { type Action, get, idOf, me, more, pages, pageSize, str, type Tools, wrong } from "../kit";
import { devexInfo, devexRequest } from "./devex";

const EC = "https://economy.roblox.com/v1", TX = "https://apis.roblox.com/transaction-records/v1";
const group = (p: Obj): number | null => p.groupId === undefined ? null : idOf(p, "groupId");
/** These answer for the signed-in account only. */
const own = (run: Action): Action => (p, f, a) => p.groupId === undefined ? run(p, f, a) : wrong(posInt(p.groupId) ? `${a} is about your own account: leave groupId out.` : "groupId must be a positive integer.");

/** Rows of one type, newest first; what could not be read is counted, not dropped without a word. */
async function records(p: Obj, f: Fetch, type: string, limit: number, defPages: number) {
  if (!/^[A-Za-z]{2,40}$/.test(type)) wrong("transactionType must be a word like Sale, Purchase, GroupPayout or DevEx.");
  const g = group(p), owner = g ? `groups/${g}` : `users/${await me(f)}`;
  const r = await pages(`${TX}/${owner}/transactions${qs({ transactionType: type, limit, sortOrder: "Desc" })}`, f, clampLimit(p.pages, defPages, 10), str(p.cursor));
  const unreadable = r.rows.filter((x) => !normalise(x as unknown as RawTx)).length;
  return { tx: normaliseAll(r.rows as unknown as RawTx[]), complete: !r.nextCursor, note: { ...(unreadable ? { unreadableRows: unreadable } : {}), ...more(r) } };
}

export const wallet: Tools[string] = {
  balance: (p, f) => { const g = group(p); return get(g ? `${EC}/groups/${g}/currency` : `${EC}/user/currency`, f); },
  premium: own(async (_, f) => {
    const userId = await me(f);
    return { userId, premium: await get(`https://premiumfeatures.roblox.com/v1/users/${userId}/validate-membership`, f) === true, note: "Premium only. It does not show whether Roblox Plus discounts apply." };
  }),
  async totals(p, f) {
    const timeFrame = ["Day", "Week", "Month", "Year"].includes(str(p.timeFrame)) ? str(p.timeFrame) : "Month", g = group(p);
    return get(g ? `${EC}/groups/${g}/revenue/summary/${timeFrame}` : `${TX}/users/${await me(f)}/transaction-totals${qs({ timeFrame, transactionType: "summary" })}`, f);
  },
  async transactions(p, f) {
    const type = str(p.transactionType) || "Purchase", { tx, note } = await records(p, f, type, pageSize(p.limit, [10, 25, 50, 100], 25), 1);
    return { transactionType: type, count: tx.length, ...note,
      transactions: tx.map((t) => ({ at: new Date(t.at).toISOString(), type: t.type, name: t.name, itemId: t.itemId, itemType: t.itemType, counterparty: t.counterparty, amount: t.amount, pending: t.pending })) };
  },
  /** Counted from Sale rows, never the economy `Sales` field (wrong for community items). */
  async sales_by_item(p, f) {
    const { tx, complete, note } = await records(p, f, "Sale", 100, 5), items = new Map<string, { itemId: number | null; itemType: string; name: string; sales: number; robux: number; pendingRobux: number; days: Record<string, number> }>();
    for (const t of tx) {
      const key = `${t.itemType}:${t.itemId ?? t.name}`, day = new Date(t.at).toISOString().slice(0, 10);
      let e = items.get(key); if (!e) items.set(key, e = { itemId: t.itemId, itemType: t.itemType, name: t.name, sales: 0, robux: 0, pendingRobux: 0, days: {} });
      e.sales++; e.robux += t.amount; e.days[day] = (e.days[day] ?? 0) + 1;
      if (t.pending) e.pendingRobux += t.amount;
    }
    const at = (t: { at: number } | undefined) => t ? new Date(t.at).toISOString() : null;
    return { ...(isObj(p) && posInt(p.groupId) ? { groupId: posInt(p.groupId) } : {}), sales: tx.length, from: at(tx.at(-1)), to: at(tx[0]), complete, ...note,
      items: [...items.values()].sort((a, b) => b.robux - a.robux), note: "Days are UTC. complete:false means older sales exist past nextCursor." };
  },
  devex_info: own(devexInfo),
  devex_request: own(devexRequest),
};
