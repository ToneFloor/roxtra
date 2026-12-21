// Lists, filters and links made from looks and outfits. Text in, text out.
import { isBodyPart, type CostAsset } from "./cost";
import type { Look } from "./types";

export type Split<T extends CostAsset> = { onlyOutfit: T[]; onlyWorn: T[]; shared: number };
export function diffAssets<T extends CostAsset>(outfit: readonly T[], worn: readonly T[]): Split<T> {
  const w = new Set(worn.map((a) => a.id)), o = new Set(outfit.map((a) => a.id));
  return { onlyOutfit: outfit.filter((a) => !w.has(a.id)), onlyWorn: worn.filter((a) => !o.has(a.id)), shared: outfit.filter((a) => w.has(a.id)).length };
}

type Named = { id: number; name: string };
/** By name always; by item only for outfits whose items are loaded. */
export function filterOutfits<O extends Named>(outfits: O[], query: string, items: ReadonlyMap<number, readonly Named[]>): O[] {
  const q = query.trim().toLowerCase();
  return !q ? outfits : outfits.filter((o) => o.name.toLowerCase().includes(q) || !!items.get(o.id)?.some((a) => a.name.toLowerCase().includes(q) || String(a.id) === q));
}

export const catalogUrl = (id: number): string => `https://www.roblox.com/catalog/${id}`;
export const itemLinksText = (assets: readonly { id: number; name: string; assetType: { name: string } }[]): string =>
  assets.map((a) => `${a.name} [${a.assetType.name}] ${catalogUrl(a.id)}`).join("\n");
/** One id per line, for a spreadsheet or a script. */
export const assetIdList = (assets: readonly CostAsset[]): string => [...new Set(assets.map((a) => a.id))].join("\n");
export const OPEN_ALL_MAX = 25;
export const openAllUrls = (assets: readonly CostAsset[], max = OPEN_ALL_MAX): string[] =>
  [...new Set(assets.filter((a) => !isBodyPart(a)).map((a) => a.id))].slice(0, max).map(catalogUrl);
/** The background worker opens nothing else. */
export const isOpenableCatalogUrl = (u: unknown): u is string => typeof u === "string" && /^https:\/\/www\.roblox\.com\/catalog\/\d{1,20}$/.test(u);

export type Scale = { height?: number; width?: number; head?: number; depth?: number; proportion?: number; bodyType?: number };
const pct = (n: number | undefined) => (typeof n === "number" ? `${Math.round(n * 100)}%` : "?");
export const scaleLabel = (s?: Scale | null): string => !s ? "" : `Height ${pct(s.height)} · Width ${pct(s.width)} · Head ${pct(s.head)} · Proportions ${pct(s.proportion)} · Body type ${pct(s.bodyType)}`;

export const assetIdsText = (look: Look): string => look.assets.map((a) => a.id).join(", ");
export const itemListText = (look: Look): string => look.assets.map((a) => `${a.name} (${a.assetType.name}) #${a.id}`).join("\n");
