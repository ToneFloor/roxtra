// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (Trade Automation run loop G6/c, audit modal, Trade Automation Audit Log) and src/main-deferred/chunk-265.js:6616-6830 (Block From Trades)
// Adapted from RoValra (GPL-3.0) content/features/trading/{tradeCompletedDate,tradeSearch,tradefilter,recentTradeItems}.js and content/core/trade/ui/tradePills.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Trade tools on /trades: insights per tab (Inbound / Outbound / Completed profit-loss), search + filter, a risk score and
// pills per row, completed dates + recent items on the Completed tab, and an optional rules tab with a dry-run auto-decline engine.
// Everything lives inside this panel and is data-driven (trade list + trade detail APIs); nothing depends on the native /trades DOM.
// Lazy: no request is made until the panel is opened; each tab fetches only when first opened. Item sales history (risk),
// the completed-date search and thumbnails only run after a user action (open a trade, Score risk, Find completed dates, open Recent items).
// The only state-changing calls are declineTrade() (rules batch, also used to cancel an outgoing trade; only after the user confirms a listed batch)
// and blockUser() (setting trades.blockUser, default OFF; one person per click, after a confirm box).
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { inPage } from "../shared/inpage";
import { icon, emptyArt } from "../shared/icons";
import { freshViewerId, viewerId } from "../shared/session";
import { ensureMigrated } from "../shared/userData";
import { scopedKey } from "../shared/userScope";
import { G_TRADEDATES, G_TRADERULES } from "../shared/userStores";
import { ApiError, blockUser, checkBlocked, declineTrade, getCatalogDetails, getResaleHistory, getTrade, getTrades, rbx, thumb, type TradeRow } from "../shared/api";
import { emptyFilter, isFiltering, recentItems, rowMatches, sidesOf, summarize, tally, type FilterSpec, type PriceOpts, type Summary, type TradeAsset, type TradeDetail, type Verdict } from "../shared/trade";
import { ROLIMONS_SITE, creditParts, demandLabel, itemWorth, parseBasis, rolimonsItemLink, trendLabel, type Basis, type RolimonsItem } from "../shared/rolimons";
import { getRolimons } from "../shared/rolimonsClient";
import {
  DECLINE_MAX_RETRIES, DECLINE_PACE_MS, addAudit, auditFor, backoffMs, batchToDecline, doneOutcome, emptyRules, evaluateTrade, hasAnyRule, isOpenTrade,
  loadAutomation, markEvaluated, normalizeRules, saveAutomation, skippedAudit, timeAgo, wouldOutcome,
  type Automation, type AuditEntry, type Decision, type Direction,
} from "../shared/tradeRules";
import { assessTrade, calculateItemRisk, type ItemRisk, type TradeRisk } from "../shared/tradeRisk";
import {
  MESSAGE_MATCH_WINDOW, capDates, matchMessage, matchRobux, type BalanceTx, type CompletedDate, type InboxMessage,
} from "../shared/tradeDates";

const CSS = `
#rx-trades{font:13px var(--rx-font);color:var(--rx-text)}
#rx-trades .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:var(--rx-pill);border:0;background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:var(--rx-shadow-2);transition:transform var(--rx-dur-1) var(--rx-ease),box-shadow var(--rx-dur-1) var(--rx-ease)}
#rx-trades .rx-pill:hover{transform:translateY(-1px)}#rx-trades .rx-pill:active{transform:none}
#rx-trades .rx-panel{box-sizing:border-box;width:min(460px,calc(100vw - 32px));max-height:75vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);border:1px solid var(--rx-line);box-shadow:var(--rx-shadow-2);padding:12px;transform-origin:100% 100%;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-trades h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--rx-text-strong)}
#rx-trades .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-trades .rx-tabs{display:flex;gap:4px;margin-bottom:8px;border-bottom:1px solid var(--rx-line)}
#rx-trades .rx-tab{cursor:pointer;border:0;background:none;color:var(--rx-text-muted);padding:6px 10px;font:inherit;font-weight:600;border-bottom:2px solid transparent;transition:opacity var(--rx-dur-1) var(--rx-ease),border-color var(--rx-dur-1) var(--rx-ease)}
#rx-trades .rx-tab:hover{color:var(--rx-text-strong)}
#rx-trades .rx-tab.rx-on{color:var(--rx-text-strong);border-bottom-color:var(--rx-emph)}
#rx-trades .rx-t{border-top:1px solid var(--rx-line);padding:8px 0;cursor:pointer}
#rx-trades .rx-hide{display:none!important}
#rx-trades{interpolate-size:allow-keywords}
#rx-trades .rx-top{border:0;background:none;padding:0;width:100%;font:inherit;color:inherit;cursor:pointer;display:flex;gap:6px 8px;align-items:center;flex-wrap:wrap}
#rx-trades .rx-chip{font-weight:700;font-size:12px;padding:2px 9px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text)}
#rx-trades .rx-win{background:var(--rx-pos-soft);color:var(--rx-pos)}#rx-trades .rx-fair{background:var(--rx-surface-3);color:var(--rx-text)}#rx-trades .rx-loss{background:var(--rx-neg-soft);color:var(--rx-neg)}#rx-trades .rx-unknown{background:var(--rx-warn-soft);color:var(--rx-warn)}
#rx-trades .rx-num{margin-left:auto;font-variant-numeric:tabular-nums}
#rx-trades .rx-num.rx-up,#rx-trades .rx-num.rx-dn,#rx-trades .rx-num.rx-flat{font-weight:700;font-size:12px;padding:2px 9px;border-radius:var(--rx-pill)}
#rx-trades .rx-num.rx-up{background:var(--rx-pos-soft);color:var(--rx-pos)}#rx-trades .rx-num.rx-dn{background:var(--rx-neg-soft);color:var(--rx-neg)}#rx-trades .rx-num.rx-flat{background:var(--rx-surface-3);color:var(--rx-text)}
/* risk pill: muted semantic tones on an opaque base (surface-0), so the contrast does not depend on what is under it (numbers in docs/port/DESIGN.md) */
#rx-trades .rx-risk{font-weight:600;font-size:12px;padding:2px 9px;border-radius:var(--rx-pill);white-space:nowrap;color:var(--rx-text);background:var(--rx-surface-0);border:1px solid var(--rx-line-strong)}
#rx-trades .rx-risk[data-risk="Low Risk"]{color:var(--rx-pos);background:color-mix(in srgb,var(--rx-pos) 10%,var(--rx-surface-0));border-color:color-mix(in srgb,var(--rx-pos) 35%,transparent)}
#rx-trades .rx-risk[data-risk="Medium Risk"]{color:var(--rx-warn);background:color-mix(in srgb,var(--rx-warn) 12%,var(--rx-surface-0));border-color:color-mix(in srgb,var(--rx-warn) 40%,transparent)}
#rx-trades .rx-risk[data-risk="High Risk"]{color:var(--rx-neg);background:color-mix(in srgb,var(--rx-neg) 10%,var(--rx-surface-0));border-color:color-mix(in srgb,var(--rx-neg) 40%,transparent)}
#rx-trades .rx-risk[data-risk="Insane Risk"]{color:var(--rx-neg);background:color-mix(in srgb,var(--rx-neg) 18%,var(--rx-surface-0));border-color:var(--rx-neg);font-weight:700}
#rx-trades .rx-riskbox{margin-top:6px;padding:6px 8px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}
#rx-trades .rx-riskbox ul{margin:4px 0 0;padding-left:16px}
#rx-trades .rx-sub{margin-top:3px;font-size:12px;color:var(--rx-text-muted)}
#rx-trades .rx-det{display:block;height:0;overflow:hidden;opacity:0;visibility:hidden;margin-top:0;font-size:12px;line-height:1.5;transition:height var(--rx-dur-2) var(--rx-ease-out),opacity var(--rx-dur-1) var(--rx-ease-out),margin-top var(--rx-dur-2) var(--rx-ease-out),visibility 0s linear var(--rx-dur-2)}
#rx-trades .rx-t.rx-open .rx-det{height:auto;opacity:1;visibility:visible;margin-top:6px;transition:height var(--rx-dur-2) var(--rx-ease),opacity var(--rx-dur-2) var(--rx-ease),margin-top var(--rx-dur-2) var(--rx-ease),visibility 0s}
#rx-trades .rx-msg{padding:10px 0;opacity:.75}
#rx-trades .rx-sum{padding:8px 10px;margin-bottom:6px;border-radius:var(--rx-r2);background:var(--rx-surface-2);line-height:1.5}
#rx-trades .rx-sum b{font-variant-numeric:tabular-nums}
#rx-trades .rx-would{margin-top:4px;font-size:12px;color:var(--rx-neg);font-weight:600}
#rx-trades .rx-btn{cursor:pointer;border:0;border-radius:var(--rx-r2);padding:7px 12px;font:inherit;font-weight:700;background:var(--rx-primary);color:var(--rx-on-primary);margin:4px 6px 4px 0}
#rx-trades .rx-btn.rx-sec{background:var(--rx-surface-3);color:var(--rx-text-strong)}
#rx-trades .rx-btn:hover:not([disabled]){filter:brightness(1.08)}#rx-trades .rx-btn{transition:filter var(--rx-dur-1) var(--rx-ease)}
#rx-trades .rx-btn.rx-danger{background:var(--rx-neg);color:var(--rx-on-neg)}
#rx-trades .rx-btn[disabled]{opacity:.5;cursor:default}
#rx-trades .rx-form{display:grid;grid-template-columns:1fr 110px;gap:6px 8px;align-items:center;margin-bottom:6px}
#rx-trades .rx-form input{width:100%;box-sizing:border-box;padding:4px 6px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;font:inherit}
#rx-trades .rx-form .rx-wide{grid-column:1/3}
#rx-trades .rx-confirm{border:2px solid var(--rx-neg);border-radius:var(--rx-r2);padding:10px;margin:6px 0}
#rx-trades .rx-log{border-top:1px solid var(--rx-line);padding:5px 0;font-size:12px;line-height:1.45}
#rx-trades .rx-hint{font-size:12px;color:var(--rx-text-muted);margin:4px 0}
#rx-trades .rx-filter{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}
#rx-trades .rx-filter input,#rx-trades .rx-filter select{box-sizing:border-box;padding:5px 7px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;font:inherit}
#rx-trades .rx-filter input{flex:1 1 100%;min-width:0}
#rx-trades .rx-filter select{flex:1 1 40%;min-width:0}
#rx-trades .rx-recent{margin:6px 0;border-radius:var(--rx-r2);background:var(--rx-surface-2);padding:6px 10px}
#rx-trades .rx-recent summary{cursor:pointer;font-weight:600}
#rx-trades .rx-ritems{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}
#rx-trades .rx-ritem{display:flex;align-items:center;gap:6px;cursor:pointer;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-0);color:inherit;font:inherit;font-size:12px;padding:3px 8px 3px 3px;max-width:100%}
#rx-trades .rx-item{margin:2px 0 2px 10px;font-size:12px;display:flex;flex-wrap:wrap;gap:2px 8px;align-items:center}
#rx-trades .rx-item a{color:var(--rx-link)}
#rx-trades .rx-proj{font-weight:700;font-size:12px;padding:1px 7px;border-radius:99px;background:var(--rx-neg);color:var(--rx-on-neg);white-space:nowrap}
#rx-trades .rx-ritem img{width:28px;height:28px;border-radius:var(--rx-r1);background:var(--rx-surface-3)}
#rx-trades .rx-ritem span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px}
`;
const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const sign = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${R(Math.abs(n))}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtDate = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "?" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); };

type TabType = "Inbound" | "Outbound" | "Completed";
type Cfg = { filter: boolean; risk: boolean; pills: boolean; completedDate: boolean; recentItems: boolean; rolimons: boolean; basis: Basis; blockUser: boolean };
type RowState = {
  t: TradeRow; tab: TabType; detail: TradeDetail | null; s: Summary | null; dec: Decision | null; risk: TradeRisk | null; riskBusy: boolean;
  /** undefined = not looked up, null = looked up and not found. */
  completed: CompletedDate | null | undefined;
  failed: boolean; open: boolean; hidden: boolean; el: HTMLElement;
};
type TabState = { type: TabType; rows: RowState[]; cursors: Set<string>; cursor: string | null; started: boolean; busy: boolean; recentOpen: boolean; pane: HTMLElement; head: HTMLElement; /** confirmation boxes (live decline / block); never repainted by refreshHead */ dialog: HTMLElement; extra: HTMLElement; note: HTMLElement; list: HTMLElement; foot: HTMLElement };

let CFG: Cfg = { filter: true, risk: true, pills: true, completedDate: true, recentItems: true, rolimons: true, basis: "value", blockUser: false };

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
    h("a", { href: rolimonsItemLink(a.assetId), target: "_blank", rel: "noopener noreferrer", "data-rolimons-link": "1", onclick: (e: Event) => e.stopPropagation() }, "Open on Rolimons"),
    h("a", { href: `/catalog/${a.assetId}`, target: "_blank", rel: "noopener", "data-item-link": "1", onclick: (e: Event) => e.stopPropagation() }, "Item page"));
}
/** Set by openPanel so top-level renderRow can ask for risk scoring when a row is opened. */
const hooks: { open?: (r: RowState) => void; block?: (r: RowState) => void } = {};

function riskPill(risk: TradeRisk): HTMLElement {
  return h("span", { class: "rx-risk", "data-risk": risk.level, title: risk.reasons.join("\n") }, risk.level);
}

function renderRow(r: RowState): HTMLElement {
  const { t, s } = r;
  const chip = r.failed ? h("span", { class: "rx-chip rx-unknown" }, "Unavailable")
    : !s ? h("span", { class: "rx-chip rx-unknown" }, "Loading…")
    : h("span", { class: `rx-chip rx-${s.verdict}` }, s.verdict === "unknown" ? "Incomplete prices" : s.verdict === "win" ? "In your favour" : s.verdict === "loss" ? "Lopsided against you" : "Fair");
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
  const el = h("div", { class: "rx-t" + (r.open ? " rx-open" : "") + (r.hidden ? " rx-hide" : ""), "data-trade": String(t.id),
    onclick: () => {
      r.open = !r.open; el.classList.toggle("rx-open", r.open);
      el.querySelector(".rx-top")?.setAttribute("aria-expanded", String(r.open));
      if (r.open) hooks.open?.(r);
    } },
    h("button", { class: "rx-top", type: "button", "aria-expanded": String(r.open) }, h("strong", null, t.user.displayName || t.user.name), chip,
      CFG.pills && r.risk ? riskPill(r.risk) : null,
      projRow ? h("span", { class: "rx-proj", "data-projected-row": "1", title: "You would receive an item Rolimons marks as projected." }, "Projected item") : null,
      s && !unknown ? h("span", { class: "rx-num" + diffCls }, sign(s.diff) + (s.diffPct !== null ? ` (${s.diffPct > 0 ? "+" : ""}${s.diffPct.toFixed(0)}%)` : "")) : null),
    sub,
    dec?.decline ? h("div", { class: "rx-would" }, `Would ${dec.direction === "outbound" ? "cancel" : "decline"}: ${dec.reasons.join("; ")}`) : null,
    h("div", { class: "rx-det" }, det, riskBox, dec?.notes.length ? h("div", { "data-rule-notes": "1" }, dec.notes.join(" ")) : null,
      CFG.blockUser && r.tab === "Inbound" && s ? h("button", { class: "rx-btn rx-sec", "data-act": "block-user", title: `Block ${t.user.name} on Roblox`,
        onclick: (e: Event) => { e.stopPropagation(); hooks.block?.(r); } }, `Block ${t.user.displayName || t.user.name}…`) : null));
  return el;
}

// ── Completed dates: storage + Roblox lookups (RoValra's order: inbox message, then TradeRobux) ──
const MAX_MESSAGE_PAGES = 50, MESSAGE_PAGE_BATCH = 5, MAX_ROBUX_PAGES = 10;
class DateFinder {
  private inbox: InboxMessage[] = []; private inboxPage = 0; private inboxTotal: number | null = null; private inboxDone = false;
  private robux: BalanceTx[] = []; private robuxCursor = ""; private robuxDone = false; private robuxPages = 0;
  constructor(private myId: number) {}

  private async inboxPageAt(n: number): Promise<InboxMessage[]> {
    const d = await rbx<{ collection?: InboxMessage[]; totalPages?: number }>(
      `https://privatemessages.roblox.com/v1/messages?messageTab=inbox&pageNumber=${n}&pageSize=20`, { ttl: 120_000, retry429: false, private: true });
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
        { ttl: 120_000, retry429: false, private: true }).catch(() => null);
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

// content/tradesNative.ts (lazy module): Roblox's own trade page, and the Completed history below. Imported once.
let nativeMod: Promise<typeof import("./tradesNative")> | null = null;
const native = () => (nativeMod ??= import(chrome.runtime.getURL("content/tradesnative-ui.js")));
/** Completed tab: best and worst trade and the running total over time (drawn by the lazy module, so it costs this bundle nothing). */
function historyLine(rows: RowState[]): HTMLElement {
  const slot = h("div", { "data-history": "1" });
  const pts = rows.map((r) => ({ id: r.t.id, at: r.t.created, diff: r.s && r.s.verdict !== "unknown" ? r.s.diff : null, partner: r.t.user.displayName || r.t.user.name }));
  void native().then((m) => slot.replaceChildren(...m.historyParts(pts))).catch(() => {});
  return slot;
}

function paintOne(r: RowState) {
  const focused = document.activeElement === r.el.querySelector(".rx-top");
  const n = renderRow(r); r.el.replaceWith(n); r.el = n;
  if (focused) n.querySelector("button")?.focus({ preventScroll: true });
}

async function openPanel(panel: HTMLElement, band: number, rulesOn: boolean, liveOn: boolean) {
  const myId = await viewerId();
  ROL.myId = myId;
  let auto: Automation = { rules: emptyRules(), audit: [] };
  if (rulesOn) { await ensureMigrated(G_TRADERULES, myId); auto = await loadAutomation(myId).catch(() => auto); }
  async function verifyAccount(box: HTMLElement) {
    const same = myId && await freshViewerId() === myId;
    if (!same) box.textContent = "Could not confirm your account. Reload Trades and try again.";
    return same && box.isConnected && !box.classList.contains("rx-closing") && !panel.classList.contains("rx-closing");
  }
  const persist = () => saveAutomation(myId, auto).catch(() => false);
  let spec: FilterSpec = emptyFilter();
  const itemRisk = new Map<number, ItemRisk | null>();
  const pendingItems = new Map<number, Promise<void>>();
  const datesKey = scopedKey("roxtra.tradeDates", myId);
  async function loadDates(): Promise<Record<string, CompletedDate>> {
    if (!datesKey) return {};
    await ensureMigrated(G_TRADEDATES, myId);
    return ((await chrome.storage.local.get(datesKey))[datesKey] ?? {}) as Record<string, CompletedDate>;
  }
  let finder: DateFinder | null = null;

  const mkTab = (type: TabType): TabState => {
    const head = h("div"), dialog = h("div"), extra = h("div"), note = h("div"), list = h("div"), foot = h("div");
    return { type, rows: [], cursors: new Set(), cursor: null, started: false, busy: false, recentOpen: false, head, dialog, extra, note, list, foot, pane: h("div", null, head, dialog, extra, note, list, foot) };
  };
  const tabs: Record<TabType, TabState> = { Inbound: mkTab("Inbound"), Outbound: mkTab("Outbound"), Completed: mkTab("Completed") };
  let active: TabType | "Rules" = "Inbound";

  // Rules judge open trades in the Inbound and Outbound lists only (RoGold E6), on Rolimons Value when it is loaded, and skip projected items when it knows them.
  const evalRow = (r: RowState) => {
    if (!rulesOn || !r.detail || r.tab === "Completed" || !isOpenTrade(r.t.status) || !hasAnyRule(auto.rules)) { r.dec = null; return; }
    r.dec = evaluateTrade(r.detail, myId, auto.rules, { direction: r.tab === "Outbound" ? "outbound" : "inbound", price: priceOpts(), projected: CFG.rolimons && ROL.ok ? projectedFlag : undefined });
  };
  /** RoGold judges each trade once: log what a dry run would do the first time a trade is judged under the current rules. */
  async function recordJudged(rows: RowState[]) {
    if (!rulesOn) return;
    const entries: AuditEntry[] = []; let ev = auto.evaluated ?? [];
    for (const r of rows) {
      const dec = r.dec; if (!dec || ev.includes(dec.tradeId)) continue;
      if (dec.decline) entries.push(auditFor(dec, "dry-run", wouldOutcome(dec.direction)));
      else if (dec.skippedProjected) entries.push(skippedAudit(dec));
      ev = markEvaluated(ev, dec.tradeId);
    }
    auto.evaluated = ev;
    if (entries.length) auto.audit = addAudit(auto.audit, entries);
    await persist();
  }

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
            const rd = await getResaleHistory(id);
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
    rolLine.replaceChildren(lead, h("a", { href: ROLIMONS_SITE, target: "_blank", rel: "noopener noreferrer", style: { color: "var(--rx-link)" } }, link), tail);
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
        r.s = summarize(r.detail, myId, band, opts); r.failed = !r.s; evalRow(r); // rules now see Rolimons Value + projected flags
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
    if (datesKey && Object.keys(found).length && await viewerId() === myId) {
      try {
        const dates = capDates({ ...await loadDates(), ...found });
        await chrome.storage.local.set({ [datesKey]: dates });
      } catch { /* keep the dates in the panel if local storage is unavailable */ }
    }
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
        historyLine(tab.rows),
        h("div", { class: "rx-hint" }, (CFG.rolimons && ROL.ok && CFG.basis === "value" ? "Uses current Rolimons Value (RAP where there is no Value), not the prices at the time of the trade." : "Uses current RAP, not RAP at the time of the trade.") + " Robux you received count after the 30% tax.")));
    }
    if ((tab.type === "Inbound" || tab.type === "Outbound") && rulesOn) {
      const out = tab.type === "Outbound", verb = out ? "cancel" : "decline";
      if (out ? !auto.rules.autoCancelOutbound : !auto.rules.autoDeclineInbound) {
        tab.head.append(h("div", { class: "rx-hint", "data-rules-off": tab.type }, `Rules for ${out ? "outgoing" : "incoming"} trades are switched off (Rules tab).`));
        return;
      }
      const flagged = tab.rows.filter((r) => r.dec?.decline);
      const skipped = tab.rows.filter((r) => r.dec?.skippedProjected && !r.dec.decline);
      tab.head.append(h("div", { class: "rx-hint" }, liveOn ? `Rules: live ${verb}s allowed, never automatic.` : `Rules: dry run. Nothing is ${verb === "cancel" ? "cancelled" : "declined"}.`));
      if (flagged.length) tab.head.append(h("div", { class: "rx-hint" }, `${flagged.length} trade${flagged.length === 1 ? "" : "s"} would be ${verb === "cancel" ? "cancelled" : "declined"}.`));
      if (skipped.length) tab.head.append(h("div", { class: "rx-hint", "data-skipped-projected": String(skipped.length) }, `${skipped.length} trade${skipped.length === 1 ? "" : "s"} left alone: a loss rule hit but you would receive a projected item.`));
      if (liveOn && flagged.length) tab.head.append(h("button", { class: "rx-btn rx-danger", "data-act": out ? "cancel-flagged" : "decline-flagged", onclick: () => showConfirm(tab) }, `${out ? "Cancel" : "Decline"} ${flagged.length} flagged trade${flagged.length === 1 ? "" : "s"}…`));
    }
  }

  /** Live batch, only reached from the click on the flagged button and the confirm button below it: exactly the listed trades, one at a time. */
  function showConfirm(tab: TabState) {
    const dir: Direction = tab.type === "Outbound" ? "outbound" : "inbound";
    const verb = dir === "outbound" ? "cancel" : "decline", past = dir === "outbound" ? "Cancelled" : "Declined";
    const flagged = tab.rows.filter((r) => r.dec?.decline);
    const ids = batchToDecline(flagged.map((r) => r.dec!), dir); // exactly what the user sees below
    if (!ids.length) return;
    const batch = flagged.map((r) => r.dec!).filter((d) => ids.includes(d.tradeId)); // kept as confirmed: saving rules or a refresh replaces the rows during the run
    const box = h("div", { class: "rx-confirm", "data-confirm": "1" },
      h("strong", null, `${verb === "cancel" ? "Cancel" : "Decline"} ${ids.length === 1 ? "this trade" : `these ${ids.length} trades`}? This cannot be undone.`),
      ...flagged.map((r) => h("div", { class: "rx-log" }, `#${r.t.id} ${dir === "outbound" ? "to" : "from"} ${r.dec!.userName}: ${r.dec!.reasons.join("; ")}`)));
    const go = h("button", { class: "rx-btn rx-danger", "data-act": "confirm-decline" }, `Yes, ${verb} ${ids.length}`);
    const no = h("button", { class: "rx-btn rx-sec", onclick: () => { closeAnimated(box, { remove: true }); } }, "Cancel");
    go.addEventListener("click", async (e) => {
      if (!e.isTrusted) return; // the page shares this DOM: only a real click declines or cancels
      go.disabled = true; no.disabled = true;
      let ok = 0, bad = 0, rateHits = 0, left = 0;
      const open = () => panel.isConnected && !panel.classList.contains("rx-closing"); // Close fades 180 ms before removal
      for (const [i, dec] of batch.entries()) {
        if (!open()) break; // closed or closing: the rest is left untouched
        const id = dec.tradeId;
        let err = "", limited = false;
        for (let attempt = 0; ; attempt++) {
          if (!await verifyAccount(box)) { await persist(); return; }
          try { await declineTrade(id, myId!); err = ""; break; }
          catch (e) {
            limited = e instanceof ApiError && e.status === 429;
            if (limited && attempt < DECLINE_MAX_RETRIES) { rateHits++; await sleep(backoffMs(rateHits, (e as ApiError).retryAfter)); if (open()) continue; }
            err = e instanceof ApiError ? (limited ? "Roblox is rate limiting this request" : `Roblox answered ${e.status}`) : "The request failed";
            break;
          }
        }
        if (!err) {
          ok++; auto.audit = addAudit(auto.audit, [auditFor(dec, "live", doneOutcome(dir))]);
          tab.rows.find((x) => x.t.id === id)?.el.remove(); tab.rows = tab.rows.filter((x) => x.t.id !== id);
        } else {
          bad++; auto.audit = addAudit(auto.audit, [auditFor(dec, "live", "failed", undefined, err)]);
          if (limited) { left = ids.length - i - 1; break; } // still rate limited after the backoff: stop, leave the rest untouched
        }
        await sleep(DECLINE_PACE_MS);
      }
      await persist();
      box.replaceChildren(h("div", null, `${past} ${ok} trade${ok === 1 ? "" : "s"}${bad ? `, ${bad} failed` : ""}.${left ? ` Roblox is rate limiting, so the other ${left} were left untouched.` : ""}`), h("button", { class: "rx-btn rx-sec", onclick: () => { closeAnimated(box, { remove: true }); refreshHead(tab); } }, "OK"));
    });
    box.append(go, no);
    tab.dialog.replaceChildren(box);
  }

  // ── Block from trades (RoGold chunk-265.js R0): off by default, one confirmed click per person, never automatic ──
  async function startBlock(r: RowState) {
    const tab = tabs[r.tab], u = r.t.user, name = u.displayName || u.name;
    const box = h("div", { class: "rx-confirm", "data-block-box": String(u.id) }, h("div", null, `Checking whether ${name} is already blocked…`));
    tab.dialog.replaceChildren(box);
    let already = false;
    try { already = myId != null && !!(await checkBlocked(myId, [u.id])).users?.find((x) => x.userId === u.id)?.isBlocked; } catch { already = false; }
    const close = h("button", { class: "rx-btn rx-sec", "data-act": "block-cancel", onclick: () => closeAnimated(box, { remove: true }) }, "Cancel");
    if (already) { box.replaceChildren(h("div", null, `@${u.name} is already blocked. You can unblock them in your Roblox privacy settings.`), h("button", { class: "rx-btn rx-sec", onclick: () => closeAnimated(box, { remove: true }) }, "OK")); return; }
    const canDecline = isOpenTrade(r.t.status);
    const alsoDecline = h("input", { type: "checkbox", checked: true, "data-block-decline": "1", style: { width: "auto" } }) as HTMLInputElement;
    const go = h("button", { class: "rx-btn rx-danger", "data-act": "confirm-block" }, "Block");
    go.addEventListener("click", async (e) => {
      if (!e.isTrusted) return; // only a real click blocks someone
      go.disabled = true; close.disabled = true;
      const logs: AuditEntry[] = [];
      const entry = (outcome: AuditEntry["outcome"], reason: string): AuditEntry => ({ at: new Date().toISOString(), tradeId: r.t.id, userId: u.id, userName: name, mode: "live", outcome, reasons: [reason], direction: "inbound" });
      let msg: string;
      if (!await verifyAccount(box)) return;
      try { await blockUser(u.id, myId!); } catch { box.replaceChildren(h("div", null, "Could not block this user. Try again."), h("button", { class: "rx-btn rx-sec", onclick: () => closeAnimated(box, { remove: true }) }, "OK")); return; }
      logs.push(entry("blocked", "Blocked from the trade panel"));
      msg = `Blocked @${u.name}.`;
      if (canDecline && alsoDecline.checked) {
        if (!await verifyAccount(box)) {
          msg = "Blocked. Could not confirm your account for the decline.";
        } else {
          try {
            await declineTrade(r.t.id, myId!);
            msg = `Blocked @${u.name} and declined the trade.`;
            logs.push(entry("declined", "Declined together with the block"));
            r.el.remove();
            tab.rows = tab.rows.filter((x) => x !== r);
          } catch { msg = `Blocked @${u.name}, but the trade could not be declined.`; }
        }
      }
      if (rulesOn) { auto.audit = addAudit(auto.audit, logs.reverse()); await persist(); }
      box.replaceChildren(h("div", { "data-block-done": "1" }, msg), h("button", { class: "rx-btn rx-sec", onclick: () => { closeAnimated(box, { remove: true }); refreshHead(tab); } }, "OK"));
    });
    box.replaceChildren(h("strong", null, `Block @${u.name}?`),
      h("div", { class: "rx-hint" }, "They will no longer be able to send you trades, message you or join you in experiences. You can unblock them in your Roblox privacy settings."),
      ...(canDecline ? [h("div", null, h("label", { class: "rx-hint" }, alsoDecline, " Decline this trade too"))] : []), go, close);
  }
  hooks.block = (r) => { void startBlock(r); };

  async function loadMore(tab: TabState) {
    if (tab.busy) return;
    tab.busy = true;
    tab.foot.replaceChildren(h("div", { class: "rx-msg" }, tab.started ? "Loading more…" : `Loading ${tab.type.toLowerCase()} trades…`));
    try {
      const page = await getTrades(tab.type, tab.cursor ?? "");
      tab.started = true;
      if (tab.cursor) tab.cursors.add(tab.cursor);
      const repeated = page.nextPageCursor && tab.cursors.has(page.nextPageCursor);
      tab.cursor = repeated ? null : page.nextPageCursor || null;
      const seen = new Set(tab.rows.map((r) => r.t.id));
      const stored: Record<string, CompletedDate> = tab.type === "Completed" && CFG.completedDate ? await loadDates().catch(() => ({})) : {};
      const fresh: RowState[] = page.data.filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      }).map((t) => ({ t, tab: tab.type, detail: null, s: null, dec: null, risk: null, riskBusy: false, completed: stored[String(t.id)], failed: false, open: false, hidden: false, el: h("div") }));
      for (const r of fresh) { r.hidden = !visible(r); r.el = renderRow(r); tab.list.append(r.el); }
      tab.rows.push(...fresh);
      tab.foot.replaceChildren();
      // empty tab: say so and offer the other tabs (an empty Inbound is the default view; its history is usually under Completed)
      if (!tab.rows.length) tab.foot.append(h("div", { class: "rx-msg", "data-empty": tab.type }, emptyArt("trades"), `No ${tab.type.toLowerCase()} trades right now.`,
        h("div", null, ...(["Inbound", "Outbound", "Completed"] as const).filter((n) => n !== tab.type).map((n) =>
          h("button", { class: "rx-btn rx-sec", "data-goto": n, onclick: () => select(n) }, `See ${n.toLowerCase()}`)))));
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
      // With Rolimons on, judging waits for its values (below) so the log is written once, on the numbers the panel shows.
      if (rulesOn && !CFG.rolimons) await recordJudged(fresh);
      if (repeated) tab.foot.append(h("div", { class: "rx-msg" }, "Roblox repeated a page. Showing loaded trades only."));
      if (tab.cursor) tab.foot.append(h("button", { class: "rx-btn rx-sec", "data-act": "more", onclick: () => loadMore(tab) }, "Load more"));
      refreshExtra(tab); updateNote(tab);
      if (spec.minRisk > 0) scoreRows(fresh).then(() => refreshExtra(tab));
      void ensureRolimons(fresh).catch(() => {}).then(() => (rulesOn && CFG.rolimons ? recordJudged(fresh) : undefined)).catch(() => {});
    } catch (e) {
      tab.foot.replaceChildren(h("div", { class: "rx-msg" }, e instanceof ApiError && (e.status === 401 || e.status === 403) ? "Log in to Roblox to see your trades." : "Could not load trades."),
        h("button", { class: "rx-btn rx-sec", onclick: () => loadMore(tab) }, "Retry"));
    } finally { tab.busy = false; }
  }

  // ── Filter bar ───────────────────────────────────────────────────────────
  const qInput = h("input", { type: "search", class: "rx-q", "data-filter": "q", placeholder: "Search player, item or trade #", "aria-label": "Search trades" }) as HTMLInputElement;
  const mkSel = (name: string, opts: [string, string][]) => h("select", { "data-filter": name, "aria-label": name }, ...opts.map(([v, l]) => h("option", { value: v }, l))) as HTMLSelectElement;
  const vSel = mkSel("verdict", [["all", "Any verdict"], ["win", "In your favour"], ["fair", "Fair"], ["loss", "Lopsided against you"], ["unknown", "Incomplete prices"]]);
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
      ...f("maxLossRobux", "Robux loss threshold (loss of this much or more)", val(r.maxLossRobux)),
      h("label", null, "Loss limits (% and Robux): flag when"),
      h("select", { name: "lossMode", style: { width: "100%", padding: "4px 6px" } }, h("option", { value: "either", selected: r.lossMode === "either" }, "Either is crossed"), h("option", { value: "both", selected: r.lossMode === "both" }, "Both are crossed")),
      h("label", { class: "rx-wide" }, "Whitelist: usernames or ids, comma separated (never judged)"), h("input", { class: "rx-wide", name: "whitelist", value: [...r.whitelistIds, ...r.whitelistNames].join(", "), placeholder: "none" }),
      h("label", { class: "rx-wide" }, h("input", { type: "checkbox", name: "autoDeclineInbound", checked: r.autoDeclineInbound, style: { width: "auto" } }), " Apply the rules to incoming trades"),
      h("label", { class: "rx-wide" }, h("input", { type: "checkbox", name: "autoCancelOutbound", checked: r.autoCancelOutbound, style: { width: "auto" } }), " Also check outgoing trades (cancel ones that went bad: sniper protection)"),
      h("label", { class: "rx-wide" }, h("input", { type: "checkbox", name: "skipProjected", checked: r.skipProjected, style: { width: "auto" } }), " Leave a trade alone when a loss limit is hit but I would receive a projected item (needs Rolimons)"),
      h("label", { class: "rx-wide" }, "Blocked user ids (comma separated)"), h("input", { class: "rx-wide", name: "blockedUserIds", value: r.blockedUserIds.join(", "), placeholder: "none" }),
      h("label", { class: "rx-wide" }, "Protected asset ids (never give these away)"), h("input", { class: "rx-wide", name: "protectedAssetIds", value: r.protectedAssetIds.join(", "), placeholder: "none" }));
    const saved = h("div", { class: "rx-hint", "data-saved": "1" }, msg);
    const save = h("button", { class: "rx-btn", "data-act": "save-rules", onclick: async (e: Event) => {
      if (!e.isTrusted) return; // rules decide what live mode may decline: only a real click saves them
      const raw: Record<string, string | boolean> = {};
      form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input,select").forEach((i) => { raw[i.name] = i instanceof HTMLInputElement && i.type === "checkbox" ? i.checked : i.value; });
      auto.rules = normalizeRules(raw);
      auto.evaluated = []; // new rules: every trade is judged again (RoGold clears its evaluated ids when its settings change)
      const loaded = [...tabs.Inbound.rows, ...tabs.Outbound.rows];
      loaded.forEach((x) => { evalRow(x); paint(x); });
      await recordJudged(loaded);
      refreshHead(tabs.Inbound); refreshHead(tabs.Outbound);
      renderRules("Saved. Loaded trades re-checked (no new requests).");
    } }, "Save rules");
    // RoGold's log has a two-step clear ("Clear log", then "Confirm clear").
    const clear = h("button", { class: "rx-btn rx-sec", "data-act": "clear-log", onclick: (e: Event) => {
      if (!e.isTrusted) return;
      const yes = h("button", { class: "rx-btn rx-danger", "data-act": "confirm-clear-log", onclick: async (e2: Event) => { if (!e2.isTrusted) return; auto.audit = []; auto.evaluated = []; await persist(); renderRules(); } }, "Confirm clear");
      const no = h("button", { class: "rx-btn rx-sec", onclick: () => renderRules() }, "Cancel");
      clear.replaceWith(yes, no);
    } }, "Clear log");
    const LABEL: Record<string, string> = { "would-decline": "Would decline", "would-cancel": "Would cancel", declined: "Declined", cancelled: "Cancelled", "skipped-projected": "Skipped (projected)", blocked: "Blocked" };
    const log = auto.audit.slice(0, 50).map((e) => {
      const out = e.direction === "outbound", at = new Date(e.at).getTime();
      const label = e.outcome === "failed" ? (out ? "Cancel failed" : "Decline failed") : LABEL[e.outcome] ?? e.outcome;
      return h("div", { class: "rx-log", "data-audit": String(e.tradeId), "data-outcome": e.outcome },
        h("b", null, e.mode === "dry-run" ? "[Dry-run] " : "[Live] "),
        `${label} `, h("a", { href: "/trades", target: "_blank", rel: "noopener", style: { color: "var(--rx-link)" } }, `#${e.tradeId}`),
        ` ${out ? "to" : "from"} `, e.userId ? h("a", { href: `/users/${e.userId}/profile`, target: "_blank", rel: "noopener", style: { color: "var(--rx-link)" } }, e.userName || "?") : (e.userName || "?"),
        e.delta != null ? ` · ${sign(e.delta)}${e.percent != null ? ` (${e.percent > 0 ? "+" : ""}${e.percent.toFixed(1)}%)` : ""}` : "",
        `: ${e.reasons.join("; ")} `,
        e.error ? h("div", { class: "rx-would", "data-audit-error": "1" }, e.error) : null,
        h("span", { class: "rx-hint", title: new Date(e.at).toLocaleString() }, Number.isNaN(at) ? "" : timeAgo(at)));
    });
    rulesPane.replaceChildren(
      h("div", { class: "rx-hint" }, liveOn ? "Live declines are allowed, but only after you confirm a listed batch." : "Dry run: trades that break a rule are flagged and logged, never declined."),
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
  CFG = { filter: !!s["trades.filter"], risk: !!s["trades.risk"], pills: !!s["trades.pills"], completedDate: !!s["trades.completedDate"], recentItems: !!s["trades.recentItems"], rolimons: !!s["trades.rolimons"], basis: parseBasis(s["trades.valueBasis"]), blockUser: !!s["trades.blockUser"] };
  const band = Number(s["trades.fairBand"]);
  // Values on Roblox's own trade page (content/tradesNative.ts): a lazy module, it needs the Rolimons list.
  if (s["trades.native"] && CFG.rolimons) void native().then((m) => m.start({ basis: CFG.basis, band, level: s["trades.level"], serials: s["trades.showSerials"] !== false, afterTax: s["trades.robuxAfterTax"] !== false, check: s["trades.check"] !== false, risk: CFG.risk })).catch(String);
  const rulesOn = !!s["trades.rules"], liveOn = rulesOn && !!s["trades.live"];
  const root = h("div", { id: "rx-trades" });
  const pill = h("button", { class: "rx-pill", onclick: () => {
    pill.remove();
    const panel = h("div", { class: "rx-panel" }, h("h3", null, "Trade insights", h("button", { class: "rx-x", title: "Close", onclick: () => { closeAnimated(panel, { remove: true, done: () => root.append(pill) }); } }, icon("close", 18))));
    root.append(panel);
    openPanel(panel, band, rulesOn, liveOn);
  } }, "Trade insights");
  root.append(pill);
  // under the page title; floats clear of the chat only without one (shared/dock.ts). When the title shares a small header row with
  // Roblox's own (i) and gear buttons, go under that whole row so the open panel never covers them (live 2026-12-19).
  void inPage(root, { at: "#content h1", side: "right" }).then((at) => {
    const row = root.parentElement;
    if (at !== "page" || !row || row.id === "content" || row === document.body || row.getBoundingClientRect().height > 120) return;
    if ([...row.children].some((c) => c !== root && c.tagName !== "H1")) row.after(root);
  });
});
