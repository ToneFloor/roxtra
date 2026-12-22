// Fills the ROXTRA card: the Details row and the History row. Loads when the card is almost on screen.
import { h, report, type Feature, type Start } from "../../core";
import { mount } from "../../ui";
import { skeleton, swap } from "../../ui/flow.shared";
import { viewer } from "../../core/net";
import { asker } from "./ask";
import { CSS } from "./bits";
import { IDS_CSS } from "./bundleIds";
import { cells, CELLS, SELL_CSS } from "./cells";
import { detailsOf } from "./data";
import { DETAILS_ROW, itemOf, visited } from "./page.shared";
import { currentPrice } from "./parse.shared";
import { SINCE_CSS } from "./friendsSince";
import { itemRow, showRow } from "./card.shared";
import { changeRecent } from "./recent";
import { recentList, RECENT_CSS } from "./recentList";

export const feature: Feature = { on: "items.extras", pages: ["item", "bundle"], when: { near: DETAILS_ROW } };
export const start: Start = async (ctx) => {
  const row = ctx.hit, item = itemOf(ctx);
  if (!(row instanceof HTMLElement) || !item || row.shadowRoot) return;
  // no signal: the row belongs to start.feature.ts, which takes it away with a motion when the setting goes off
  const root = mount(row, { css: CSS + IDS_CSS + SELL_CSS + SINCE_CSS }), box = h("div", null, skeleton("text", { count: 3 })), ask = asker(ctx);
  root.box.append(box);
  const me = viewer();

  let history: { host: HTMLElement } | null = null;
  const drawHistory = () => {
    if (!me || !ctx.get("items.recent")) { if (history) showRow(history.host, false); return; }
    if (history) return showRow(history.host, true);
    const host = itemRow(ctx, "history");
    history = { host };
    // the visit is written first, so the list holds this item too; it opens after a moment anyway, and a later visit is added to it
    const ready = new Promise<void>((done) => { visited.hear(ctx, () => done()); ctx.after(1500, done); });
    mount(host, { signal: ctx.signal, css: RECENT_CSS }).box.append(recentList(ctx, me, ready, (again) => visited.hear(ctx, again)));
  };
  drawHistory();
  ctx.watch(["items.recent"], drawHistory);

  const d = await detailsOf(ask, item).catch((e: unknown) => { if (!ctx.signal.aborted) report(ctx.name, e); return null; });
  if (ctx.signal.aborted) return;
  if (!d) return showRow(row, false); // Roblox does not answer: no empty row
  if (me) visited.hear(ctx, () => { if (ctx.get("items.recent")) changeRecent(me, { do: "price", item, price: currentPrice(d) }).catch((e: unknown) => report(ctx.name, e)); });

  let drawn = new AbortController();
  const draw = () => {
    drawn.abort(); drawn = new AbortController();
    showRow(row, true);
    void swap(box, cells({ ctx, ask, item, d, me, signal: drawn.signal }, () => showRow(row, false)));
    row.style.minHeight = "";
  };
  ctx.undo(() => drawn.abort());
  draw();
  ctx.watch(CELLS, draw);
};
