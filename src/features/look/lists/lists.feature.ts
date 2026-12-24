// Game rows on Home, Charts and Discover: card size, and no sideways scrolling.
import type { Feature, Start } from "../../../core";
import { afterLoad } from "../../../core/loaded";
import { listCss } from "./lists";

export const feature: Feature = { on: { any: ["list.cardSize", "list.lockScroll"] }, pages: ["home", "charts"], when: "now" };

/** A game in a row, signed in and signed out. Never the friends row. */
const ITEM = '[id="collection-carousel-item"],li.game-card,.sdui-game-tile-wrapper';

export const start: Start = (ctx) => {
  const draw = () => listCss({ size: ctx.get("list.cardSize"), lock: ctx.get("list.lockScroll") });
  const put = ctx.style(draw());
  ctx.watch(["list.cardSize", "list.lockScroll"], () => put(draw()));

  const rows = new Set<Element>(), locked = new Map<Element, Element>();
  /** The row itself or one of the three boxes around it scrolls. Its style may arrive after its cards, so an unknown row is asked again. */
  const scroller = (row: Element): Element | null => {
    let n: Element | null = row;
    for (let i = 0; n && i < 4 && !n.matches("body,#HomeContainer,.game-home-page-container"); i++, n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowX)) return n;
    return null;
  };
  let asked = false;
  const lock = () => {
    if (asked) return;
    asked = true;
    ctx.frame(() => [...rows].filter((r) => !locked.has(r)).map((r) => [r, scroller(r)] as const), (found) => {
      asked = false;
      for (const [row, el] of found) if (el) { locked.set(row, el); el.setAttribute("data-rx-lock", ""); }
    });
  };
  ctx.each(ITEM, (el) => {
    const item = el.matches(".sdui-game-tile-wrapper") ? el.closest('[id="collection-carousel-item"]') ?? el : el, row = item.parentElement;
    if (!row) return;
    if (!rows.has(row)) { rows.add(row); row.setAttribute("data-rx-gl", ""); }
    if (!locked.has(row)) lock();
    return () => { if (!row.isConnected) { rows.delete(row); locked.delete(row); } };
  });
  afterLoad(ctx, 2500, lock);
  ctx.undo(() => { for (const r of rows) r.removeAttribute("data-rx-gl"); for (const e of locked.values()) e.removeAttribute("data-rx-lock"); });
};
