// Pure logic for "outfits with deleted items" on /my/avatar (setting avatar.repair). No DOM, no network: unit tested in
// test/unit/brokenoutfit.test.mjs. Network side: brokenOutfitApi.ts; DOM side: content/avatarOutfits.ts.
//
// What Roblox does (checked logged out, 2026-12-18, public endpoints, 12 sampled outfits whose picture is the grey placeholder):
//  - thumbnails.roblox.com/v1/users/outfits?userOutfitIds=..: such an outfit answers state "Blocked" with imageUrl "" (Roblox draws its
//    placeholder). "Error" is treated the same. "Pending" is not broken (still rendering).
//  - avatar.roblox.com/v3/outfits/{id}/details still answers 200 with every asset. Deleted items are named "[ Content Deleted ]";
//    moderated ones keep their name ("Muscles(Off-Sale)", "pink lebron shirt").
//  - thumbnails.roblox.com/v1/assets?assetIds=..: every one of those items (deleted or moderated) answers state "Blocked" (imageUrl = the
//    UnapprovedImage placeholder); 12 of 12 broken outfits had at least one, and the outfit's other items answered "Completed".
//  - economy.roblox.com/v2/assets/{id}/details answers 400 {errors:[{code:5,"The asset id is invalid."}]} for them, and
//    catalog/v1/catalog/items/details simply leaves them out. Not used: one request per asset, and catalog also leaves out body parts.
// So an item is "unavailable" when its name is the deleted marker or its asset thumbnail state is "Blocked".
import { lookToV2, type Look, type WAsset } from "./avatareditor";
import { renderBody2d } from "./reveal";
import type { RenderBody } from "./avatar3d";

export const DELETED_NAME = /^\[\s*content\s+deleted\s*\]$/i;
/** Thumbnail states of an outfit that mean Roblox shows its placeholder instead of a picture. */
export const isBrokenState = (state: unknown): boolean => state === "Blocked" || state === "Error";

/** The outfit's items Roblox cannot show or wear: deleted ("[ Content Deleted ]") or moderated (asset thumbnail "Blocked"). Order kept. */
export function unavailableAssets(assets: readonly WAsset[], assetStates: ReadonlyMap<number, string>): WAsset[] {
  return assets.filter((a) => DELETED_NAME.test(a.name.trim()) || assetStates.get(a.id) === "Blocked");
}
/** The same look without these items (colours, scales and type unchanged). Never mutates `look`. */
export function withoutAssets(look: Look, drop: readonly { id: number }[]): Look {
  const ids = new Set(drop.map((a) => a.id));
  return { ...look, assets: look.assets.filter((a) => !ids.has(a.id)) };
}
/** POST body of avatar.roblox.com/v1/avatar/render for a 2D picture of the outfit without its unavailable items. */
export const repairBody = (look: Look, drop: readonly { id: number }[]): RenderBody => renderBody2d(lookToV2(withoutAssets(look, drop)));

/** Card badge: "1 item unavailable", "3 items unavailable". */
export const badgeText = (n: number): string => `${n} item${n === 1 ? "" : "s"} unavailable`;
/** One line per unavailable item for the wear dialog: name (type) #id. A deleted item has no real name left. */
export const itemLine = (a: WAsset): string =>
  `${DELETED_NAME.test(a.name.trim()) ? "Deleted item" : a.name}${a.assetType.name && a.assetType.name !== "Unknown" ? ` (${a.assetType.name})` : ""} #${a.id}`;

/** Ids per thumbnails request (Roblox's limit is 100). Unique, positive, in order; [] = no request. */
export function idBatches(ids: Iterable<number>, max = 100): number[][] {
  const seen = new Set<number>(), out: number[][] = [];
  for (const id of ids) {
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    if (!out.length || out[out.length - 1].length >= max) out.push([]);
    out[out.length - 1].push(id);
  }
  return out;
}
/** `{data:[{targetId,state}]}` of the thumbnails API -> state by id (bad rows skipped). */
export function parseStates(raw: unknown): Map<number, string> {
  const out = new Map<number, string>();
  const rows = (raw as { data?: unknown } | null)?.data;
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = Number((r as { targetId?: unknown })?.targetId), st = (r as { state?: unknown })?.state;
    if (Number.isSafeInteger(id) && id > 0 && typeof st === "string") out.set(id, st);
  }
  return out;
}
