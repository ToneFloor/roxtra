// Passes and developer products: reading, filtering, sorting. Pure.
// Adapted from RoValra (GPL-3.0) content/features/games/gamePassViewer.js, privateGames.js, storeSaleFilter.js, DeveloperProductsSection.js @284a706,
// https://github.com/NotValra/RoValra. Modified for Roxtra.
import { num, positiveId, rec, str, time } from "./read";

export type StoreItem = {
  kind: "pass" | "product"; id: number; name: string; description: string;
  /** Robux for this viewer; null when off sale. */
  price: number | null;
  /** Before any discount; null when unknown. */
  base: number | null;
  forSale: boolean;
  /** Always false for developer products: Roblox does not say. */
  owned: boolean;
  iconId: number | null; discountPct: number | null;
  /** Roblox's order. */
  index: number;
};

/** Roblox's own percentage when it sends one, else from price and base price. The shape of a filled `details` was never seen live. */
export function discountPercent(details: unknown, price: number | null, base: number | null): number | null {
  const d = Array.isArray(details) ? rec(details[0]) : null, p = num(d?.percent ?? d?.Percent);
  if (p !== null && p > 0 && p <= 100) return p;
  return price !== null && base !== null && base > 0 && price >= 0 && price < base ? Math.round(((base - price) / base) * 1000) / 10 : null;
}

type Fields = { id: string; names: readonly string[]; texts: readonly string[]; sale: string; price: string; base: string; cut: string; owned?: string; icons: readonly string[] };
const PASS: Fields = { id: "id", names: ["displayName", "name"], texts: ["displayDescription", "description"], sale: "isForSale", price: "price", base: "userBasePriceInRobux", cut: "priceDiscountDetails", owned: "isOwned", icons: ["displayIconImageAssetId"] };
const PRODUCT: Fields = { id: "ProductId", names: ["DisplayName", "Name"], texts: ["DisplayDescription", "Description"], sale: "IsForSale", price: "PriceInRobux", base: "UserBasePriceInRobux", cut: "PriceDiscountDetails", icons: ["DisplayIconImageAssetId", "IconImageAssetId"] };

function normalize(raw: unknown, kind: StoreItem["kind"], f: Fields): StoreItem[] {
  const out = new Map<number, StoreItem>();
  for (const x of Array.isArray(raw) ? raw : []) {
    const r = rec(x), id = typeof r?.[f.id] === "number" ? positiveId(r[f.id]) : null;
    if (!r || !id || out.has(id)) continue;
    const first = (keys: readonly string[]) => keys.map((k) => str(r[k])).find(Boolean) ?? "";
    const forSale = r[f.sale] === true, price = forSale ? num(r[f.price]) : null, base = num(r[f.base]);
    out.set(id, {
      kind, id, name: first(f.names) || `${kind === "pass" ? "Pass" : "Product"} ${id}`, description: first(f.texts), price,
      base: forSale && base !== null && base > 0 ? base : price, forSale, owned: f.owned !== undefined && r[f.owned] === true,
      iconId: f.icons.map((k) => positiveId(r[k])).find((n) => n !== null) ?? null, discountPct: forSale ? discountPercent(r[f.cut], price, base) : null, index: out.size,
    });
  }
  return [...out.values()];
}
/** `apis/game-passes/v1/universes/{id}/game-passes?passView=Full`. */
export const normalizePasses = (raw: unknown): StoreItem[] => normalize(raw, "pass", PASS);
/** `apis/developer-products/v2/universes/{id}/developerproducts`. The id is ProductId, not DeveloperProductId. */
export const normalizeProducts = (raw: unknown): StoreItem[] => normalize(raw, "product", PRODUCT);

/** Created and updated of one product; null when the answer has neither. */
export function normalizeProductDates(raw: unknown): { created: number | null; updated: number | null } | null {
  const r = rec(raw), created = time(r?.created), updated = time(r?.updated);
  return created === null && updated === null ? null : { created, updated };
}
/** A later page behind the list; ids already there are dropped. */
export function mergeItems(base: readonly StoreItem[], more: readonly StoreItem[]): StoreItem[] {
  const seen = new Set(base.map((i) => i.id)), out = [...base];
  for (const m of more) if (!seen.has(m.id)) { seen.add(m.id); out.push({ ...m, index: out.length }); }
  return out;
}

export type SaleMode = "all" | "onSale" | "offSale" | "discounted" | "owned";
export const matchesSale = (i: StoreItem, mode: SaleMode): boolean =>
  mode === "onSale" ? i.forSale : mode === "offSale" ? !i.forSale : mode === "discounted" ? i.forSale && i.discountPct !== null : mode === "owned" ? i.owned : true;
/** Every word must be in the name. */
export function matchesTerm(i: StoreItem, term: string): boolean {
  const name = i.name.toLowerCase();
  return term.toLowerCase().split(/\s+/).every((t) => name.includes(t));
}
export const filterItems = (list: readonly StoreItem[], mode: SaleMode, term: string): StoreItem[] => list.filter((i) => matchesSale(i, mode) && matchesTerm(i, term));

export type StoreSort = "default" | "priceAsc" | "priceDesc" | "nameAsc" | "nameDesc";
/** Sorted copy. No price: always last. The same price or name: Roblox's order. */
export function sortItems(list: readonly StoreItem[], key: StoreSort): StoreItem[] {
  const dir = key.endsWith("Desc") ? -1 : 1, place = (a: StoreItem, b: StoreItem) => a.index - b.index;
  if (key === "default") return [...list].sort(place);
  if (key.startsWith("name")) return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) * dir || place(a, b));
  return [...list].sort((a, b) => a.price === null || b.price === null ? Number(a.price === null) - Number(b.price === null) || place(a, b) : (a.price - b.price) * dir || place(a, b));
}

export type Counts = { total: number; onSale: number; offSale: number; discounted: number; owned: number };
export const countItems = (list: readonly StoreItem[]): Counts => {
  const n = (mode: SaleMode) => list.filter((i) => matchesSale(i, mode)).length;
  return { total: list.length, onSale: n("onSale"), offSale: n("offSale"), discounted: n("discounted"), owned: n("owned") };
};

/** Which of these elements stands for which item: by the pass id in its link, else by its whole text being the item's name.
 *  The first one wins; a name two items share is skipped, because a wrong price line is worse than none. Item id -> element index. */
export function matchCards(found: readonly { id: number | null; text: string }[], items: readonly StoreItem[]): Map<number, number> {
  const key = (s: string) => s.trim().toLowerCase(), out = new Map<number, number>(), ids = new Set(items.map((i) => i.id)), names = new Map<string, number | null>();
  for (const i of items) names.set(key(i.name), names.has(key(i.name)) ? null : i.id);
  found.forEach((c, at) => { if (c.id !== null && ids.has(c.id) && !out.has(c.id)) out.set(c.id, at); });
  found.forEach((c, at) => { const id = c.id === null ? names.get(key(c.text)) : null; if (id && !out.has(id)) out.set(id, at); });
  return out;
}

export type PassRecord = { name: string; description: string; /** null: off sale. */ price: number | null; iconId: number | null; placeId: number | null; maker: { id: number | null; name: string; type: "User" | "Group" } | null };
/** `apis/game-passes/v1/game-passes/{id}/product-info`. Throws when there is no such record. */
export function parsePassRecord(raw: unknown): PassRecord {
  const r = rec(raw), by = rec(r?.Creator), name = str(r?.Name).trim();
  if (!r || !name) throw new Error("Unreadable answer: no pass");
  return { name, description: str(r.Description).trim().slice(0, 1000), price: r.IsForSale === true ? num(r.PriceInRobux) : null, iconId: positiveId(r.IconImageAssetId), placeId: positiveId(r.PlaceId),
    maker: by && str(by.Name) ? { id: positiveId(by.CreatorTargetId), name: str(by.Name), type: by.CreatorType === "Group" ? "Group" : "User" } : null };
}
