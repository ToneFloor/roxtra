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
