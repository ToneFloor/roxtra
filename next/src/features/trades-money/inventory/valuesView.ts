// How Limiteds and their worth look: three totals, a row of the best ones, and the small marks on a card. For the inventory panel and the
// profile card. Unknown is said, never shown as 0; a list that isn't complete says "at least".
import { h, hides } from "../../../core";
import { thumb } from "../../../core/lookups";
import { icon, mask, type Child } from "../../../ui";
import { badge, rollingNumber, shelf } from "../../../ui/flow.shared";
import { tooltip } from "../../../ui/float.shared";
import { iExternal } from "../../../ui/icons";
import { robux, short, whole } from "../money/format";
import { usdText, usdTitle } from "../money/usd";
import type { Life } from "../net";
import type { Values } from "../rolimons/client";
import { creditParts, itemLink, SITE } from "../rolimons/table";
import type { Limiteds } from "./limiteds";
import { bestItems, valueRows, valueTotals, type Valued } from "./values";

export const VALUES_CSS = `
.sums{display:flex;flex-wrap:wrap;gap:8px 40px}.sums b{display:block;font-size:20px;line-height:26px;color:var(--rx-text-strong)}
.best{margin-top:16px}.tile{position:relative;width:152px}.tile>a:first-child{display:block;color:inherit;text-decoration:none;border-radius:var(--rx-r2)}.tile>a:first-child:hover .nm{text-decoration:underline}
.pic{display:block;width:100%;height:152px;overflow:hidden;border-radius:var(--rx-r2);--b:var(--color-common-shimmer,var(--rx-surface-3));background:linear-gradient(var(--b),var(--b)) var(--b)}.pic img{display:block;width:100%;height:100%;object-fit:contain}
.nm{display:block;margin-top:8px;font-weight:600;color:var(--rx-text-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tile .nm{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;margin:6px 0 4px;font:500 16px/20px var(--rx-font);white-space:normal;overflow-wrap:anywhere}.tile .is{display:block;font:500 16px/20px var(--rx-font);color:var(--rx-text-muted)}
.marks{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;height:20px;overflow:hidden}
.ext{position:absolute;top:4px;inset-inline-end:4px;display:grid;place-items:center;width:28px;height:28px;border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text)}
.credit{margin-top:12px}.credit a{color:var(--rx-link)}`;

/** Its picture, once Roblox has one, on a grey square of the same size: nothing moves, and the square stays under the moving preview. */
export function picture(life: Life, assetId: number): HTMLElement {
  const img = h("img", { alt: "", loading: "lazy" });
  void thumb(life, "assets", assetId).then((u) => { if (u) img.src = u; }).catch(() => undefined);
  return h("span", { class: "pic" }, img);
}
const TONE: Record<string, "good" | "bad"> = { Amazing: "good", High: "good", Low: "bad", Terrible: "bad" };
/** First what makes the value doubtful, then how wanted it is. */
export function marks(r: Pick<Valued, "flags" | "demand">): HTMLElement[] {
  const f = r.flags[0], out: HTMLElement[] = [];
  if (f) { const b = badge(f, { tone: f === "Projected" ? "bad" : "warn" }); if (f === "Projected") tooltip(b, "Its RAP is being pushed up, so don't trust it"); out.push(b); }
  if (r.demand) out.push(badge(`${r.demand} demand`, { tone: TONE[r.demand] ?? "neutral" }));
  return out;
}
/** "Value 1.2M" or "RAP 900", with the exact amount in the tip. */
export function worth(r: Pick<Valued, "value" | "source">): HTMLElement | null {
  if (!r.value) return null;
  const el = h("span", { class: "num" }, `${r.source === "value" ? "Value" : "RAP"} ${short(r.value)}`);
  tooltip(el, `${r.source === "value" ? "Rolimons value" : "No Rolimons value, so RAP:"} ${robux(r.value)}`);
  return el;
}
function tile(life: Life, { row: r, copies }: { row: Valued; copies: number }, usd: string): HTMLElement {
  const link = h("a", { href: `https://www.roblox.com/catalog/${r.assetId}/` }, picture(life, r.assetId), h("span", { class: "nm" }, r.name),
    h("span", { class: "is" }, worth(r), copies > 1 ? ` · ${copies} copies` : r.serial ? ` · #${whole(r.serial)}` : ""), usd !== "off" && h("span", { class: "small muted num", style: "display:block" }, usdText(r.value, usd)), h("span", { class: "marks" }, marks(r)));
  tooltip(link, [r.name, `Value ${r.rolValue ? robux(r.rolValue) : "none"}, RAP ${r.rap ? robux(r.rap) : "none"}`, r.trend && `Trend: ${r.trend}`, usd !== "off" && `${usdText(r.value, usd)}: ${usdTitle(usd)}`].filter(Boolean).join(". "));
  return h("div", { class: "tile" }, link, h("a", { class: "ext", href: itemLink(r.assetId), target: "_blank", rel: "noopener noreferrer", "aria-label": `${r.name} on Rolimons` }, icon(iExternal, 16)));
}
export function credit(v: Values): Child {
  const [lead, name, tail] = creditParts(Date.now(), v.at, v.stale);
  return [lead, h("a", { href: SITE, target: "_blank", rel: "noopener noreferrer" }, name), tail, ". "];
}

/** `set` with a longer list: the totals roll on, the row of best items is drawn again only when it changed. `mine`: these are my own
 *  amounts, so streamer mode blurs them. */
export function valuesView(life: Life, o: { best: number; mine: boolean; usd: string }): { el: HTMLElement; set(l: Limiteds, v: Values | null, more?: Child): void } {
  const value = rollingNumber(0, short), usd = rollingNumber(0, (n) => usdText(n, o.usd)), rap = rollingNumber(0, short), count = rollingNumber(0, whole), what = h("span", { class: "muted" }), best = h("div", { class: "best" }), foot = h("p", { class: "small muted credit" });
  const many = h("span", { class: "muted" }, "Limiteds"), one = (label: HTMLElement, n: HTMLElement) => h("div", null, label, h("b", { class: "num" }, n));
  const sums = [one(what, value.el), one(h("span", { class: "muted" }, "RAP"), rap.el), one(many, count.el)] as const;
  if (o.usd !== "off") sums[0].append(h("span", { class: "small muted num" }, usd.el));
  let exact = [0, 0], drawn = "";
  sums.slice(0, 2).forEach((el, i) => tooltip(el, () => (o.mine && hides("robux") ? "" : [robux(exact[i]!), !i && usdTitle(o.usd)].filter(Boolean).join(". "))));
  const row = h("div", { class: "sums" }, sums);
  return {
    el: h("div", null, o.mine ? mask(row, "robux") : row, best, foot),
    set(l, v, more) {
      const rows = valueRows(l.rows, v?.items ?? new Map()), t = valueTotals(rows), top = bestItems(rows, o.best), sign = `${!v}|${top.map((b) => `${b.row.assetId}x${b.copies}:${b.row.value}`)}`, least = l.complete ? "" : "At least · ";
      exact = [t.value, t.rap];
      what.textContent = `${least}${v ? "Value" : "Value (RAP only)"}`; many.textContent = `${least}Limiteds`;
      value.set({ value: t.value }); rap.set({ value: t.rap }); usd.set({ value: t.value }); count.set({ value: t.count });
      if (sign !== drawn) { drawn = sign; best.replaceChildren(...(top.length ? [shelf({ label: "Most valuable items", items: top.map((b) => tile(life, b, o.usd)), gap: 12 })] : [])); }
      foot.replaceChildren(...[v ? credit(v) : "Rolimons can't be reached right now, so these totals use RAP. ", t.projected ? `${t.projected} projected: RAP pushed up. ` : "", t.unpriced ? `${t.unpriced} without a price, not counted. ` : "", more].flat(3).filter((x): x is Node | string => x instanceof Node || (typeof x === "string" && !!x)));
    },
  };
}
