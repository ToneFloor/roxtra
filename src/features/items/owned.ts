// "When did I get this, and when did I last wear it?", from the user's own avatar inventory. Only after a press; cells.ts draws the answer.
import { ago, date } from "../../core/format";
import type { Ask } from "./ask";
import { findInInventory, mergeOwned, parseInventoryPage, type InvItem, type ItemDetails, type ItemRef } from "./parse.shared";

/** 800 items reach back years for most people, and one press stays at 16 requests. */
const PAGES = 8, PAGE_SIZE = 100;
/** The date is known, the second list did not come: cells.ts offers a new try. */
export const HALF = "Couldn't look up when you last wore it";
type Order = "recentAdded" | "recentEquipped";
/** `all`: the list was read to its end. */
type Found = { item: InvItem | null; all: boolean };

async function look(ask: Ask, order: Order, id: number, type: number): Promise<Found> {
  for (let page = 0, token = ""; page < PAGES; page++) {
    const { items, next } = await ask(`https://avatar.roblox.com/v1/avatar-inventory?sortOption=${order}&pageLimit=${PAGE_SIZE}&itemCategories%5B0%5D.ItemType=1&itemCategories%5B0%5D.ItemSubType=${type}${token && `&pageToken=${encodeURIComponent(token)}`}`,
      { parse: parseInventoryPage, private: true, maxAge: 60_000, retry: false });
    const item = findInInventory(items, id);
    if (item) return { item, all: false };
    if (!next || next === token) return { item: null, all: true };
    token = next;
  }
  return { item: null, all: false };
}

/** "Owned since <date> (<ago>). <rest>": cells.ts takes this form apart. */
export async function ownedSince(ask: Ask, item: ItemRef, d: ItemDetails): Promise<string> {
  // the items of a bundle are got together, so any of them tells the date
  const bundle = item.type === "Bundle", part = bundle ? d.bundledItems?.find((i) => i.type === "Asset" && i.assetType) : { id: item.id, name: "", assetType: d.assetType };
  if (!part?.assetType) return "Roblox does not say what kind of item this is, so it can't be looked up.";
  const added = await look(ask, "recentAdded", part.id, part.assetType);
  let worn: Found | null = null; // the first list often leaves out when it was worn
  if (!added.item?.lastEquipTime) try { worn = await look(ask, "recentEquipped", part.id, part.assetType); } catch (e) { if (!added.item?.acquisitionTime) throw e; }
  if (!added.item && !worn?.item) return added.all && worn?.all ? "Not found in your inventory." : `Not found in your newest ${PAGES * PAGE_SIZE} items of this type.`;
  const { acquired, lastEquipped } = mergeOwned(added.item, worn?.item ?? null);
  return `${acquired ? `Owned since ${date(acquired)} (${ago(acquired)}).` : "Roblox does not say when you got it."} ${lastEquipped ? `Last equipped ${ago(lastEquipped)}` : worn ? "Never equipped, or not in your recent list" : HALF}${bundle ? ` (based on ${part.name || "its first item"})` : ""}`;
}
