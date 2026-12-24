// Beside the price of an item or bundle: how much of it Plus took off for a member, or what it would cost with Plus for someone without. Nothing when
// the price is a reseller's, free, too high for Plus, or when we could not find out which of these it is.
import { h, type Feature, type Start } from "../../../core";
import { robux } from "../../../core/format";
import { enter } from "../../../ui";
import { parseRobuxAmount } from "../money/fiat";
import { givenDiscount, isResale, looksResale, plusQuote } from "../money/plus";
import { read } from "../net";
import { tierFor } from "./tier";

const PRICE = ".price-row-container .item-price-value .text-robux-lg";
export const feature: Feature = { on: "plus.tier", pages: ["item", "bundle"], when: { near: PRICE } };
export const start: Start = (ctx) => {
  const id = ctx.page.id, type = ctx.page.name === "bundle" ? "Bundle" : "Asset";
  if (!id) return;
  // on the price's own line: it comes after the price, and a line of its own would push Buy down
  ctx.style(`#rx-plus{display:inline-block;margin-left:8px;font:600 14px/1 var(--rx-font);color:var(--rx-pos);font-variant-numeric:tabular-nums;white-space:nowrap}`);
  // a sale can start or end between two pages, so not from an older answer than a minute
  const details = () => read(ctx, `https://catalog.roblox.com/v1/catalog/items/${id}/details?itemType=${type}`, { private: true, maxAge: 60_000, retry: false, parse: (v) => { if (!Array.isArray((v as { itemRestrictions?: unknown } | null)?.itemRestrictions)) throw new Error("No details"); return v; } }); // without that list a reseller's price looks like Roblox's own
  const lines = new Set<() => void>();
  ctx.watch(["plus.tier", "plus.showFor"], () => { for (const go of lines) go(); });
  ctx.each<HTMLElement>(PRICE, (el) => {
    let turn = 0, line: HTMLElement | null = null, said = "";
    const gone = () => { line?.remove(); line = null; said = ""; };
    const draw = async (mine: number): Promise<void> => {
      if (mine !== turn) return; // a newer price is asked about
      const shown = parseRobuxAmount(el.textContent), row = el.closest(".price-row-container");
      if (!said.startsWith(`${shown?.value}|`)) gone(); // it was about another price
      const tier = shown && !shown.approx && row && !looksResale(row.textContent ?? "") ? await tierFor(ctx, true) : null, d = tier && await details();
      if (mine !== turn || !el.isConnected) return;
      const q = shown && tier && plusQuote({ price: shown.value, resale: isResale(d, shown.value), tier, given: givenDiscount(d, shown.value) });
      if (!q) return gone();
      const text = q.applied ? `${q.pct}% off with Plus` : `${tier.assumed ? "~" : ""}${robux(q.plus)} with Plus`, title = q.applied ? `Saves you ${robux(q.save)}` : `Saves ${robux(q.save)}: ${tier.label}`;
      const all = `${shown.value}|${text}|${title}`;
      if (all === said) return;
      gone(); said = all;
      line = h("span", { id: "rx-plus", title }, text);
      el.closest(".item-price-value")?.append(line);
      void enter(line, { from: "fade" });
    };
    const go = () => { const mine = ++turn; void ctx.again(() => draw(mine).catch((e: unknown) => { if (mine === turn) { gone(); throw e; } })); };
    const seen = new MutationObserver(go);
    seen.observe(el, { childList: true, characterData: true, subtree: true });
    lines.add(go); go();
    return () => { lines.delete(go); turn++; seen.disconnect(); line?.remove(); };
  });
};
