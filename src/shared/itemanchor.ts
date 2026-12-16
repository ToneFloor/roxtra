// Where ROXTRA's item-page panels go. Checked live 2026-12-16: logged in, Roblox puts the price chart, "Owned Items" and
// the whole reseller list inside #asset-resale-data-container, so "after the container" lands below every reseller.
// Place panels right after the price-chart block instead: before the block that holds "Owned Items" / "Resellers".
// Logged out (no such headings) the old spot, after the container, is unchanged.
export type ItemAnchor = { el: Element; where: "beforebegin" | "afterend" };

export function itemPanelAnchor(doc: Document = document): ItemAnchor | null {
  const container = doc.getElementById("asset-resale-data-container");
  if (!container) return null;
  const chart = doc.getElementById("price-chart");
  const heading = [...container.querySelectorAll("h1,h2,h3,h4")].find((x) => /^(owned items|resellers)\b/i.test((x.textContent ?? "").trim()));
  if (chart && heading) {
    let block: Element = heading;
    while (block.parentElement && block.parentElement !== container.parentElement && !block.parentElement.contains(chart)) block = block.parentElement;
    if (block.parentElement && block.parentElement.contains(chart) && !block.contains(chart)) return { el: block, where: "beforebegin" };
  }
  return { el: container, where: "afterend" };
}

// ── Order inside the ROXTRA item stack ───────────────────────────────────────
// The item page gets one stack under Roblox's price chart. Three content scripts fill it (itemextras: the ROXTRA block, watch: the
// Watch row, item: the market chart) and each can finish first, so every piece carries an order number and goes in where it belongs.
export const ORDER_BLOCK = 1, ORDER_MARKET = 2;
type Ordered = { getAttribute(name: string): string | null; setAttribute(name: string, value: string): void };
export type OrderParent = { children: ArrayLike<Ordered>; insertBefore(node: never, ref: never | null): unknown };
/** Put `el` into `parent` before the first child with a higher order (after equal ones). Works for the stack and for the rows of the block. */
export function placeOrdered(parent: OrderParent, el: Ordered, order: number): void {
  el.setAttribute("data-rx-order", String(order));
  const next = Array.from(parent.children).find((k) => k !== el && Number(k.getAttribute("data-rx-order") ?? 0) > order) ?? null;
  parent.insertBefore(el as never, next as never);
}
