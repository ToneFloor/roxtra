// From ids to items that can be worn: name and kind from Roblox's catalog.
import { item } from "../../../core/lookups";
import { parseRefs } from "../look/refs";
import type { Rules, WAsset } from "../look/types";
import type { Life } from "../net";

export type Found = { items: WAsset[]; errors: string[] };
/** Rejects when Roblox could not be asked. An id it does not know is an error line, not an item. */
export async function findItems(life: Life, ids: readonly number[], rules: Rules): Promise<Found> {
  const rows = await Promise.all(ids.map((id) => item(life, `Asset:${id}`))), out: Found = { items: [], errors: [] };
  ids.forEach((id, i) => {
    const r = rows[i], kind = r?.["assetType"], name = typeof r?.["name"] === "string" ? r["name"] : `#${id}`;
    const type = typeof kind === "number" ? rules.wearableAssetTypes?.find((t) => t.id === kind && t.maxNumber > 0) : undefined;
    if (!r || typeof kind !== "number") out.errors.push(`#${id}: not found on the Marketplace`);
    else if (!type) out.errors.push(`${name}: this kind of item can't be worn this way`);
    else out.items.push({ id, name, assetType: { id: kind, name: type.name } });
  });
  return out;
}
export async function findPasted(life: Life, text: string, rules: Rules): Promise<Found> {
  const refs = parseRefs(text), bundles = refs.filter((r) => r.kind === "bundle"), f = await findItems(life, refs.filter((r) => r.kind === "asset").map((r) => r.id), rules);
  return { items: f.items, errors: [...bundles.map((b) => `Bundle ${b.id}: wear bundles from Roblox's Avatars tab`), ...(refs.length ? [] : ["Paste one or more item IDs or links."]), ...f.errors] };
}
