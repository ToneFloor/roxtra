// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (outfit roller ~8190-8274).
// The viewer's own items: paging, filters, and the outfit roller.
import { needId, type WAsset } from "./types";

export type OwnedItem = { id: number; name: string; typeId: number; typeName: string; creator?: string };
export type ItemFilter = { q: string; /** 0: all. */ typeId: number; creator: string };
export function filterItems(items: readonly OwnedItem[], f: ItemFilter): OwnedItem[] {
  const q = f.q.trim().toLowerCase(), by = f.creator.trim().toLowerCase();
  return items.filter((i) => (!f.typeId || i.typeId === f.typeId) && (!q || i.name.toLowerCase().includes(q) || String(i.id) === q) && (!by || (i.creator ?? "").toLowerCase().includes(by)));
}
/** Pages read without a press on "Load more". */
export const MAX_AUTO_PAGES = 2, INVENTORY_PAGE = 50;
export const autoLoadAllowed = (pages: number): boolean => pages < MAX_AUTO_PAGES;
export function inventoryUrl(assetTypeId: number, token?: string | null): string {
  const p = new URLSearchParams({ sortOption: "1", pageLimit: String(INVENTORY_PAGE), "itemCategories[0].ItemSubType": String(needId(assetTypeId, "asset type")), "itemCategories[0].ItemType": "Asset" });
  if (token) p.set("pageToken", token);
  return `https://avatar.roblox.com/v1/avatar-inventory?${p}`;
}

export type RollSlot = { typeId: number; typeName: string; pool: WAsset[] };
/** One random item per slot. A locked slot keeps its item; the same item comes twice only when nothing else is left. */
export function rollSlots(slots: readonly RollSlot[], locked: ReadonlyMap<number, WAsset>, rng: () => number = Math.random): WAsset[] {
  const used = new Set([...locked.values()].map((w) => w.id));
  return slots.flatMap((s) => {
    const keep = locked.get(s.typeId), fresh = s.pool.filter((a) => !used.has(a.id)), pool = fresh.length ? fresh : s.pool;
    const pick = keep ?? pool[Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))];
    if (!pick) return [];
    used.add(pick.id);
    return [pick];
  });
}
/** What you wear outside the rolled types, plus the winners. */
export const applyRoll = (current: readonly WAsset[], slots: readonly RollSlot[], winners: readonly WAsset[]): WAsset[] =>
  [...current.filter((a) => !slots.some((s) => s.typeId === a.assetType.id)), ...winners];
