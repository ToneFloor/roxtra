// Pure logic for the outfit gallery / avatar cost (no DOM, no network): classification of
// catalog rows, Robux totals, outfit-vs-worn diff, filtering, text exports.
//
// Why not just sum `price`? Catalog rows lie by omission: an off-sale item often carries `price: 0`
// (or none) and Limiteds carry the *Roblox shop* price (7) while really costing the resale price
// (1584). So every row is classified first and only classes that really cost Robux are summed.

export type PriceInfo = {
  id: number; name?: string; price?: number; lowestPrice?: number; lowestResalePrice?: number;
  priceStatus?: string; itemRestrictions?: string[]; isOffSale?: boolean;
};
export type CostAsset = { id: number; name?: string; assetType?: { id: number; name?: string } };

/** free = really free; onsale = buyable now; limited = Limited/Collectible (priced at the cheapest way to get it);
 *  offsale = not buyable and not a Limited; unknown = the catalog returned no row for it. */
export type ItemKind = "free" | "onsale" | "limited" | "offsale" | "unknown";
export type Priced = { kind: ItemKind; price: number | null };

const LIMITED = new Set(["Limited", "LimitedUnique", "Collectible"]);
const pos = (n: unknown): n is number => typeof n === "number" && n > 0;

export function classify(d?: PriceInfo | null): Priced {
  if (!d) return { kind: "unknown", price: null };
  const status = (d.priceStatus ?? "").toLowerCase();
  const offSale = d.isOffSale === true || /off\s*-?sale/.test(status);
  if (d.itemRestrictions?.some((r) => LIMITED.has(r))) {
    // cheapest real way to own it: the shop price (only while the shop still sells it) or the lowest resale listing
    const options = [offSale ? 0 : d.price, d.lowestResalePrice, d.lowestPrice].filter(pos);
    return { kind: "limited", price: options.length ? Math.min(...options) : null };
  }
  if (status === "free") return { kind: "free", price: 0 };
  if (offSale) return { kind: "offsale", price: null };       // price 0 / missing here is NOT "free"
  if (pos(d.price)) return { kind: "onsale", price: d.price };
  if (d.price === 0 && d.isOffSale === false) return { kind: "free", price: 0 }; // explicit "on sale for 0"
  return { kind: "offsale", price: null };                      // older rows: no price and no status = retired
}

/** Body parts (torso, arms, legs, head asset types 27-31) are not things you buy: keep them out of cost counts. */
export const isBodyPart = (a: CostAsset) => !!a.assetType && a.assetType.id >= 27 && a.assetType.id <= 31;

export type CostSummary = {
  /** Robux to own everything priced: on-sale prices + limiteds at their cheapest price. */
  total: number;
  onSaleTotal: number;
  limitedTotal: number;
  counts: { onSale: number; free: number; limited: number; limitedNoPrice: number; offSale: number; unknown: number };
  /** items counted (unique, body parts excluded) */
  n: number;
  /** false when some items could not be priced (off-sale, unknown or Limited with no listing): total is a lower bound */
  exact: boolean;
};

export function summarizeCost(assets: CostAsset[], details: Map<number, PriceInfo>): CostSummary {
  const s: CostSummary = {
    total: 0, onSaleTotal: 0, limitedTotal: 0, n: 0, exact: true,
    counts: { onSale: 0, free: 0, limited: 0, limitedNoPrice: 0, offSale: 0, unknown: 0 },
  };
  const seen = new Set<number>();
  for (const a of assets) {
    if (seen.has(a.id) || isBodyPart(a)) continue;
    seen.add(a.id);
    s.n++;
    const c = classify(details.get(a.id));
    switch (c.kind) {
      case "onsale": s.counts.onSale++; s.onSaleTotal += c.price!; break;
      case "free": s.counts.free++; break;
      case "limited":
        s.counts.limited++;
        if (c.price == null) s.counts.limitedNoPrice++; else s.limitedTotal += c.price;
        break;
      case "offsale": s.counts.offSale++; break;
      case "unknown": s.counts.unknown++; break;
    }
  }
  s.total = s.onSaleTotal + s.limitedTotal;
  s.exact = s.counts.offSale + s.counts.unknown + s.counts.limitedNoPrice === 0;
  return s;
}

const fmt = (n: number) => n.toLocaleString("en-US");
export const formatRobux = (n: number) => `R$ ${fmt(n)}`;

/** "R$ 1,234", "R$ 1,234+" when something could not be priced, or "" when nothing could be priced (callers show no price then; Roblox shows no such text). */
export const costLabel = (s: CostSummary) =>
  s.total === 0 && !s.exact ? "" : formatRobux(s.total) + (s.exact ? "" : "+");

/** Human breakdown, e.g. "4 on sale (R$ 120) · 2 Limited at resale (R$ 2,400) · 1 free · 3 off sale". */
export function costBreakdown(s: CostSummary): string {
  const c = s.counts, parts: string[] = [];
  if (c.onSale) parts.push(`${c.onSale} on sale (${formatRobux(s.onSaleTotal)})`);
  if (c.limited) parts.push(`${c.limited - c.limitedNoPrice} Limited at lowest resale (${formatRobux(s.limitedTotal)})` + (c.limitedNoPrice ? ` + ${c.limitedNoPrice} Limited with no listing` : ""));
  if (c.free) parts.push(`${c.free} free`);
  if (c.offSale) parts.push(`${c.offSale} off sale (not counted)`);
  if (c.unknown) parts.push(`${c.unknown} not found in the catalog (not counted)`);
  return parts.join(" · ") || "No priced items";
}

// ── Outfit vs worn ───────────────────────────────────────────────────────────
export type Diff<T extends CostAsset> = { onlyOutfit: T[]; onlyWorn: T[]; shared: number };
export function diffAssets<T extends CostAsset>(outfit: T[], worn: T[]): Diff<T> {
  const w = new Set(worn.map((a) => a.id)), o = new Set(outfit.map((a) => a.id));
  return {
    onlyOutfit: outfit.filter((a) => !w.has(a.id)),
    onlyWorn: worn.filter((a) => !o.has(a.id)),
    shared: outfit.filter((a) => w.has(a.id)).length,
  };
}

// ── Search / filter ──────────────────────────────────────────────────────────
export type OutfitLite = { id: number; name: string };
export type AssetLite = { id: number; name: string };

/** Name match is always available; item match only for outfits whose details are already loaded. */
export function filterOutfits<O extends OutfitLite>(outfits: O[], query: string, items: Map<number, AssetLite[]>): O[] {
  const q = query.trim().toLowerCase();
  if (!q) return outfits;
  return outfits.filter((o) => {
    if (o.name.toLowerCase().includes(q)) return true;
    const list = items.get(o.id);
    return !!list?.some((a) => a.name.toLowerCase().includes(q) || String(a.id) === q);
  });
}

// ── Text exports ─────────────────────────────────────────────────────────────
export const catalogUrl = (id: number) => `https://www.roblox.com/catalog/${id}`;

export const itemListText = (assets: (CostAsset & { name: string; assetType: { name: string } })[]) =>
  assets.map((a) => `${a.name} [${a.assetType.name}] ${catalogUrl(a.id)}`).join("\n");

/** One asset id per line (paste into a spreadsheet, a script or a bulk-lookup tool). */
export const assetIdList = (assets: CostAsset[]) => [...new Set(assets.map((a) => a.id))].join("\n");

export const OPEN_ALL_MAX = 25;
/** Catalog links worth opening (body parts skipped, deduped, capped). */
export function openAllUrls(assets: CostAsset[], max = OPEN_ALL_MAX): string[] {
  const ids = [...new Set(assets.filter((a) => !isBodyPart(a)).map((a) => a.id))];
  return ids.slice(0, max).map(catalogUrl);
}
/** Used by the background worker: only plain roblox.com catalog item links may be opened. */
export const isOpenableCatalogUrl = (u: unknown): u is string =>
  typeof u === "string" && /^https:\/\/www\.roblox\.com\/catalog\/\d{1,20}$/.test(u);

// ── Scale ────────────────────────────────────────────────────────────────────
export type Scale = { height?: number; width?: number; head?: number; depth?: number; proportion?: number; bodyType?: number };
const pct = (n: number | undefined) => (typeof n === "number" ? `${Math.round(n * 100)}%` : "?");
/** Roblox avatar scales are fractions (1 = 100%); proportion and bodyType are 0-100% sliders. */
export function scaleLabel(sc?: Scale | null): string {
  if (!sc) return "";
  return `Height ${pct(sc.height)} · Width ${pct(sc.width)} · Head ${pct(sc.head)} · Proportions ${pct(sc.proportion)} · Body type ${pct(sc.bodyType)}`;
}
