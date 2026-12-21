// "You own this": when you got it and when you last wore it, out of your own inventory list, only after a press.
import { date } from "../../core/format";
import type { Ask } from "./ask";
import { agoText, findInInventory, mergeOwned, parseInventoryPage, type InvItem, type ItemDetails, type ItemRef } from "./parse.shared";

export const PAGES = 8, PAGE_SIZE = 100;
type Sort = "recentAdded" | "recentEquipped";
/** Newest first, until the item is found, the list ends, or 800 items were read. `all`: the list ended. */
async function scan(ask: Ask, sort: Sort, id: number, type: number): Promise<{ hit: InvItem | null; all: boolean }> {
  for (let page = 0, token = ""; page < PAGES; page++) {
    const r = await ask(`https://avatar.roblox.com/v1/avatar-inventory?sortOption=${sort}&pageLimit=${PAGE_SIZE}&itemCategories%5B0%5D.ItemType=1&itemCategories%5B0%5D.ItemSubType=${type}${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`,
      { parse: parseInventoryPage, private: true, maxAge: 60_000, retry: false });
    const hit = findInInventory(r.items, id);
    if (hit) return { hit, all: true };
    if (!r.next || r.next === token) return { hit: null, all: true };
    token = r.next;
  }
  return { hit: null, all: false };
}
/** The sentence to show. Rejects when Roblox does not answer. */
export async function ownedSince(ask: Ask, item: ItemRef, d: ItemDetails): Promise<string> {
  // a bundle is not in the list, its items are: they were bought together
  const part = item.type === "Bundle" ? d.bundledItems?.find((i) => i.type === "Asset" && i.assetType) : { id: item.id, assetType: d.assetType, name: "" };
  if (!part?.assetType) return "Roblox does not say what kind of item this is, so it can't be looked up.";
  const added = await scan(ask, "recentAdded", part.id, part.assetType);
  // the newest-first list often leaves out when you wore it; the other order has it
  const worn = added.hit?.lastEquipTime ? added : await scan(ask, "recentEquipped", part.id, part.assetType);
  if (!added.hit && !worn.hit) return added.all ? "Not found in your inventory." : `Not found in your newest ${PAGES * PAGE_SIZE} items of this type.`;
  const { acquired, lastEquipped } = mergeOwned(added.hit, worn.hit);
  return [acquired ? `Owned since ${date(acquired)} (${agoText(acquired)})` : "Roblox does not say when you got it", lastEquipped ? `Last equipped ${agoText(lastEquipped)}` : "Never equipped, or not in your recent list"].join(". ")
    + (item.type === "Bundle" ? ` (based on ${part.name || "its first item"})` : "");
}
