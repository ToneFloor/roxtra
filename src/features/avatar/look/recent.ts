// "Recently equipped" and "Recently added": the addresses, Roblox's answers as items, search and filter. Also which picture a tab of Roblox gets.
import { kindOf } from "./draft";
import { isAccessory, LAYERED_TYPES } from "./plan";
import { isObj, posInt } from "./types";

export type QuickItem = { id: number; name: string; typeId: number; typeName: string };

const said = (v: unknown): string => typeof v === "string" ? v.trim() : "";
const item = (rawId: unknown, name: unknown, rawType: unknown, typeName: (t: number) => unknown): QuickItem[] => {
  const id = posInt(rawId), typeId = posInt(rawType);
  return id && typeId ? [{ id, name: said(name) || `#${id}`, typeId, typeName: said(typeName(typeId)) || "Item" }] : [];
};
const rows = (raw: unknown, key: string): Record<string, unknown>[] => { const l = isObj(raw) ? raw[key] : null; return Array.isArray(l) ? l.filter(isObj) : []; };

export const RECENT_URL = "https://avatar.roblox.com/v1/recent-items/all/list";
export const parseRecent = (raw: unknown): QuickItem[] => rows(raw, "data").flatMap((r) => {
  const type = isObj(r.assetType) ? r.assetType : {};
  return (said(r.type) || "asset").toLowerCase() === "asset" ? item(r.id, r.name, type.id, () => type.name) : [];
});

/** Classic heads and faces, brows, lashes and moods (17, 18, 76, 77, 78) are missing: Roblox leaves them out of this list.
 * Ears, eyes and poses (57, 58, 56) too: with one of them in it Roblox refuses the whole request, 400 "Found invalid asset type" (24 December 2026). */
export const ADDED_TYPES: readonly number[] = [
  2, 11, 12, ...LAYERED_TYPES, // clothing
  ...Array.from({ length: 90 }, (_, t) => t).filter(isAccessory),
  79, 27, 28, 29, 30, 31, 88, 89, 90, // head, body parts, makeup
  48, 50, 51, 52, 53, 54, 55, 61, 92, // animations, emotes, backgrounds
];
/** 100 a page: known to work (features/items/owned.ts). */
export function addedUrl(token?: string | null, types: readonly number[] = ADDED_TYPES): string {
  const kinds = types.flatMap((type, i) => [[`itemCategories[${i}].ItemType`, "1"], [`itemCategories[${i}].ItemSubType`, `${type}`]]);
  const page = token ? [["pageToken", token]] : [];
  return "https://avatar.roblox.com/v1/avatar-inventory?" + new URLSearchParams([["sortOption", "recentAdded"], ["pageLimit", "100"], ...kinds, ...page]);
}
export function parseAdded(raw: unknown, typeName: (typeId: number) => string = () => "Item"): { items: QuickItem[]; next: string | null } {
  const items = rows(raw, "avatarInventoryItems").flatMap((r) => {
    const kind = isObj(r.itemCategory) ? r.itemCategory : {};
    return kind.itemType === 1 ? item(r.itemId, r.itemName, kind.itemSubType, typeName) : []; // 2: an outfit
  });
  return { items, next: isObj(raw) && said(raw.nextPageToken) || null };
}

export const QUICK_FILTERS: readonly (readonly [value: string, label: string])[] = [["all", "All kinds"], ["clothing", "Clothing"], ["accessories", "Accessories"], ["body", "Body"], ["animations", "Animations"]];
export function filterQuick<T extends Pick<QuickItem, "id" | "name" | "typeId">>(items: readonly T[], query: string, filter: string): T[] {
  const wanted = query.trim().toLowerCase(), ofKind = filter === "all" ? items : items.filter(({ typeId }) => filter === kindOf(typeId));
  return ofKind.filter(({ id, name }) => `${id}` === wanted || name.toLowerCase().includes(wanted)); // every name holds the empty text
}

const PEOPLE = new Set(["avatar", "character", "creation", "outfit"]);
/** How a label begins, by picture. */
const BEGINS: Record<string, readonly string[]> = {
  accessories: ["access"], animations: ["anim"], backgrounds: ["background"], body: ["body"], clothing: ["cloth"],
  emotes: ["emote"], makeup: ["makeup", "make up"], recent: ["recent"], special: ["special"],
};
/** A name in staged/tabicons.ts. */
export function tabIcon(label: string): string | null {
  const text = label.trim().toLowerCase();
  if (PEOPLE.has(text.replace(/s$/, ""))) return "avatars";
  return Object.keys(BEGINS).find((picture) => BEGINS[picture]!.some((begin) => text.startsWith(begin))) ?? null;
}
