// "With Plus" right under the price of an item or bundle: what a Plus member pays. Nothing when the price is a reseller's, free, too high for
// Plus, or when we could not find out which of these it is.
import { h, type Feature, type Start } from "../../../core";
import { robux } from "../../../core/format";
import { enter } from "../../../ui";
import { parseRobuxAmount } from "../money/fiat";
import { detectPlusDiscount, isResale, looksResale, plusQuote } from "../money/plus";
import { read } from "../net";
import { tierFor } from "./tier";

const PRICE = ".price-row-container .item-price-value .text-robux-lg";
export const feature: Feature = { on: "plus.tier", pages: ["item", "bundle"], when: { near: PRICE } };
export const start: Start = (ctx) => {
  const id = ctx.page.id, type = ctx.page.name === "bundle" ? "Bundle" : "Asset";
  if (!id) return;
  ctx.style(`#rx-plus{margin:4px 0 8px;font:400 12px/16px var(--rx-font);color:var(--rx-text-muted)}#rx-plus b{font-weight:600;font-size:14px;color:var(--rx-pos);font-variant-numeric:tabular-nums}`);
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
      if (!shown || shown.approx || !row || looksResale(row.textContent ?? "") || !await tierFor(ctx, null, true)) { if (mine === turn) gone(); return; }
      const d = await details(), found = detectPlusDiscount(d, shown.value), tier = await tierFor(ctx, found, true);
      if (mine !== turn || !el.isConnected) return;
      const q = tier && plusQuote({ price: shown.value, resale: isResale(d, found?.alreadyApplied ? found.original ?? 0 : shown.value), tier, detected: found });
      if (!q || !tier) return gone();
      const text = `${shown.value}|${q.plus}|${q.save}|${tier.label}`;
      if (text === said) return;
      gone(); said = text;
      line = h("div", { id: "rx-plus", title: `Saves ${robux(q.save)}. ${tier.label}` }, h("b", null, `${tier.assumed ? "~" : ""}${robux(q.plus)} with Plus`), ` (${q.pct}% off)${q.applied ? ", the price shown" : ""}`);
      (el.closest(".item-price-value") ?? el).after(line);
      void enter(line, { from: "up" });
    };
    const go = () => { const mine = ++turn; void ctx.again(() => draw(mine).catch((e: unknown) => { if (mine === turn) { gone(); throw e; } })); };
    const seen = new MutationObserver(go);
    seen.observe(el, { childList: true, characterData: true, subtree: true });
    lines.add(go); go();
    return () => { lines.delete(go); turn++; seen.disconnect(); line?.remove(); };
  });
};
