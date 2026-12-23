// Passes and developer products: Roblox's answers in one shape, filters, order, counts, and which of Roblox's cards is which pass. Pure.
import { clip, count, num, positiveId, rec, str, time, type Rec } from "./read";

export type StoreItem = {
  kind: "pass" | "product"; id: number; name: string; description: string;
  /** What you pay, and what it costs without a discount. null: not for sale. 0: free. */
  price: number | null; base: number | null;
  forSale: boolean; owned: boolean; iconId: number | null; discountPct: number | null;
  /** Its place in Roblox's order. */
  index: number;
};
export type SaleMode = "all" | "onSale" | "offSale" | "discounted" | "owned";
export type StoreSort = "default" | "priceAsc" | "priceDesc" | "nameAsc" | "nameDesc";
export type Counts = { total: number; onSale: number; offSale: number; discounted: number; owned: number };
export type PassRecord = { name: string; description: string; price: number | null; iconId: number | null; placeId: number | null; maker: { id: number | null; name: string; type: "User" | "Group" } | null };

/** Roblox's own percentage when it sends a sensible one, else from the two prices. */
export function discountPercent(details: unknown, price: number | null, base: number | null): number | null {
  const first = rec(Array.isArray(details) ? details[0] : null), said = num(first?.percent ?? first?.Percent);
  if (said !== null && said > 0 && said <= 100) return said;
  return price !== null && base !== null && price < base ? Math.round((1 - price / base) * 1000) / 10 : null;
}

type Read = Omit<StoreItem, "index" | "base" | "discountPct" | "id"> & { id: unknown; base: number | null; details: unknown };
function normalize(raw: unknown, read: (r: Rec) => Read): StoreItem[] {
  const out = new Map<number, StoreItem>();
  for (const row of Array.isArray(raw) ? raw : []) {
    const r = rec(row), i = r && read(r), id = typeof i?.id === "number" ? positiveId(i.id) : null; // an id in text means another kind of answer
    if (!i || !id || out.has(id)) continue;
    const { details, ...item } = i, price = i.forSale ? i.price : null, base = !i.forSale ? null : i.base ? i.base : price;
    out.set(id, { ...item, id, name: i.name || `${i.kind === "pass" ? "Pass" : "Product"} ${id}`, price, base, discountPct: i.forSale ? discountPercent(details, price, base) : null, index: out.size });
  }
  return [...out.values()];
}
export const normalizePasses = (raw: unknown): StoreItem[] => normalize(raw, (r) => ({
  kind: "pass", id: r.id, name: str(r.displayName) || str(r.name), description: str(r.displayDescription) || str(r.description),
  price: count(r.price), base: count(r.userBasePriceInRobux), details: r.priceDiscountDetails, forSale: r.isForSale === true, owned: r.isOwned === true, iconId: positiveId(r.displayIconImageAssetId),
}));
/** Never by DeveloperProductId: that is another number. */
export const normalizeProducts = (raw: unknown): StoreItem[] => normalize(raw, (r) => ({
  kind: "product", id: r.ProductId, name: str(r.DisplayName) || str(r.Name), description: str(r.DisplayDescription) || str(r.Description),
  price: count(r.PriceInRobux), base: count(r.UserBasePriceInRobux), details: r.PriceDiscountDetails, forSale: r.IsForSale === true, owned: false, iconId: positiveId(r.DisplayIconImageAssetId) ?? positiveId(r.IconImageAssetId),
}));
export function normalizeProductDates(raw: unknown): { created: number | null; updated: number | null } | null {
  const r = rec(raw), created = time(r?.created), updated = time(r?.updated);
  return created === null && updated === null ? null : { created, updated };
}
/** A later page behind the ones before it. */
export function mergeItems(base: readonly StoreItem[], more: readonly StoreItem[]): StoreItem[] {
  const have = new Set(base.map((i) => i.id));
  return [...base, ...more.filter((i) => !have.has(i.id))].map((i, index) => ({ ...i, index }));
}

const SALE: Record<SaleMode, (i: StoreItem) => boolean> = { all: () => true, onSale: (i) => i.forSale, offSale: (i) => !i.forSale, discounted: (i) => i.forSale && i.discountPct !== null, owned: (i) => i.owned };
export const matchesSale = (i: StoreItem, mode: SaleMode): boolean => SALE[mode](i);
/** Every word of it, in any order. */
export const matchesTerm = (i: StoreItem, term: string): boolean => { const name = i.name.toLowerCase(); return term.toLowerCase().split(/\s+/).every((w) => name.includes(w)); };
export const filterItems = (list: readonly StoreItem[], mode: SaleMode, term: string): StoreItem[] => list.filter((i) => matchesSale(i, mode) && matchesTerm(i, term));

export function sortItems(list: readonly StoreItem[], key: StoreSort): StoreItem[] {
  const names = new Intl.Collator(undefined, { sensitivity: "base", numeric: true }), dir = key.endsWith("Desc") ? -1 : 1;
  return [...list].sort((a, b) => {
    if (key === "nameAsc" || key === "nameDesc") return dir * names.compare(a.name, b.name) || a.index - b.index;
    if (key === "default" || a.price === b.price) return a.index - b.index;
    return a.price === null ? 1 : b.price === null ? -1 : dir * (a.price - b.price); // no price: last, both ways
  });
}
export const countItems = (list: readonly StoreItem[]): Counts => {
  const n = (mode: SaleMode) => list.filter(SALE[mode]).length;
  return { total: list.length, onSale: n("onSale"), offSale: n("offSale"), discounted: n("discounted"), owned: n("owned") };
};

/** Item id to the place in `found` of the element that shows it. By its link, else by a name only one item on sale has: a wrong price line is worse than none.
 *  Not by the name of one that is off sale: Roblox doesn't list those, and big games sell products under the names of their old passes. */
export function matchCards(found: readonly { id: number | null; text: string }[], items: readonly StoreItem[]): Map<number, number> {
  const out = new Map<number, number>(), ids = new Set(items.map((i) => i.id)), flat = (s: string) => s.trim().toLowerCase(), named = new Map<string, number | null>();
  for (const i of items) if (i.forSale) named.set(flat(i.name), named.has(flat(i.name)) ? null : i.id);
  const take = (id: number | null | undefined, at: number) => { if (id && ids.has(id) && !out.has(id)) out.set(id, at); };
  found.forEach((f, at) => take(f.id, at));
  found.forEach((f, at) => { if (f.id === null) take(named.get(flat(f.text)), at); });
  return out;
}

/** `game-passes/v1/game-passes/{id}/product-info`: what anybody may know about a pass. */
export function parsePassRecord(raw: unknown): PassRecord {
  const r = rec(raw), name = str(r?.Name).trim(), c = rec(r?.Creator), by = str(c?.Name).trim();
  if (!r || !name) throw new Error("Unreadable answer: no pass");
  return {
    name, description: clip(str(r.Description).trim(), 600), // about ten lines on the card
    price: r.IsForSale === true ? count(r.PriceInRobux) : null, iconId: positiveId(r.IconImageAssetId), placeId: positiveId(r.PlaceId),
    maker: by ? { id: positiveId(c?.CreatorTargetId), name: by, type: c?.CreatorType === "Group" ? "Group" : "User" } : null,
  };
}
