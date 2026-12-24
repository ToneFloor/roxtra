// The "Spending" window: what I spent and earned, from the records Roblox gives. Read only. One page of 100 at the start, more on request;
// Roblox's totals, my private servers and the pending estimate load when their tab is opened.
import { h, type Ctx } from "../../../core";
import { byName, date, many, number, robux } from "../../../core/format";
import { button, mask, type Dialog } from "../../../ui";
import { emptyState, failed, noMatch, rollingNumber, segments, skeleton, swap, tabs } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { searchField, textField } from "../../../ui/forms.shared";
import { table } from "../../../ui/list.shared";
import { openDialog } from "../../../ui/window.shared";
import { chart } from "../chart.shared";
import { dayKey, download } from "../money/csv";
import { signed } from "../money/format";
import { isAbort, sorry, whoIs } from "../net";
import { myServers, records, totals, type Frame, type Server } from "./api";
import { normaliseAll, type RawTx, type Tx } from "./parse";
import { filterTx, grandTotals, isRobux, toCsv, totalsByDay, totalsByItem, totalsByMonth, type Bucket } from "./records";

const MOST_PAGES = 10, BARS = 60;
const TYPES: readonly (readonly [string, string])[] = [["Purchase", "Purchases"], ["AdSpend", "Ad spend"], ["DevEx", "Developer Exchange"], ["IndividualToGroup", "Sent to communities"], ["RobloxSelectTransfer", "Roblox Select transfers"], ["Sale", "Sales"], ["AffiliateSale", "Affiliate sales"],
  ["AffiliatePayout", "Audience expansion rewards"], ["GroupPayout", "Community payouts"], ["CurrencyPurchase", "Bought Robux"], ["PremiumStipend", "Robux stipends"], ["EngagementPayout", "Daily engagement rewards"], ["GroupEngagementPayout", "Community engagement rewards"], ["CSAdjustment", "Roblox adjustments"],
  ["AdsRevsharePayout", "Immersive ads"], ["GroupAdsRevsharePayout", "Community immersive ads"], ["SubscriptionsRevsharePayout", "Subscriptions"], ["GroupSubscriptionsRevsharePayout", "Community subscriptions"], ["PublishingAdvanceRebates", "Publishing advance rebates"], ["LicensingPayment", "Licensing payments"],
  ["PrivateServerEngagementPayout", "Private server engagement"], ["TradeRobux", "Trades"], ["CurrencyTransfer", "Transfers"]];
const TOTALS: Record<string, string> = { purchasesTotal: "Purchases", salesTotal: "Sales of goods", affiliateSalesTotal: "Affiliate sales", affiliatePayoutTotal: "Audience expansion rewards", groupPayoutsTotal: "Community payouts", currencyPurchasesTotal: "Bought Robux", tradeSystemEarningsTotal: "Trade earnings",
  tradeSystemCostsTotal: "Trade costs", premiumStipendsTotal: "Robux stipends", premiumPayoutsTotal: "Daily engagement rewards", groupPremiumPayoutsTotal: "Community engagement rewards", adSpendTotal: "Ad spend", developerExchangeTotal: "Developer Exchange", individualToGroupTotal: "Sent to communities",
  csAdjustmentTotal: "Roblox adjustments", adsRevsharePayoutsTotal: "Immersive ads", subscriptionsRevshareTotal: "Subscriptions", incomingRobuxTransferTotal: "Incoming transfers", outgoingRobuxTransferTotal: "Outgoing transfers", privateServerEngagementPayoutsTotal: "Private server engagement", pendingRobuxTotal: "Pending Robux" };
const words = (k: string) => TOTALS[k] ?? k.replace(/Total$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

const CSS = `
.bar{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;align-items:end}
.two{display:flex;flex-wrap:wrap;gap:8px 40px;margin:24px 0 16px}.two b{display:block;font-size:28px;line-height:34px}.two .gone b{color:var(--rx-neg)}.two .came b{color:var(--rx-pos)}
.acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:16px 0}.acts>:last-child{margin-inline-start:auto}
.line{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-top:1px solid var(--rx-line)}
.neg{color:var(--rx-neg)}.pos{color:var(--rx-pos)}.stack{display:grid;gap:12px;justify-items:start}`;

export function openSpending(ctx: Ctx): Dialog {
  const life = new AbortController(), view = { signal: life.signal }, host = h("div");
  let asked: Promise<number> | null = null;
  const me = () => asked ??= whoIs(view).then((id) => { if (!id) throw Object.assign(new Error("Logged out"), { signedOut: true }); return id; }).catch((e: unknown) => { asked = null; throw e; });
  const why = (e: unknown, what: string) => ((e as { signedOut?: boolean }).signedOut ? "Log in to Roblox to see your transactions." : sorry(e, what));
  const d = openDialog({ title: "Spending", size: "l", body: host, css: CSS, signal: ctx.signal, onClose: () => life.abort() });

  /** A tab that loads once: skeleton, then what `make` gives, or the reason with a second try. */
  const loaded = (what: string, make: (uid: number) => Promise<Node>): HTMLElement => {
    const box = h("div", null, skeleton("text", { count: 5 }));
    const go = async () => {
      try { const el = await make(await me()); if (!life.signal.aborted) void swap(box, el); } catch (e) {
        if (!isAbort(e)) void swap(box, failed(why(e, what), e, () => { void swap(box, skeleton("text", { count: 5 })); void go(); }));
      }
    };
    void go();
    return box;
  };

  // ── the records ──
  let raw: RawTx[] = [], all: Tx[] = [], cursor: string | null = null, pages = 0, looped = false, busy = false, error = "", bad: unknown, run = 0, seen = new Set<string>(), draw = () => {};
  let type = "Purchase", grain: "day" | "month" = "day", shown: "list" | "items" = "list", filter = { from: "", to: "", text: "" };
  function recordsTab(): HTMLElement {
    const spent = rollingNumber(0, robux), earned = rollingNumber(0, robux), dashes = [h("span"), h("span")], lost = h("div"), net = h("p", { class: "muted" }), says = h("p", { class: "small muted", role: "status" }), plot = chart({ label: "Spent and earned", height: 160 });
    const list = table<Tx>({ label: "Transactions", items: [], key: (t) => t.key, rowHeight: 40, scroller: d.body, signal: life.signal, columns: [
      { label: "Date", width: "136px", sort: (a, b) => a.at - b.at, cell: (t) => date(t.at) }, { label: "Item", width: "2fr", sort: (a, b) => byName(b.name, a.name), cell: (t) => mask(h("span", null, `${t.name || t.type}${t.pending ? " (pending)" : ""}`), "amounts") },
      { label: "With", width: "1fr", cell: (t) => mask(h("span", null, t.counterparty), "amounts") }, { label: "Robux", width: "120px", num: true, sort: (a, b) => a.amount - b.amount, cell: (t) => mask(h("span", { class: t.amount < 0 ? "neg" : "pos" }, isRobux(t) ? signed(t.amount, null) : `${number(t.amount)} ${t.currency}`), "amounts") }] });
    const items = table<Bucket & { name: string }>({ label: "Top items", items: [], key: (i) => i.key, rowHeight: 40, scroller: d.body, signal: life.signal, columns: [
      { label: "Item", width: "2fr", cell: (i) => mask(h("span", null, i.name), "amounts") }, { label: "Count", num: true, sort: (a, b) => a.count - b.count, cell: (i) => mask(h("span", null, i.count), "amounts") }, { label: "Spent", num: true, sort: (a, b) => a.spent - b.spent, cell: (i) => mask(h("span", null, i.spent ? robux(i.spent) : "-"), "amounts") }, { label: "Earned", num: true, sort: (a, b) => a.earned - b.earned, cell: (i) => mask(h("span", null, i.earned ? robux(i.earned) : "-"), "amounts") }] });
    const lists = h("div", null, shown === "list" ? list.el : items.el), more = button({ label: "Load more", onPress: () => next() }), save = button({ label: "Download CSV", onPress: () => download(`roxtra-transactions-${type}-${dayKey(Date.now())}.csv`, toCsv(visible())) });
    const visible = () => filterTx(all, { ...filter, type });
    let stands = ""; // what is there in place of the list
    draw = () => { // the tab as it is drawn now: a page that was asked for before it was left and opened again lands here
      const v = visible(), g = grandTotals(v), rob = v.filter(isRobux), by = grain === "day" ? totalsByDay(rob) : totalsByMonth(rob), s = by.slice(-BARS), oldest = all.at(-1), full = pages >= MOST_PAGES;
      spent.set({ value: g.spent }); earned.set({ value: g.earned });
      spent.el.hidden = earned.el.hidden = !pages; for (const x of dashes) { x.hidden = !!pages; x.textContent = error ? "?" : "…"; } // no "R$ 0" before Roblox said so
      const none = !!error && !pages, state = none ? "none" : !pages ? "first" : v.length ? (shown === "items" && !rob.length ? "other" : "") : filterTx(all, { type, text: filter.text }).length ? "dates" : all.length ? "words" : cursor || error || looped ? "" : "empty";
      if (state !== stands) { stands = state; lost.replaceChildren(...none ? [failed(error, bad, () => void next())] : state === "first" ? [skeleton("text", { count: 5 })] : state === "dates" ? [noMatch(anyDay)] : state === "words" ? [noMatch()] : state === "other" ? [emptyState({ title: "Only in another currency", text: "Top items counts Robux. These are under Transactions." })] : state === "empty" ? [emptyState({ title: "No transactions of this kind" })] : []); }
      lists.hidden = !!state;
      net.textContent = !pages ? "" : `Net ${signed(g.net, null)} over ${many(g.count, "transaction")}${g.other ? `. ${number(g.other)} in another currency ${g.other === 1 ? "is" : "are"} not counted` : ""}.`;
      plot.el.hidden = !s.length;
      if (s.length) plot.set({ keys: s.map((b) => b.key), title: (i) => (grain === "day" ? date(`${s[i]!.key}T00:00`) : s[i]!.key), format: robux, note: (i) => many(s[i]!.count, "transaction"),
        bars: [{ label: "Spent", color: "var(--rx-neg)", values: s.map((b) => b.spent) }, { label: "Earned", color: "var(--rx-pos)", values: s.map((b) => b.earned) }] });
      list.items(v); items.items(totalsByItem(rob));
      says.replaceChildren(...!pages ? [] : error ? [error] : [mask(h("span", null, `${number(v.length)} of ${many(all.length, "loaded transaction")}${oldest ? `, back to ${date(oldest.at)}` : ""}.`), "amounts"), `${by.length > BARS ? ` The chart shows the last ${BARS} ${grain}s with transactions.` : ""} ${looped ? "Roblox repeated a page, so older ones are missing." : full && cursor ? `That is the limit of ${number(MOST_PAGES * 100)}.` : cursor ? "Filters only look at what is loaded." : "That is everything Roblox gave."}`]);
      more.set({ busy, label: error ? "Try again" : "Load more" }); more.el.hidden = none || (!error && (!cursor || full)); save.set({ disabled: !v.length });
    };
    async function next(): Promise<void> {
      if (busy) return;
      const mine = run;
      busy = true; error = ""; draw();
      try {
        const p = await records(view, await me(), type, cursor ?? "");
        if (mine !== run) return;
        raw = raw.concat(p.data); all = normaliseAll(raw); pages++;
        if (cursor) seen.add(cursor);
        looped = !!p.next && seen.has(p.next);
        cursor = looped ? null : p.next;
      } catch (e) { if (mine === run && !isAbort(e)) { error = why(e, "your transactions"); bad = e; } } finally { if (mine === run) { busy = false; draw(); } }
    }
    const again = () => { run++; raw = []; all = []; cursor = null; pages = 0; looped = busy = false; error = ""; seen = new Set(); void next(); };
    const set = (p: Partial<typeof filter>) => { filter = { ...filter, ...p }; draw(); };
    const from = textField({ label: "From", type: "date", value: filter.from, onInput: (v) => set({ from: v }) }), to = textField({ label: "To", type: "date", value: filter.to, onInput: (v) => set({ to: v }) });
    const anyDay = () => { from.set({ value: "" }); to.set({ value: "" }); set({ from: "", to: "" }); };
    if (!pages) again(); else draw();
    return h("div", null,
      h("div", { class: "bar" }, select({ label: "Kind", value: type, choices: TYPES.map(([value, label]) => ({ value, label })), onChange: (v) => { type = v; again(); } }).el, from.el, to.el,
        searchField({ label: "Search transactions", placeholder: "Item or person", value: filter.text, onSearch: (text) => set({ text }) }).el),
      mask(h("div", { class: "two" }, h("div", { class: "gone" }, h("span", { class: "muted" }, "Spent"), h("b", { class: "num" }, spent.el, dashes[0])), h("div", { class: "came" }, h("span", { class: "muted" }, "Earned"), h("b", { class: "num" }, earned.el, dashes[1]))), "amounts"), mask(net, "amounts"),
      h("div", { style: "display:flex;justify-content:flex-end;margin-bottom:8px" }, segments({ label: "Bars", value: grain, choices: [{ value: "day", label: "Per day" }, { value: "month", label: "Per month" }], onChange: (v) => { grain = v; draw(); } }).el), mask(plot.el, "amounts"),
      h("div", { class: "acts" }, segments({ label: "Show", value: shown, choices: [{ value: "list", label: "Transactions" }, { value: "items", label: "Top items" }], onChange: (v) => { shown = v; draw(); void swap(lists, v === "list" ? list.el : items.el); } }).el, h("span", { style: "display:flex;gap:8px" }, more.el, save.el)), says, lost, lists);
  }

  // ── the other tabs ──
  function totalsTab(): HTMLElement {
    let frame: Frame = "Month";
    const box = h("div", { style: "margin-top:16px" }), load = () => box.replaceChildren(loaded("Roblox's totals", async (id) => {
      const t = Object.entries(await totals(view, id, frame)).filter(([, v]) => v !== 0);
      return t.length ? mask(h("div", null, t.map(([k, v]) => h("div", { class: "line" }, words(k), h("b", { class: "num" }, robux(v))))), "amounts") : emptyState({ title: "Nothing in this period", text: "Pick a longer one." });
    }));
    load();
    return h("div", null, segments<Frame>({ label: "Period", value: frame, choices: [{ value: "Day", label: "Day" }, { value: "Week", label: "Week" }, { value: "Month", label: "Month" }, { value: "Year", label: "Year" }], onChange: (v) => { frame = v; load(); } }).el, box);
  }
  const until = (s: Server) => { const day = date(/^\d{4}-\d{2}-\d{2}$/.test(s.until) ? `${s.until}T00:00` : s.until); return day ? `${s.renews ? "Renews" : s.renews === null ? "Paid until" : "Ends"} ${day}` : s.renews ? "Renews" : "End date unknown"; };
  const serversTab = () => loaded("your private servers", async (id) => {
    const { list, complete } = await myServers(view, id), month = list.reduce((n, s) => n + (s.renews ? s.price ?? 0 : 0), 0), dark = list.filter((s) => s.price === null && s.renews !== false).length;
    return h("div", null, complete ? null : h("p", { role: "status", class: "muted" }, "Roblox did not give the whole list, so some may be missing."), month ? mask(h("p", null, h("b", { class: "num" }, robux(month)), " a month for the ones that renew."), "amounts") : null, dark ? h("p", { class: "small muted" }, `${dark} without a price from Roblox, not counted.`) : null,
      list.length ? list.map((s) => h("div", { class: "line" }, mask(h("div", null, h("b", null, s.name), s.game ? h("div", { class: "small muted" }, s.game) : null), "servers"), h("div", { style: "text-align:end" }, mask(h("div", { class: "num" }, s.price ? `${robux(s.price)} a month` : s.price === null ? "Price unknown" : "Free"), "amounts"), h("div", { class: "small muted" }, until(s))))) : complete ? emptyState({ title: "No paid private servers", text: "Ones you pay for show up here with their next date." }) : null);
  });
  const pendingTab = () => loaded("the estimate", async (id) => (await import("./pendingView")).pendingView(view, id));
  host.append(tabs({ label: "Spending", value: "records", tabs: [{ value: "records", label: "Transactions" }, { value: "totals", label: "Roblox totals" }, { value: "servers", label: "Private servers" }, { value: "pending", label: "Pending" }],
    panel: (t) => (t === "records" ? recordsTab() : t === "totals" ? totalsTab() : t === "servers" ? serversTab() : pendingTab()) }).el);
  return d;
}
