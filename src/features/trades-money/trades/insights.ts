// The "Trade insights" panel: my trades with their result, what the rules say, and what is in each one. Lists come from the shared store,
// so the panel and Roblox's own page always agree. Risk, history, rules and decline load when they are first needed.
import { h } from "../../../core";
import { passes } from "../../../core/again";
import { ago, dateTime } from "../../../core/format";
import { sleep } from "../../../core/net";
import { button, enter, icon, mask, real, type Child, type Dialog } from "../../../ui";
import { badge, collapse, emptyState, failed, reorder, skeleton, tabs } from "../../../ui/flow.shared";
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
  changed, countedBy, detail, gapsOf, gapWords, isAbort, isKnown, isProjected, judging, known, listing, many, more, myId, number, onTrades, price, prices, robux, sidesOf, signed, sorry, values, verdict, VERDICT, visit, waitAfter, who,
  type Side, type Trade, type TradeAsset, type TradeBundle, type TradeOffer, type View,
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
  const on = { risk: ctx.get("trades.risk"), pills: ctx.get("trades.pills"), rules: ctx.get("trades.rules"), live: ctx.get("trades.rules") && ctx.get("trades.live"), rolimons: ctx.get("trades.rolimons"), dates: ctx.get("trades.completedDate") };
  let spec = emptyFilter(), draw = () => {}, tab: Tab = "Inbound", auto: typeof Auto | null = null, near: typeof Peek | null = null, done: typeof import("./completed") | null = null, note = "";
  const risks = new Map<number, TradeRisk | "busy">(), open = new Set<number>(), asked = new Set<number>(), broken = new Set<number>(), filling = new Set<ListTab>();

  // ── reading ──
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
  async function score(list: Trade[]): Promise<void> {
    if (!on.risk) return;
    const todo = list.filter((t) => !risks.has(t.id));
    if (!todo.length) return;
    for (const t of todo) risks.set(t.id, "busy");
    changed();
    let bad: unknown;
    await Promise.all(todo.map(async (t) => {
      try { const { riskOf } = await import("./sales"); await detail(view, t); const r = t.detail && await riskOf(view, t.detail); if (r) risks.set(t.id, r); else risks.delete(t.id); } catch (e) { risks.delete(t.id); if (!isAbort(e)) bad = e; }
    }));
    note = bad ? `${sorry(bad, "some sales")} Some trades have no risk score yet.` : "";
    changed();
  }
  const riskFor = (t: Trade): TradeRisk | null => { const r = risks.get(t.id); return r && r !== "busy" ? r : null; };
  const decide = (t: Trade): Decision | null => {
    const a = auto?.automation.now;
    if (!auto || !a || !t.detail || t.list === "Completed" || !auto.isOpenTrade(t.detail.status ?? t.status) || !auto.hasAnyRule(a.rules)) return null;
    return auto.evaluateTrade(t.detail, myId(), a.rules, { direction: t.list === "Outbound" ? "outbound" : "inbound", price: prices(view), waiting: !judging(view, t.detail), ...(on.rolimons && values.state === "ok" ? { projected: isProjected } : {}) });
  };
  let logging = false, logBroken = false;
  /** What a dry run would have done, once per trade. */
  function record(list: (Decision | null)[]): void {
    const a = auto?.automation.now;
    if (!auto || !a || logging || logBroken) return;
    logging = true;
    auto.logJudged(list.filter((d) => d !== null), a.rules).catch(() => { logBroken = true; note = "The rules log couldn't be saved."; changed(); }).finally(() => { logging = false; });
  }

  // ── one trade ──
  const total = (s: Side, rap: number, value: number | null) => [value === null ? null : `Value ${known(value, gapsOf(s, "value"))}`, `RAP ${known(rap, gapsOf(s, "rap"))}`, s.unknownRobux ? "Robux not readable" : s.robux ? s.robuxNet === s.robux ? `with ${robux(s.robux)}` : `with ${robux(s.robuxNet)} after the 30% fee` : null].filter(Boolean).join(", ");
  function item(a: TradeAsset): HTMLElement {
    const it = values.items.get(a.assetId), rap = a.recentAveragePrice ? `RAP ${robux(a.recentAveragePrice)}` : "No RAP", d = demandLabel(it?.demand ?? null), t = trendLabel(it?.trend ?? null);
    const more = [it?.value ? rap : it ? `No Value${it.defaultValue ? ` (Rolimons RAP ${robux(it.defaultValue)})` : ""}` : null, on.rolimons && values.state === "ok" && !it ? isKnown(a.assetId) ? "not on Rolimons" : "Rolimons value not loaded" : null, d && `Demand: ${d}`, t && `Trend: ${t}`, it?.rare && "Rare", it?.hyped && "Hyped"].filter(Boolean).join(" · ");
    return h("div", { class: "it", "data-asset": a.assetId }, h("a", { href: `/catalog/${a.assetId}`, target: "_blank", rel: "noopener" }, `${a.name || `Item ${a.assetId}`}${a.serialNumber ? ` #${number(a.serialNumber)}` : ""}`),
      h("b", { class: "num" }, it?.value ? robux(it.value) : rap), on.rolimons ? h("a", { class: "ext", href: itemLink(a.assetId), target: "_blank", rel: "noopener noreferrer", "aria-label": `${a.name || a.assetId} on Rolimons`, title: "Open on Rolimons" }, icon(iExternal, 16)) : null,
      more || it?.projected ? h("div", { class: "small muted" }, it?.projected ? [badge("Projected", { tone: "bad" }), " "] : null, more) : null);
  }
  const bundle = (b: TradeBundle) => h("div", { class: "it", "data-bundle": b.id }, h("a", { href: `/bundles/${b.id}/`, target: "_blank", rel: "noopener" }, `${b.name || `Bundle ${b.id}`}${b.serialNumber ? ` #${number(b.serialNumber)}` : ""}`),
    h("b", { class: "num" }, b.recentAveragePrice ? `RAP ${robux(b.recentAveragePrice)}` : "No RAP"), h("div", { class: "small muted" }, on.rolimons ? "Bundle · not on Rolimons" : "Bundle"));
  function inside(t: Trade, d: Decision | null): Child {
    const s = verdict(view, t.shown), sides = t.detail && sidesOf(t.detail, myId()), r = risks.get(t.id);
    if (!sides || !s) return t.failed || broken.has(t.id) ? failed("Couldn't load this trade.", t.why, () => { t.failed = false; asked.add(t.id); void readOne(t); changed(); }) : skeleton("text", { count: 4 });
    const side = (name: string, x: Side, rap: number, value: number | null, o: TradeOffer) => h("section", { class: "side", "data-side": name === "You give" ? "give" : "get" }, h("header", null, h("b", null, name), h("span", { class: "small muted" }, many(x.items, "item"))), h("div", { class: "small num" }, total(x, rap, value)), o.userAssets.map(item), o.bundles.map(bundle));
    const basis = s.giveValueTotal === null ? null : h("p", { class: "small muted", "data-basis": s.basis }, `Judged on ${countedBy(s.basis)}${s.basis === "value" ? "" : " (your setting). Value is only shown"}.`);
    return [
      side("You give", s.give, s.giveRapTotal, s.giveValueTotal, sides.mine), side("You get", s.get, s.getRapTotal, s.getValueTotal, sides.theirs),
      basis, s.verdict === "unknown" ? h("p", { class: "small muted" }, `This trade can't be judged: ${gapWords([s.give, s.get], s.basis)}.`) : null,
      on.risk ? h("div", { class: "risk small", "data-risk": typeof r === "object" ? r.level : r ?? "none" }, r === "busy" ? "Checking the sales of the items you receive…" : r ? [h("b", null, r.level === NOT_JUDGED ? r.level : `${r.level} (score ${r.score.toFixed(2)})`), " for the items you receive", h("ul", null, r.reasons.map((x) => h("li", null, x)))]
        : button({ label: "Score the risk", size: "s", kind: "quiet", onPress: () => void score([t]) }).el) : null,
      d?.notes.length ? h("p", { class: "small muted" }, d.notes.join(" ")) : null,
      ctx.get("trades.blockUser") && t.list === "Inbound" ? h("div", null, button({ label: `Block ${t.user.displayName || t.user.name}`, size: "s", onPress: () => void block(t, d) }).el) : null,
    ];
  }
  /** For a trade somebody opened: everything in it, and its risk. */
  async function readOne(t: Trade): Promise<void> {
    broken.delete(t.id);
    try { await detail(view, t); if (t.detail) return await score([t]); } catch { /* said below */ }
    if (!life.signal.aborted) { broken.add(t.id); changed(); }
  }
  type Row = { el: HTMLElement; paint(): void };
  function row(t: Trade): Row {
    const top = h("button", { class: "top", type: "button" }), body = h("div", { class: "in" }), box = h("div", { hidden: !open.has(t.id) }, body), el = h("div", { class: "row", "data-trade": t.id }, top, box);
    let last = "", peeks = false;
    top.addEventListener("pointerenter", () => { if (near && !peeks) { peeks = true; near.peek(view, top, () => (open.has(t.id) ? null : t)); } }); // an open row says it all itself
    top.addEventListener("click", (e) => {
      if (!real(e)) return;
      if (open.delete(t.id)) { top.setAttribute("aria-expanded", "false"); void collapse(box, false); return; }
      open.add(t.id); last = ""; paint(); void collapse(box, true);
      void readOne(t);
    });
    const paint = () => {
      const s = verdict(view, t.shown), d = decide(t), r = riskFor(t), date = done?.dates.get(t.id), known = s && s.verdict !== "unknown";
      // JSON writes undefined as null: a date that was looked for and not found (null) must differ from one nobody looked for
      const now = JSON.stringify([t.user.displayName, s?.verdict, s?.diff, values.state, !!t.shown && judging(view, t.shown), r, risks.get(t.id) === "busy", d, date === undefined ? 0 : date, t.failed, broken.has(t.id), !!t.detail, open.has(t.id)]);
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
  async function block(t: Trade, d: Decision | null): Promise<void> { try { await (await import("./decline")).blockTrader(view, t, d, auto, gone); } catch { note = "Couldn't open this. Try again."; changed(); } }
  /** The numbers and dates over the completed trades. */
  const loadDone = (extra: HTMLElement) => void import("./completed").then(async (m) => { await m.load(view); done = m; changed(); }).catch((e: unknown) => { if (!life.signal.aborted) extra.replaceChildren(failed("Couldn't load the overview.", e, () => { extra.replaceChildren(); loadDone(extra); })); });

  // ── one list ──
  function list(type: ListTab): Child {
    const rows = new Map<number, Row>(), box = h("div", { "data-list": type }), head = h("div", { class: "head" }), hint = h("div", { class: "note small muted", role: "status" }), clear = button({ label: "Clear filters", size: "s", kind: "quiet", onPress: () => { spec = emptyFilter(); search?.set({ value: "" }); filters.set({ label: "Filter", pressed: null }); draw(); } }), foot = h("div", { class: "foot" }), extra = h("div");
    let order = "", headWas = "", footWas = "", hintWas = "";
    const l = listing(type);
    clear.el.hidden = true;
    draw = () => {
      if (!listing(type).busy) void fill(type);
      const all = l.rows, of = (t: Trade) => ({ tradeId: t.id, userName: t.user.name, displayName: t.user.displayName ?? "", detail: t.shown, verdict: verdict(view, t.shown)?.verdict ?? null, riskRank: riskFor(t)?.rank ?? null });
      void price(view, all.flatMap((t) => (t.shown ? t.shown.offers.flatMap((o) => o.userAssets.map((a) => a.assetId)) : [])));
      const show = all.filter((t) => rowMatches(of(t), spec)), now = show.map((t) => t.id).join();
      for (const r of rows.values()) r.paint();
      if (now !== order) {
        order = now;
        // a row that leaves is still fading out, and can't be pressed any more: when it comes back it is a new one
        for (const id of [...rows.keys()]) if (!show.some((t) => t.id === id)) rows.delete(id);
        void reorder(box, () => box.replaceChildren(...show.map((t) => { let r = rows.get(t.id); if (!r) rows.set(t.id, r = row(t)); return r.el; })));
      }
      const decisions = all.map(decide), waiting = all.filter((t) => !t.shown && !t.failed).length, unscored = spec.minRisk ? all.filter((t) => !riskFor(t)).length : 0;
      const words = [isFiltering(spec) ? `Showing ${number(show.length)} of ${many(all.length, "loaded trade")}.` : "", isFiltering(spec) && waiting ? `${number(waiting)} still loading.` : "", unscored ? `${number(unscored)} without a risk score: score them under Filter.` : "", isFiltering(spec) && l.cursor ? "Only loaded trades are searched." : "", note].filter(Boolean).join(" ");
      if (words !== hintWas) hint.textContent = hintWas = words;
      if (clear.el.hidden === isFiltering(spec)) { clear.el.hidden = !isFiltering(spec); if (!clear.el.hidden) void enter(clear.el, { from: "fade" }); }
      if (type === "Completed") done?.paint(extra, all, view, (q) => { search?.set({ value: q }); spec = { ...spec, query: q }; draw(); });
      else {
        const [key, make] = rulesHead(type, all, decisions);
        if (key !== headWas) { headWas = key; head.replaceChildren(...make()); }
        if (!waiting) record(decisions);
      }
      const state = l.busy ? "busy" : l.error || (!l.started ? "busy" : !all.length ? "empty" : !show.length && !waiting ? "none" : "") + (l.cursor ? "more" : l.looped ? "looped" : "");
      if (state === footWas) return;
      footWas = state;
      const again = (label: string) => button({ label, size: "s", busy: false, onPress: () => void more(view, type, l.started && !l.cursor) }).el; // no next page: what failed was reading the list again
      foot.replaceChildren(...[
        state === "busy" && !all.length ? h("div", { style: "width:100%" }, skeleton("box", { count: 4, height: 56 })) : null,
        state === "busy" && all.length ? h("span", { class: "muted" }, "Loading more…") : null,
        l.error && !l.busy ? failed(l.error, l.why, () => void more(view, type, l.started && !l.cursor)) : null,
        state.startsWith("empty") ? emptyState({ title: `No ${named(type).toLowerCase()} trades right now`, text: type === "Completed" ? "Trades you finish show up here." : "Your history is under Completed.",
          action: h("div", { style: "display:flex;gap:8px;margin-top:12px" }, (["Inbound", "Outbound", "Completed"] as const).filter((n) => n !== type).map((n) => button({ label: `See ${named(n).toLowerCase()}`, size: "s", onPress: () => bar.set({ value: n }) }).el)) }) : null,
        state.startsWith("none") ? h("p", { class: "muted" }, "No trades match.") : null,
        state.endsWith("more") ? again("Load more") : null, state.endsWith("looped") ? h("p", { class: "small muted" }, "Roblox repeated a page, so only the trades above are shown.") : null,
      ].flat().filter((x): x is HTMLElement => !!x));
    };
    if (!l.started && !l.busy) void more(view, type);
    if (type === "Completed") { if (!done) loadDone(extra); head.append(extra); }
    draw();
    return [h("div", { class: "said" }, hint, clear.el), head, box, foot];
  }
  /** What the rules say about this list, and the one button that may act on it. */
  function rulesHead(type: "Inbound" | "Outbound", all: Trade[], decisions: (Decision | null)[]): [string, () => HTMLElement[]] {
    if (!on.rules || !auto) return ["", () => []];
    const out = type === "Outbound", a = auto.automation.now, line = (t: string) => h("p", { class: "small muted" }, t);
    if (!a) return [`x${auto.automation.error}`, () => [line(auto!.automation.error || "Reading your rules…")]];
    if (!auto.hasAnyRule(a.rules)) return ["none", () => []];
    if (out ? !a.rules.autoCancelOutbound : !a.rules.autoDeclineInbound) return ["off", () => [line(`Rules for ${out ? "sent" : "received"} trades are switched off (Rules tab).`)]];
    const flagged = all.flatMap((t, i) => { const d = decisions[i]; return d?.decline && t.detail ? [{ decision: d, seen: t.detail }] : []; }), left = decisions.filter((d) => d?.skippedProjected && !d.decline).length, paused = on.rolimons && values.state === "failed";
    const verb = out ? "Cancel" : "Decline";
    return [JSON.stringify([on.live, flagged.map((f) => f.decision), left, paused]), () => [
      line([on.live ? "Rules are live: nothing happens without your confirmation." : "Rules: dry run. Nothing is declined or canceled.", flagged.length ? `${many(flagged.length, "trade")} would be ${out ? "canceled" : "declined"}.` : "",
        left ? `${many(left, "trade")} left alone because you would receive a projected item.` : "", paused ? "Rules about value wait: Rolimons values are not available right now." : ""].filter(Boolean).join(" ")),
      ...(on.live && flagged.length && !paused ? [h("div", null, button({ label: `${verb} ${many(flagged.length, "flagged trade")}`, kind: "danger", size: "s",
        onPress: () => void import("./decline").then((m) => m.declineFlagged(view, flagged, (out ? "outbound" : "inbound") satisfies Direction, auto!, gone)).catch(() => { note = "Couldn't open this. Try again."; changed(); }) }).el)] : []),
    ]];
  }

  // ── search and filters ──
  const search = ctx.get("trades.filter") ? searchField({ label: "Search your trades", placeholder: "Player, item or ID", onSearch: (q) => { spec = { ...spec, query: q }; draw(); } }) : null;
  const scoreAll = (rows: Trade[]) => {
    const now = () => { const n = rows.filter((t) => !risks.has(t.id)).length; return { label: n ? `Score the risk of ${many(n, "trade")}` : "Every loaded trade has a risk score", disabled: !n }; };
    const b = button({ ...now(), size: "s", onPress: async () => { b.set({ busy: true }); await score(rows); b.set({ busy: false, ...now() }); } });
    return b.el;
  };
  const filters = button({ icon: iFilter, label: "Filter", onPress: () => {
    const set = (p: Partial<typeof spec>) => { spec = { ...spec, ...p }; const n = Number(spec.verdict !== "all") + Number(spec.minRisk > 0); filters.set({ label: n ? `Filter (${n})` : "Filter", pressed: n ? true : null }); draw(); };
    openPopover(filters.el, { label: "Filters", body: h("div", { class: "pop" },
      select({ label: "Result", value: spec.verdict, choices: [{ value: "all", label: "Any result" }, ...(["win", "fair", "loss", "unknown"] as const).map((v) => ({ value: v, label: VERDICT[v] }))], onChange: (verdict) => set({ verdict }) }).el,
      on.risk ? select({ label: "Risk of what you receive", value: String(spec.minRisk), choices: ["Any risk", ...RISKY.map((l, i) => (i < 3 ? `${l} or more` : l))].map((label, i) => ({ value: String(i), label })), onChange: (v) => set({ minRisk: Number(v) }) }).el : null, on.risk && tab !== "Rules" ? scoreAll(listing(tab).rows) : null) });
  } });
  const toolbar = search ? h("div", { class: "bar" }, search.el, filters.el) : null, credit = h("p", { class: "credit small muted" });
  const painter = () => {
    draw();
    credit.replaceChildren(...!on.rolimons || values.state === "waiting" ? [] : values.state !== "ok" ? ["Rolimons values are not available right now: this shows RAP only."]
      : ["Values from ", h("a", { href: SITE, target: "_blank", rel: "noopener noreferrer" }, "Rolimons"), `, updated ${ago(values.at)}${values.stale ? ". It couldn't be reached, so these are older" : ""}.`]);
  };
  const rulesTab = (): Child => {
    const box = h("div", null, skeleton("text", { count: 6 }));
    draw = () => {};
    const load = () => void import("./rulesView").then((m) => { if (!life.signal.aborted) { box.replaceChildren(m.rulesView(view, on.live)); void enter(box, { from: "fade" }); } }).catch((e: unknown) => { if (!life.signal.aborted) box.replaceChildren(failed("Couldn't load the rules.", e, () => { box.replaceChildren(skeleton("text", { count: 6 })); load(); })); });
    load();
    return box;
  };
  const names: Tab[] = on.rules ? ["Inbound", "Outbound", "Completed", "Rules"] : ["Inbound", "Outbound", "Completed"];
  const bar = tabs<Tab>({ label: "Your trades", value: "Inbound", tabs: names.map((value) => ({ value, label: named(value) })), panel: (t) => { note = ""; tab = t; if (toolbar) toolbar.hidden = t === "Rules"; return t === "Rules" ? rulesTab() : list(t); } });
  if (toolbar) bar.el.insertBefore(toolbar, bar.el.lastChild);

  onTrades(view, painter);
  void (async () => {
    await who(view);
    if (ctx.get("trades.preview")) near = await import("./peek").catch(() => null);
    if (on.rules) { const m = await import("./automation.shared"); auto = m; await m.loadAutomation(view, myId(), changed); }
    changed();
  })().catch((e: unknown) => { if (!isAbort(e)) { note = sorry(e, "your account"); changed(); } });
  const d = openDialog({ title: "Trade insights", at: "side", body: [mask(bar.el, "trades"), credit], css: CSS, signal: ctx.signal, onClose: () => life.abort() });
  return d;
}
