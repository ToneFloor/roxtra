// Previous price of off-sale items (items.previousPrice): a line under the price on item / bundle pages and a small "was R$ X" on
// off-sale Marketplace and recommendation cards. Lazy module content/prevprice-ui.js (pages/item.ts, bundle.ts, catalog.ts).
// Read-only: catalog item details (only for off-sale cards near the screen), plus one look-api lookup on an asset page whose own
// record has no price (the price of the bundle it belongs to).
// Adapted from RoValra (GPL-3.0) src/content/features/sitewide/PreviousPrice.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx } from "../shared/api";
import { cardItem, itemKey, parseItemPath, type ItemRef } from "../shared/itemextras";
import { isOffSaleDetails, lastOnSale, parentBundle, previousPrice, type PriceFacts } from "../shared/rovalraMkt";

const CSS = `
.rx-prev-line{margin-top:6px;font:13px/1.4 var(--rx-font);color:var(--rx-text-muted)}
.rx-prev-line b{color:var(--rx-text-strong)}
.rx-prev-card{display:block;font:500 12px/16px var(--rx-font);color:var(--rx-text-muted);white-space:nowrap}
`;
const R = (n: number) => `R$ ${n.toLocaleString()}`;
type Row = PriceFacts & { id: number; itemType?: string };

const details = (ref: ItemRef) => rbx<Row>(`https://catalog.roblox.com/v1/catalog/items/${ref.id}/details?itemType=${ref.type}`, { ttl: 300_000, retry429: false });

async function itemPage(ref: ItemRef) {
  const box = await waitFor<HTMLElement>(".price-row-container .price-container-text, .price-container-text", 20_000);
  if (!box) return;
  const d = await details(ref).catch(() => null);
  if (!d || !isOffSaleDetails(d)) return;
  let price = previousPrice(d), deadline = d.offSaleDeadline, note = "";
  if (price === null && d.price == null && ref.type === "Asset") {
    const look = await rbx<unknown>("https://apis.roblox.com/look-api/v1/looks/purchase-details", { method: "POST", body: { assets: [{ id: ref.id }] }, ttl: 600_000, retry429: false }).catch(() => null);
    const bundle = parentBundle(look, ref.id);
    const b = bundle ? await details({ type: "Bundle", id: bundle }).catch(() => null) : null;
    if (b) { price = previousPrice(b); deadline = b.offSaleDeadline; note = " (as part of its bundle)"; }
  }
  if (price === null || box.querySelector(".rx-prev-line")) return;
  injectStyle("roxtra-prevprice", CSS);
  const at = lastOnSale(deadline);
  box.append(h("div", { class: "rx-prev-line", "data-rx": "prev" },
    at ? `Last on sale ${new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })} for ` : "Previous price: ",
    h("b", null, R(price)), note));
}

// ── cards ─────────────────────────────────────────────────────────────────────
const CARD = ".catalog-item-container, .item-card:not(.rx-card)";
const found = new Map<string, number | null>();
/** A card's price label that shows no Robux price (off sale, or nothing for sale). "Free" is left out by previousPrice (0). */
const unpriced = (card: Element) => {
  const label = card.querySelector(".item-card-price");
  return !!label && !label.querySelector("[class*=icon-robux],.rx-prev-card");
};
function paint(card: HTMLElement) {
  const p = found.get(card.dataset.rxPrev ?? "");
  const label = card.querySelector(".item-card-price");
  if (p == null || !label || label.querySelector(".rx-prev-card")) return;
  injectStyle("roxtra-prevprice", CSS);
  label.append(h("span", { class: "rx-prev-card", title: "Price before it went off sale" }, `was ${R(p)}`));
}

function cards(root: Element) {
  const queue = new Map<string, ItemRef>();
  let timer = 0;
  const flush = async () => {
    timer = 0;
    const refs = [...queue.values()].slice(0, 100);
    for (const r of refs) queue.delete(itemKey(r));
    const res = await rbx<{ data?: Row[] }>("https://catalog.roblox.com/v1/catalog/items/details", {
      method: "POST", body: { items: refs.map((r) => ({ itemType: r.type, id: r.id })) }, ttl: 300_000, retry429: false,
    }).catch(() => null);
    for (const r of refs) found.set(itemKey(r), previousPrice(res?.data?.find((d) => d.id === r.id && (d.itemType === "Bundle") === (r.type === "Bundle"))));
    root.querySelectorAll<HTMLElement>("[data-rx-prev]").forEach(paint);
    if (queue.size) timer = window.setTimeout(flush, 500);
  };
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const [type, id] = ((e.target as HTMLElement).dataset.rxPrev ?? "").split(":");
      if (id && !found.has(`${type}:${id}`)) queue.set(`${type}:${id}`, { type: type as ItemRef["type"], id: Number(id) });
    }
    if (queue.size && !timer) timer = window.setTimeout(flush, 300);
  }, { rootMargin: "200px 0px" });
  const scan = () => {
    for (const card of root.querySelectorAll<HTMLElement>(CARD)) {
      if (!unpriced(card)) { paint(card); continue; }
      const ref = cardItem(card.querySelector("a[href]")?.getAttribute("href"));
      const key = ref ? itemKey(ref) : "";
      if (card.dataset.rxPrev !== key) { card.dataset.rxPrev = key; if (ref) io.observe(card); }
      paint(card);
    }
  };
  scan();
  watchList(root, scan, 300);
}

async function main() {
  const s = await loadSettings();
  if (!s["items.previousPrice"]) return;
  const route = parseItemPath(location.pathname);
  if (route) void itemPage(route);
  const root = await waitFor("#content", 15_000);
  cards(root ?? document.body);
}

void main();
