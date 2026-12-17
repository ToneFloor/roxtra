// Creator dashboard only. Read-only requests start when an owner tab opens.
// A community view hides itself when Roblox answers 401/403 for funds AND revenue (no permission): nothing is shown.
import { h, injectStyle } from "./dom";
import { getTransactionTotals } from "./api";
import { PERIODS, earnedFromTotals, parseRevenue, robux, timeFrame, day, type Period } from "./creator";
import { devexRate, groupFunds, groupRevenue, groupTransactions } from "./creatorApi";
import { convert, formatMoney } from "./robuxconv";
import { normaliseAll } from "./transactions";

export const FIN_CSS = `
.rx-cf{font:13px/1.4 var(--rx-font);color:var(--rx-text)}
.rx-cf .rx-cf-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:var(--rx-s2);margin:0 0 var(--rx-s3)}
.rx-cf .rx-cf-tile{background:var(--rx-surface-2);border:1px solid var(--rx-line);border-radius:var(--rx-r2);padding:10px 12px;min-width:0}
.rx-cf .rx-cf-tile b{display:block;font-size:18px;line-height:1.25;color:var(--rx-text-strong);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-cf .rx-cf-tile span{display:block;font-size:12px;color:var(--rx-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-cf .rx-cf-bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2);margin:var(--rx-s2) 0}
.rx-cf .rx-cf-bar h4{margin:0;font-size:14px;font-weight:700;color:var(--rx-text-strong);flex:1 1 auto}
.rx-cf select{font:inherit;padding:4px 8px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit}
.rx-cf table{width:100%;border-collapse:collapse;font-size:13px}
.rx-cf th{font-weight:600;color:var(--rx-text-muted);text-align:left;padding:6px 8px;border-bottom:1px solid var(--rx-line)}
.rx-cf td{padding:6px 8px;border-bottom:1px solid var(--rx-line);vertical-align:middle}
.rx-cf .rx-n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.rx-cf .rx-in{color:var(--rx-pos)}.rx-cf .rx-out{color:var(--rx-neg)}
.rx-cf .rx-cf-msg{color:var(--rx-text-muted);font-size:12px;padding:6px 0}
.rx-cf .rx-cf-sec{margin-top:var(--rx-s4)}
`;

export type MoneyCfg = { code: string };
const msg = (t: string) => h("div", { class: "rx-cf-msg", role: "status" }, t);
const tile = (label: string, value: string, cls = "", title = "") => h("div", { class: "rx-cf-tile", title: title || null }, h("b", { class: cls || null }, value), h("span", null, label));
const sel = (opts: [string, string][], v: string, label: string, onchange: (v: string) => void) => {
  const s = h("select", { "aria-label": label }, ...opts.map(([k, l]) => h("option", { value: k }, l)));
  s.value = v; s.addEventListener("change", () => onchange(s.value));
  return s;
};
const errText = (e: unknown) => (e instanceof Error && /429/.test(e.message) ? "Roblox is rate limiting this. Try again in a minute." : "Could not load this from Roblox.");

export async function devexText(amount: number, money: MoneyCfg): Promise<string> {
  const c = convert(Math.max(0, amount), "devex", money.code, amount ? await devexRate() : null);
  return c ? formatMoney(c.value, c.code) : "";
}

const GROUP_TX_TYPES: [string, string][] = [["Sale", "Sales"], ["Purchase", "Purchases"], ["GroupPayout", "Payouts"], ["AdSpend", "Ad spend"], ["EngagementPayout", "Engagement payouts"]];

/** Funds, pending Robux, revenue summary and recent transactions of one community. `onHidden` runs when Roblox refuses
 *  (401/403) both funds and revenue: the view is then hidden and nothing else is requested. */
export function groupFinanceView(gid: number, money: MoneyCfg, onHidden?: () => void): HTMLElement {
  injectStyle("roxtra-creator-fin", FIN_CSS);
  let period: Period = "month", txType = "Sale";
  const tiles = h("div", { class: "rx-cf-tiles" });
  const lines = h("div");
  const txBox = h("div");
  const root = h("div", { class: "rx-cf", "data-gid": String(gid) }, msg("Loading community money…"));

  let summaryId = 0, txId = 0;
  async function loadSummary() {
    const id = ++summaryId;
    tiles.replaceChildren();
    lines.replaceChildren(msg("Loading…"));
    try {
      const [funds, rev] = await Promise.all([groupFunds(gid), groupRevenue(gid, period)]);
      if (id !== summaryId) return false;
      if (funds == null && rev == null) {
        txId++;
        root.hidden = true; root.replaceChildren(); onHidden?.(); return false;
      }
      const r = parseRevenue(rev);
      const dv = funds != null ? await devexText(funds, money) : "";
      if (id !== summaryId) return false;
      tiles.replaceChildren(
        tile("Community funds", funds == null ? "-" : robux(funds), "", funds == null ? "Unavailable" : ""),
        tile("Pending Robux", r.pending == null ? "-" : robux(r.pending)),
        tile(`Revenue, ${PERIODS.find((p) => p[0] === period)![1].toLowerCase()}`, rev == null ? "-" : robux(r.total)),
        ...(dv ? [tile("Funds at DevEx rate", dv, "", "What the community funds would cash out for through the Developer Exchange (approximate)")] : []));
      lines.replaceChildren(rev == null ? msg("Revenue is hidden for your role.") : r.lines.length
        ? h("table", null, h("tr", null, h("th", null, "Revenue"), h("th", { class: "rx-n" }, "Robux")),
          ...r.lines.map((l) => h("tr", null, h("td", null, l.label), h("td", { class: `rx-n ${l.value < 0 ? "rx-out" : ""}`.trim() }, robux(l.value)))))
        : msg("No revenue in this period."));
    } catch (e) { if (id === summaryId) lines.replaceChildren(msg(errText(e))); }
    return true;
  }
  async function loadTx() {
    const id = ++txId;
    txBox.replaceChildren(msg("Loading…"));
    try {
      const r = await groupTransactions(gid, txType);
      if (id !== txId) return;
      if (r == null) { txBox.replaceChildren(msg("Transactions are hidden for your role.")); return; }
      const tx = normaliseAll(r.data ?? []).slice(0, 25);
      // A payout leaves this community. Personal transaction totals count it as income.
      for (const t of tx) if (t.type === "GroupPayout") t.amount = -Math.abs(t.amount);
      txBox.replaceChildren(tx.length ? h("table", null,
        h("tr", null, h("th", null, "Date"), h("th", null, "Item"), h("th", null, "By"), h("th", { class: "rx-n" }, "Robux")),
        ...tx.map((t) => h("tr", null, h("td", null, day(t.at)), h("td", null, t.name || t.type, t.pending ? " (pending)" : ""), h("td", null, t.counterparty),
          h("td", { class: `rx-n ${t.amount < 0 ? "rx-out" : "rx-in"}` }, `${t.amount > 0 ? "+" : ""}${robux(t.amount)}`)))) : msg("No transactions of this type yet."));
    } catch (e) { if (id === txId) txBox.replaceChildren(msg(errText(e))); }
  }

  void loadSummary().then((shown) => {
    if (!shown) return;
    root.replaceChildren(tiles,
      h("div", { class: "rx-cf-bar" }, h("h4", null, "Revenue summary"), sel(PERIODS, period, "Revenue period", (v) => { period = v as Period; void loadSummary(); })), lines,
      h("div", { class: "rx-cf-bar rx-cf-sec" }, h("h4", null, "Recent transactions"), sel(GROUP_TX_TYPES, txType, "Transaction type", (v) => { txType = v; void loadTx(); })), txBox);
    void loadTx();
  });
  return root;
}

/** The signed-in user's Roblox totals for a period, creator income and its DevEx value. */
export function personalFinanceView(uid: number, money: MoneyCfg): HTMLElement {
  injectStyle("roxtra-creator-fin", FIN_CSS);
  let period: Period = "month";
  const tiles = h("div", { class: "rx-cf-tiles" });
  const lines = h("div");
  let loadId = 0;
  async function load() {
    const id = ++loadId;
    tiles.replaceChildren();
    lines.replaceChildren(msg("Loading…"));
    try {
      const t = await getTransactionTotals(uid, timeFrame(period));
      if (id !== loadId) return;
      const earned = earnedFromTotals(t);
      const spent = typeof t.purchasesTotal === "number" && Number.isFinite(t.purchasesTotal) ? robux(Math.abs(t.purchasesTotal)) : "-";
      const dv = await devexText(earned, money);
      if (id !== loadId) return;
      tiles.replaceChildren(
        tile("Creator income", robux(earned), "rx-in", "Sales, payouts and revenue shares (not bought Robux, stipends or trades)"),
        tile("At DevEx rate", dv || "-", "", "What that income would cash out for through the Developer Exchange (approximate)"),
        tile("Spent on purchases", spent, "rx-out"));
      const r = parseRevenue(t);
      lines.replaceChildren(r.lines.length ? h("table", null, h("tr", null, h("th", null, "Roblox totals"), h("th", { class: "rx-n" }, "Robux")),
        ...r.lines.map((l) => h("tr", null, h("td", null, l.label), h("td", { class: "rx-n" }, robux(l.value))))) : msg("Nothing in this period."));
    } catch (e) { if (id === loadId) lines.replaceChildren(msg(errText(e))); }
  }
  void load();
  return h("div", { class: "rx-cf" },
    h("div", { class: "rx-cf-bar" }, h("h4", null, "Your Robux"), sel(PERIODS, period, "Totals period", (v) => { period = v as Period; void load(); })),
    tiles, lines);
}

