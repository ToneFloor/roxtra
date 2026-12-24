// The "Trade insights" panel: my trades with their result, what the rules say, and what is in each one. Lists come from the shared store,
// so the panel and Roblox's own page always agree. Risk, history, rules and decline load when they are first needed.
import { h, watchSettings } from "../../../core";
import { again as askAgain, back, passes } from "../../../core/again";
import { dateTime } from "../../../core/format";
import { sleep } from "../../../core/net";
import { button, enter, icon, mask, real, type Child, type Dialog } from "../../../ui";
import { badge, collapse, emptyState, failed, noMatch, reorder, skeleton, tabs } from "../../../ui/flow.shared";
import { openPopover, select } from "../../../ui/float.shared";
import { searchField } from "../../../ui/forms.shared";
import { iDown, iExternal, iFilter } from "../../../ui/icons";
import { openDialog } from "../../../ui/window.shared";
import { demandLabel, itemLink, SITE, trendLabel } from "../rolimons/table";
import type * as Auto from "./automation.shared";
import type * as Peek from "./peek";
import type { Decision, Direction } from "./automation.shared";
import { emptyFilter, isFiltering, rowMatches } from "./filter";
import type { RiskLevel, TradeRisk, UNKNOWN_RISK } from "./risk";
import {
  changed, countedBy, creditParts, detail, gapsOf, gapWords, isAbort, isKnown, isProjected, judging, known, listing, many, more, myId, number, onTrades, price, prices, robux, sidesOf, signed, sorry, tradeOf, values, verdict, VERDICT, visit, waitAfter, who,
  type Listing, type Only, type Side, type Trade, type TradeAsset, type TradeBundle, type TradeOffer, type View,
} from "./store.shared";

const CSS = `
.bar{display:flex;gap:8px;margin-bottom:12px}.bar>:first-child{flex:1;min-width:0}
.head{display:grid;gap:8px;margin-bottom:12px}.head:empty{display:none}.said{display:flex;flex-wrap:wrap;align-items:center;gap:0 8px;margin-bottom:8px}.said:has(>.note:empty){display:none}
.row{border-top:1px solid var(--rx-line)}.row:first-child{border-top:0}
.top{display:grid;grid-template-columns:minmax(0,1fr) auto 20px;gap:4px 8px;align-items:center;width:100%;padding:12px 0;border:0;background:none;color:var(--rx-text);text-align:start;cursor:pointer;border-radius:var(--rx-r1);outline-offset:-2px}
.top:hover .nm{text-decoration:underline}.nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.top>.k-ic{color:var(--rx-text-muted);transition:rotate var(--rx-dur-2) var(--rx-ease)}.top[aria-expanded=true]>.k-ic{rotate:180deg}
.win{color:var(--rx-pos)}.loss{color:var(--rx-neg)}.sum{font-weight:600}
.tags,.wide{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center}
.would{color:var(--rx-neg);font-weight:600}
.in{display:grid;gap:12px;padding:0 0 16px}.side{display:grid;gap:4px}.side>header{display:flex;justify-content:space-between;gap:8px}
.it{display:grid;grid-template-columns:minmax(0,1fr) auto 24px;gap:0 8px;align-items:center}.it>.small{grid-column:1/3}.it a{color:var(--rx-text-strong);text-decoration:none}.it a:hover{text-decoration:underline}
.it>a:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.it .ext{display:grid;place-items:center;height:24px;color:var(--rx-text-muted)}
.risk ul{margin:4px 0 0;padding-inline-start:18px}
.foot{display:grid;justify-items:center;gap:8px;padding:12px 0}.foot:empty{display:none}.credit{margin-top:16px}.credit a{color:var(--rx-link)}
.pop{display:grid;gap:12px;width:240px}`;

type Tab = "Inbound" | "Outbound" | "Completed" | "Rules";
type ListTab = Exclude<Tab, "Rules">;
const TONE = { win: "good", loss: "bad", fair: "neutral", unknown: "neutral" } as const;
const NOT_JUDGED: typeof UNKNOWN_RISK = "Not enough sales data"; // the risk code loads later
/** Its levels from the second up, for the filter. */
const RISKY = ["Slight", "Raised", "High", "Extreme"] satisfies RiskLevel[];
const day = (iso: string) => dateTime(iso) || "?";
const titled = (title: string, el: HTMLElement) => { el.title = title; return el; };

/** Roblox's own words for the lists. */
const named = (t: Tab) => (t === "Inbound" ? "Received" : t === "Outbound" ? "Sent" : t);

export function openInsights(ctx: View): Dialog {
  visit(ctx); // closed and opened again on one visit: the lists stay
  const life = new AbortController(), view: View = { get: ctx.get, signal: life.signal };
  /** `more`: read where they count; here they only show that one changed. */
  const read = () => ({ risk: ctx.get("trades.risk"), pills: ctx.get("trades.pills"), rules: ctx.get("trades.rules"), live: ctx.get("trades.rules") && ctx.get("trades.live"), rolimons: ctx.get("trades.rolimons"), dates: ctx.get("trades.completedDate"), filter: ctx.get("trades.filter"), preview: ctx.get("trades.preview"),
    more: [ctx.get("trades.recentItems"), ctx.get("trades.blockUser"), ctx.get("trades.fairBand"), ctx.get("trades.valueBasis"), ctx.get("trades.robuxAfterTax")] });
  let on = read(), reading: Promise<void> | null = null;
  let spec = emptyFilter(), draw: (only: Only) => void = () => {}, scoring = () => {}, tab: Tab = "Inbound", auto: typeof Auto | null = null, near: typeof Peek | null = null, done: typeof import("./completed") | null = null, note = "";
  const risks = new Map<number, TradeRisk | "busy">(), open = new Set<number>(), asked = new Set<number>(), broken = new Set<number>(), filling = new Set<ListTab>();
  /** What a trade comes to and what the rules say of it, until it changes. */
  const facts = new Map<number, { s: ReturnType<typeof verdict>; d: Decision | null }>(), fact = (t: Trade) => { let f = facts.get(t.id); if (!f) facts.set(t.id, f = { s: verdict(view, t.shown), d: decide(t) }); return f; };

  // ── reading ──
  /** Your rules: once, and again after a failure. */
  const rules = (): Promise<void> => reading ??= (async () => { await who(view); auto = await import("./automation.shared"); await auto.loadAutomation(view, myId(), changed); if (!auto.automation.now) throw new Error(auto.automation.error); })().catch((e: unknown) => { reading = null; throw e; });
  /** Every trade of this list, three at a time, while its tab is open; one that got lost once more. Rules judge only what was read on this page; to look at, the copy this tab kept is enough. */
  async function fill(type: ListTab): Promise<void> {
    if (filling.has(type)) return;
    filling.add(type);
    const next = () => tab !== type ? undefined : listing(type).rows.find((t) => !asked.has(t.id) && !(on.rules && type !== "Completed" ? t.detail : t.shown));
    const work = async () => { for (let t; !life.signal.aborted && (t = next());) {
      asked.add(t.id);
      try { await detail(view, t); if (!t.detail && t.why && passes(t.why)) { await sleep(view, 5000); await detail(view, t); } } catch (e) { asked.delete(t.id); await sleep(view, Math.max(waitAfter(e), 5000)); }
    } };
    await Promise.all([work(), work(), work()]).catch((e: unknown) => { if (!isAbort(e)) throw e; }).finally(() => filling.delete(type));
  }
  // those that stayed lost: again when the user is back. A clear no stays one
  back(() => { for (const id of asked) { const t = tradeOf(id); if (t?.why && passes(t.why)) { asked.delete(id); t.failed = false; } } changed(); return true; }, life.signal);
  async function score(list: Trade[]): Promise<void> {
    if (!on.risk) return;
    const todo = list.filter((t) => !risks.has(t.id));
    if (!todo.length) return;
    for (const t of todo) risks.set(t.id, "busy");
    changed(todo.map((t) => t.id));
    let bad: unknown;
    await Promise.all(todo.map(async (t) => {
      try { const { riskOf } = await import("./sales"); await detail(view, t); const r = t.detail && await riskOf(view, t.detail); if (r) risks.set(t.id, r); else risks.delete(t.id); } catch (e) { risks.delete(t.id); if (!isAbort(e)) bad = e; }
      changed([t.id]);
    }));
    note = bad ? `${sorry(bad, "some sales")} Some trades have no risk score yet.` : "";
    changed([]);
  }
  const riskFor = (t: Trade): TradeRisk | null => { const r = on.risk && risks.get(t.id); return r && r !== "busy" ? r : null; };
  const decide = (t: Trade): Decision | null => {
    const a = auto?.automation.now;
    if (!on.rules || !auto || !a || !t.detail || t.list === "Completed" || !auto.isOpenTrade(t.detail.status ?? t.status) || !auto.hasAnyRule(a.rules)) return null;
    return auto.evaluateTrade(t.detail, myId(), a.rules, { direction: t.list === "Outbound" ? "outbound" : "inbound", price: prices(view), waiting: !judging(view, t.detail), ...(on.rolimons && values.state === "ok" ? { projected: isProjected } : {}) });
  };
  let logging = false, logBroken = false;
  /** What a dry run would have done, once per trade. */
  function record(list: (Decision | null)[]): void {
    const a = auto?.automation.now;
    if (!auto || !a || logging || logBroken) return;
    logging = true;
    auto.logJudged(list.filter((d) => d !== null), a.rules).catch(() => { logBroken = true; changed([]); }).finally(() => { logging = false; });
  }

  // ── one trade ──
  const total = (s: Side, rap: number, value: number | null) => [value === null ? null : `Value ${known(value, gapsOf(s, "value"))}`, `RAP ${known(rap, gapsOf(s, "rap"))}`, s.unknownRobux ? "Robux not readable" : s.robux ? s.robuxNet === s.robux ? `with ${robux(s.robux)}` : `with ${robux(s.robuxNet)} after the 30% fee` : null].filter(Boolean).join(", ");
  function item(a: TradeAsset): HTMLElement {
    const it = on.rolimons ? values.items.get(a.assetId) : undefined, rap = a.recentAveragePrice ? `RAP ${robux(a.recentAveragePrice)}` : "No RAP", d = demandLabel(it?.demand ?? null), t = trendLabel(it?.trend ?? null);
    const more = [it?.value ? rap : it ? `No Value${it.defaultValue ? ` (Rolimons RAP ${robux(it.defaultValue)})` : ""}` : null, on.rolimons && values.state === "ok" && !it ? isKnown(a.assetId) ? "not on Rolimons" : "Rolimons value not loaded" : null, d && `Demand: ${d}`, t && `Trend: ${t}`, it?.rare && "Rare", it?.hyped && "Hyped"].filter(Boolean).join(" · ");
    return h("div", { class: "it", "data-asset": a.assetId }, h("a", { href: `/catalog/${a.assetId}`, target: "_blank", rel: "noopener" }, `${a.name || `Item ${a.assetId}`}${a.serialNumber ? ` #${number(a.serialNumber)}` : ""}`),
      h("b", { class: "num" }, it?.value ? robux(it.value) : rap), on.rolimons ? h("a", { class: "ext", href: itemLink(a.assetId), target: "_blank", rel: "noopener noreferrer", "aria-label": `${a.name || a.assetId} on Rolimons`, title: "Open on Rolimons" }, icon(iExternal, 16)) : null,
      more || it?.projected ? h("div", { class: "small muted" }, it?.projected ? [badge("Projected", { tone: "bad" }), " "] : null, more) : null);
  }
  const bundle = (b: TradeBundle) => h("div", { class: "it", "data-bundle": b.id }, h("a", { href: `/bundles/${b.id}/`, target: "_blank", rel: "noopener" }, `${b.name || `Bundle ${b.id}`}${b.serialNumber ? ` #${number(b.serialNumber)}` : ""}`),
    h("b", { class: "num" }, b.recentAveragePrice ? `RAP ${robux(b.recentAveragePrice)}` : "No RAP"), h("div", { class: "small muted" }, on.rolimons ? "Bundle · not on Rolimons" : "Bundle"));
  function inside(t: Trade, d: Decision | null): Child {
    const { s } = fact(t), sides = t.detail && sidesOf(t.detail, myId()), r = risks.get(t.id);
    if (!sides || !s) return t.failed || broken.has(t.id) ? failed("Couldn't load this trade.", t.why, () => { t.failed = false; asked.add(t.id); void readOne(t); changed([t.id]); }) : skeleton("text", { count: 4 });
    const side = (name: string, x: Side, rap: number, value: number | null, o: TradeOffer) => h("section", { class: "side", "data-side": name === "You give" ? "give" : "get" }, h("header", null, h("b", null, name), h("span", { class: "small muted" }, many(x.items, "item"))), h("div", { class: "small num" }, total(x, rap, value)), o.userAssets.map(item), o.bundles.map(bundle));
    const basis = s.giveValueTotal === null ? null : h("p", { class: "small muted", "data-basis": s.basis }, `Judged on ${countedBy(s.basis)}${s.basis === "value" ? "" : " (your setting). Value is only shown"}.`);
    return [
      side("You give", s.give, s.giveRapTotal, s.giveValueTotal, sides.mine), side("You get", s.get, s.getRapTotal, s.getValueTotal, sides.theirs),
      basis, s.verdict === "unknown" ? h("p", { class: "small muted" }, `This trade can't be judged: ${gapWords([s.give, s.get], s.basis)}.`) : null,
      on.risk ? h("div", { class: "risk small", "data-risk": typeof r === "object" ? r.level : r ?? "none" }, r === "busy" ? "Checking the sales of the items you receive…" : r ? [h("b", null, r.level === NOT_JUDGED ? r.level : `${r.level} (score ${r.score.toFixed(2)})`), " for the items you receive", h("ul", null, r.reasons.map((x) => h("li", null, x)))]
        : button({ label: "Score the risk", size: "s", kind: "quiet", onPress: () => score([t]) }).el) : null,
      d?.notes.length ? h("p", { class: "small muted" }, d.notes.join(" ")) : null,
      ctx.get("trades.blockUser") && t.list === "Inbound" ? h("div", null, blockButton(t, d)) : null,
    ];
  }
  /** For a trade somebody opened: everything in it, and its risk. */
  async function readOne(t: Trade): Promise<void> {
    broken.delete(t.id);
    try { await detail(view, t); if (t.detail) return await score([t]); } catch { /* said below */ }
    if (!life.signal.aborted) { broken.add(t.id); changed([t.id]); }
  }
  type Row = { el: HTMLElement; paint(): void };
  function row(t: Trade): Row {
    const top = h("button", { class: "top", type: "button" }), body = h("div", { class: "in" }), box = h("div", { hidden: !open.has(t.id) }, body), el = h("div", { class: "row", "data-trade": t.id }, top, box);
    let last = "", peeks = false;
    top.addEventListener("pointerenter", () => { if (on.preview && near && !peeks) { peeks = true; near.peek(view, top, () => (open.has(t.id) ? null : t)); } }); // an open row says it all itself
    top.addEventListener("click", (e) => {
      if (!real(e)) return;
      if (open.delete(t.id)) { top.setAttribute("aria-expanded", "false"); void collapse(box, false); return; }
      open.add(t.id); last = ""; paint(); void collapse(box, true);
      void readOne(t);
    });
    const paint = () => {
      const { s, d } = fact(t), r = riskFor(t), date = done?.dates.get(t.id), known = s && s.verdict !== "unknown";
      // JSON writes undefined as null: a date that was looked for and not found (null) must differ from one nobody looked for
      const now = JSON.stringify([t.user.displayName, s?.verdict, s?.diff, values.state, values.at, !!t.shown && judging(view, t.shown), r, risks.get(t.id) === "busy", d, date === undefined ? 0 : date, t.failed, broken.has(t.id), !!t.detail, open.has(t.id)]);
      if (now === last) return;
      last = now;
      const projected = values.state === "ok" && t.shown && sidesOf(t.shown, myId())?.theirs.userAssets.some((a) => isProjected(a.assetId));
      top.setAttribute("aria-expanded", String(open.has(t.id)));
      top.replaceChildren(h("b", { class: "nm" }, t.user.displayName || t.user.name),
        known ? h("span", { class: `sum num${on.pills ? s.diff > 0 ? " win" : s.diff < 0 ? " loss" : "" : ""}` }, signed(s.diff, s.diffPct)) : h("span"), icon(iDown, 20),
        h("span", { class: "tags" }, t.failed ? badge("Unavailable") : s ? badge(VERDICT[s.verdict], { tone: TONE[s.verdict] }) : badge("Loading…"),
          on.pills && r ? titled(r.reasons.join("\n"), badge(r.level, { tone: r.level === NOT_JUDGED ? "neutral" : r.rank >= 3 ? "bad" : r.rank === 2 ? "warn" : "good" })) : null, projected ? badge("Projected item", { tone: "bad" }) : null),
        t.list === "Completed" && on.dates ? h("span", { class: "wide small muted" }, `${date?.direction === "received" ? "Received" : date?.direction === "sent" ? "Sent" : "Created"} ${day(t.created)}${date ? ` · Completed ${day(date.completed)}` : date === null ? " · Completed: not found" : ""}`) : "",
        d?.decline ? h("span", { class: "wide small would" }, `Would ${d.direction === "outbound" ? "cancel" : "decline"}: ${d.reasons.join("; ")}`) : "");
      if (open.has(t.id)) body.replaceChildren(h("div", { style: "display:contents" }, ...[inside(t, d)].flat().filter((x): x is Node => x instanceof Node)));
    };
    paint();
    return { el, paint };
  }
  const gone = (id: number) => { risks.delete(id); open.delete(id); };
  /** Busy from the press to the answer: the question comes only after Roblox said who this is. */
  const blockButton = (t: Trade, d: Decision | null) => {
    const b = button({ label: `Block ${t.user.displayName || t.user.name}`, size: "s", onPress: async () => { b.set({ busy: true }); try { await (await import("./decline")).blockTrader(view, t, d, on.rules ? auto : null, gone); } finally { b.set({ busy: false }); } } });
    return b.el;
  };
  /** The numbers and dates over the completed trades. */
  const loadDone = (extra: HTMLElement) => void import("./completed").then(async (m) => { await m.load(view); done = m; changed(); }).catch((e: unknown) => { if (!life.signal.aborted) extra.replaceChildren(failed("Couldn't load the overview.", e, () => { extra.replaceChildren(); loadDone(extra); })); });

  // ── one list ──
  function list(type: ListTab): Child {
    const rows = new Map<number, Row>(), box = h("div", { "data-list": type }), head = h("div", { class: "head" }), hint = h("div", { class: "note small muted", role: "status" }), clear = button({ label: "Clear filters", size: "s", kind: "quiet", onPress: reset }), foot = h("div", { class: "foot" }), extra = h("div");
    let order = "", headWas = "", footWas = "", hintWas = "";
    const l = listing(type);
    clear.el.hidden = true;
    const again = () => more(view, type, l.started && !l.cursor), older = button({ label: "Load more", size: "s", onPress: again }); // no next page: what failed was reading the list again
    draw = (only) => {
      if (only) only.forEach((id) => facts.delete(id)); else facts.clear();
      if (!l.started && !l.busy && !l.error) void more(view, type); // also when whoever began to read it left before the end
      if (!l.busy) void fill(type);
      const all = l.rows, of = (t: Trade) => ({ tradeId: t.id, userName: t.user.name, displayName: t.user.displayName ?? "", detail: t.shown, verdict: fact(t).s?.verdict ?? null, riskRank: riskFor(t)?.rank ?? null });
      void price(view, all.flatMap((t) => (t.shown ? t.shown.offers.flatMap((o) => o.userAssets.map((a) => a.assetId)) : [])));
      const show = all.filter((t) => rowMatches(of(t), spec)), now = show.map((t) => t.id).join();
      for (const [id, r] of rows) if (!only || only.has(id)) r.paint();
      if (now !== order) {
        order = now;
        // a row that leaves is still fading out, and can't be pressed any more: when it comes back it is a new one
        for (const id of [...rows.keys()]) if (!show.some((t) => t.id === id)) rows.delete(id);
        const want = show.map((t) => { let r = rows.get(t.id); if (!r) rows.set(t.id, r = row(t)); return r.el; });
        void reorder(box, () => { // a row that stays is not taken out for a moment: it would lose the focus, and the press under way
          for (const el of [...box.children]) if (!want.includes(el as HTMLElement)) el.remove();
          want.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] ?? null); });
        });
      }
      const decisions = all.map((t) => fact(t).d), unread = all.filter((t) => !t.shown && !t.failed).length, waiting = spec.verdict === "all" ? unread : all.filter((t) => !t.failed && !fact(t).s).length;
      const busy = all.filter((t) => risks.get(t.id) === "busy").length, unscored = spec.minRisk ? all.filter((t) => !risks.has(t.id)).length : 0;
      const words = [isFiltering(spec) ? `Showing ${number(show.length)} of ${many(all.length, "loaded trade")}.` : "", isFiltering(spec) && waiting ? `${number(waiting)} still loading.` : "", busy > (spec.minRisk ? 0 : 1) ? `Scoring ${many(busy, "trade")}…` : "", unscored ? `${number(unscored)} without a risk score: score them under Filter.` : "", isFiltering(spec) && l.cursor ? "Only loaded trades are searched." : "", note, logBroken ? "The rules log couldn't be saved." : ""].filter(Boolean).join(" ");
      if (words !== hintWas) hint.textContent = hintWas = words;
      if (type === "Completed") done?.paint(extra, all, view, (q) => { search.set({ value: q }); sift({ query: q }); });
      else {
        const [key, make] = rulesHead(type, l, decisions);
        if (key !== headWas) { headWas = key; head.replaceChildren(...make()); }
        if (!unread) record(decisions);
      }
      // "none": without the filters there would be something. "miss": the words alone find nothing
      const none = !all.length || show.length || waiting ? "" : filtering() && all.some((t) => rowMatches(of(t), { ...spec, ...NO_FILTER })) ? "none" : "miss";
      const state = l.busy && !l.quiet ? (all.length ? `${none}more` : "busy") : l.error || (!l.started ? "busy" : !all.length && !l.cursor ? "empty" : none) + (l.cursor ? "more" : l.looped ? "looped" : "");
      older.set({ busy: l.busy });
      const can = filtering() > 0 && !state.startsWith("none"); // there the empty state has the button
      if (clear.el.hidden === can) { clear.el.hidden = !can; if (can) void enter(clear.el, { from: "fade" }); }
      if (state === footWas) return;
      footWas = state;
      foot.replaceChildren(...[
        state === "busy" ? h("div", { style: "width:100%" }, skeleton("box", { count: 4, height: 56 })) : null,
        l.error && !l.busy ? failed(l.error, l.why, again) : null,
        state.startsWith("empty") ? emptyState({ title: `No ${named(type).toLowerCase()} trades right now`, text: type === "Completed" ? "Trades you finish show up here." : "Your history is under Completed.",
          action: h("div", { style: "display:flex;gap:8px;margin-top:12px" }, (["Inbound", "Outbound", "Completed"] as const).filter((n) => n !== type).map((n) => button({ label: `See ${named(n).toLowerCase()}`, size: "s", onPress: () => bar.set({ value: n }) }).el)) }) : null,
        state.startsWith("none") ? noMatch(reset) : state.startsWith("miss") ? noMatch() : null,
        state.endsWith("more") ? older.el : null, state.endsWith("looped") ? h("p", { class: "small muted" }, "Roblox repeated a page, so only the trades above are shown.") : null,
      ].flat().filter((x): x is HTMLElement => !!x));
    };
    if (!l.started) l.error = ""; // opened anew: asked for again
    if (type === "Completed") { loadDone(extra); head.append(extra); }
    draw(null);
    return [h("div", { class: "said" }, hint, clear.el), head, box, foot];
  }
  /** What the rules say about this list, and the one button that may act on it. */
  function rulesHead(type: "Inbound" | "Outbound", { rows: all, cursor }: Listing, decisions: (Decision | null)[]): [string, () => HTMLElement[]] {
    if (!on.rules || !auto) return ["", () => []];
    const out = type === "Outbound", a = auto.automation.now, line = (t: string) => h("p", { class: "small muted" }, t);
    if (!a) return [`x${auto.automation.error}`, () => [line(auto!.automation.error || "Reading your rules…")]];
    if (!auto.hasAnyRule(a.rules)) return ["none", () => []];
    if (out ? !a.rules.autoCancelOutbound : !a.rules.autoDeclineInbound) return ["off", () => [line(`Rules for ${out ? "sent" : "received"} trades are switched off (Rules tab).`)]];
    const flagged = all.flatMap((t, i) => { const d = decisions[i]; return d?.decline && t.detail ? [{ decision: d, seen: t.detail }] : []; }), left = decisions.filter((d) => d?.skippedProjected && !d.decline).length, paused = on.rolimons && values.state === "failed";
    const verb = out ? "Cancel" : "Decline", some = cursor ? `${number(flagged.length)} of the ${number(all.length)} loaded trades` : many(flagged.length, "trade");
    return [JSON.stringify([on.live, flagged.map((f) => f.decision), left, paused, some]), () => [
      line([on.live ? "Rules are live: nothing happens without your confirmation." : "Rules: dry run. Nothing is declined or canceled.", flagged.length ? `${some} would be ${out ? "canceled" : "declined"}.` : "",
        left ? `${many(left, "trade")} left alone because you would receive a projected item.` : "", paused ? "Rules about value wait: Rolimons values are not available right now." : ""].filter(Boolean).join(" ")),
      ...(on.live && flagged.length ? [h("div", null, button({ label: `${verb} ${many(flagged.length, "flagged trade")}`, kind: "danger", size: "s",
        onPress: () => import("./decline").then((m) => m.declineFlagged(view, flagged, (out ? "outbound" : "inbound") satisfies Direction, auto!, gone)) }).el)] : []),
    ]];
  }

  // ── search and filters ──
  const NO_FILTER = { verdict: "all", minRisk: 0 } as const, filtering = () => Number(spec.verdict !== "all") + Number(spec.minRisk > 0);
  /** Every change of the filters. */
  const sift = (p: Partial<typeof spec>) => { spec = { ...spec, ...p }; const n = filtering(); filters.set({ label: n ? `Filter (${n})` : "Filter", pressed: n ? true : null }); draw(new Set()); };
  /** "Clear filters", wherever it stands: the words in the search field stay. */
  const reset = () => sift(NO_FILTER);
  const search = searchField({ label: "Search your trades", placeholder: "Player, item or ID", onSearch: (query) => sift({ query }) });
  const scoreAll = (type: ListTab) => {
    const now = () => {
      const rows = listing(type).rows, n = rows.filter((t) => !risks.has(t.id)).length, busy = rows.filter((t) => risks.get(t.id) === "busy").length;
      return { label: busy ? `Scoring ${many(busy, "trade")}…` : n ? `Score the risk of ${many(n, "trade")}` : "Every loaded trade has a risk score", busy: busy > 0, disabled: !busy && !n };
    };
    const b = button({ ...now(), size: "s", onPress: () => score(listing(type).rows) });
    queueMicrotask(() => { if (b.el.isConnected) scoring = () => b.set(now()); }); // the second half of a double press makes one that is never shown
    return b.el;
  };
  const filters = button({ icon: iFilter, label: "Filter", onPress: () => {
    const result = select<typeof spec.verdict>({ label: "Result", value: spec.verdict, choices: [{ value: "all", label: "Any result" }, ...(["win", "fair", "loss", "unknown"] as const).map((v) => ({ value: v, label: VERDICT[v] }))], onChange: (verdict) => sift({ verdict }) });
    const risk = on.risk ? select({ label: "Risk of what you receive", value: String(spec.minRisk), choices: ["Any risk", ...RISKY.map((l, i) => (i < 3 ? `${l} or more` : l))].map((label, i) => ({ value: String(i), label })), onChange: (v) => sift({ minRisk: Number(v) }) }) : null;
    const clear = button({ label: "Clear filters", kind: "quiet", size: "s", onPress: () => { result.set({ value: "all" }); risk?.set({ value: "0" }); reset(); } });
    clear.el.style.justifySelf = "start";
    openPopover(filters.el, { label: "Filters", body: h("div", { class: "pop" }, result.el, risk?.el, on.risk && tab !== "Rules" ? scoreAll(tab) : null, clear.el) });
  } });
  const toolbar = h("div", { class: "bar" }, search.el, filters.el), whole = h("div"), credit = h("p", { class: "credit small muted" });
  const table = () => `${values.state} ${values.at}`;
  let basis = table();
  const painter = (only: Only) => {
    if (basis !== table()) { // a risk counts what Rolimons calls projected: told anew, the sales behind it are known. The old one stands until then, or a filter by risk would empty the list
      basis = table();
      const told = [...risks].flatMap(([id, r]) => { const d = r !== "busy" && tradeOf(id)?.detail; return d ? [[id, d] as const] : []; });
      if (told.length) void import("./sales").then(({ riskOf }) => Promise.all(told.map(async ([id, d]) => { const r = await riskOf(view, d); if (r && risks.has(id)) risks.set(id, r); }))).then(() => changed(told.map(([id]) => id)));
    }
    draw(only); scoring();
    const said = !on.rolimons || values.state === "waiting" ? [] : values.state !== "ok" ? ["Rolimons values are not available right now: this shows RAP only."] : [...creditParts(Date.now(), values.at, values.stale), "."];
    if (credit.textContent !== said.join("")) credit.replaceChildren(...said.map((s, i) => (i === 1 ? h("a", { href: SITE, target: "_blank", rel: "noopener noreferrer" }, s) : s)));
  };
  const rulesBox = h("div");
  let typing = false;
  /** One form for as long as the panel is open: what is typed there stays, whatever else is looked at. */
  const rulesTab = (): Child => {
    draw = () => {};
    const load = () => {
      rulesBox.replaceChildren(skeleton("text", { count: 6 }));
      void Promise.all([import("./rulesView"), rules()]).then(([m]) => { if (life.signal.aborted || typing) return; typing = true; rulesBox.replaceChildren(m.rulesView(view, () => on.live)); void enter(rulesBox, { from: "fade" }); })
        .catch((e: unknown) => { if (!life.signal.aborted && !typing) rulesBox.replaceChildren(failed(auto?.automation.error || "Couldn't load the rules.", e, load)); });
    };
    if (!typing) load();
    return rulesBox;
  };
  let bar!: ReturnType<typeof tabs<Tab>>;
  /** The tabs, and the open one as the settings are now. */
  const build = () => {
    const names: Tab[] = on.rules ? ["Inbound", "Outbound", "Completed", "Rules"] : ["Inbound", "Outbound", "Completed"];
    bar = tabs<Tab>({ label: "Your trades", value: names.includes(tab) ? tab : "Inbound", tabs: names.map((value) => ({ value, label: named(value) })), panel: (t) => { note = ""; tab = t; toolbar.hidden = t === "Rules" || !on.filter; return t === "Rules" ? rulesTab() : list(t); } });
    bar.el.insertBefore(toolbar, bar.el.lastChild);
    whole.replaceChildren(bar.el);
  };
  const load = () => void askAgain(life, "trades.insights", () => Promise.all([on.rules && rules(), on.preview && import("./peek").then((m) => { near = m; })]));

  build(); load();
  onTrades(view, painter); changed();
  life.signal.addEventListener("abort", watchSettings(() => {
    const was = on;
    on = read();
    if (ctx.signal.aborted || JSON.stringify(on) === JSON.stringify(was)) return;
    void price(view, []); // before anything is drawn: it says whether values count now
    if (on.filter !== was.filter) { search.set({ value: "" }); sift(emptyFilter()); } else if (!on.risk) sift({ minRisk: 0 });
    if (tab !== "Rules" || !on.rules) build();
    load(); painter(null); changed([]); // now: what stands there still names what was switched off. And the rules tab hears of it
  }));
  return openDialog({ title: "Trade insights", at: "side", body: [mask(whole, "trades"), credit], css: CSS, signal: ctx.signal, onClose: () => life.abort() });
}
