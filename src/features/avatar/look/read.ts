// Roblox's answers into a Look. An answer we can't read is an error, never an empty avatar: a list planned on "nothing worn" would take
// everything off (DECISIONS.md, decision 40). So one bad row, a missing list or an error body refuses the whole answer.
import { COLOR_KEYS, isObj, posInt, SCALE_KEYS, type AvatarType, type Colors, type Look, type Rules, type Scales, type WAsset } from "./types";

export class UnreadableError extends Error {
  constructor(what: string) { super(`Roblox's answer couldn't be read (${what}). Nothing was changed.`); this.name = "UnreadableError"; }
}
const bad = (what: string): never => { throw new UnreadableError(what); };

/** The avatar address says a number, the outfit address a name. */
export const normType = (v: unknown): AvatarType | null => v === 1 || v === "1" || v === "R6" ? "R6" : v === 3 || v === "3" || v === "R15" ? "R15" : null;
const readType = (v: unknown): AvatarType => normType(v) ?? bad("body type");
/** The number Roblox wants when the type is set. */
export const typeCode = (t: AvatarType): 1 | 3 => (t === "R6" ? 1 : 3);
/** "#" and six capital digits, from any way to write a hex color. */
export function normHex(v: unknown): string | null {
  const hex = typeof v === "string" ? /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(v.trim())?.[1]?.toUpperCase() : undefined;
  return hex ? `#${hex.length === 3 ? hex.replace(/./g, "$&$&") : hex}` : null;
}
const MAX_ITEMS = 500; // more than anyone can wear
const nameIn = (v: unknown, or: string): string => (typeof v === "string" && v.trim() ? v.slice(0, 200) : or);
function readAssets(xs: unknown): WAsset[] {
  if (!Array.isArray(xs) || xs.length > MAX_ITEMS) return bad("worn items");
  const out = new Map<number, WAsset>();
  for (const x of xs as unknown[]) {
    const type = isObj(x) && isObj(x.assetType) ? x.assetType : null, id = isObj(x) ? posInt(x.id) : null, typeId = posInt(type?.id);
    if (!isObj(x) || !id || !typeId) return bad("worn items");
    if (!out.has(id)) out.set(id, {
      id, name: nameIn(x.name, `#${id}`), assetType: { id: typeId, name: nameIn(type?.name, "Item") },
      ...(typeof x.currentVersionId === "number" ? { currentVersionId: x.currentVersionId } : {}), ...(isObj(x.meta) ? { meta: x.meta } : {}),
    });
  }
  return [...out.values()];
}
/** null: the answer does not say. Never half a set. */
function readColors(x: unknown): Colors | null {
  if (x === undefined || x === null) return null;
  if (!isObj(x)) return bad("body colors");
  return Object.fromEntries(COLOR_KEYS.map((k) => [k, normHex(x[k]) ?? bad("body colors")])) as Colors;
}
function readScales(x: unknown): Scales | null {
  if (x === undefined || x === null) return null;
  if (!isObj(x)) return bad("body scales");
  return Object.fromEntries(SCALE_KEYS.map((k) => [k, Number.isFinite(x[k]) ? x[k] : bad("body scales")])) as Scales;
}

/** GET avatar.roblox.com/v2/avatar/avatar and v2/avatar/users/{id}/avatar. Always a whole avatar. */
export function readAvatar(raw: unknown): Look {
  if (!isObj(raw)) return bad("avatar");
  return { type: readType(raw.playerAvatarType), assets: readAssets(raw.assets), colors: readColors(raw.bodyColor3s) ?? bad("body colors"), scales: readScales(raw.scales) ?? bad("body scales") };
}
/** GET avatar.roblox.com/v3/outfits/{id}/details (the field is `scale`, singular). An old outfit may leave colours or scales out. */
export function readOutfitLook(raw: unknown): Look {
  if (!isObj(raw)) return bad("outfit");
  return { type: readType(raw.playerAvatarType), assets: readAssets(raw.assets), colors: readColors(raw.bodyColor3s), scales: readScales(raw.scale) };
}

export type Outfit = { id: number; name: string; look: Look };
export function readOutfit(raw: unknown, id: number): Outfit {
  const look = readOutfitLook(raw), r = raw as Record<string, unknown>;
  if (r.id !== undefined && r.id !== id) return bad("another outfit");
  return { id, name: typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 200) : `Outfit ${id}`, look };
}

export type OutfitRef = { id: number; name: string };
/** GET avatar.roblox.com/v2/avatar/users/{id}/outfits */
export function readOutfitPage(raw: unknown): { data: OutfitRef[]; next: string } {
  if (!isObj(raw) || !Array.isArray(raw.data)) return bad("outfit list");
  return {
    data: raw.data.map((x) => { const id = isObj(x) ? posInt(x.id) : null; return id ? { id, name: String((x as { name?: unknown }).name || `Outfit ${id}`).slice(0, 200) } : bad("outfit list"); }),
    next: typeof raw.paginationToken === "string" ? raw.paginationToken : "",
  };
}

/** GET avatar.roblox.com/v1/avatar-rules. The type list is needed for every plan, so it must be there. */
export function readRules(raw: unknown): Rules {
  if (!isObj(raw) || !Array.isArray(raw.wearableAssetTypes) || !raw.wearableAssetTypes.length) return bad("avatar rules");
  for (const t of raw.wearableAssetTypes) if (!isObj(t) || !posInt(t.id) || typeof t.maxNumber !== "number" || typeof t.name !== "string") return bad("avatar rules");
  return raw as Rules;
}
