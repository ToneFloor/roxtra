// The result under Roblox's opened trade. One card for the page: when another trade is picked the number moves up or down and the bar slides.
import { h, type Feature, type Start } from "../../../core";
import { enter, mount } from "../../../ui";
import { barSplit, creditParts, itemLink, itemTitle, result, robux, short, signed, SITE, values, type ResultItem } from "./store.shared";

export const feature: Feature = { on: { all: ["trades.native", "trades.rolimons", "trades.insights"] }, pages: ["trades"], when: { near: "[data-rx-tn=res]" } };

const CSS = `
.res{padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.top{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 16px}.big{font:700 24px/30px var(--rx-font);color:var(--rx-text-strong)}
[data-verdict=win] .big{color:var(--rx-pos)}[data-verdict=loss] .big{color:var(--rx-neg)}
.bar{display:flex;gap:2px;height:8px;margin:12px 0;border-radius:var(--rx-pill);overflow:hidden}.bar i{flex:1;position:relative;overflow:hidden;background:var(--rx-surface-3)}
.bar i::before{content:"";position:absolute;inset:0;background:var(--rx-text-muted);scale:var(--w,0) 1;transform-origin:100% 50%;transition:scale var(--rx-dur-3) var(--rx-ease)}
.bar i+i::before{transform-origin:0 50%;background:var(--rx-text)}[data-verdict=win] .bar i+i::before{background:var(--rx-pos)}[data-verdict=loss] .bar i+i::before{background:var(--rx-neg)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.two>div+div{text-align:end}
.warn{margin-top:12px;padding:8px 12px;border-radius:var(--rx-r2);background:var(--rx-warn-soft);color:var(--rx-warn);font-weight:600}
.items{display:grid;gap:4px;margin-top:12px;padding-top:12px;border-top:1px solid var(--rx-line)}.items>div{display:grid;grid-template-columns:32px minmax(0,1fr) auto auto;gap:8px;align-items:center;min-height:24px}
.nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.items a,td a{color:var(--rx-text-strong);text-decoration:none}a:hover{text-decoration:underline}
.wide{margin-top:12px;overflow-x:auto;contain:inline-size}table{width:100%;border-collapse:collapse}th,td{padding:8px;text-align:start;white-space:nowrap;border-top:1px solid var(--rx-line)}th{color:var(--rx-text-muted);font-weight:600;font-size:12px}
.flag{padding:0 7px;border-radius:var(--rx-r1);background:var(--rx-warn-soft);color:var(--rx-warn);font-size:12px;font-weight:600}.flag[data-flag=Projected]{background:var(--rx-neg-soft);color:var(--rx-neg)}
.foot{margin-top:12px}`;
const WORD = { win: "Win", loss: "Loss", fair: "Fair", unknown: "Not enough prices" } as const;

export const start: Start = (ctx) => {
  let root: ReturnType<typeof mount> | null = null, last = "", before = 0;
  const word = h("h3"), big = h("span", { class: "big num" }), give = h("i"), get = h("i"), bar = h("div", { class: "bar", role: "img" }, give, get);
  const two = h("div", { class: "two" }), rest = h("div"), foot = h("p", { class: "foot small muted" }), box = h("div", { class: "res" }, h("div", { class: "top" }, word, big), bar, two, rest, foot, h("slot")); // the slot: the proof button (proof.feature.ts)
  const link = (i: ResultItem) => h("a", { href: itemLink(i.id), target: "_blank", rel: "noopener noreferrer", title: itemTitle(i.info) }, i.name);

  function draw(host: HTMLElement): void {
    const r = result.now;
    if (!r) return;
    if (!root) { root = mount(host, { signal: ctx.signal, css: CSS }); root.box.append(box); void enter(box); }
    const level = ctx.get("trades.level"), serials = ctx.get("trades.showSerials"), next = JSON.stringify([r, level, serials, values.at, values.stale]), { out, items } = r;
    if (next === last) return;
    last = next;
    host.style.minHeight = "";
    box.dataset.verdict = out.verdict; word.textContent = WORD[out.verdict];
    big.hidden = out.verdict === "unknown"; big.textContent = signed(out.diff, out.pct);
    if (out.diff !== before && !big.hidden) void enter(big, { from: out.diff > before ? "down" : "up" });
    before = out.diff;
    const most = Math.max(out.gave, out.got, 1);
    bar.hidden = level === "beginner"; bar.setAttribute("aria-label", `You give ${robux(out.gave)}, you get ${robux(out.got)}`);
    give.style.setProperty("--w", String(out.gave / most)); get.style.setProperty("--w", String(out.got / most));
    const share = barSplit(out.gave, out.got), part = (side: "give" | "get") => (level === "beginner" || out.verdict === "unknown" ? "" : ` ${share[side]}%`);
    two.replaceChildren(...(["give", "get"] as const).map((side) => {
      const s = r.sums[side], gaps = out.basis === "value" ? s.unknownValue : s.unknownRap, value = s.value + s.robuxNet, rap = s.rap + s.robuxNet;
      const notes = [gaps > 0 && `${gaps} without a price`, s.unknownRobux ? "Robux amount not readable" : s.robuxNet !== s.robux ? `with ${robux(s.robuxNet)} after the 30% fee` : s.robux > 0 && `with ${robux(s.robux)}`].filter(Boolean).join(", ");
      return h("div", { class: "num" }, h("div", { class: "muted small" }, `${side === "give" ? "You give" : "You get"}${part(side)}`), h("div", { title: robux(value) }, "Value ", h("b", null, `R$ ${short(value, 100_000)}`)),
        h("div", { class: "muted", title: robux(rap) }, `RAP R$ ${short(rap, 100_000)}`), notes && h("div", { class: "small muted" }, notes));
    }));
    const bad = [...new Set(items.filter((i) => i.info.flags.includes("Projected")).map((i) => i.name))], no = (i: ResultItem) => (serials && i.serial ? `#${i.serial.toLocaleString("en-US")}` : "");
    rest.replaceChildren();
    if (level !== "beginner" && bad.length) rest.append(h("div", { class: "warn", "data-rx-warn": "projected" }, `Projected: ${bad.join(", ")}. Its RAP is being pushed up, so RAP totals overstate it.`));
    if (level === "advanced" && items.length) rest.append(h("div", { class: "items" }, items.map((i) => h("div", { "data-asset": i.id }, h("span", { class: "muted small" }, i.side === "give" ? "Give" : "Get"), h("span", { class: "nm" }, link(i), no(i) && h("span", { class: "muted" }, ` ${no(i)}`)),
      i.info.flags[0] ? h("span", { class: "flag", "data-flag": i.info.flags[0] }, i.info.flags[0]) : h("span"), h("b", { class: "num" }, i.info.value ? short(i.info.value) : i.info.rap ? `RAP ${short(i.info.rap)}` : "No price")))));
    if (level === "expert" && items.length) {
      const cells = (i: ResultItem) => [i.side === "give" ? "Give" : "Get", link(i), i.info.value ? short(i.info.value) : "-", i.info.rap ? short(i.info.rap) : "-", i.info.demand ?? "-", i.info.trend ?? "-", i.info.flags.join(", ") || "-", ...(serials ? [no(i) || "-"] : [])];
      rest.append(h("div", { class: "wide" }, h("table", { class: "num" }, h("thead", null, h("tr", null, ["Side", "Item", "Value", "RAP", "Demand", "Trend", "Flags", ...(serials ? ["Serial"] : [])].map((t) => h("th", null, t)))), h("tbody", null, items.map((i) => h("tr", { "data-asset": i.id }, cells(i).map((c) => h("td", null, c))))))));
    }
    const [a, b, c] = creditParts(Date.now(), values.at, values.stale);
    foot.replaceChildren(`Judged on ${out.basis === "value" ? "Rolimons Value, or RAP where there is none" : "RAP"}. ${a}`, h("a", { href: SITE, target: "_blank", rel: "noopener noreferrer" }, b), c);
  }
  result.draw = draw;
  ctx.undo(() => { if (result.draw === draw) result.draw = null; });
  if (ctx.hit) draw(ctx.hit as HTMLElement);
};
