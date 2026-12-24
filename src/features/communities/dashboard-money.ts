// Dashboard, money: your own totals and what they are worth, or a community's funds, pending Robux, revenue and latest transactions.
// Every number has three states: known, hidden from this role, and not loaded. They look different, and none of them is 0.
// Streamer mode: only a balance (the funds, and what they are worth) is "robux". What was earned, spent or is pending is "amounts".
import { h } from "../../core";
import { date, number, robux } from "../../core/format";
import { mask } from "../../ui";
import { select } from "../../ui/float.shared";
import { emptyState, failed, segments, skeleton, swap } from "../../ui/flow.shared";
import { convert, devexRate, formatMoney, normalise, normaliseAll, type RawTx } from "../trades-money/public";
import { funds, groupRevenue, groupTransactions, isAbort, myTotals, sorry } from "./api";
import type { Desk } from "./dashboard";
import { tile } from "./dashboard-games";
import { earned, PERIODS, signedFor, spent, unread, type Period } from "./money";
import { parseRevenue, type Revenue } from "./public";

const TYPES = [["Sale", "Sales"], ["Purchase", "Purchases"], ["GroupPayout", "Payouts"], ["AdSpend", "Ad spend"], ["EngagementPayout", "Daily engagement rewards"]] as const;
const LATEST = 25;

export function money(c: Desk): Promise<HTMLElement> | HTMLElement { return c.owner.type === "user" ? mine(c) : community(c, c.owner.id); }

/** An amount. Its tip never repeats the number: a tip is not masked in streamer mode. */
const cash = (name: string, value: number | null, why = value == null ? "Roblox did not say" : "") => tile(name, value, robux, why);
/** What these Robux are worth at Roblox's own cash-out rate. */
async function devex(c: Desk, amount: number): Promise<HTMLElement> {
  const v = convert(Math.max(0, amount), "devex", c.page.get("money.currency"), amount ? await devexRate(c.page) : null);
  return tile("At DevEx rate", v ? v.value : null, (n) => formatMoney(n, v?.code ?? "USD"), v ? `About what this cashes out for through the Developer Exchange.${v.live || !amount ? "" : " Default rate: Roblox's current one couldn't be read."}` : "Unknown");
}
const lines = (r: Revenue, none: string) => r.lines.length ? mask(h("div", { class: "rows" }, ...r.lines.map((l) => h("div", null, h("span", null, l.label), h("span", { class: l.value < 0 ? "out" : "" }, robux(l.value))))), "amounts") : h("p", { class: "muted" }, none);

/** A choice above a box that is loaded again for every choice. Only the newest answer is drawn. */
function part<V extends string | null>(c: Desk, first: V, load: (v: V, life: AbortController) => Promise<HTMLElement>): { box: HTMLElement; go(v: V): void } {
  const box = h("div", { role: "status" });
  let life = new AbortController();
  c.life.signal.addEventListener("abort", () => life.abort());
  const go = (v: V) => {
    life.abort(); life = new AbortController();
    const now = life;
    void swap(box, skeleton("text", { count: 4 }));
    load(v, now).then((el) => { if (!now.signal.aborted) void swap(box, el); }, (e: unknown) => { if (!isAbort(e) && !now.signal.aborted) void swap(box, failed(sorry(e), e, () => go(v))); });
  };
  go(first);
  return { box, go };
}
const periods = (go: (p: Period) => void) => segments<Period>({ label: "Period", value: "Month", choices: PERIODS.map(([value, label]) => ({ value, label })), onChange: go });

function mine(c: Desk): HTMLElement {
  const p = part<Period>(c, "Month", async (period, life) => {
    const t = await myTotals(life, c.me, period), income = earned(t), low = unread(t) ? " Roblox left out a part, so this may be too low." : "";
    return h("div", null, mask(h("div", { class: "tiles" }, cash("Creator income", income, income == null ? "Roblox did not say" : `Sales, payouts and revenue shares. Not bought Robux, stipends or trades.${low}`), ...(income == null ? [] : [await devex(c, income)])), "amounts"),
      mask(h("div", { class: "tiles" }, cash("Spent on purchases", spent(t))), "amounts"), lines(parseRevenue(t), "Nothing in this period."));
  });
  return h("div", null, h("div", { class: "bar" }, periods(p.go).el), p.box);
}

async function community(c: Desk, gid: number): Promise<HTMLElement> {
  const [have, first] = await Promise.allSettled([funds(c.life, gid), groupRevenue(c.life, gid, "Month")]);
  if (have.status === "rejected" && first.status === "rejected") throw have.reason; // nothing to show: the tab says why
  if (have.status === "fulfilled" && first.status === "fulfilled" && have.value === null && first.value === null) return emptyState({ title: "Hidden for your role", text: "This community does not show its money to your role." });
  const top = part<null>(c, null, async (_, life) => {
    const now = await funds(life, gid);
    return mask(h("div", { class: "tiles" }, cash("Community funds", now, now === null ? "Hidden for your role" : ""), ...(now === null ? [] : [await devex(c, now)])), "robux");
  });
  const revenue = part<Period>(c, "Month", async (period, life) => {
    const r = await groupRevenue(life, gid, period);
    return r ? h("div", null, mask(h("div", { class: "tiles" }, cash("Revenue", r.total), cash("Pending", r.pending)), "amounts"), lines(r, "Nothing earned in this time.")) : h("p", { class: "muted" }, "Revenue is hidden for your role.");
  });
  const latest = part<string>(c, "Sale", async (type, life) => {
    const page = await groupTransactions(life, gid, type, "", LATEST);
    if (!page) return h("p", { class: "muted" }, "Transactions are hidden for your role.");
    const sent = (page.raw as { data: RawTx[] }).data, list = normaliseAll(sent).slice(0, LATEST), odd = sent.filter((r) => !normalise(r)).length;
    const note = odd > 0 && h("p", { class: "muted" }, `${number(odd)} of ${number(sent.length)} transactions couldn't be read.`);
    return list.length ? h("div", null, note, mask(h("div", { class: "rows tx" }, ...list.map((t) => { const n = signedFor(t.type, t.amount); return h("div", null, h("span", { class: "muted" }, date(t.at)), h("span", null, t.name || t.type, t.pending && " (pending)"), h("span", null, t.counterparty), h("span", { class: n < 0 ? "out" : "in" }, `${n > 0 ? "+" : ""}${robux(n)}`)); })), "amounts")) : note || h("p", { class: "muted" }, "No transactions of this kind yet.");
  });
  const kind = select<string>({ label: "Kind", hideLabel: true, value: "Sale", choices: TYPES.map(([value, label]) => ({ value, label })), onChange: latest.go });
  return h("div", null, top.box, h("h3", { class: "sub" }, "Revenue"), h("div", { class: "bar" }, periods(revenue.go).el), revenue.box, h("h3", { class: "sub" }, "Latest transactions"), h("div", { class: "bar" }, kind.el), latest.box);
}
