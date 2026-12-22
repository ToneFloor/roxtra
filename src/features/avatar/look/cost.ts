// What a look costs. Catalog rows can't just be added up: an off-sale item often says price 0, and a Limited says the old shop price (7)
// while it really costs the resale price (1584). So every row gets a kind first, and only kinds that cost Robux are counted.
export type PriceInfo = {
  id?: number; name?: string; price?: number; lowestPrice?: number; lowestResalePrice?: number;
  priceStatus?: string; itemRestrictions?: string[]; isOffSale?: boolean;
};
export type CostAsset = { id: number; name?: string; assetType?: { id: number; name?: string } };
/** free: really free. onsale: can be bought now. limited: the cheapest way to own it. offsale: can't be bought. unknown: no catalog row. */
export type ItemKind = "free" | "onsale" | "limited" | "offsale" | "unknown";
export type Priced = { kind: ItemKind; price: number | null };

const LIMITED = new Set(["Limited", "LimitedUnique", "Collectible"]);
const pos = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
export const isLimitedInfo = (d?: PriceInfo | null): boolean => !!d?.itemRestrictions?.some((r) => LIMITED.has(r));

export function classify(d?: PriceInfo | null): Priced {
  if (!d) return { kind: "unknown", price: null };
  const status = (d.priceStatus ?? "").toLowerCase();
  const offSale = d.isOffSale === true || /off\s*-?sale/.test(status);
  if (isLimitedInfo(d)) {
    const options = [offSale ? 0 : d.price, d.lowestResalePrice, d.lowestPrice].filter(pos);
    return { kind: "limited", price: options.length ? Math.min(...options) : null };
  }
  if (status === "free") return { kind: "free", price: 0 };
  if (offSale) return { kind: "offsale", price: null };
  if (pos(d.price)) return { kind: "onsale", price: d.price };
  if (d.price === 0 && d.isOffSale === false) return { kind: "free", price: 0 };
  return { kind: "offsale", price: null }; // old rows: no price and no status means retired
}

/** Torso, arms and legs (27-31) are not things you buy one by one: not counted. */
export const isBodyPart = (a: CostAsset): boolean => !!a.assetType && a.assetType.id >= 27 && a.assetType.id <= 31;

export type CostSummary = {
  total: number; onSaleTotal: number; limitedTotal: number;
  counts: { onSale: number; free: number; limited: number; limitedNoPrice: number; offSale: number; unknown: number };
  /** Items counted: each one once, without body parts. */
  n: number;
  /** false: something has no price we know, so `total` is only the least it costs. */
  exact: boolean;
};
export function summarizeCost(assets: readonly CostAsset[], details: ReadonlyMap<number, PriceInfo>): CostSummary {
  const counts = { onSale: 0, free: 0, limited: 0, limitedNoPrice: 0, offSale: 0, unknown: 0 }, seen = new Set<number>();
  let onSaleTotal = 0, limitedTotal = 0;
  for (const a of assets) {
    if (seen.has(a.id) || isBodyPart(a)) continue;
    seen.add(a.id);
    const { kind, price } = classify(details.get(a.id));
    if (kind === "onsale") { counts.onSale++; onSaleTotal += price ?? 0; }
    else if (kind === "limited") { counts.limited++; if (price === null) counts.limitedNoPrice++; else limitedTotal += price; }
    else if (kind === "free") counts.free++;
    else if (kind === "offsale") counts.offSale++;
    else counts.unknown++;
  }
  return { total: onSaleTotal + limitedTotal, onSaleTotal, limitedTotal, counts, n: seen.size, exact: counts.offSale + counts.unknown + counts.limitedNoPrice === 0 };
}

export const formatRobux = (n: number): string => `R$ ${n.toLocaleString("en-US")}`;
/** "R$ 1,234", "R$ 1,234+" when something has no known price, "" when nothing has one (then show no price at all). */
export const costLabel = (s: CostSummary): string => s.total === 0 && !s.exact ? "" : formatRobux(s.total) + (s.exact ? "" : "+");
export function costBreakdown(s: CostSummary): string {
  const c = s.counts, parts: string[] = [];
  if (c.onSale) parts.push(`${c.onSale} on sale (${formatRobux(s.onSaleTotal)})`);
  if (c.limited) parts.push(`${c.limited - c.limitedNoPrice} Limited at lowest resale (${formatRobux(s.limitedTotal)})` + (c.limitedNoPrice ? ` + ${c.limitedNoPrice} Limited with no listing` : ""));
  if (c.free) parts.push(`${c.free} free`);
  if (c.offSale) parts.push(`${c.offSale} off sale (not counted)`);
  if (c.unknown) parts.push(`${c.unknown} not found in the catalog (not counted)`);
  return parts.join(" · ") || "No priced items";
}

export type Cost = { total: number; paid: number; limited: number; free: number; offSale: number; unknown: number; limitedNoListing: number; exact: boolean; text: string };
export function costOf(assets: readonly CostAsset[], details: ReadonlyMap<number, PriceInfo>): Cost {
  const s = summarizeCost(assets, details);
  return { total: s.total, paid: s.onSaleTotal, limited: s.limitedTotal, free: s.counts.free, offSale: s.counts.offSale, unknown: s.counts.unknown, limitedNoListing: s.counts.limitedNoPrice, exact: s.exact, text: costBreakdown(s) };
}
export type ValueLine = { id: number; name: string; value: number; source: "rap" | "resale" | "none" };
/** Value of the Limiteds in a look: RAP where Roblox has one, else the cheapest listing. */
export function limitedValue(assets: readonly { id: number; name: string }[], details: ReadonlyMap<number, PriceInfo>, rap: ReadonlyMap<number, number>): { total: number; lines: ValueLine[] } {
  const lines = assets.filter((a) => isLimitedInfo(details.get(a.id))).map(({ id, name }): ValueLine => {
    const r = rap.get(id), p = classify(details.get(id)).price;
    return pos(r) ? { id, name, value: r, source: "rap" } : p ? { id, name, value: p, source: "resale" } : { id, name, value: 0, source: "none" };
  });
  return { total: lines.reduce((s, l) => s + l.value, 0), lines };
}
