// Lists, filters and links made from looks and outfits. Text in, text out.
import { EDITABLE_SCALES } from "./body";
import { isBodyPart, type CostAsset } from "./cost";
import { SCALE_LABEL } from "./groups";
import type { Look } from "./types";

export type Split<T extends CostAsset> = { onlyOutfit: T[]; onlyWorn: T[]; shared: number };
export function diffAssets<T extends CostAsset>(outfit: readonly T[], worn: readonly T[]): Split<T> {
  const w = new Set(worn.map((a) => a.id)), o = new Set(outfit.map((a) => a.id));
  return { onlyOutfit: outfit.filter((a) => !w.has(a.id)), onlyWorn: worn.filter((a) => !o.has(a.id)), shared: outfit.filter((a) => w.has(a.id)).length };
}

/** `items`: what is in the outfits loaded so far. The others are searched by name only. */
export function filterOutfits<T extends { id: number; name: string }>(outfits: readonly T[], query: string, items: ReadonlyMap<number, readonly { id: number; name: string }[]>): T[] {
  const q = query.trim().toLowerCase(), has = (name: string) => name.toLowerCase().includes(q);
  return outfits.filter((o) => has(o.name) || items.get(o.id)?.some((a) => has(a.name) || String(a.id) === q));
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
/** "Height 105% · Width 90% · ...", "?" for a size we don't have, "" without any. */
export function scaleLabel(s?: Scale | null): string {
  const known = EDITABLE_SCALES.map((k) => ({ k, v: s?.[k] }));
  return known.some((x) => Number.isFinite(x.v)) ? known.map(({ k, v }) => `${SCALE_LABEL[k]} ${Number.isFinite(v) ? `${Math.round(v! * 100)}%` : "?"}`).join(" · ") : "";
}

/** parseRefs (refs.ts) reads this back. */
export const assetIdsText = (look: Look): string => look.assets.map((a) => a.id).join(", ");
export const itemListText = (look: Look): string => look.assets.map((a) => `${a.name} [${a.assetType.name}] ${a.id}`).join("\n");
