// Market and optional rows share one surface under the native price chart.
import { h, injectStyle, waitFor } from "./dom";
import { itemPanelAnchor, placeOrdered, ORDER_BLOCK } from "./itemanchor";

export const STACK_ID = "rx-item-stack";
export const BLOCK_ID = "rx-more"; // kept from the old "More details" strip: tests and styles already know it

const CSS = `
#rx-item-stack{display:block}
#rx-more{margin:16px 0;padding:12px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font-size:13px}
#rx-more h2{margin:0 0 4px;font-size:16px;font-weight:700;color:var(--rx-text-strong)}
#rx-more .rx-ib-row{display:flex;align-items:baseline;gap:12px;padding:10px 0;border-top:1px solid var(--rx-line)}
#rx-more .rx-pricing:empty+.rx-ib-row{border-top:0}
#rx-more .rx-ib-label{flex:0 0 76px;font:700 13px/1.3 var(--rx-font);color:var(--rx-text-strong)}
#rx-more .rx-ib-body{flex:1;min-width:0}
#rx-more.rx-solo{margin:12px 0}
@media (max-width:600px){#rx-more .rx-ib-row{flex-direction:column;gap:4px}#rx-more .rx-ib-label{flex:auto}}
`;

export const injectBlockStyle = () => injectStyle("rx-ib-style", CSS);

/** The stack under the price chart. It mounts at once (the details container is the fallback) and moves under the chart block when
 *  Roblox draws it, so items with no resale data (most of them) never wait for a container that will not come.
 *  Roblox's page script can redraw the part of the page the stack was put in (hydration) and drop it: keepAlive puts it back. */
export async function itemStack(): Promise<HTMLElement | null> {
  const have = () => document.getElementById(STACK_ID);
  if (have()) return have();
  const anchor = itemPanelAnchor();
  const fallback = anchor ? null : ((await waitFor<HTMLElement>("#item-details-container, #item-container", 4000)) ?? document.body);
  if (have()) return have(); // another script finished while this one waited
  injectBlockStyle();
  const stack = h("div", { id: STACK_ID });
  if (anchor) anchor.el.insertAdjacentElement(anchor.where, stack); else fallback!.append(stack);
  void moveUnderChart(stack);
  keepAlive(stack);
  return stack;
}

/** Where the stack goes right now: under the chart block when Roblox has drawn it, else in the details container, else the page. */
function place(stack: HTMLElement): void {
  const a = itemPanelAnchor();
  if (a) { a.el.insertAdjacentElement(a.where, stack); return; }
  (document.querySelector<HTMLElement>("#item-details-container, #item-container") ?? document.body).append(stack);
}
/** Check a few times in the first 20 seconds that the stack is still in the page; if Roblox's redraw dropped it, put it back
 *  (its blocks and rows are children of the stack, so they come back with it). Nothing watches the page after that. */
function keepAlive(stack: HTMLElement): void {
  let n = 0;
  const tick = () => {
    if (!stack.isConnected && !document.getElementById(STACK_ID)) place(stack);
    if (++n < 10) setTimeout(tick, n < 4 ? 700 : 2500);
  };
  setTimeout(tick, 500);
}

/** Limited items only: Roblox draws #asset-resale-data-container (and, a moment later, the reseller list) after the page. Once it is there, put the stack right under the chart block. */
async function moveUnderChart(stack: HTMLElement): Promise<void> {
  if (!(await waitFor("#asset-resale-data-container", 15000))) return;
  await waitFor("#item-average-price", 2500);
  const a = itemPanelAnchor();
  if (!a) return;
  const at = a.where === "afterend" ? a.el.nextElementSibling : a.el.previousElementSibling;
  if (!stack.isConnected && document.getElementById(STACK_ID)) return;
  if (!stack.isConnected || at !== stack) a.el.insertAdjacentElement(a.where, stack); // also puts back a stack that Roblox's redraw dropped
}

export async function itemBlock(): Promise<HTMLElement | null> {
  const stack = await itemStack();
  if (!stack) return null;
  let b = stack.querySelector<HTMLElement>("#" + BLOCK_ID);
  if (!b) {
    b = h("section", { id: BLOCK_ID }, h("h2", null, "ROXTRA"), h("div", { class: "rx-pricing" }));
    placeOrdered(stack, b, ORDER_BLOCK);
  }
  return b;
}

// The catalog GET, listing POST and resale history may finish in any order.
export function syncPrices(area: HTMLElement) {
  const basis = area.querySelector<HTMLElement>(".rx-basis");
  const tip = area.querySelector<HTMLElement>(".rx-tip");
  const owned = area.parentElement?.querySelector<HTMLElement>("[data-owned-price]");
  if (owned) owned.hidden = owned.dataset.ownedPrice === area.dataset.low;
  if (basis) basis.hidden = basis.dataset.price === area.dataset.low || basis.dataset.price === owned?.dataset.ownedPrice;
  if (!tip) return;
  const here = tip.dataset.price === area.dataset.low;
  tip.querySelector<HTMLElement>(".rx-source")!.hidden = here || tip.dataset.price === basis?.dataset.price || tip.dataset.price === owned?.dataset.ownedPrice;
  const same = tip.dataset.rap === area.dataset.rap;
  tip.querySelector<HTMLElement>(".rx-now")!.hidden = same;
  if (same && here) area.querySelector(".rx-rap")?.append(tip);
}

/** A row of the block: label on the left, `body` on the right. Returns the body. Asking again for the same key returns the same body. */
export async function blockRow(key: string, label: string, order: number): Promise<HTMLElement | null> {
  const b = await itemBlock();
  if (!b) return null;
  let row = b.querySelector<HTMLElement>(`:scope > .rx-ib-row[data-rx-row="${key}"]`);
  if (!row) {
    row = h("div", { class: "rx-ib-row", "data-rx-row": key }, h("div", { class: "rx-ib-label" }, label), h("div", { class: "rx-ib-body" }));
    placeOrdered(b, row, order);
  }
  return row.querySelector<HTMLElement>(".rx-ib-body");
}
/** Drop a row, and the whole block when no row is left. */
export function removeRow(key: string): void {
  const b = document.getElementById(BLOCK_ID);
  b?.querySelector(`:scope > .rx-ib-row[data-rx-row="${key}"]`)?.remove();
  if (b && !b.querySelector(":scope > .rx-ib-row, .rx-pricing:not(:empty)")) b.remove();
}
