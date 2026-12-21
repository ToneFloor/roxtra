// Recently equipped and recently added items, and the pictures for Roblox's tab names.
import { kindOf } from "./draft";
import { LAYERED_TYPES } from "./plan";
import { isObj, posInt } from "./types";

export type QuickItem = { id: number; name: string; typeId: number; typeName: string };
const named = (v: unknown, id: number) => (typeof v === "string" && v ? v : `#${id}`);
/** Assumed shape: {data:[{id,name,type:"Asset"|"Outfit",assetType:{id,name}}]}. Outfits are left out. */
export const RECENT_URL = "https://avatar.roblox.com/v1/recent-items/all/list";
export function parseRecent(raw: unknown): QuickItem[] {
  const rows: unknown = isObj(raw) ? raw["data"] : null;
  return (Array.isArray(rows) ? rows as unknown[] : []).flatMap((r) => {
    if (!isObj(r) || (r["type"] !== undefined && !/^asset$/i.test(String(r["type"])))) return [];
    const id = posInt(r["id"]), t = r["assetType"], kind = isObj(t) ? t["id"] : null;
    return id && isObj(t) && typeof kind === "number" ? [{ id, name: named(r["name"], id), typeId: kind, typeName: typeof t["name"] === "string" ? t["name"] : "Item" }] : [];
  });
}
export const ADDED_TYPES: readonly number[] = [8, 41, 42, 43, 44, 45, 46, 47, 57, 58, 2, 11, 12, ...LAYERED_TYPES, 17, 18, 79];
export function addedUrl(token?: string | null, types: readonly number[] = ADDED_TYPES): string {
  const q = new URLSearchParams({ sortOption: "recentAdded", pageLimit: "50" });
  types.forEach((t, i) => { q.set(`itemCategories[${i}].ItemType`, "1"); q.set(`itemCategories[${i}].ItemSubType`, String(t)); });
  if (token) q.set("pageToken", token);
  return `https://avatar.roblox.com/v1/avatar-inventory?${q}`;
}
export function parseAdded(raw: unknown, typeName: (t: number) => string = () => "Item"): { items: QuickItem[]; next: string | null } {
  const o = isObj(raw) ? raw : {}, rows = Array.isArray(o["avatarInventoryItems"]) ? o["avatarInventoryItems"] as unknown[] : [], next = o["nextPageToken"];
  return { next: typeof next === "string" && next ? next : null, items: rows.flatMap((r) => {
    const c = isObj(r) ? r["itemCategory"] : null, id = isObj(r) ? posInt(r["itemId"]) : null;
    return isObj(r) && isObj(c) && id && c["itemType"] === 1 && typeof c["itemSubType"] === "number" ? [{ id, name: named(r["itemName"], id), typeId: c["itemSubType"], typeName: typeName(c["itemSubType"]) }] : [];
  }) };
}
export const QUICK_FILTERS: readonly (readonly [string, string])[] = [["all", "All items"], ["accessories", "Accessories"], ["clothing", "Clothing"], ["body", "Body"], ["animations", "Animations"]];
export function filterQuick<T extends { id: number; name: string; typeId: number }>(items: readonly T[], q: string, filter: string): T[] {
  const s = q.trim().toLowerCase();
  return items.filter((i) => (filter === "all" || kindOf(i.typeId) === filter) && (!s || i.name.toLowerCase().includes(s) || String(i.id) === s));
}
const TABS: readonly (readonly [RegExp, string])[] = [[/^recent/, "recent"], [/^(avatars?|characters?|outfits?|creations?)$/, "outfits"], [/^body/, "body"], [/^make ?up/, "makeup"], [/^cloth/, "clothing"],
  [/^special/, "special"], [/^access/, "accessories"], [/^anim/, "animations"], [/^emote/, "emotes"], [/^background/, "backgrounds"]];
export const tabIcon = (label: string): string | null => TABS.find(([re]) => re.test(label.trim().toLowerCase()))?.[1] ?? null;
