// The result under Roblox's opened trade. One card for the page: when another trade is picked the number moves up or down and the bar slides.
import { h, type Feature, type Start } from "../../../core";
import { enter, mount, tip } from "../../../ui";
import { failed } from "../../../ui/flow.shared";
import { usdText, usdTitle } from "../money/usd";
import { checkTrade, type Tone } from "./check";
import { arrow, barSplit, brief, countedBy, creditParts, gapsOf, gapWords, itemLink, isAbort, itemTitle, known, myId, number, result, robux, signed, SITE, values, VERDICT, type Result, type ResultItem, type TradeDetail, type TradeOffer } from "./store.shared";

export const feature: Feature = { on: { all: ["trades.native", "trades.rolimons", "trades.insights"] }, pages: ["trades"], when: { near: "[data-rx-tn=res]" } };

const CSS = `
.res{padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.top{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 16px}.big{font:700 20px/26px var(--rx-font);color:var(--rx-text-strong)}
[data-verdict=win] .big{color:var(--rx-pos)}[data-verdict=loss] .big{color:var(--rx-neg)}
.bar{display:flex;gap:2px;height:8px;margin:12px 0;border-radius:var(--rx-pill);overflow:hidden}.bar i{flex:1;position:relative;overflow:hidden;background:var(--rx-surface-3)}
.bar i::before{content:"";position:absolute;inset:0;background:var(--rx-text-muted);scale:var(--w,0) 1;transform-origin:100% 50%;transition:scale var(--rx-dur-3) var(--rx-ease)}
.bar i+i::before{transform-origin:0 50%;background:var(--rx-text)}[data-verdict=win] .bar i+i::before{background:var(--rx-pos)}[data-verdict=loss] .bar i+i::before{background:var(--rx-neg)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.two>div+div{text-align:end}.two b{white-space:nowrap}
.warn{margin-top:12px;padding:8px 12px;border-radius:var(--rx-r2);background:var(--rx-neg-soft);color:var(--rx-neg);font-weight:600}
.items{display:grid;gap:4px;margin-top:12px;padding-top:12px;border-top:1px solid var(--rx-line)}.items>div{display:grid;grid-template-columns:32px minmax(0,1fr) auto auto auto;gap:8px;align-items:center;min-height:24px}
.nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.items a,td a{color:var(--rx-text-strong);text-decoration:none}a:hover{text-decoration:underline}
.wide{margin-top:12px;overflow-x:auto;contain:inline-size}table{width:100%;border-collapse:collapse}th,td{padding:8px 6px;text-align:start;white-space:nowrap;border-top:1px solid var(--rx-line)}:is(th,td):first-child{padding-inline-start:0}:is(th,td):last-child{padding-inline-end:0}th{color:var(--rx-text-muted);font-weight:600;font-size:12px}
.flag{padding:0 7px;border-radius:var(--rx-r1);background:var(--rx-warn-soft);color:var(--rx-warn);font-size:12px;font-weight:600}.flag[data-flag=Projected]{background:var(--rx-neg-soft);color:var(--rx-neg)}
.more{margin-top:12px}.more ul{list-style:disc;margin:4px 0 0;padding-inline-start:18px}[data-tone=good],[data-tone=good]::marker{color:var(--rx-pos)}[data-tone=bad],[data-tone=bad]::marker{color:var(--rx-neg)}.more li{color:var(--rx-text)}.usd{white-space:nowrap}td .usd{display:block}td:nth-child(2){min-width:96px;white-space:normal}
.foot{margin-top:12px}`;

export const start: Start = (ctx) => {
  let root: ReturnType<typeof mount> | null = null, last = "", before = 0;
  const word = h("h3"), big = h("span", { class: "big num" }), give = h("i"), get = h("i"), bar = h("div", { class: "bar", role: "img" }, give, get);
  const two = h("div", { class: "two" }), rest = h("div"), foot = h("p", { class: "foot small muted" }), box = h("div", { class: "res" }, h("div", { class: "top" }, word, big), bar, two, rest, foot, h("slot")); // the slot: the proof button (proof.feature.ts)
  // a bundle's id is no asset's: the row Rolimons has under that number is another item
  const rowOf = (i: ResultItem) => (i.bundle ? undefined : values.items.get(i.id)), mark = (i: ResultItem) => ({ [i.bundle ? "data-bundle" : "data-asset"]: i.id });
  const link = (i: ResultItem) => tip(h("a", { href: i.bundle ? `/bundles/${i.id}/` : itemLink(i.id), target: "_blank", rel: "noopener noreferrer" }, i.name), "trades", i.bundle ? `RAP: ${i.info.rap ? robux(i.info.rap) : "?"}\nBundles are not on Rolimons\nClick to open the bundle` : itemTitle(i.info));

  /** A second opinion under the numbers: its name, the answer, and always why. */
  const say = (el: HTMLElement, what: string, answer: string, tone: Tone, why: readonly { text: string; tone: Tone }[]) => { el.replaceChildren(`${what}: `, h("b", { "data-tone": tone }, answer), h("ul", { class: "small" }, why.map((w) => h("li", { "data-tone": w.tone }, w.text)))); return el; };
  function check({ out, items }: Result): HTMLElement | null {
    const of = (side: "give" | "get") => items.filter((i) => i.side === side).map((i) => { const it = rowOf(i); return { name: i.name, worth: i.info.worth, demand: it?.demand ?? null, trend: it?.trend ?? null, projected: !!it?.projected }; });
    const c = checkTrade(out, of("give"), of("get"));
    return c && say(h("div", { class: "more", "data-check": c.label }), "With demand and trend", c.label, c.tone, c.notes);
  }
  // the same score as in Trade insights. A trade's box stays while the card is drawn again, so its sales are asked once
  let risk: { key: string; el: HTMLElement; off(): void } | null = null;
  function riskOfGet(now: Result): HTMLElement {
    const { out, items } = now, of = (s: "give" | "get", bundle: boolean) => items.filter((i) => i.side === s && !!i.bundle === bundle), told = (i: ResultItem) => ({ name: i.name, serialNumber: i.serial, recentAveragePrice: i.info.rap });
    const side = (s: "give" | "get", id: number): TradeOffer => ({ user: { id, name: "" }, robux: 0, userAssets: of(s, false).map((i) => ({ id: "", assetId: i.id, ...told(i) })), bundles: of(s, true).map((i) => ({ id: i.id, copy: "", ...told(i) })) });
    const trade: TradeDetail = { id: 0, offers: [side("give", myId() ?? 0), side("get", -1)] }, key = JSON.stringify([trade, out.verdict]);
    if (risk?.key === key) return risk.el;
    const what = "Price risk of the items you get", el = h("div", { class: "more", "data-risk": "busy" }, `${what}: `, h("span", { class: "muted" }, "checking their sales…"));
    const done = (level: string, tone: Tone, why: string[]) => { el.dataset.risk = level; void enter(say(el, what, level, tone, why.map((text) => ({ text, tone: "info" }))), { from: "fade" }); };
    risk?.off();
    risk = { key, el, off: ctx.near(el, () => void import("./sales").then((m) => m.riskOf(ctx, trade)).then((r) => {
      if (!r || r.level === "Not enough sales data") return done("Not enough sales data", "info", r?.reasons ?? []); // a low serial you give is a risk without any sales
      const calm = r.rank < 2, loss = out.verdict === "loss";
      done(r.level, r.rank > 2 ? "bad" : calm && !loss ? "good" : "info", [...(calm && loss ? ["This is only about their prices. The trade itself is still a loss."] : []), ...r.reasons]);
    }).catch((e: unknown) => {
      if (isAbort(e)) return;
      done("Unknown", "info", []);
      el.append(failed("Couldn't read their sales.", e, () => { if (risk?.el === el) { risk = null; el.replaceWith(riskOfGet(now)); } }));
    })) };
    return el;
  }

  function draw(host: HTMLElement): void {
    const r = result.now;
    if (!r) return;
    if (!root) { root = mount(host, { signal: ctx.signal, css: CSS }); root.box.append(box); void enter(box); }
    const got = r.items.filter((i) => i.side === "get").length; // fewer than their side holds: something there has no name, and a score for the rest would pass for one of the whole
    const level = ctx.get("trades.level"), serials = ctx.get("trades.showSerials"), mode = ctx.get("limiteds.usd"), checked = level !== "beginner" && ctx.get("trades.check"), risky = level !== "beginner" && r.open && ctx.get("trades.risk") && got > 0 && got === r.sums.get.items, next = JSON.stringify([r, level, serials, mode, checked, risky, values.at, values.stale]), { out, items } = r;
    if (next === last) return;
    last = next;
    const usd = (n: number | null) => { const t = usdText(n, mode); return t && [" ", h("span", { class: "usd small muted", title: usdTitle(mode) }, t)]; }, code = (i: ResultItem) => { const a = rowOf(i)?.acronym; return a && h("span", { class: "muted", title: "Short name" }, ` ${a}`); };
    host.style.minHeight = "";
    box.dataset.verdict = out.verdict; word.textContent = VERDICT[out.verdict];
    big.hidden = out.verdict === "unknown"; big.textContent = signed(out.diff, out.pct);
    if (out.diff !== before && !big.hidden) void enter(big, { from: out.diff > before ? "down" : "up" });
    before = out.diff;
    const most = Math.max(out.gave, out.got, 1);
    const lost = (side: "give" | "get", basis = out.basis) => gapsOf(r.sums[side], basis);
    bar.hidden = level === "beginner"; bar.setAttribute("aria-label", `You give ${known(out.gave, lost("give"))}, you get ${known(out.got, lost("get"))}`);
    give.style.setProperty("--w", String(out.gave / most)); get.style.setProperty("--w", String(out.got / most));
    const share = barSplit(out.gave, out.got), part = (side: "give" | "get") => (level === "beginner" || out.verdict === "unknown" ? "" : ` ${share[side]}%`);
    two.replaceChildren(...(["give", "get"] as const).map((side) => {
      const s = r.sums[side], value = s.value + s.robuxNet, rap = s.rap + s.robuxNet;
      const notes = [gapWords([s], out.basis), s.robuxNet !== s.robux ? `with ${robux(s.robuxNet)} after the 30% fee` : s.robux > 0 && `with ${robux(s.robux)}`].filter(Boolean).join(", ");
      return h("div", { class: "num" }, h("div", { class: "muted small" }, `${side === "give" ? "You give" : "You get"}${part(side)}`), tip(h("div", null, "Value ", h("b", null, known(value, lost(side, "value"), brief)), value || !lost(side, "value") ? usd(value) : null), "trades", known(value, lost(side, "value"))),
        tip(h("div", { class: "muted" }, `RAP ${known(rap, lost(side, "rap"), brief)}`), "trades", known(rap, lost(side, "rap"))), notes && h("div", { class: "small muted" }, notes));
    }));
    const bad = [...new Set(items.filter((i) => i.info.flags.includes("Projected")).map((i) => i.name))], no = (i: ResultItem) => (serials && i.serial ? `#${number(i.serial)}` : "");
    rest.replaceChildren();
    if (level !== "beginner" && bad.length) rest.append(h("div", { class: "warn", "data-rx-warn": "projected" }, `Projected: ${bad.join(", ")}. Its RAP is being pushed up, so RAP totals overstate it.`));
    const more = [checked && check(r), risky && riskOfGet(r)].filter((x) => !!x);
    rest.append(...more);
    if (level === "advanced" && items.length) rest.append(h("div", { class: "items" }, items.map((i) => h("div", mark(i), h("span", { class: "muted small" }, i.side === "give" ? "Give" : "Get"), h("span", { class: "nm" }, link(i), code(i), no(i) && h("span", { class: "muted" }, ` ${no(i)}`)),
      i.info.flags[0] ? h("span", { class: "flag", "data-flag": i.info.flags[0] }, i.info.flags[0]) : h("span"), h("span", { class: "small muted" }, i.info.trend && `${arrow(i.info.trend)} ${i.info.trend}`), h("span", { class: "num" }, h("b", null, i.info.value ? brief(i.info.value) : i.info.rap ? `RAP ${brief(i.info.rap)}` : "No price"), usd(i.info.worth))))));
    if (level === "expert" && items.length) {
      const cells = (i: ResultItem) => [i.side === "give" ? "Give" : "Get", [link(i), code(i)], i.info.value ? [brief(i.info.value), usd(i.info.value)] : "-", i.info.rap ? brief(i.info.rap) : "-", i.info.demand ?? "-", i.info.trend ?? "-", i.info.flags.join(", ") || "-", ...(serials ? [no(i) || "-"] : [])];
      rest.append(h("div", { class: "wide" }, h("table", { class: "num" }, h("thead", null, h("tr", null, ["Side", "Item", "Value", "RAP", "Demand", "Trend", "Flags", ...(serials ? ["Serial"] : [])].map((t) => h("th", null, t)))), h("tbody", null, items.map((i) => h("tr", mark(i), cells(i).map((c) => h("td", null, c))))))));
    }
    const [a, b, c] = creditParts(Date.now(), values.at, values.stale), credit = items.some((i) => !i.bundle);
    foot.replaceChildren(`Judged on ${countedBy(out.basis)}.`, ...(credit ? [` ${a}`, h("a", { href: SITE, target: "_blank", rel: "noopener noreferrer" }, b), c] : []));
  }
  result.draw = draw;
  ctx.undo(() => { if (result.draw === draw) result.draw = null; });
  if (ctx.hit) draw(ctx.hit as HTMLElement);
};
