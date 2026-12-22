// What the card features share: the small pill on a picture, hiding cells so the others glide, and our buttons in Roblox's filter row.
import { h, type Ctx } from "../../../core";
import { enter, icon, pageCss } from "../../../ui";
import { reorder } from "../../../ui/flow.shared";
import { iCheck } from "../../../ui/icons";
import { cellOf, PICTURE } from "./cards.shared";

const CSS = `[data-rx-pin]{position:relative}
.rx-own,.rx-left{position:absolute;z-index:2;display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:var(--rx-pill);background:var(--rx-surface-0);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-1);font:600 12px/20px var(--rx-font);pointer-events:none}
.rx-own{top:8px;right:8px}.rx-left{bottom:24px;left:8px}.rx-left[data-out]{color:var(--rx-neg)}
.rx-own>.k-ic,.rx-filter>.k-ic{fill:none;stroke:var(--rx-pos);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
[data-rx-block="1"],[data-rx-hide-owned] [data-rx-owned]{display:none!important}
.rx-filters{display:inline-flex;align-items:stretch;gap:8px;margin-inline:9px}
.catalog-search-options-filters:has(>.rx-filters){flex-wrap:wrap}.catalog-search-options-filters>.rx-filters{align-self:stretch;margin:0}
.rx-filter.rx-filter{display:inline-flex;align-items:center;gap:6px;min-height:32px;height:auto;margin:0;padding:0 12px;border:0;border-radius:var(--rx-r2);background:var(--color-action-standard-background,var(--rx-hover));color:var(--rx-text-strong);font:600 14px/20px var(--rx-font);white-space:nowrap;cursor:pointer;transition:opacity var(--rx-dur-1) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)}
.rx-filter:hover{opacity:.85}.rx-filter:active{scale:.97}.rx-filter:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
.rx-filter[aria-pressed=true]{background:var(--rx-emph);color:var(--rx-surface-0)}
.rx-filter>span{color:inherit;opacity:.7;font-variant-numeric:tabular-nums}`;
export const styles = (): void => pageCss(CSS);

/** One pill of a kind per picture. `text` null takes it off. It fades in once and changes in place. */
export function pill(card: HTMLElement, cls: "rx-own" | "rx-left", text: string | null, o: { title?: string; tick?: boolean; out?: boolean } = {}): void {
  const box = card.querySelector<HTMLElement>(PICTURE), old = card.querySelector<HTMLElement>(`.${cls}`);
  if (text === null || !box) { old?.remove(); if (!box?.querySelector(".rx-own,.rx-left")) box?.removeAttribute("data-rx-pin"); return; }
  if (old?.textContent === text && old.parentElement === box) return;
  old?.remove();
  const el = h("span", { class: cls, title: o.title, "data-out": !!o.out }, o.tick ? icon(iCheck, 12) : null, text);
  box.setAttribute("data-rx-pin", "");
  box.append(el);
  void enter(el, { from: "fade" });
}

/** Change what is hidden; the cards that stay glide to their new place. */
export function rearrange(cards: readonly HTMLElement[], change: () => void): void {
  const grid = cards[0] && cellOf(cards[0]).parentElement;
  if (grid) void reorder(grid, change); else change();
}

const ROW = ".catalog-search-options-filters";
let group: HTMLElement | null = null, users = 0;
/** The result takes it out. A button in Roblox's own filter row, or right above the results when Roblox shows no such row. */
export function filterButton(ctx: Ctx, el: HTMLElement, where: "first" | "last"): () => void {
  styles();
  el.classList.add("rx-inpage");
  const box = group ??= h("div", { class: "rx-filters" });
  if (!users++) void ctx.find(ROW, 3_000).then((row) => { // Roblox draws the row after the first cards
    if (ctx.signal.aborted || box !== group || box.isConnected) return;
    ctx.place(box, { at: () => document.querySelector(ROW) ?? document.querySelector("#results, .results-container, .catalog-results")?.parentElement ?? null, where: row ? "last" : "first" });
  });
  if (where === "first") box.prepend(el); else box.append(el);
  void enter(el, { from: "fade" });
  let gone = false;
  const out = () => { if (gone) return; gone = true; el.remove(); if (!--users) { box.remove(); group = null; } };
  ctx.undo(out);
  return out;
}
