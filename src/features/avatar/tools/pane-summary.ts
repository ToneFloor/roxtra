// "My avatar": what you wear, what it costs, and ways to copy it. A look code is only looked at here, never worn.
import { h } from "../../../core";
import { passes } from "../../../core/again";
import { many, robux } from "../../../core/format";
import { button } from "../../../ui";
import { textField } from "../../../ui/forms.shared";
import { read, type Life } from "../net";
import { decodeLook, encodeLook } from "../look/code";
import { limitedValue, isLimitedInfo, type PriceInfo } from "../look/cost";
import { colorList } from "../look/groups";
import { assetIdsText, itemListText } from "../look/text";
import { SCALE_KEYS, isObj, type Look, type WAsset } from "../look/types";
import { mask, tip } from "../../../ui";
import { copyButton, costBox, itemGroups } from "../view.shared";
import type { Pane } from "./panel";
import { preview } from "./preview";

const MAX_RAP = 12;
/** Average price of the Limiteds that have one. `lost`: those without an answer, with the reason. */
async function rapOf(life: Life, ids: readonly number[]): Promise<{ rap: Map<number, number>; lost: Map<number, unknown> }> {
  const rap = new Map<number, number>(), lost = new Map<number, unknown>();
  await Promise.all(ids.slice(0, MAX_RAP).map((id) => read(life, `https://economy.roblox.com/v1/assets/${id}/resale-data`, { maxAge: 600_000, parse: (r) => (isObj(r) && typeof r["recentAveragePrice"] === "number" ? r["recentAveragePrice"] : 0) }).then((v) => { if (v > 0) rap.set(id, v); }, (e: unknown) => { if (passes(e)) lost.set(id, e); })));
  return { rap, lost };
}

export const pane: Pane = (ctx, d) => {
  const view = preview(ctx), info = h("div", { class: "stack" }), list = h("div");
  let foreign: Look | null = null, drawn: Look | null = null;
  function limiteds(l: Look, prices: ReadonlyMap<number, PriceInfo>, line: HTMLElement): void {
    const mine = l.assets.filter((a) => isLimitedInfo(prices.get(a.id)));
    if (!mine.length) return;
    void ctx.again(async () => {
      if (l !== drawn) return; // another look is shown by now
      const { rap, lost } = await rapOf(ctx, mine.map((a) => a.id));
      if (ctx.signal.aborted) return;
      const v = limitedValue(mine.filter((a) => !lost.has(a.id)), prices, rap), none = v.lines.filter((x) => x.source === "none").length, known = v.lines.length - none, out = [none ? `${none} without a price` : "", lost.size ? `${lost.size} not loaded yet` : ""].filter(Boolean).join(", ");
      line.replaceChildren(`Value of your ${mine.length === 1 ? "Limited" : `${mine.length} Limiteds`}: `, mask(h("b", { class: "num" }, known ? robux(v.total) + (out ? "+" : "") : "unknown"), "robux"), out ? ` (${out})` : "");
      tip(line, "robux", [...v.lines.map((x) => `${x.name}: ${x.source === "none" ? "no price" : robux(x.value) + (x.source === "rap" ? " average price" : " cheapest listing")}`), ...mine.filter((a) => lost.has(a.id)).map((a) => `${a.name}: not loaded yet`)].join("\n"));
      const [why] = lost.values();
      if (why) throw why; // asks again for these; the others are kept
    });
  }
  function draw(): void {
    const l = foreign ?? d.look;
    if (!l || l === drawn) return;
    drawn = l;
    const groups = itemGroups(ctx, l.assets), value = h("p", { class: "small" });
    info.replaceChildren(
      ...(foreign ? [h("p", null, h("b", null, "This is the look from the code."), " You don't wear it."), h("div", { class: "row" }, button({ label: "Back to my avatar", size: "s", onPress: () => { foreign = null; draw(); } }).el,
        ctx.get("avatar.multiEquip") ? button({ label: "Put into the wear plan", size: "s", onPress: () => toPlan(l) }).el : null)] : []),
      h("p", null, h("b", null, [l.type, many(l.assets.length, "item")].filter(Boolean).join(" · "))),
      costBox(ctx, l.assets, { prices: true, onPrices: (p) => { groups.price(p); if (!foreign) limiteds(l, p, value); } }), value,
      ...(l.colors ? [h("div", { class: "row" }, colorList(l.colors).map((c) => h("span", { class: "row small", "data-color": "" }, h("span", { class: "dots" }, h("i", { style: { background: c.hex } })), c.label, h("span", { class: "muted" }, c.hex))))] : []),
      ...(l.scales ? [h("p", { class: "small muted" }, SCALE_KEYS.map((k) => `${k === "bodyType" ? "body type" : k} ${Math.round(l.scales![k] * 100)}%`).join(" · "))] : []),
      h("div", { class: "row" }, copyButton("Copy IDs", () => assetIdsText(l)), copyButton("Copy list", () => itemListText(l)), copyButton("Copy look code", () => encodeLook(l))));
    list.replaceChildren(groups.el);
    view?.show(l);
  }
  function toPlan(l: Look): void {
    const cur = d.look;
    if (!cur) return;
    d.draft.add.clear(); d.draft.remove.clear(); d.draft.orders.clear();
    for (const a of cur.assets) if (!l.assets.some((x) => x.id === a.id)) d.draft.remove.add(a.id);
    for (const a of l.assets) if (!cur.assets.some((x) => x.id === a.id)) d.draft.add.set(a.id, a);
    foreign = null; d.changed(); d.say("The look is in your wear plan. Nothing is worn yet.", "good");
  }
  const code = textField({ label: "Look at a look code", placeholder: "RXA1~…", onInput: () => code.set({ error: null }), onSubmit: () => open() });
  const open = () => { const l = decodeLook(code.input.value); if (!l) { code.set({ error: "This is not a ROXTRA look code." }); return; } foreign = l; draw(); };
  d.watch(ctx, draw);
  return h("div", null, h("div", { class: "cols" }, view?.el ?? null, info), list, h("section", { class: "group" }, h("div", { class: "fields" }, code.el, h("div", null, button({ label: "Show it", onPress: open }).el))));
};
