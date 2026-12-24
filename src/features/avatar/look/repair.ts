// Outfits with deleted items. Roblox draws a grey placeholder for them (thumbnail state "Blocked" or "Error"), yet still lists every item.
// An item is gone when its name is Roblox's marker or its own thumbnail is "Blocked"; "Pending" and "Error" on an item prove nothing.
import { many } from "../../../core/format";
import { renderBody, type RenderBody } from "../viewer/model.shared";
import { lookToV2 } from "./groups";
import type { Look, WAsset } from "./types";

export const DELETED_NAME = /^\[\s*content\s+deleted\s*\]$/i;
const isDeleted = (a: WAsset) => DELETED_NAME.test(a.name.trim());
export const isBrokenState = (state: unknown): boolean => state === "Blocked" || state === "Error";
export const unavailableAssets = (assets: readonly WAsset[], states: ReadonlyMap<number, string>): WAsset[] => assets.filter((a) => isDeleted(a) || states.get(a.id) === "Blocked");
/** Can we say anything about this outfit yet? Not while the state of an item is missing or still being made. */
export const statesKnown = (assets: readonly WAsset[], states: ReadonlyMap<number, string | undefined>): boolean => assets.every((a) => { const s = states.get(a.id); return isDeleted(a) || (s !== undefined && s !== "Pending"); });
export const withoutAssets = (look: Look, drop: readonly { id: number }[]): Look => ({ ...look, assets: look.assets.filter((a) => !drop.some((d) => d.id === a.id)) });
/** Asks for a flat picture of what is left. */
export const repairBody = (look: Look, drop: readonly { id: number }[]): RenderBody => ({ ...renderBody(lookToV2(withoutAssets(look, drop))), thumbnailConfig: { thumbnailId: 1, thumbnailType: "2d", size: "420x420" } });

export const badgeText = (n: number): string => `${many(n, "item")} unavailable`;
export const itemLine = (a: WAsset): string => `${isDeleted(a) ? "Deleted item" : a.name}${a.assetType.name && a.assetType.name !== "Unknown" ? ` (${a.assetType.name})` : ""} #${a.id}`;

/** Valid ids, each once, at most `max` per request. */
export function idBatches(ids: Iterable<number>, max = 100): number[][] {
  const all = [...new Set(ids)].filter((id) => Number.isSafeInteger(id) && id > 0);
  return Array.from({ length: Math.ceil(all.length / max) }, (_, i) => all.slice(i * max, (i + 1) * max));
}
export function parseStates(raw: unknown): Map<number, string> {
  const rows = (raw as { data?: unknown } | null)?.data, out = new Map<number, string>();
  for (const r of Array.isArray(rows) ? rows as ({ targetId?: unknown; state?: unknown } | null)[] : []) {
    const id = Number(r?.targetId);
    if (Number.isSafeInteger(id) && id > 0 && typeof r?.state === "string") out.set(id, r.state);
  }
  return out;
}
