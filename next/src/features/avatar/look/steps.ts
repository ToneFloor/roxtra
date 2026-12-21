// Every request of the classic tools that changes the account is built here, and allowed() checks it again right before it is sent.
// The full editor has its own table beside its code.
import { COLOR_KEYS, isObj, needId, SCALE_KEYS, type AvatarType, type Colors, type Look, type Scales, type WAsset } from "./types";
import { typeCode } from "./read";
import { applyLayerMeta, layerSequence } from "./plan";

export type Step = { label: string; method: "POST" | "PATCH" | "DELETE"; url: string; body: unknown; /** Also changes something a Look does not hold (the backdrop): reading the avatar back can't prove it. */ unseen?: true };
const AV = "https://avatar.roblox.com";
export const AVATAR_URL = `${AV}/v2/avatar/avatar`, RULES_URL = `${AV}/v1/avatar-rules`;
export const outfitDetailsUrl = (id: number): string => `${AV}/v3/outfits/${needId(id, "outfit")}/details`;
export const userAvatarUrl = (uid: number): string => `${AV}/v2/avatar/users/${needId(uid, "user")}/avatar`;
export function outfitsUrl(uid: number, token?: string | null): string {
  const p = new URLSearchParams({ outfitType: "1", page: "1", itemsPerPage: "50", isEditable: "true" });
  if (token) p.set("paginationToken", token);
  return `${AV}/v2/avatar/users/${needId(uid, "user")}/outfits?${p}`;
}
export const gameStartInfoUrl = (universeId: number): string => `${AV}/v1/game-start-info?universeId=${needId(universeId, "universe")}`;

// ── building ──
const META_KEYS = ["order", "puffiness", "position", "rotation", "scale", "headShape", "staticFacialAnimation"] as const;
export function wearingPayload(assets: readonly WAsset[]): { assets: Record<string, unknown>[] } {
  return { assets: assets.map(({ id, assetType, meta, currentVersionId }) => ({
    id, assetType: { id: assetType.id, name: assetType.name },
    ...(meta ? { meta: { version: typeof meta.version === "number" ? meta.version : 1, ...Object.fromEntries(META_KEYS.filter((k) => meta[k] !== undefined && meta[k] !== null).map((k) => [k, meta[k]])) } } : {}),
    ...(currentVersionId ? { currentVersionId } : {}),
  })) };
}
export const pickAll = <K extends string, V>(keys: readonly K[], from: Record<K, V>) => Object.fromEntries(keys.map((k) => [k, from[k]]));
export const wearStep = (assets: readonly WAsset[], label = "Set worn items"): Step => ({ label, method: "POST", url: `${AV}/v2/avatar/set-wearing-assets`, body: wearingPayload(assets) });
export const colorsStep = (c: Colors): Step => ({ label: "Set body colours", method: "POST", url: `${AV}/v2/avatar/set-body-colors`, body: pickAll(COLOR_KEYS, c) });
export const scalesStep = (s: Scales): Step => ({ label: "Set body scales", method: "POST", url: `${AV}/v1/avatar/set-scales`, body: pickAll(SCALE_KEYS, s) });
export const typeStep = (t: AvatarType): Step => ({ label: `Switch to ${t}`, method: "POST", url: `${AV}/v1/avatar/set-player-avatar-type`, body: { playerAvatarType: typeCode(t) } });
export const layerOrderStep = (assets: readonly WAsset[]): Step => wearStep(applyLayerMeta(assets), `Set layer order (${layerSequence(assets).length} layered)`);
/** R6 or R15 first, because it decides what can be worn; then colours, items, scales. */
export const wearOutfitSteps = (cur: Look, out: Look): Step[] => [
  ...(out.type && out.type !== cur.type ? [typeStep(out.type)] : []), ...(out.colors ? [colorsStep(out.colors)] : []), wearStep(out.assets), ...(out.scales ? [scalesStep(out.scales)] : []),
];

export const OUTFIT_TYPE_AVATAR = 1, MAX_OUTFIT_NAME = 100;
export function checkOutfitName(name: string): string | null {
  const n = name.trim();
  return !n ? "Give the outfit a name." : n.length > MAX_OUTFIT_NAME ? `Outfit names are limited to ${MAX_OUTFIT_NAME} characters here.` : null;
}
const outfitBody = (name: string, look: Look): Record<string, unknown> => ({
  name: name.trim(), bodyColor3s: look.colors ? pickAll(COLOR_KEYS, look.colors) : undefined, assets: wearingPayload(look.assets).assets,
  scale: look.scales ? pickAll(SCALE_KEYS, look.scales) : undefined, playerAvatarType: look.type ?? undefined, outfitType: OUTFIT_TYPE_AVATAR,
});
export const createOutfitStep = (name: string, look: Look): Step => ({ label: "Save as new outfit", method: "POST", url: `${AV}/v3/outfits/create`, body: outfitBody(name, look) });
export const overwriteOutfitStep = (id: number, name: string, look: Look): Step => ({ label: "Replace outfit", method: "PATCH", url: `${AV}/v3/outfits/${needId(id, "outfit")}`, body: outfitBody(name, look) });

// ── allowed ──
const ALLOWED: readonly (readonly [Step["method"], RegExp])[] = [
  ["POST", /^https:\/\/avatar\.roblox\.com\/v2\/avatar\/set-wearing-assets$/],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v2\/avatar\/set-body-colors$/],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v1\/avatar\/set-scales$/],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v1\/avatar\/set-player-avatar-type$/],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v3\/outfits\/create$/],
  ["PATCH", /^https:\/\/avatar\.roblox\.com\/v3\/outfits\/[1-9]\d{0,15}$/],
  ["PATCH", /^https:\/\/avatar\.roblox\.com\/v4\/avatar$/],
];
/** PATCH v4/avatar could change anything on the avatar: only these two kinds, and never the avatar model. */
const V4_TYPES: readonly unknown[] = ["UpdateEmotes", "UpdateThumbnailCustomizations"];
function v4BodyOk(body: unknown): boolean {
  if (!isObj(body) || !Array.isArray(body.updateTypes) || !body.updateTypes.length || !body.updateTypes.every((t) => V4_TYPES.includes(t))) return false;
  const def = body.avatarDefinition;
  return isObj(def) && def.updateAvatarModel === undefined && isObj(def.updateAvatarConfig);
}
/** Throws unless the request is one of the seven above. */
export function assertAllowedStep(s: Step): Step {
  if (!ALLOWED.some(([m, re]) => m === s.method && re.test(s.url))) throw new Error(`blocked request: ${s.method} ${s.url}`);
  if (s.url.endsWith("/v4/avatar") && !v4BodyOk(s.body)) throw new Error(`blocked request: ${s.method} ${s.url} (update types)`);
  return s;
}

// ── answers ── a 200 can still be a refusal
export function parseWearResult(res: unknown): { ok: boolean; invalid: number[] } {
  const r = isObj(res) ? res : {}, invalid = Array.isArray(r.invalidAssetIds) ? r.invalidAssetIds.filter((n): n is number => typeof n === "number") : [];
  return { ok: r.success !== false && invalid.length === 0, invalid };
}
/** Roblox's own words for an error, `{errors:[{code,message}]}`, else `fallback`. */
export function errorText(body: unknown, fallback: string): string {
  const e: unknown = isObj(body) && Array.isArray(body.errors) ? body.errors[0] : null;
  return isObj(e) && typeof e.message === "string" ? `${e.message.slice(0, 200)}${typeof e.code === "number" ? ` (code ${e.code})` : ""}` : fallback;
}
