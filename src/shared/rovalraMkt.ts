// Pure helpers for the Marketplace / item ports from RoValra (wave 2): hero banners, previous price, "owned since" for friends,
// the AI-thumbnail notice and the extra item attributes. No DOM, no network: unit tested in test/unit/rovalra-mkt.test.mjs.
// Adapted from RoValra (GPL-3.0) src/content/features/catalog/heroUnits.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/sitewide/PreviousPrice.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/about/thumbnailAiDisclosure.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/catalog/improvedAttributes.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const posId = (v: unknown): number => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// ── Marketplace hero banners (marketplace-widgets) ────────────────────────────
export const HERO_SIZE = "xLarge";
export type HeroItem = { id: number; type: "Asset" | "Bundle" };
export type Hero = { title: string; text: string; until: string; bg: number; cardBg: number; items: HeroItem[] };

/** The image asset id of a widget style's background for the theme ("light" / "dark"), 0 when there is none. */
export function backgroundAsset(style: unknown, theme: "light" | "dark"): number {
  const layers = isObj(style) && isObj(style.backgroundLayers) ? style.backgroundLayers : null;
  const list = layers ? layers[theme] ?? layers.default : null;
  if (!Array.isArray(list)) return 0;
  const layer = list.find((l) => isObj(l) && l.type === "ImageBackground") as Record<string, unknown> | undefined;
  const res = isObj(layer?.resourceIdentifier) ? layer.resourceIdentifier : null;
  const m = /^rbxassetid:\/\/(\d{1,20})$/.exec(str(res?.[HERO_SIZE] ?? res?.default, 60));
  return m ? posId(Number(m[1])) : 0;
}

export function parseHeroes(resp: unknown, theme: "light" | "dark"): Hero[] {
  const widgets = isObj(resp) && isObj(resp.widgets) ? Object.values(resp.widgets) : [];
  const out: Hero[] = [];
  for (const w of widgets) {
    if (!isObj(w) || w.type !== "HeroUnitWidget" || !Array.isArray(w.content)) continue;
    const t = isObj(w.template) ? w.template : {};
    const cols = isObj(t.previewColumns) ? posId(t.previewColumns[HERO_SIZE]) : 0;
    const items = w.content.flatMap((c): HeroItem[] => {
      const id = isObj(c) ? posId(c.id) : 0;
      return id ? [{ id, type: (c as Record<string, unknown>).type === "Bundle" ? "Bundle" : "Asset" }] : [];
    }).slice(0, Math.min(cols || 6, 8));
    if (!items.length) continue;
    out.push({
      title: str(t.localizedTitle || t.title, 80), text: str(t.localizedDescription, 240), until: str(t.availableUntil, 40),
      bg: backgroundAsset(t.widgetStyle, theme), cardBg: backgroundAsset(t.cardStyle, theme), items,
    });
    if (out.length >= 4) break;
  }
  return out;
}

// ── Previous price ────────────────────────────────────────────────────────────
export type PriceFacts = { price?: unknown; isOffSale?: unknown; priceStatus?: unknown; offSaleDeadline?: unknown; productSaleStatus?: unknown };
export const isOffSaleDetails = (d: PriceFacts | null | undefined) =>
  !!d && (d.isOffSale === true || d.priceStatus === "Off Sale" || Number(d.productSaleStatus) === 2);
/** The price an off-sale item was sold at. 1 is Roblox's placeholder on many retired items and 0 says nothing: both are dropped. */
export function previousPrice(d: PriceFacts | null | undefined): number | null {
  const p = d?.price;
  return isOffSaleDetails(d) && typeof p === "number" && Number.isSafeInteger(p) && p > 1 ? p : null;
}
/** The off-sale deadline as "last on sale" date: only a past date of the last 30 years (a future one means the sale is still running). */
export function lastOnSale(deadline: unknown, now = Date.now()): number | null {
  if (typeof deadline !== "string") return null;
  const t = Date.parse(deadline);
  return Number.isFinite(t) && t <= now && t > now - 30 * 365 * 86_400_000 ? t : null;
}
/** look-api purchase-details -> the bundle that contains `assetId`, or 0. */
export function parentBundle(look: unknown, assetId: number): number {
  const items = isObj(look) && isObj(look.look) && Array.isArray(look.look.items) ? look.look.items : [];
  const hit = items.find((i) => isObj(i) && i.itemType === "Bundle" && Array.isArray(i.assetsInBundle) && i.assetsInBundle.some((a) => isObj(a) && a.id === assetId));
  return isObj(hit) ? posId(hit.id) : 0;
}

// ── When a friend got an item (inventory v2 pages) ────────────────────────────
/** The earliest `created` of `assetId` in one `inventory/v2/users/{id}/inventory/{assetType}` page. */
export function acquiredIn(page: unknown, assetId: number): string | null {
  const rows = isObj(page) && Array.isArray(page.data) ? page.data : [];
  let best: string | null = null;
  for (const r of rows) {
    if (!isObj(r) || r.assetId !== assetId || typeof r.created !== "string" || !Number.isFinite(Date.parse(r.created))) continue;
    if (!best || Date.parse(r.created) < Date.parse(best)) best = r.created;
  }
  return best;
}

// ── AI-made thumbnails (Build) ────────────────────────────────────────────────
const STANDARD_NAMES = ["Personalized Thumbnail", "Asset Thumbnail", "_Image"];
const BUILD_SINCE = Date.UTC(2026, 0, 1);
export function mediaImageIds(resp: unknown, max = 5): number[] {
  const rows = isObj(resp) && Array.isArray(resp.data) ? resp.data : [];
  return rows.map((r) => (isObj(r) && r.assetType === "Image" ? posId(r.imageId) : 0)).filter(Boolean).slice(0, max);
}
/** RoValra's guess: an image with an unusual name, made this year or later and never edited after upload. An educated guess only. */
export function looksBuildMade(asset: unknown): boolean {
  if (!isObj(asset) || typeof asset.Name !== "string" || STANDARD_NAMES.some((n) => (asset.Name as string).includes(n))) return false;
  const created = Date.parse(String(asset.Created)), updated = Date.parse(String(asset.Updated));
  return Number.isFinite(created) && Number.isFinite(updated) && created >= BUILD_SINCE && updated - created <= 1000;
}

// ── Extra item attributes ─────────────────────────────────────────────────────
const CLASS_ATTRS: [string, string[]][] = [
  ["Particles", ["ParticleEmitter"]], ["Scripts", ["Script", "LocalScript", "ModuleScript"]], ["Fire", ["Fire"]], ["Sparkles", ["Sparkles"]],
  ["Smoke", ["Smoke"]], ["Sound", ["Sound"]], ["Light source", ["PointLight", "SpotLight", "SurfaceLight"]], ["Beam", ["Beam"]], ["Trail", ["Trail"]],
];
/** Asset types whose file is a model worth reading (RoValra's list). */
export const SCANNABLE = new Set([8, 17, 18, 19, 27, 28, 29, 30, 31, 41, 42, 43, 44, 45, 46, 47, 57, 58, 64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77, 79]);
export function classNamesOf(roots: { className: string; children: unknown[] }[]): Set<string> {
  const out = new Set<string>();
  const stack = [...roots];
  while (stack.length) {
    const n = stack.pop()!;
    out.add(n.className);
    stack.push(...(n.children as typeof roots));
  }
  return out;
}
export const attributesOf = (classes: Set<string>, shopOnly: boolean): string[] =>
  [...(shopOnly ? ["Can't be sold in experiences"] : []), ...CLASS_ATTRS.filter(([, cls]) => cls.some((c) => classes.has(c))).map(([label]) => label)];
export const shopOnly = (d: unknown) =>
  isObj(d) && (d.saleLocationType === "ShopOnly" || (isObj(d.saleLocation) && d.saleLocation.saleLocationType === "ShopOnly"));
