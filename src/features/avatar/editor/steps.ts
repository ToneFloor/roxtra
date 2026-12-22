// Every request of the full editor that changes the account: built here, and allowed() checks it again in the writer and in the worker.
import { assertAllowedStep, wearingPayload, type Step } from "../look/steps";
import { COLOR_KEYS, isObj, needId, posInt, SCALE_KEYS, type Colors, type Look } from "../look/types";

const AV = "https://avatar.roblox.com", LOOKS = "https://apis.roblox.com/look-api/v1/looks";
export const NAME_MAX = 25, LOOK_NAME_MAX = 50, LOOK_TEXT_MAX = 1000;
export type Part = "UpdateAssets" | "UpdateBodyColors" | "UpdateAvatarType" | "UpdateScales" | "UpdateBackground";
const PARTS: readonly string[] = ["UpdateAssets", "UpdateBodyColors", "UpdateAvatarType", "UpdateScales", "UpdateBackground"], ALL = PARTS as readonly Part[];
/** What the classic writer already allows on v4: emote slots and the profile picture. Never in one request with the parts above. */
const EXTRAS: readonly string[] = ["UpdateEmotes", "UpdateThumbnailCustomizations"];

const pick = <K extends string, V>(keys: readonly K[], from: Record<K, V>) => Object.fromEntries(keys.map((k) => [k, from[k]]));
/** Names go along, as 0.8.0's editor sent them. */
const items = (l: Look) => wearingPayload(l.assets).assets.map((a, i) => ({ ...a, name: l.assets[i]!.name }));
/** v4 calls the colours headColor, not headColor3. */
const V4_COLORS = COLOR_KEYS.map((k) => k.slice(0, -1));
const v4Colors = (c: Colors) => Object.fromEntries(COLOR_KEYS.map((k, i) => [V4_COLORS[i]!, c[k].toUpperCase()]));
/** Roblox's v4 shape. A part the look does not know is left out, and then it must not be in `updateTypes` either. */
const model = (l: Look) => ({
  assets: items(l), ...(l.colors ? { bodyColors: v4Colors(l.colors) } : {}),
  ...(l.type ? { playerAvatarType: l.type } : {}), ...(l.scales ? { scale: pick(SCALE_KEYS, l.scales) } : {}),
});
const config = (background: number) => ({ backgroundRequestModel: { id: background } });
/** The parts a look can say something about. */
const known = (l: Look, parts: readonly Part[]): Part[] => parts.filter((p) => p === "UpdateBodyColors" ? !!l.colors : p === "UpdateScales" ? !!l.scales : p === "UpdateAvatarType" ? !!l.type : true);

/** Wear it: one request, so an avatar is never half changed. `background` 0: none. */
export const saveStep = (l: Look, background: number, parts: readonly Part[]): Step => ({ label: "Save the avatar", method: "PATCH", url: `${AV}/v4/avatar`,
  body: { updateTypes: known(l, parts), avatarDefinition: { updateAvatarModel: model(l), updateAvatarConfig: config(background) } } });
export const newOutfitStep = (name: string, l: Look, background: number): Step => ({ label: "Save as new outfit", method: "POST", url: `${AV}/v4/outfits/create`,
  body: { outfitDefinition: { updateOutfitConfig: config(background), updateOutfitModel: { name: name.trim(), ...model(l) } } } });
/** `background` null: not known, so the one in the outfit stays. */
export const updateOutfitStep = (id: number, name: string, l: Look, background: number | null): Step => ({ label: "Replace outfit", method: "PATCH", url: `${AV}/v4/outfits/${needId(id, "outfit")}`,
  body: { updateTypes: known(l, ALL).filter((p) => p !== "UpdateBackground" || background !== null), outfitDefinition: { ...(background === null ? {} : { updateOutfitConfig: config(background) }), updateOutfitModel: { name, ...model(l) } } } });
/** Only the name counts; the rest goes along as 0.8.0 sent it. `l` is what Roblox has saved for this outfit right now. */
export const renameOutfitStep = (id: number, name: string, l: Look, background: number | null): Step => ({ label: "Rename outfit", method: "PATCH", url: `${AV}/v4/outfits/${needId(id, "outfit")}`,
  body: { updateTypes: ["UpdateName"], outfitDefinition: { ...(background === null ? {} : { updateOutfitConfig: config(background) }), updateOutfitModel: { name: name.trim(), ...model(l) } } } });
export const deleteOutfitStep = (id: number): Step => ({ label: "Delete outfit", method: "POST", url: `${AV}/v1/outfits/${needId(id, "outfit")}/delete`, body: "" });
export const redrawStep = (): Step => ({ label: "Redraw the picture", method: "POST", url: `${AV}/v1/avatar/redraw-thumbnail`, body: "" });
export const publishStep = (name: string, description: string, l: Look): Step => ({ label: "Publish a look", method: "POST", url: `${LOOKS}/create`, body: {
  name: name.trim(), description: description.trim(), displayProperties: null,
  avatarProperties: { playerAvatarType: l.type, scale: l.scales ? pick(SCALE_KEYS, l.scales) : undefined, bodyColor3s: l.colors ? pick(COLOR_KEYS, l.colors) : undefined }, assets: items(l) } });
/** One of the two pictures: camera and pose exactly as given, so a camera of Roblox's own kind stays one. `type` 1: head, 2: full body. */
export const pictureStep = (type: 1 | 2, emoteAssetId: number, camera: { fieldOfViewDeg: number; yRotDeg: number; distanceScale: number }): Step => ({ label: "Set the profile picture", method: "PATCH", url: `${AV}/v4/avatar`,
  body: { updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels: [{ thumbnailType: type, emoteAssetId, camera }] } } } });
export const unpublishStep = (id: string): Step => ({ label: "Take a look down", method: "DELETE" as "POST", url: `${LOOKS}/${LOOK_ID.test(id) ? id : bad(id)}`, body: {} });
const LOOK_ID = /^[\w-]{1,60}$/;
const bad = (id: string): never => { throw new Error(`bad look id: ${id.slice(0, 20)}`); };

// ── allowed ──
const text = (v: unknown, max: number, min = 1): boolean => typeof v === "string" && v.trim().length >= min && v.length <= max;
const has = (o: Record<string, unknown>, only: readonly string[]) => Object.keys(o).every((k) => only.includes(k));
const HEX = /^#?[0-9a-f]{6}$/i;
function assetsOk(v: unknown): boolean {
  return Array.isArray(v) && v.length <= 200 && v.every((a) => isObj(a) && posInt(a.id) !== null && isObj(a.assetType) && posInt(a.assetType.id) !== null && (a.meta === undefined || isObj(a.meta)))
    && new Set(v.map((a: { id: number }) => a.id)).size === v.length;
}
const colorsOk = (v: unknown) => isObj(v) && V4_COLORS.every((k) => typeof v[k] === "string" && HEX.test(v[k])), scalesOk = (v: unknown) => isObj(v) && SCALE_KEYS.every((k) => typeof v[k] === "number" && v[k] >= 0 && v[k] <= 2);
/** Each announced part is there in full. An empty list of items is allowed: a bare avatar is a look too. The planner decides if it was meant. */
function lookOk(types: readonly unknown[], m: unknown, c: unknown): boolean {
  if (!isObj(m) || !has(m, ["name", "assets", "bodyColors", "playerAvatarType", "scale"])) return false;
  return (!types.includes("UpdateAssets") || assetsOk(m.assets)) && (!types.includes("UpdateBodyColors") || colorsOk(m.bodyColors)) && (!types.includes("UpdateScales") || scalesOk(m.scale))
    && (!types.includes("UpdateAvatarType") || m.playerAvatarType === "R6" || m.playerAvatarType === "R15") && (!types.includes("UpdateBackground") || backgroundOk(c));
}
const backgroundOk = (c: unknown) => isObj(c) && has(c, ["backgroundRequestModel"]) && isObj(c.backgroundRequestModel) && Number.isSafeInteger(c.backgroundRequestModel.id) && (c.backgroundRequestModel.id as number) >= 0;
const typesOk = (t: unknown, from: readonly string[]): t is string[] => Array.isArray(t) && t.length > 0 && new Set(t).size === t.length && t.every((x) => from.includes(x as string));

const TABLE: readonly (readonly [string, RegExp, (b: Record<string, unknown>) => boolean])[] = [
  ["PATCH", /^https:\/\/avatar\.roblox\.com\/v4\/avatar$/, (b) => typesOk(b.updateTypes, PARTS) && isObj(b.avatarDefinition) && lookOk(b.updateTypes, b.avatarDefinition.updateAvatarModel, b.avatarDefinition.updateAvatarConfig)],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v4\/outfits\/create$/, (b) => isObj(b.outfitDefinition) && isObj(b.outfitDefinition.updateOutfitModel) && text(b.outfitDefinition.updateOutfitModel.name, 100) && assetsOk(b.outfitDefinition.updateOutfitModel.assets) && backgroundOk(b.outfitDefinition.updateOutfitConfig)],
  ["PATCH", /^https:\/\/avatar\.roblox\.com\/v4\/outfits\/[1-9]\d{0,15}$/, (b) => isObj(b.outfitDefinition) && (typesOk(b.updateTypes, PARTS)
    ? lookOk(b.updateTypes, b.outfitDefinition.updateOutfitModel, b.outfitDefinition.updateOutfitConfig)
    : typesOk(b.updateTypes, ["UpdateName"]) && isObj(b.outfitDefinition.updateOutfitModel) && text(b.outfitDefinition.updateOutfitModel.name, 100) && lookOk([], b.outfitDefinition.updateOutfitModel, null))],
  ["POST", /^https:\/\/apis\.roblox\.com\/look-api\/v1\/looks\/create$/, (b) => text(b.name, LOOK_NAME_MAX) && typeof b.description === "string" && b.description.length <= LOOK_TEXT_MAX && assetsOk(b.assets) && isObj(b.avatarProperties)],
];
/** Requests without anything in them. */
const PLAIN: readonly (readonly [string, RegExp])[] = [
  ["POST", /^https:\/\/avatar\.roblox\.com\/v1\/outfits\/[1-9]\d{0,15}\/delete$/], ["POST", /^https:\/\/avatar\.roblox\.com\/v1\/avatar\/redraw-thumbnail$/],
  ["DELETE", /^https:\/\/apis\.roblox\.com\/look-api\/v1\/looks\/[\w-]{1,60}$/],
];
/** Throws unless the request is one of ours, or one the classic tools may send. */
export function allowed(s: Step): Step {
  const method: string = s.method, { url, body } = s;
  if (PLAIN.some(([m, re]) => m === method && re.test(url))) { if (body === "" || isObj(body) && !Object.keys(body).length) return s; throw new Error(`blocked request: ${method} ${url} (not empty)`); }
  const types = isObj(body) ? body.updateTypes : null;
  if (method === "PATCH" && url.endsWith("/v4/avatar") && Array.isArray(types) && types.some((t) => EXTRAS.includes(t as string))) return assertAllowedStep(s);
  const row = TABLE.find(([m, re]) => m === method && re.test(url));
  if (!row) return assertAllowedStep(s);
  if (!isObj(body) || !row[2](body)) throw new Error(`blocked request: ${method} ${url} (contents)`);
  return s;
}
