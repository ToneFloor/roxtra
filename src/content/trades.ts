// Adapted from RoValra (GPL-3.0) content/features/trading/{tradeCompletedDate,tradeSearch,tradefilter,recentTradeItems}.js and content/core/trade/ui/tradePills.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Trade tools on /trades: insights per tab (Inbound / Outbound / Completed profit-loss), search + filter, a risk score and
// pills per row, completed dates + recent items on the Completed tab, and an optional rules tab with a dry-run auto-decline engine.
// Everything lives inside this panel and is data-driven (trade list + trade detail APIs); nothing depends on the native /trades DOM.
// Lazy: no request is made until the panel is opened; each tab fetches only when first opened. Item sales history (risk),
// the completed-date search and thumbnails only run after a user action (open a trade, Score risk, Find completed dates, open Recent items).
// The only state-changing call is declineTrade(), and only after the user confirms a listed batch.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { ApiError, declineTrade, getAuthedUserId, getCatalogDetails, getResaleData, getTrade, getTrades, rbx, thumb, type TradeRow } from "../shared/api";
import { emptyFilter, isFiltering, recentItems, rowMatches, sidesOf, summarize, tally, type FilterSpec, type PriceOpts, type Summary, type TradeAsset, type TradeDetail, type Verdict } from "../shared/trade";
import { ROLIMONS_SITE, creditParts, demandLabel, itemWorth, parseBasis, rolimonsItemLink, trendLabel, type Basis, type RolimonsItem } from "../shared/rolimons";
import { getRolimons } from "../shared/rolimonsClient";
import {
  addAudit, auditFor, batchToDecline, emptyRules, evaluateTrade, hasAnyRule, loadAutomation, normalizeRules, saveAutomation,
  type Automation, type Decision,
} from "../shared/tradeRules";
import { RISK_COLORS, assessTrade, calculateItemRisk, type ItemRisk, type TradeRisk } from "../shared/tradeRisk";
import {
  MESSAGE_MATCH_WINDOW, capDates, matchMessage, matchRobux, type BalanceTx, type CompletedDate, type InboxMessage,
} from "../shared/tradeDates";

const CSS = `
#rx-trades{position:fixed;right:16px;bottom:16px;z-index:9999;font:13px system-ui,sans-serif;color:var(--color-content-default,#333)}
#rx-trades .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:99px;border:0;background:var(--color-selection-start,#335fff);color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.25)}
#rx-trades .rx-panel{width:min(460px,calc(100vw - 32px));max-height:75vh;overflow:auto;border-radius:var(--rx-radius,12px);background:var(--color-surface-100,#f5f5f7);box-shadow:0 8px 30px rgba(0,0,0,.35);padding:12px}
#rx-trades h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--color-content-emphasis,inherit)}
#rx-trades .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-trades .rx-tabs{display:flex;gap:4px;margin-bottom:8px;border-bottom:1px solid var(--color-common-divider,rgba(128,128,128,.25))}
#rx-trades .rx-tab{cursor:pointer;border:0;background:none;color:inherit;padding:6px 10px;font:inherit;font-weight:600;opacity:.65;border-bottom:2px solid transparent}
#rx-trades .rx-tab.rx-on{opacity:1;border-bottom-color:var(--color-selection-start,#335fff)}
#rx-trades .rx-t{border-top:1px solid var(--color-common-divider,rgba(128,128,128,.25));padding:8px 0;cursor:pointer}
#rx-trades .rx-hide{display:none!important}
#rx-trades .rx-top{display:flex;gap:6px 8px;align-items:center;flex-wrap:wrap}
#rx-trades .rx-chip{font-weight:700;font-size:12px;padding:2px 9px;border-radius:99px;color:#fff}
#rx-trades .rx-win{background:#2e9e4f}#rx-trades .rx-fair{background:#6b7280}#rx-trades .rx-loss{background:#d6453d}#rx-trades .rx-unknown{background:#9a7b00}
#rx-trades .rx-num{margin-left:auto;font-variant-numeric:tabular-nums}
#rx-trades .rx-num.rx-up,#rx-trades .rx-num.rx-dn,#rx-trades .rx-num.rx-flat{font-weight:700;font-size:12px;padding:2px 9px;border-radius:99px;color:#fff}
#rx-trades .rx-num.rx-up{background:#00b06f}#rx-trades .rx-num.rx-dn{background:#d43f3a}#rx-trades .rx-num.rx-flat{background:#6b7280}
#rx-trades .rx-risk{font-weight:700;font-size:12px;padding:2px 9px;border-radius:99px;color:#fff;white-space:nowrap}
#rx-trades .rx-riskbox{margin-top:6px;padding:6px 8px;border-radius:8px;background:var(--color-surface-200,rgba(128,128,128,.12))}
#rx-trades .rx-riskbox ul{margin:4px 0 0;padding-left:16px}
#rx-trades .rx-sub{margin-top:3px;font-size:12px;opacity:.75}
#rx-trades .rx-det{display:none;margin-top:6px;font-size:12px;line-height:1.5}
#rx-trades .rx-t.rx-open .rx-det{display:block}
#rx-trades .rx-msg{padding:10px 0;opacity:.75}
#rx-trades .rx-sum{padding:8px 10px;margin-bottom:6px;border-radius:8px;background:var(--color-surface-200,rgba(128,128,128,.12));line-height:1.5}
#rx-trades .rx-sum b{font-variant-numeric:tabular-nums}
#rx-trades .rx-would{margin-top:4px;font-size:12px;color:#d6453d;font-weight:600}
#rx-trades .rx-btn{cursor:pointer;border:0;border-radius:8px;padding:7px 12px;font:inherit;font-weight:700;background:var(--color-selection-start,#335fff);color:#fff;margin:4px 6px 4px 0}
#rx-trades .rx-btn.rx-sec{background:var(--color-surface-300,rgba(128,128,128,.25));color:inherit}
#rx-trades .rx-btn.rx-danger{background:#d6453d}
#rx-trades .rx-btn[disabled]{opacity:.5;cursor:default}
#rx-trades .rx-form{display:grid;grid-template-columns:1fr 110px;gap:6px 8px;align-items:center;margin-bottom:6px}
#rx-trades .rx-form input{width:100%;box-sizing:border-box;padding:4px 6px;border-radius:6px;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));background:var(--color-surface-0,#fff);color:inherit;font:inherit}
#rx-trades .rx-form .rx-wide{grid-column:1/3}
#rx-trades .rx-confirm{border:2px solid #d6453d;border-radius:10px;padding:10px;margin:6px 0}
#rx-trades .rx-log{border-top:1px solid var(--color-common-divider,rgba(128,128,128,.25));padding:5px 0;font-size:12px;line-height:1.45}
#rx-trades .rx-hint{font-size:12px;opacity:.7;margin:4px 0}
#rx-trades .rx-filter{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}
#rx-trades .rx-filter input,#rx-trades .rx-filter select{box-sizing:border-box;padding:5px 7px;border-radius:6px;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));background:var(--color-surface-0,#fff);color:inherit;font:inherit}
#rx-trades .rx-filter input{flex:1 1 100%;min-width:0}
#rx-trades .rx-filter select{flex:1 1 40%;min-width:0}
#rx-trades .rx-recent{margin:6px 0;border-radius:8px;background:var(--color-surface-200,rgba(128,128,128,.12));padding:6px 10px}
#rx-trades .rx-recent summary{cursor:pointer;font-weight:600}
#rx-trades .rx-ritems{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}
#rx-trades .rx-ritem{display:flex;align-items:center;gap:6px;cursor:pointer;border:1px solid var(--color-common-divider,rgba(128,128,128,.35));border-radius:8px;background:var(--color-surface-0,#fff);color:inherit;font:inherit;font-size:12px;padding:3px 8px 3px 3px;max-width:100%}
#rx-trades .rx-item{margin:2px 0 2px 10px;font-size:12px;display:flex;flex-wrap:wrap;gap:2px 8px;align-items:center}
#rx-trades .rx-item a{color:var(--color-content-link,#335fff)}
#rx-trades .rx-proj{font-weight:700;font-size:11px;padding:1px 7px;border-radius:99px;background:#d6453d;color:#fff;white-space:nowrap}
#rx-trades .rx-ritem img{width:28px;height:28px;border-radius:5px;background:var(--color-surface-300,rgba(128,128,128,.25))}
#rx-trades .rx-ritem span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px}
`;
const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const sign = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${R(Math.abs(n))}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtDate = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "?" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); };

type TabType = "Inbound" | "Outbound" | "Completed";
type Cfg = { filter: boolean; risk: boolean; pills: boolean; completedDate: boolean; recentItems: boolean; rolimons: boolean; basis: Basis };
type RowState = {
  t: TradeRow; tab: TabType; detail: TradeDetail | null; s: Summary | null; dec: Decision | null; risk: TradeRisk | null; riskBusy: boolean;
  /** undefined = not looked up, null = looked up and not found. */
  completed: CompletedDate | null | undefined;
  failed: boolean; open: boolean; hidden: boolean; el: HTMLElement;
};
type TabState = { type: TabType; rows: RowState[]; cursor: string | null; started: boolean; busy: boolean; recentOpen: boolean; pane: HTMLElement; head: HTMLElement; extra: HTMLElement; note: HTMLElement; list: HTMLElement; foot: HTMLElement };

let CFG: Cfg = { filter: true, risk: true, pills: true, completedDate: true, recentItems: true, rolimons: true, basis: "value" };

// Rolimons table rows for the assets seen so far (filled by one background request per loaded page of trades).
const ROL = { items: new Map<number, RolimonsItem>(), at: 0, stale: false, ok: false, failed: false, myId: null as number | null };
/** Value-basis pricing for summarize(); undefined = RAP only (setting off, or Rolimons not loaded / unreachable). */
const priceOpts = (): PriceOpts | undefined => CFG.rolimons && ROL.ok
  ? { valueOf: (a) => itemWorth(ROL.items.get(a.assetId), a.recentAveragePrice).amount, basis: CFG.basis } : undefined;
const projectedFlag = (id: number) => CFG.rolimons && ROL.ok && ROL.items.get(id)?.projected === true;

function itemLine(a: TradeAsset): HTMLElement {
  const it = ROL.items.get(a.assetId);
  const rap = typeof a.recentAveragePrice === "number" && a.recentAveragePrice > 0 ? `RAP ${R(a.recentAveragePrice)}` : "no RAP";
  const val = !it ? "not on Rolimons" : it.value ? `Value ${R(it.value)}` : `no Value (Rolimons RAP ${R(it.defaultValue)})`;
  const dt = it ? [demandLabel(it.demand) && `Demand: ${demandLabel(it.demand)}`, trendLabel(it.trend) && `Trend: ${trendLabel(it.trend)}`, it.rare && "Rare", it.hyped && "Hyped"].filter(Boolean).join(" · ") : "";
  return h("div", { class: "rx-item", "data-asset": String(a.assetId) },
    h("strong", null, (a.name || `#${a.assetId}`) + (a.serialNumber ? ` #${a.serialNumber}` : "")),
    h("span", null, `${rap} · ${val}`),
    it?.projected ? h("span", { class: "rx-proj", "data-projected": "1", title: "Rolimons marks this item as projected: its RAP is being pushed up artificially." }, "Projected") : null,
    dt ? h("span", { "data-dt": "1" }, dt) : null,
    h("a", { href: rolimonsItemLink(a.assetId), target: "_blank", rel: "noopener noreferrer", "data-rolimons-link": "1", onclick: (e: Event) => e.stopPropagation() }, "Open on Rolimons"));
}
/** Set by openPanel so top-level renderRow can ask for risk scoring when a row is opened. */
const hooks: { open?: (r: RowState) => void } = {};

function riskPill(risk: TradeRisk): HTMLElement {
  const c = RISK_COLORS[risk.level];
  return h("span", { class: "rx-risk", "data-risk": risk.level, title: risk.reasons.join("\n"), style: { background: c, color: risk.level === "Low Risk" ? "#222" : "#fff" } }, risk.level);
}

function renderRow(r: RowState): HTMLElement {
  const { t, s } = r;
  const chip = r.failed ? h("span", { class: "rx-chip rx-unknown" }, "Unavailable")
    : !s ? h("span", { class: "rx-chip rx-unknown" }, "Loading…")
    : h("span", { class: `rx-chip rx-${s.verdict}` }, s.verdict === "unknown" ? "No RAP data" : s.verdict === "win" ? "In your favour" : s.verdict === "loss" ? "Lopsided against you" : "Fair");
  const sides = s && r.detail && s.giveValueTotal !== null ? sidesOf(r.detail, ROL.myId) : null;
  const tot = (rap: number, value: number | null) => (value === null ? R(rap) : `RAP ${R(rap)} · Value ${R(value)}`);
  const unknown = s ? (s.basis === "value" ? s.give.unknownValue + s.get.unknownValue : s.give.unknownRap + s.get.unknownRap) : 0;
  const det = s ? [
    h("div", { "data-line": "give" }, `You give: ${tot(s.giveRapTotal, s.giveValueTotal)} (${s.give.items} item${s.give.items === 1 ? "" : "s"}${s.give.robux ? ` + R$ ${s.give.robux.toLocaleString()}` : ""})`),
    ...(sides ? sides.mine.userAssets.map(itemLine) : []),
    h("div", { "data-line": "get" }, `You get: ${tot(s.getRapTotal, s.getValueTotal)} (${s.get.items} item${s.get.items === 1 ? "" : "s"}${s.get.robux ? ` + R$ ${s.get.robux.toLocaleString()}, ${R(s.get.robuxNet)} after 30% tax` : ""})`),
    ...(sides ? sides.theirs.userAssets.map(itemLine) : []),
    unknown ? h("div", null, `${unknown} item(s) have no ${s.basis === "value" ? "Value or RAP" : "RAP"} and count as 0.`) : null,
    s.giveValueTotal !== null ? h("div", { class: "rx-hint", "data-basis": s.basis }, s.basis === "value" ? "Verdict and difference use Value (RAP where an item has no Value)." : "Verdict and difference use RAP (your setting). Value is shown for reference.") : null,
  ] : [h("div", null, r.failed ? "Could not load this trade." : "Loading…")];
  const projRow = CFG.rolimons && ROL.ok && r.detail && (sidesOf(r.detail, ROL.myId)?.theirs.userAssets ?? []).some((a) => projectedFlag(a.assetId));
  const dec = r.dec;
  const diffCls = !s || !CFG.pills ? "" : ` ${s.diff > 0 ? "rx-up" : s.diff < 0 ? "rx-dn" : "rx-flat"}`;
  const riskBox = CFG.risk && s ? (r.risk
    ? h("div", { class: "rx-riskbox", "data-riskbox": r.risk.level },
        h("b", null, `${r.risk.level} (score ${r.risk.score.toFixed(2)})`), h("span", { class: "rx-hint" }, " risk of the items you receive"),
        h("ul", null, ...r.risk.reasons.map((x) => h("li", null, x))))
    : h("div", { class: "rx-hint", "data-riskbox": r.riskBusy ? "busy" : "idle" }, r.riskBusy ? "Checking sales history of the items you receive…" : "Risk not scored yet. Open this trade or press Score risk.")) : null;
  let sub: HTMLElement | null = null;
  if (r.tab === "Completed" && CFG.completedDate) {
    const c = r.completed;
    const label = c?.direction === "received" ? "Received" : c?.direction === "sent" ? "Sent" : "Created";
    sub = h("div", { class: "rx-sub", "data-dates": "1" }, `${label} ${fmtDate(t.created)}`,
      c ? ` · Completed ${fmtDate(c.completed)}` : c === null ? " · Completed: not found" : "");
  }
  const el = h("div", { class: "rx-t" + (r.open ? " rx-open" : "") + (r.hidden ? " rx-hide" : ""), "data-trade": String(t.id), onclick: () => { r.open = !r.open; el.classList.toggle("rx-open", r.open); if (r.open) hooks.open?.(r); } },
    h("div", { class: "rx-top" }, h("strong", null, t.user.displayName || t.user.name), chip,
      CFG.pills && r.risk ? riskPill(r.risk) : null,
      projRow ? h("span", { class: "rx-proj", "data-projected-row": "1", title: "You would receive an item Rolimons marks as projected." }, "Projected item") : null,
      s ? h("span", { class: "rx-num" + diffCls }, sign(s.diff) + (s.diffPct !== null ? ` (${s.diffPct > 0 ? "+" : ""}${s.diffPct.toFixed(0)}%)` : "")) : null),
    sub,
    dec?.decline ? h("div", { class: "rx-would" }, `Would decline: ${dec.reasons.join("; ")}`) : null,
    h("div", { class: "rx-det" }, det, riskBox, dec?.notes.length ? h("div", null, dec.notes.join(" ")) : null));
  return el;
}

// ── Completed dates: storage + Roblox lookups (RoValra's order: inbox message, then TradeRobux) ──
const DATES_KEY = "roxtra.tradeDates";
const MAX_MESSAGE_PAGES = 50, MESSAGE_PAGE_BATCH = 5, MAX_ROBUX_PAGES = 10;
let storedDates: Promise<Record<string, CompletedDate>> | null = null;
const loadDates = () => (storedDates ??= chrome.storage.local.get(DATES_KEY).then((g) => (g[DATES_KEY] as Record<string, CompletedDate>) ?? {}).catch(() => ({})));
async function saveDates(add: Record<string, CompletedDate>) {
  const all = capDates({ ...(await loadDates()), ...add });
  storedDates = Promise.resolve(all);
  await chrome.storage.local.set({ [DATES_KEY]: all }).catch(() => {});
}

class DateFinder {
  private inbox: InboxMessage[] = []; private inboxPage = 0; private inboxTotal: number | null = null; private inboxDone = false;
  private robux: BalanceTx[] = []; private robuxCursor = ""; private robuxDone = false; private robuxPages = 0;
  constructor(private myId: number) {}

  private async inboxPageAt(n: number): Promise<InboxMessage[]> {
    const d = await rbx<{ collection?: InboxMessage[]; totalPages?: number }>(
      `https://privatemessages.roblox.com/v1/messages?messageTab=inbox&pageNumber=${n}&pageSize=20`, { ttl: 120_000, retry429: false });
    this.inboxTotal = d.totalPages ?? this.inboxTotal;
    return d.collection ?? [];
  }
  /** Load inbox pages (newest first) until a message older than `since` is seen. Throws on API errors so callers can say so. */
  private async inboxUntil(since: number) {
    while (!this.inboxDone && !(this.inbox.length && new Date(this.inbox[this.inbox.length - 1].created).getTime() < since)) {
      const left = Math.min(MAX_MESSAGE_PAGES, this.inboxTotal ?? MAX_MESSAGE_PAGES) - this.inboxPage;
      if (left <= 0) { this.inboxDone = true; break; }
      const count = this.inboxTotal === null ? 1 : Math.min(MESSAGE_PAGE_BATCH, left);
      const pages = await Promise.all(Array.from({ length: count }, (_, i) => this.inboxPageAt(this.inboxPage + i)));
      this.inboxPage += count;
      pages.forEach((p) => this.inbox.push(...p));
    }
    return this.inbox;
  }
  private async robuxUntil(since: number) {
    while (!this.robuxDone && !(this.robux.length && new Date(this.robux[this.robux.length - 1].created).getTime() < since)) {
      if (this.robuxPages >= MAX_ROBUX_PAGES) { this.robuxDone = true; break; }
      const d = await rbx<{ data?: BalanceTx[]; nextPageCursor?: string | null }>(
        `https://economy.roblox.com/v2/users/${this.myId}/transactions?transactionType=TradeRobux&limit=100${this.robuxCursor ? `&cursor=${encodeURIComponent(this.robuxCursor)}` : ""}`,
        { ttl: 120_000, retry429: false }).catch(() => null);
      this.robuxPages++;
      this.robux.push(...(d?.data ?? []));
      this.robuxCursor = d?.nextPageCursor ?? "";
      if (!this.robuxCursor) this.robuxDone = true;
    }
    return this.robux;
  }
  async find(t: TradeRow): Promise<CompletedDate | null> {
    const created = new Date(t.created).getTime();
    if (Number.isNaN(created)) return null;
    const byMsg = matchMessage(await this.inboxUntil(created - MESSAGE_MATCH_WINDOW), t.user.name, created);
    if (byMsg) return byMsg;
    return matchRobux(await this.robuxUntil(created), t.user.id, created);
  }
}

function paintOne(r: RowState) { const n = renderRow(r); r.el.replaceWith(n); r.el = n; }

async function openPanel(panel: HTMLElement, band: number, rulesOn: boolean, liveOn: boolean) {
  let myId: number | null = null;
  let auto: Automation = { rules: emptyRules(), audit: [] };
  if (rulesOn) auto = await loadAutomation().catch(() => auto);
  const persist = () => saveAutomation(auto).catch(() => {});
  let spec: FilterSpec = emptyFilter();
  const itemRisk = new Map<number, ItemRisk | null>();
  const pendingItems = new Map<number, Promise<void>>();
  let finder: DateFinder | null = null;

  const mkTab = (type: TabType): TabState => {
    const head = h("div"), extra = h("div"), note = h("div"), list = h("div"), foot = h("div");
    return { type, rows: [], cursor: null, started: false, busy: false, recentOpen: false, head, extra, note, list, foot, pane: h("div", null, head, extra, note, list, foot) };
  };
  const tabs: Record<TabType, TabState> = { Inbound: mkTab("Inbound"), Outbound: mkTab("Outbound"), Completed: mkTab("Completed") };
  let active: TabType | "Rules" = "Inbound";

  const evalRow = (r: RowState) => { r.dec = rulesOn && r.detail && hasAnyRule(auto.rules) ? evaluateTrade(r.detail, myId, auto.rules) : null; };

  // ── Search + filter ──────────────────────────────────────────────────────
  const visible = (r: RowState) => !CFG.filter || rowMatches({
    tradeId: r.t.id, userName: r.t.user.name, displayName: r.t.user.displayName, detail: r.detail,
    verdict: (r.s?.verdict ?? null) as Verdict | null, riskRank: r.risk?.rank ?? null,
  }, spec);
  function updateNote(tab: TabState) {
    tab.note.replaceChildren();
    if (!CFG.filter || !isFiltering(spec)) return;
    const shown = tab.rows.filter((r) => !r.hidden).length;
    const pending = tab.rows.filter((r) => !r.detail && !r.failed).length;
    const unscored = spec.minRisk > 0 ? tab.rows.filter((r) => r.detail && !r.risk).length : 0;
    tab.note.append(h("div", { class: "rx-hint", "data-filter-count": "1" },
      `Showing ${shown} of ${tab.rows.length} loaded trade${tab.rows.length === 1 ? "" : "s"}.`,
      pending ? ` ${pending} still loading.` : "", unscored ? ` ${unscored} not risk-scored yet.` : "",
      tab.cursor ? " Only loaded trades are searched; press Load more to search further." : ""));
    if (!shown && tab.rows.length && !pending && !unscored) tab.note.append(h("div", { class: "rx-msg", "data-no-match": "1" }, "No trades match."));
  }
  function applyFilter(tab: TabState) {
    for (const r of tab.rows) { r.hidden = !visible(r); r.el.classList.toggle("rx-hide", r.hidden); }
    updateNote(tab);
  }
  function paint(r: RowState) { r.hidden = !visible(r); paintOne(r); updateNote(tabs[r.tab]); }

  // ── Risk ────────────────────────────────────────────────────────────────
  const receivedIds = (d: TradeDetail) => {
    return (sidesOf(d, myId)?.theirs.userAssets ?? []).filter((a) => (a.recentAveragePrice ?? 0) > 0).map((a) => a.assetId);
  };
  async function ensureItems(ids: number[]) {
    const need = [...new Set(ids)].filter((id) => !itemRisk.has(id) && !pendingItems.has(id));
    if (need.length) {
      const p = (async () => {
        const cat = await getCatalogDetails(need).catch(() => new Map());
        await Promise.all(need.map(async (id) => {
          try {
            const rd = await getResaleData(id);
            itemRisk.set(id, calculateItemRisk(rd.priceDataPoints, { rap: rd.recentAveragePrice, bestPrice: cat.get(id)?.lowestResalePrice ?? null }, rd.volumeDataPoints));
          } catch (e) { if (!(e instanceof ApiError && (e.status === 429 || e.status === 0))) itemRisk.set(id, null); }
        }));
      })();
      need.forEach((id) => pendingItems.set(id, p));
      await p; need.forEach((id) => pendingItems.delete(id));
    }
    await Promise.all(ids.map((id) => pendingItems.get(id)).filter(Boolean));
  }
  async function scoreRows(rows: RowState[]) {
    if (!CFG.risk) return;
    const todo = rows.filter((r) => r.detail && !r.risk && !r.riskBusy);
    if (!todo.length) return;
    todo.forEach((r) => { r.riskBusy = true; paint(r); });
    await ensureItems(todo.flatMap((r) => receivedIds(r.detail!))).catch(() => {});
    for (const r of todo) { r.riskBusy = false; r.risk = assessTrade(r.detail!, myId, itemRisk, { projected: projectedFlag }); paint(r); }
  }
  hooks.open = (r) => { if (CFG.risk && r.detail && !r.risk) scoreRows([r]).then(() => refreshExtra(tabs[r.tab])); };

  // ── Rolimons ───────────────────────────────────────────────────────────────
  const rolLine = h("div", { class: "rx-hint", "data-rolimons-line": "1", style: { display: "none" } });
  function paintRolLine() {
    if (!CFG.rolimons || (!ROL.ok && !ROL.failed)) { rolLine.style.display = "none"; return; }
    rolLine.style.display = "";
    if (!ROL.ok) { rolLine.dataset.state = "off"; rolLine.replaceChildren("Rolimons values are not available right now, showing RAP only."); return; }
    const [lead, link, tail] = creditParts(Date.now(), ROL.at, ROL.stale);
    rolLine.dataset.state = ROL.stale ? "stale" : "ok";
    rolLine.replaceChildren(lead, h("a", { href: ROLIMONS_SITE, target: "_blank", rel: "noopener noreferrer", style: { color: "var(--color-content-link,#335fff)" } }, link), tail);
  }
  /** One background request per page of trades (the worker itself fetches the table at most once per 10 minutes). */
  async function ensureRolimons(rows: RowState[]) {
    if (!CFG.rolimons) return;
    const ids = rows.flatMap((r) => (r.detail?.offers ?? []).flatMap((o) => (o.userAssets ?? []).map((a) => a.assetId)));
    if (!ids.length) return; // only Robux in these trades: nothing to price, nothing to ask
    const res = await getRolimons(ids);
    if (!res) { if (!ROL.ok) ROL.failed = true; paintRolLine(); return; }
    res.items.forEach((v, k) => ROL.items.set(k, v));
    ROL.ok = true; ROL.failed = false; ROL.at = res.fetchedAt; ROL.stale = res.stale;
    const opts = priceOpts();
    for (const tab of Object.values(tabs)) {
      for (const r of tab.rows) {
        if (!r.detail) continue;
        r.s = summarize(r.detail, myId, band, opts); r.failed = !r.s;
        if (r.risk) r.risk = assessTrade(r.detail, myId, itemRisk, { projected: projectedFlag }); // pure, no requests
        paint(r);
      }
      if (CFG.filter) applyFilter(tab);
      refreshHead(tab);
    }
    paintRolLine();
  }

  // ── Completed dates ──────────────────────────────────────────────────────
  async function findDates(tab: TabState, status: HTMLElement) {
    if (myId === null) { status.textContent = "Log in to Roblox to look up completed dates."; return; }
    finder ??= new DateFinder(myId);
    const todo = tab.rows.filter((r) => r.completed === undefined || r.completed === null);
    const found: Record<string, CompletedDate> = {};
    let n = 0, err = "";
    for (const r of todo) {
      status.textContent = `Looking up ${++n} of ${todo.length}…`;
      try { r.completed = await finder.find(r.t); if (r.completed) found[String(r.t.id)] = r.completed; }
      catch (e) { err = e instanceof ApiError && e.status === 429 ? "Roblox is rate limiting this lookup; try again in a minute." : "Could not read your Roblox inbox for the dates."; break; }
      paint(r);
    }
    if (Object.keys(found).length) await saveDates(found);
    refreshExtra(tab);
    const st = tab.extra.querySelector<HTMLElement>("[data-dates-status]");
    if (st) st.textContent = err || `Found ${Object.keys(found).length} of ${todo.length}. Trades with no inbox message or Robux record show "not found".`;
  }

  function renderRecent(box: HTMLElement, tab: TabState) {
    const ri = recentItems(tab.rows.filter((r) => r.detail).map((r) => ({ detail: r.detail!, created: r.t.created })), myId);
    const block = (title: string, items: typeof ri.gave) => [
      h("div", { class: "rx-hint" }, title),
      items.length ? h("div", { class: "rx-ritems" }, ...items.map((it) => {
        const img = h("img", { alt: "", width: "28", height: "28" });
        thumb("assets", it.assetId).then((u) => { if (u) img.src = u; });
        return h("button", { class: "rx-ritem", "data-asset": String(it.assetId), title: `${it.name}${it.rap ? ` (RAP ${R(it.rap)})` : ""}. Click to filter the list to this item.`,
          onclick: () => { setQuery(it.name); } }, img, h("span", null, it.name + (it.count > 1 ? ` ×${it.count}` : "")));
      })) : h("div", { class: "rx-hint" }, "None in the loaded trades."),
    ];
    box.replaceChildren(...block("You gave", ri.gave), ...block("You received", ri.got));
  }

  function refreshExtra(tab: TabState) {
    tab.extra.replaceChildren();
    const withDetail = tab.rows.filter((r) => r.detail);
    if (CFG.risk) {
      const open = withDetail.filter((r) => !r.risk);
      if (open.length) {
        const b = h("button", { class: "rx-btn rx-sec", "data-act": "score-risk", onclick: async () => {
          b.disabled = true; b.textContent = "Scoring…";
          await scoreRows(tab.rows); refreshExtra(tab);
        } }, `Score risk (${open.length})`);
        tab.extra.append(b);
      } else if (withDetail.length) tab.extra.append(h("span", { class: "rx-hint", "data-risk-done": "1" }, "All loaded trades are risk-scored (risk looks at the items you receive)."));
    }
    if (tab.type !== "Completed") return;
    if (CFG.completedDate && tab.rows.length) {
      const missing = tab.rows.filter((r) => !r.completed).length;
      const status = h("span", { class: "rx-hint", "data-dates-status": "1" }, missing ? "" : "All loaded trades have a completed date.");
      if (missing) {
        const b = h("button", { class: "rx-btn rx-sec", "data-act": "find-dates", onclick: async () => { b.disabled = true; await findDates(tab, status); } }, `Find completed dates (${missing})`);
        tab.extra.append(b);
      }
      tab.extra.append(status);
    }
    if (CFG.recentItems && withDetail.length) {
      const box = h("div");
      const d = h("details", { class: "rx-recent", "data-recent": "1" }, h("summary", null, "Recent trade items"), box);
      if (tab.recentOpen) { d.open = true; renderRecent(box, tab); }
      d.addEventListener("toggle", () => { tab.recentOpen = d.open; if (d.open) renderRecent(box, tab); });
      tab.extra.append(d);
    }
  }

  function refreshHead(tab: TabState) {
    tab.head.replaceChildren();
    if (tab.type === "Completed") {
      const t = tally(tab.rows.map((r) => r.s));
      if (!t.count) return;
      const cls = t.total > 0 ? "rx-win" : t.total < 0 ? "rx-loss" : "rx-fair";
      tab.head.append(h("div", { class: "rx-sum", "data-sum": "1" },
        h("div", null, "Running total ", h("b", { class: `rx-chip ${cls}` }, sign(t.total))),
        h("div", null, `${t.wins} win · ${t.losses} loss · ${t.fair} fair${t.unknown ? ` · ${t.unknown} without RAP` : ""} (${t.count} trade${t.count === 1 ? "" : "s"} loaded)`),
        h("div", { class: "rx-hint" }, (CFG.rolimons && ROL.ok && CFG.basis === "value" ? "Uses current Rolimons Value (RAP where there is no Value), not the prices at the time of the trade." : "Uses current RAP, not RAP at the time of the trade.") + " Robux you received count after the 30% tax.")));
    }
    if (tab.type === "Inbound" && rulesOn) {
      const flagged = tab.rows.filter((r) => r.dec?.decline);
      tab.head.append(h("div", { class: "rx-hint" }, liveOn ? "Rules: live declines allowed, never automatic." : "Rules: dry run. Nothing is declined."));
      if (flagged.length) tab.head.append(h("div", { class: "rx-hint" }, `${flagged.length} trade${flagged.length === 1 ? "" : "s"} would be declined.`));
      if (liveOn && flagged.length) tab.head.append(h("button", { class: "rx-btn rx-danger", "data-act": "decline-flagged", onclick: () => showConfirm(tab) }, `Decline ${flagged.length} flagged trade${flagged.length === 1 ? "" : "s"}…`));
    }
  }

  function showConfirm(tab: TabState) {
    const flagged = tab.rows.filter((r) => r.dec?.decline);
    const ids = batchToDecline(flagged.map((r) => r.dec!)); // exactly what the user sees below
    if (!ids.length) return;
    const box = h("div", { class: "rx-confirm", "data-confirm": "1" },
      h("strong", null, `Decline these ${ids.length} trade${ids.length === 1 ? "" : "s"}? This cannot be undone.`),
      ...flagged.map((r) => h("div", { class: "rx-log" }, `#${r.t.id} from ${r.dec!.userName}: ${r.dec!.reasons.join("; ")}`)));
    const go = h("button", { class: "rx-btn rx-danger", "data-act": "confirm-decline" }, `Yes, decline ${ids.length}`);
    const no = h("button", { class: "rx-btn rx-sec", onclick: () => { box.remove(); } }, "Cancel");
    go.addEventListener("click", async () => {
      go.disabled = true; no.disabled = true;
      let ok = 0, bad = 0;
      for (const id of ids) {
        const r = tab.rows.find((x) => x.t.id === id)!;
        try {
          await declineTrade(id); ok++;
          auto.audit = addAudit(auto.audit, [auditFor(r.dec!, "live", "declined")]);
          r.el.remove(); tab.rows = tab.rows.filter((x) => x !== r);
        } catch { bad++; auto.audit = addAudit(auto.audit, [auditFor(r.dec!, "live", "failed")]); }
        await sleep(300);
      }
      await persist();
      box.replaceChildren(h("div", null, `Declined ${ok} trade${ok === 1 ? "" : "s"}${bad ? `, ${bad} failed` : ""}.`), h("button", { class: "rx-btn rx-sec", onclick: () => { box.remove(); refreshHead(tab); } }, "OK"));
    });
    box.append(go, no);
    tab.head.append(box);
  }

  async function loadMore(tab: TabState) {
    if (tab.busy) return;
    tab.busy = true;
    tab.foot.replaceChildren(h("div", { class: "rx-msg" }, tab.started ? "Loading more…" : `Loading ${tab.type.toLowerCase()} trades…`));
    try {
      const first = !tab.started;
      if (first && myId === null) { myId = await getAuthedUserId().catch(() => null); ROL.myId = myId; }
      const page = await getTrades(tab.type, tab.cursor ?? "");
      tab.started = true; tab.cursor = page.nextPageCursor || null;
      const stored: Record<string, CompletedDate> = tab.type === "Completed" && CFG.completedDate ? await loadDates() : {};
      const fresh: RowState[] = page.data.map((t) => ({ t, tab: tab.type, detail: null, s: null, dec: null, risk: null, riskBusy: false, completed: stored[String(t.id)], failed: false, open: false, hidden: false, el: h("div") }));
      for (const r of fresh) { r.hidden = !visible(r); r.el = renderRow(r); tab.list.append(r.el); }
      tab.rows.push(...fresh);
      tab.foot.replaceChildren();
      if (!tab.rows.length) tab.foot.append(h("div", { class: "rx-msg" }, `No ${tab.type.toLowerCase()} trades.`));
      updateNote(tab);
      let i = 0;
      const worker = async () => {
        while (i < fresh.length) {
          const r = fresh[i++];
          try { r.detail = await getTrade(r.t.id); r.s = summarize(r.detail, myId, band, priceOpts()); r.failed = !r.s; evalRow(r); } catch { r.failed = true; }
          paint(r); refreshHead(tab);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      if (tab.type === "Inbound" && rulesOn) {
        const entries = fresh.filter((r) => r.dec?.decline).map((r) => auditFor(r.dec!, "dry-run", "would-decline"));
        if (entries.length) { auto.audit = addAudit(auto.audit, entries); await persist(); }
      }
      if (tab.cursor) tab.foot.append(h("button", { class: "rx-btn rx-sec", "data-act": "more", onclick: () => loadMore(tab) }, "Load more"));
      refreshExtra(tab); updateNote(tab);
      if (spec.minRisk > 0) scoreRows(fresh).then(() => refreshExtra(tab));
      void ensureRolimons(fresh).catch(() => {});
    } catch (e) {
      tab.foot.replaceChildren(h("div", { class: "rx-msg" }, e instanceof ApiError && (e.status === 401 || e.status === 403) ? "Log in to Roblox to see your trades." : "Could not load trades."),
        h("button", { class: "rx-btn rx-sec", onclick: () => loadMore(tab) }, "Retry"));
    } finally { tab.busy = false; }
  }

  // ── Filter bar ───────────────────────────────────────────────────────────
  const qInput = h("input", { type: "search", class: "rx-q", "data-filter": "q", placeholder: "Search player, item or trade #", "aria-label": "Search trades" }) as HTMLInputElement;
  const mkSel = (name: string, opts: [string, string][]) => h("select", { "data-filter": name, "aria-label": name }, ...opts.map(([v, l]) => h("option", { value: v }, l))) as HTMLSelectElement;
  const vSel = mkSel("verdict", [["all", "Any verdict"], ["win", "In your favour"], ["fair", "Fair"], ["loss", "Lopsided against you"], ["unknown", "No RAP data"]]);
  const rSel = mkSel("risk", [["0", "Any risk"], ["1", "Low risk or higher"], ["2", "Medium risk or higher"], ["3", "High risk or higher"], ["4", "Insane risk"]]);
  const clearBtn = h("button", { class: "rx-btn rx-sec", "data-act": "clear-filter", style: { display: "none", margin: "0" }, onclick: () => { qInput.value = ""; vSel.value = "all"; rSel.value = "0"; readFilter(); } }, "Clear");
  function setQuery(q: string) { qInput.value = q; readFilter(); }
  function readFilter() {
    spec = { query: qInput.value, verdict: vSel.value as FilterSpec["verdict"], minRisk: CFG.risk ? Number(rSel.value) : 0 };
    clearBtn.style.display = isFiltering(spec) ? "" : "none";
    if (active !== "Rules") {
      const tab = tabs[active];
      applyFilter(tab);
      if (spec.minRisk > 0) scoreRows(tab.rows).then(() => refreshExtra(tab));
    }
  }
  qInput.addEventListener("input", readFilter); vSel.addEventListener("change", readFilter); rSel.addEventListener("change", readFilter);
  const filterBar = h("div", { class: "rx-filter", "data-filterbar": "1" }, qInput, vSel, CFG.risk ? rSel : null, clearBtn);

  // ── Rules tab ───────────────────────────────────────────────────────────────
  const rulesPane = h("div");
  function renderRules(msg = "") {
    const r = auto.rules;
    const val = (v: number | null) => (v === null ? "" : String(v));
    const f = (name: string, label: string, v: string, ph = "off") => [h("label", null, label), h("input", { name, value: v, placeholder: ph, inputmode: "decimal" })];
    const form = h("div", { class: "rx-form" },
      ...f("minGainPct", "Min gain % (0 = never lose)", val(r.minGainPct)),
      ...f("maxLossPct", "Max loss %", val(r.maxLossPct)),
      ...f("minRap", "Min RAP you receive", val(r.minRap)),
      ...f("maxRobuxDemanded", "Max Robux they ask of you", val(r.maxRobuxDemanded)),
      h("label", { class: "rx-wide" }, "Blocked user ids (comma separated)"), h("input", { class: "rx-wide", name: "blockedUserIds", value: r.blockedUserIds.join(", "), placeholder: "none" }),
      h("label", { class: "rx-wide" }, "Protected asset ids (never give these away)"), h("input", { class: "rx-wide", name: "protectedAssetIds", value: r.protectedAssetIds.join(", "), placeholder: "none" }));
    const saved = h("div", { class: "rx-hint", "data-saved": "1" }, msg);
    const save = h("button", { class: "rx-btn", "data-act": "save-rules", onclick: async () => {
      const raw: Record<string, string> = {};
      form.querySelectorAll<HTMLInputElement>("input").forEach((i) => { raw[i.name] = i.value; });
      auto.rules = normalizeRules(raw);
      tabs.Inbound.rows.forEach((x) => { evalRow(x); paint(x); });
      auto.audit = addAudit(auto.audit, tabs.Inbound.rows.filter((x) => x.dec?.decline).map((x) => auditFor(x.dec!, "dry-run", "would-decline")));
      await persist();
      refreshHead(tabs.Inbound);
      renderRules("Saved. Inbound trades re-checked (no new requests).");
    } }, "Save rules");
    const clear = h("button", { class: "rx-btn rx-sec", onclick: async () => { auto.audit = []; await persist(); renderRules(); } }, "Clear log");
    const log = auto.audit.slice(0, 50).map((e) => h("div", { class: "rx-log", "data-audit": String(e.tradeId) },
      h("b", null, e.mode === "dry-run" ? "[Dry-run] " : "[Live] "),
      `${e.outcome === "would-decline" ? "Would decline" : e.outcome === "declined" ? "Declined" : "Decline failed"} #${e.tradeId} from ${e.userName || "?"}: ${e.reasons.join("; ")} `,
      h("span", { class: "rx-hint" }, new Date(e.at).toLocaleString())));
    rulesPane.replaceChildren(
      h("div", { class: "rx-hint" }, liveOn ? "Live declines are allowed, but only after you confirm a listed batch on the Inbound tab." : "Dry run: trades that break a rule are flagged and logged, never declined."),
      form, save, saved,
      h("h3", null, `Audit log (${auto.audit.length}/200)`), ...(auto.audit.length ? [clear] : []),
      ...(log.length ? log : [h("div", { class: "rx-msg" }, "Nothing logged yet.")]));
  }

  // ── Tab bar ────────────────────────────────────────────────────────────────
  const names: (TabType | "Rules")[] = rulesOn ? ["Inbound", "Outbound", "Completed", "Rules"] : ["Inbound", "Outbound", "Completed"];
  const body = h("div");
  const bar = h("div", { class: "rx-tabs" });
  const buttons = new Map<string, HTMLElement>();
  const select = (name: TabType | "Rules") => {
    active = name;
    buttons.forEach((b, k) => b.classList.toggle("rx-on", k === name));
    filterBar.style.display = name === "Rules" ? "none" : "";
    if (name === "Rules") { renderRules(); body.replaceChildren(rulesPane); return; }
    body.replaceChildren(tabs[name].pane);
    if (!tabs[name].started && !tabs[name].busy) loadMore(tabs[name]);
    else if (spec.minRisk > 0) scoreRows(tabs[name].rows).then(() => refreshExtra(tabs[name]));
  };
  for (const n of names) { const b = h("button", { class: "rx-tab", "data-tab": n, onclick: () => select(n) }, n); buttons.set(n, b); bar.append(b); }
  panel.append(bar, ...(CFG.filter ? [filterBar] : []), rolLine, body);
  select("Inbound");
}

loadSettings().then((s) => {
  if (!s["trades.insights"]) return;
  injectStyle("roxtra-trades", CSS);
  CFG = { filter: !!s["trades.filter"], risk: !!s["trades.risk"], pills: !!s["trades.pills"], completedDate: !!s["trades.completedDate"], recentItems: !!s["trades.recentItems"], rolimons: !!s["trades.rolimons"], basis: parseBasis(s["trades.valueBasis"]) };
  const band = Number(s["trades.fairBand"]);
  const rulesOn = !!s["trades.rules"], liveOn = rulesOn && !!s["trades.live"];
  const root = h("div", { id: "rx-trades" });
  const pill = h("button", { class: "rx-pill", onclick: () => {
    pill.remove();
    const panel = h("div", { class: "rx-panel" }, h("h3", null, "Trade insights", h("button", { class: "rx-x", title: "Close", onclick: () => { panel.remove(); root.append(pill); } }, "×")));
    root.append(panel);
    openPanel(panel, band, rulesOn, liveOn);
  } }, "Trade insights");
  root.append(pill);
  document.body.append(root);
});
