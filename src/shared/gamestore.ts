// Game store (passes + developer products), "total spent in this game" and private-server helpers. Pure logic, no DOM, no network.
// Unit tested in test/unit/gamestore.test.mjs.
// Adapted from RoValra (GPL-3.0) content/features/games/gamePassViewer.js, privateGames.js (fetchAllGamePasses, createPassCard), storeSaleFilter.js,
// DeveloperProductsSection.js (sort/search), privateserver.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { plusQuote, type Detected, type Tier } from "./plus";
import type { RawTx } from "./transactions";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const posInt = (v: unknown): number | null => { const n = num(v); return n !== null && Number.isInteger(n) && n > 0 ? n : null; };

// ── store items ──────────────────────────────────────────────────────────────
export type StoreKind = "pass" | "product";
export type StoreItem = {
  kind: StoreKind;
  /** Game pass id, or developer-product ProductId. */
  id: number;
  name: string;
  description: string;
  /** Current price in Robux for this viewer, null when off sale / no price. */
  price: number | null;
  /** Price before any discount (userBasePriceInRobux), null when unknown. */
  base: number | null;
  forSale: boolean;
  /** Logged-in only; always false for developer products (the API has no owned flag). */
  owned: boolean;
  iconId: number | null;
  /** Roblox's own per-viewer discount percent, or derived from price < base; null = none. */
  discountPct: number | null;
  /** Order Roblox returned it in. */
  index: number;
};

/**
 * Percent discount for a row. Roblox's `priceDiscountDetails` (camelCase on game passes, PriceDiscountDetails on developer products)
 * is an array; its element shape was never seen non-empty, so `percent`/`Percent` is read if present, and otherwise the discount
 * is derived from price vs userBasePriceInRobux (the 2 fields verified live). UNVERIFIED for non-empty arrays.
 */
export function discountPercent(details: unknown, price: number | null, base: number | null): number | null {
  if (Array.isArray(details) && details.length) {
    const d = rec(details[0]);
    const p = num(d?.percent ?? d?.Percent);
    if (p !== null && p > 0 && p <= 100) return p;
  }
  if (price !== null && base !== null && base > 0 && price >= 0 && price < base) return Math.round(((base - price) / base) * 1000) / 10;
  return null;
}

/** `GET apis.roblox.com/game-passes/v1/universes/{id}/game-passes?passView=Full` rows (shape verified live logged-out 2026-12-15). */
export function normalizePasses(raw: unknown): StoreItem[] {
  const out: StoreItem[] = [];
  const seen = new Set<number>();
  if (!Array.isArray(raw)) return out;
  for (const r0 of raw) {
    const r = rec(r0);
    const id = posInt(r?.id);
    if (!r || id === null || seen.has(id)) continue;
    seen.add(id);
    const forSale = r.isForSale === true;
    const price = forSale ? num(r.price) : null; // off-sale rows come back with price null
    const base = num(r.userBasePriceInRobux);
    out.push({
      kind: "pass", id, name: str(r.displayName) || str(r.name) || `Pass ${id}`, description: str(r.displayDescription) || str(r.description),
      price, base: forSale && base !== null && base > 0 ? base : price, forSale, owned: r.isOwned === true,
      iconId: posInt(r.displayIconImageAssetId), discountPct: forSale ? discountPercent(r.priceDiscountDetails, price, base) : null, index: out.length,
    });
  }
  return out;
}

/** `GET apis.roblox.com/developer-products/v2/universes/{id}/developerproducts` rows (PascalCase, verified live logged-out 2026-12-15). */
export function normalizeProducts(raw: unknown): StoreItem[] {
  const out: StoreItem[] = [];
  const seen = new Set<number>();
  if (!Array.isArray(raw)) return out;
  for (const r0 of raw) {
    const r = rec(r0);
    const id = posInt(r?.ProductId);
    if (!r || id === null || seen.has(id)) continue;
    seen.add(id);
    const forSale = r.IsForSale === true;
    const price = forSale ? num(r.PriceInRobux) : null;
    const base = num(r.UserBasePriceInRobux);
    out.push({
      kind: "product", id, name: str(r.DisplayName) || str(r.Name) || `Product ${id}`, description: str(r.DisplayDescription) || str(r.Description),
      price, base: forSale && base !== null && base > 0 ? base : price, forSale, owned: false,
      iconId: posInt(r.DisplayIconImageAssetId) ?? posInt(r.IconImageAssetId), discountPct: forSale ? discountPercent(r.PriceDiscountDetails, price, base) : null, index: out.length,
    });
  }
  return out;
}

/** Merge a later page into the list, dropping ids already present. */
export function mergeItems(base: readonly StoreItem[], more: readonly StoreItem[]): StoreItem[] {
  const seen = new Set(base.map((i) => i.id));
  const out = [...base];
  for (const m of more) if (!seen.has(m.id)) { seen.add(m.id); out.push({ ...m, index: out.length }); }
  return out;
}

// ── filter / sort ────────────────────────────────────────────────────────────
export type SaleMode = "all" | "onSale" | "offSale" | "discounted" | "owned";
export const SALE_MODES: SaleMode[] = ["all", "onSale", "offSale", "discounted", "owned"];

export function matchesSale(i: StoreItem, mode: SaleMode): boolean {
  switch (mode) {
    case "onSale": return i.forSale;
    case "offSale": return !i.forSale;
    case "discounted": return i.forSale && i.discountPct !== null;
    case "owned": return i.owned;
    default: return true;
  }
}

/** Every whitespace-separated term must appear in the name (case-insensitive), like RoValra's dev-product search. */
export function matchesTerm(i: StoreItem, term: string): boolean {
  const terms = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const n = i.name.toLowerCase();
  return terms.every((t) => n.includes(t));
}

export const filterItems = (list: readonly StoreItem[], mode: SaleMode, term: string): StoreItem[] => list.filter((i) => matchesSale(i, mode) && matchesTerm(i, term));

export type StoreSort = "default" | "priceAsc" | "priceDesc" | "nameAsc" | "nameDesc";
export const STORE_SORTS: StoreSort[] = ["default", "priceAsc", "priceDesc", "nameAsc", "nameDesc"];

/** Sorted copy (never mutates). Items without a price always go last for price sorts. Ties keep Roblox's order. */
export function sortItems(list: readonly StoreItem[], key: StoreSort): StoreItem[] {
  const out = [...list];
  const byIndex = (a: StoreItem, b: StoreItem) => a.index - b.index;
  const byName = (a: StoreItem, b: StoreItem) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
  if (key === "priceAsc" || key === "priceDesc") {
    const dir = key === "priceAsc" ? 1 : -1;
    out.sort((a, b) => {
      if (a.price === null && b.price === null) return byIndex(a, b);
      if (a.price === null) return 1;
      if (b.price === null) return -1;
      return a.price === b.price ? byIndex(a, b) : (a.price - b.price) * dir;
    });
  } else if (key === "nameAsc" || key === "nameDesc") {
    const dir = key === "nameAsc" ? 1 : -1;
    out.sort((a, b) => byName(a, b) * dir || byIndex(a, b));
  } else out.sort(byIndex);
  return out;
}

export type Counts = { total: number; onSale: number; offSale: number; discounted: number; owned: number };
export function countItems(list: readonly StoreItem[]): Counts {
  const c: Counts = { total: list.length, onSale: 0, offSale: 0, discounted: 0, owned: 0 };
  for (const i of list) { if (i.forSale) c.onSale++; else c.offSale++; if (i.forSale && i.discountPct !== null) c.discounted++; if (i.owned) c.owned++; }
  return c;
}

/**
 * With-Plus price for an item, using src/shared/plus.ts. A price Roblox already discounted for this viewer (price < base) is
 * never discounted a second time. Returns null when Plus does not apply (off sale, owned, free, over the cap) or there is no tier.
 */
export function plusFor(i: StoreItem, tier: Tier | null): { plus: number; save: number; pct: number; applied: boolean } | null {
  if (!tier || !i.forSale || i.price === null || i.owned) return null; // an owned pass is never bought again
  const already = i.base !== null && i.price < i.base;
  const detected: Detected | null = already ? { pct: i.discountPct ?? tier.pct, original: i.base, alreadyApplied: true } : null;
  return plusQuote({ price: i.price, tier, detected });
}

// ── total spent in this game ─────────────────────────────────────────────────
export type SpentCtx = { universeId: number; placeIds: readonly number[] };
export type SpentTotals = { total: number; count: number; pending: number; scanned: number; oldest: number | null; byItem: { name: string; count: number; total: number }[] };

/** A purchase row belongs to this game when details.place.universeId matches, or (no universeId on the row) its placeId is one of the game's. */
export function rowInGame(r: RawTx, ctx: SpentCtx): boolean {
  const p = r?.details?.place;
  if (!p) return false;
  if (typeof p.universeId === "number" && p.universeId > 0) return p.universeId === ctx.universeId;
  return typeof p.placeId === "number" && ctx.placeIds.includes(p.placeId);
}

/** Sum the Robux spent on `Purchase` rows tied to this game. Spent is always positive (the amount's sign is not relied on). Rows are de-duplicated by idHash/id. */
export function spentInGame(rows: readonly RawTx[], ctx: SpentCtx): SpentTotals {
  const seen = new Set<string>();
  const items = new Map<string, { name: string; count: number; total: number }>();
  const t: SpentTotals = { total: 0, count: 0, pending: 0, scanned: 0, oldest: null, byItem: [] };
  for (const r of rows) {
    if (!r || r.transactionType !== "Purchase") continue;
    const key = r.idHash || (r.id != null ? String(r.id) : "");
    if (key) { if (seen.has(key)) continue; seen.add(key); }
    t.scanned++;
    const at = Date.parse(r.created);
    if (Number.isFinite(at) && (t.oldest === null || at < t.oldest)) t.oldest = at;
    const amt = r.currency?.amount;
    if (!rowInGame(r, ctx) || typeof amt !== "number" || !Number.isFinite(amt)) continue;
    const spent = Math.abs(amt);
    t.total += spent; t.count++;
    if (r.isPending) t.pending++;
    const name = r.details?.name || "Unknown item";
    const e = items.get(name) ?? { name, count: 0, total: 0 };
    e.count++; e.total += spent; items.set(name, e);
  }
  t.byItem = [...items.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return t;
}

// ── private servers ──────────────────────────────────────────────────────────
export type PrivateRow = { vipServerId: number; name: string; ownerId: number | null; ownerName: string; playing: number; accessCode: string };

/**
 * Rows of `GET games/v1/games/{placeId}/private-servers` (wrapper verified live, row fields UNVERIFIED: taken from RoValra privateserver.js
 * which reads vipServerId, name, playing, owner{id,name}; accessCode from its data-access-code use).
 */
export function normalizePrivateRows(raw: unknown): PrivateRow[] {
  const out: PrivateRow[] = [];
  const seen = new Set<number>();
  if (!Array.isArray(raw)) return out;
  for (const r0 of raw) {
    const r = rec(r0);
    const id = posInt(r?.vipServerId ?? r?.id);
    if (!r || id === null || seen.has(id)) continue;
    seen.add(id);
    const o = rec(r.owner);
    out.push({ vipServerId: id, name: str(r.name) || `Private server ${id}`, ownerId: posInt(o?.id ?? r.ownerId), ownerName: str(o?.name ?? o?.displayName ?? r.ownerName), playing: num(r.playing) ?? 0, accessCode: str(r.accessCode) });
  }
  return out;
}

export const ownedRows = (rows: readonly PrivateRow[], viewerId: number | null): PrivateRow[] => (viewerId ? rows.filter((r) => r.ownerId === viewerId) : []);

export type VipDetails = {
  link: string;
  active: boolean | null;
  expired: boolean;
  /** ms since epoch, null when unknown. */
  expiresAt: number | null;
  price: number | null;
  /** true = renews, false = will lapse, null = unknown. */
  renews: boolean | null;
};

/**
 * `GET games/v1/vip-servers/{id}` (RoValra privateserver.js reads link, active, accessCode, subscription.expired; the rest of the
 * subscription fields come from Roblox's public VIP-server model and RoGold's private-servers schema). All UNVERIFIED logged in.
 */
export function normalizeVipDetails(raw: unknown): VipDetails | null {
  const r = rec(raw);
  if (!r) return null;
  const s = rec(r.subscription);
  const exp = Date.parse(str(s?.expirationDate ?? r.expirationDate));
  const renewFlag = s?.hasRecurringProfile ?? s?.willRenew ?? r.willRenew;
  return {
    link: str(r.link), active: typeof r.active === "boolean" ? r.active : null,
    expired: s?.expired === true || (s?.active === false && Number.isFinite(exp) && exp < Date.now()),
    expiresAt: Number.isFinite(exp) ? exp : null, price: num(s?.price ?? r.priceInRobux),
    renews: typeof renewFlag === "boolean" ? renewFlag : null,
  };
}

/** Only an https roblox.com game link is ever copied. */
export function safeInviteLink(link: string): string | null {
  try {
    const u = new URL(link);
    return u.protocol === "https:" && (u.hostname === "www.roblox.com" || u.hostname === "roblox.com") && /^\/games\//i.test(u.pathname) ? u.href : null;
  } catch { return null; }
}

/** Regenerating a link only makes sense for a live subscription that is allowed to join (RoValra disables it when inactive). */
export const canRegenerate = (d: VipDetails | null): boolean => !!d && !d.expired && d.active !== false;

export function renewalText(d: VipDetails | null, now: number, fmtDate: (ms: number) => string = (ms) => new Date(ms).toISOString().slice(0, 10)): string {
  if (!d) return "Details unavailable";
  if (d.expired) return d.expiresAt ? `Expired ${fmtDate(d.expiresAt)}` : "Expired";
  const price = d.price !== null && d.price > 0 ? ` for R$ ${d.price.toLocaleString("en-US")}` : "";
  if (d.expiresAt === null) return d.renews === false ? "Will not renew" : "Subscription active";
  if (d.expiresAt < now) return `Expired ${fmtDate(d.expiresAt)}`;
  return d.renews === false ? `Ends ${fmtDate(d.expiresAt)} (will not renew)` : `Renews ${fmtDate(d.expiresAt)}${price}`;
}
