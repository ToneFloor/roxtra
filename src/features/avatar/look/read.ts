// Roblox's answers into a Look. An answer we can't read is an error, never an empty avatar: a list planned on "nothing worn" would take
// everything off (DECISIONS.md, decision 40). So one bad row, a missing list or an error body refuses the whole answer.
import { COLOR_KEYS, isObj, posInt, SCALE_KEYS, type AvatarType, type Colors, type Look, type Rules, type Scales, type WAsset } from "./types";

export class UnreadableError extends Error {
  constructor(what: string) { super(`Roblox's answer could not be read (${what}). Nothing was changed.`); this.name = "UnreadableError"; }
}
const bad = (what: string): never => { throw new UnreadableError(what); };

/** 1 / "1" / "R6" -> R6, 3 / "3" / "R15" -> R15 (the avatar API says 1 or 3, outfit details say the name). */
export function normType(v: unknown): AvatarType | null {
  if (v === 1 || v === "1" || v === "R6") return "R6";
  if (v === 3 || v === "3" || v === "R15") return "R15";
  return null;
}
export const typeCode = (t: AvatarType): 1 | 3 => (t === "R6" ? 1 : 3);

export function normHex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (s.startsWith("#")) s = s.slice(1);
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toUpperCase()}` : null;
}

/** More than anyone can wear or save: past this it is not a worn list. */
const MAX_ASSETS = 500;
function readAsset(x: unknown): WAsset {
  if (!isObj(x)) return bad("item");
  const id = posInt(x.id), type = isObj(x.assetType) ? x.assetType : null;
  if (!id || !type || !posInt(type.id)) return bad("item");
  const a: WAsset = {
    id, name: typeof x.name === "string" && x.name ? x.name.slice(0, 200) : `#${id}`,
    assetType: { id: type.id as number, name: typeof type.name === "string" && type.name ? type.name : "Item" },
  };
  if (typeof x.currentVersionId === "number") a.currentVersionId = x.currentVersionId;
  if (isObj(x.meta)) a.meta = x.meta;
  return a;
}
function readAssets(xs: unknown): WAsset[] {
  if (!Array.isArray(xs) || xs.length > MAX_ASSETS) return bad("item list");
  const seen = new Set<number>();
  return xs.map(readAsset).filter((a) => !seen.has(a.id) && !!seen.add(a.id));
}
/** Every part or an error: never half a set. Missing altogether is `null`. */
function readColors(x: unknown): Colors | null {
  if (x === undefined || x === null) return null;
  if (!isObj(x)) return bad("body colours");
  return Object.fromEntries(COLOR_KEYS.map((k) => [k, normHex(x[k]) ?? bad("body colours")])) as Colors;
}
function readScales(x: unknown): Scales | null {
  if (x === undefined || x === null) return null;
  if (!isObj(x)) return bad("body scales");
  return Object.fromEntries(SCALE_KEYS.map((k) => { const v = x[k]; return [k, typeof v === "number" && Number.isFinite(v) ? v : bad("body scales")]; })) as Scales;
}
const readType = (v: unknown): AvatarType => normType(v) ?? bad("avatar type");

/** GET avatar.roblox.com/v2/avatar/avatar and v2/avatar/users/{id}/avatar. Always a whole avatar. */
export function readAvatar(raw: unknown): Look {
  if (!isObj(raw)) return bad("avatar");
  return { type: readType(raw.playerAvatarType), assets: readAssets(raw.assets), colors: readColors(raw.bodyColor3s) ?? bad("body colours"), scales: readScales(raw.scales) ?? bad("body scales") };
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
