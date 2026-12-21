// Pure logic for the RoValra wave 2 "avcr" ports (avatar editor helpers, Creator Hub tools, profile age check). No DOM, no chrome.*.
// Adapted from RoValra (GPL-3.0) src/content/features/avatar/filters.js, features/create.roblox.com/animatedImageDownload.js,
// features/create.roblox.com/versionHistoryDownload.js and features/profile/header/ageVerificationBadge.js @4c2206d.

export type GridFilters = { creator: string; min: number | null; max: number | null; sale: "all" | "on" | "off"; limited: boolean };
export const NO_FILTERS: GridFilters = { creator: "", min: null, max: null, sale: "all", limited: false };
export const filtersActive = (f: GridFilters): boolean => !!f.creator.trim() || f.min !== null || f.max !== null || f.sale !== "all" || f.limited;

/** Every word of `term` appears in `name`, in any order, ignoring case. */
export function matchesSearch(name: string, term: string): boolean {
  const n = name.toLocaleLowerCase();
  return term.toLocaleLowerCase().split(/\s+/).filter(Boolean).every((w) => n.includes(w));
}

/** "" and anything that is not a whole number >= 0 mean "no limit". */
export const priceInput = (v: string): number | null => (/^\s*\d{1,12}\s*$/.test(v) ? Number(v) : null);

export type ItemFacts = { creator: string; price: number | null; onSale: boolean; limited: boolean };
export type ItemRef = { itemType: "Asset" | "Bundle"; id: number };
export const itemKey = (r: ItemRef): string => r.itemType + ":" + r.id;

/** catalog.roblox.com/v1/catalog/items/details -> facts per "Asset:123" / "Bundle:45". */
export function parseItemFacts(json: unknown): Map<string, ItemFacts> {
  const out = new Map<string, ItemFacts>();
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return out;
  for (const r of data as Record<string, unknown>[]) {
    const id = Number(r?.id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const restrictions = Array.isArray(r.itemRestrictions) ? r.itemRestrictions.map(String) : [];
    const limited = restrictions.some((x) => x === "Limited" || x === "LimitedUnique" || x === "Collectible");
    const status = String(r.priceStatus ?? "");
    const onSale = r.isOffSale !== true && !/off\s*sale|no resellers/i.test(status);
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
    const price = status === "Free" ? 0 : limited ? n(r.lowestPrice) ?? n(r.price) : n(r.price);
    out.set(itemKey({ itemType: r.itemType === "Bundle" ? "Bundle" : "Asset", id }), {
      creator: String(r.creatorName ?? ""), price, onSale, limited,
    });
  }
  return out;
}

/** Items with unknown facts (outfits, or Roblox gave no details) are hidden while a filter is on: nothing can be said about them. */
export function passesFilters(facts: ItemFacts | undefined, f: GridFilters): boolean {
  if (!filtersActive(f)) return true;
  if (!facts) return false;
  if (f.creator.trim() && !facts.creator.toLocaleLowerCase().includes(f.creator.trim().toLocaleLowerCase())) return false;
  if (f.sale === "on" && !facts.onSale) return false;
  if (f.sale === "off" && facts.onSale) return false;
  if (f.limited && !facts.limited) return false;
  if (f.min !== null || f.max !== null) {
    if (facts.price === null) return false;
    if (f.min !== null && facts.price < f.min) return false;
    if (f.max !== null && facts.price > f.max) return false;
  }
  return true;
}

// ── animated images (asset type 95) ──
export const ANIMATED_IMAGE_TYPE = 95;
export type Frame = { sheet: number; x: number; y: number; w: number; h: number; ms: number };
const MAX_FRAMES = 512, MAX_SHEETS = 16, MAX_SIDE = 2048;

/** The AnimatedImage manifest (JSON asset file) -> the frames of its first clip. null when it is not one, or is unreasonably big. */
export function parseAnimation(text: string): Frame[] | null {
  let m: { clips?: { frames?: { index?: unknown; duration?: unknown }[] }[]; frames?: { asset?: unknown; rect?: unknown }[] };
  try { m = JSON.parse(text); } catch { return null; }
  const clip = m?.clips?.[0]?.frames;
  if (!Array.isArray(clip) || !Array.isArray(m.frames) || !clip.length || clip.length > MAX_FRAMES) return null;
  const out: Frame[] = [];
  const sheets = new Set<number>();
  for (const c of clip) {
    const f = m.frames[Number(c?.index)];
    const sheet = Number(/^rbxassetid:\/\/(\d{1,20})$/.exec(String(f?.asset ?? ""))?.[1] ?? 0);
    const r = Array.isArray(f?.rect) ? f.rect.map(Number) : [];
    const [x, y, x1, y1] = r;
    if (!sheet || r.length !== 4 || !r.every(Number.isFinite) || x < 0 || y < 0 || x1 - x <= 0 || y1 - y <= 0 || x1 - x > MAX_SIDE || y1 - y > MAX_SIDE) return null;
    sheets.add(sheet);
    const ms = Number(c?.duration);
    out.push({ sheet, x, y, w: x1 - x, h: y1 - y, ms: Number.isFinite(ms) ? Math.min(10_000, Math.max(20, ms)) : 100 });
  }
  return sheets.size > MAX_SHEETS ? null : out;
}

// ── Creator Hub place version history ──
export const versionPlaceId = (path: string): number => Number(/^\/dashboard\/creations\/experiences\/\d+\/places\/(\d{1,20})\/(?:[^?#]*\/)?version-history/.exec(path)?.[1] ?? 0);
/** The version number in a history row's first cell ("12", "v12", "12 Published"). Grouped thousands ("1,234") count as one number. */
export const versionNumber = (cell: string): number => Number(/^\s*(?:v(?:ersion)?\s*)?(\d{1,3}(?:,\d{3})+|\d+)/i.exec(cell)?.[1].replace(/,/g, "") ?? 0);
export const placeFileName = (name: string, version: number): string => {
  const clean = name.replace(/[^A-Za-z0-9 _-]/g, "").trim().replace(/\s+/g, "-").slice(0, 80);
  return `${clean || "place"}-v${version}`;
};

// ── age check badge ──
/** Roblox's free reward items for completing the age check (the signal RoValra reads). Owning either one means checked. */
export const AGE_CHECK_ITEMS = [119934643965525, 121199209890990];
/** true: owns one. false: both answered "no". null: unknown (private inventory, error): show nothing. */
export const ageChecked = (answers: unknown[]): boolean | null => (answers.includes(true) ? true : answers.length && answers.every((a) => a === false) ? false : null);
