// Every request of the classic avatar tools that changes the account, as plain data, and the guard that refuses all others. Sending: api/change.ts.
import { applyLayerMeta } from "./plan";
import { typeCode } from "./read";
import { COLOR_KEYS, isObj, needId, SCALE_KEYS, type AvatarType, type Colors, type Look, type Scales, type WAsset } from "./types";

/** `label` is for people. */
export type Step = { label: string; method: "POST" | "PATCH"; url: string; body: unknown };

// ── addresses ──
const HOST = "https://avatar.roblox.com";
export const AVATAR_URL = `${HOST}/v2/avatar/avatar`, RULES_URL = `${HOST}/v1/avatar-rules`;
export const userAvatarUrl = (uid: number): string => `${HOST}/v2/avatar/users/${needId(uid, "user")}/avatar`;
export const outfitDetailsUrl = (id: number): string => `${HOST}/v3/outfits/${needId(id, "outfit")}/details`;
export const gameStartInfoUrl = (universeId: number): string => `${HOST}/v1/game-start-info?universeId=${needId(universeId, "game")}`;
/** The page number stays 1: only the token moves on. */
export function outfitsUrl(uid: number, token?: string | null): string {
  const q = new URLSearchParams({ outfitType: "1", page: "1", itemsPerPage: "50", isEditable: "true" });
  if (token) q.set("paginationToken", token);
  return `${HOST}/v2/avatar/users/${needId(uid, "user")}/outfits?${q}`;
}

// ── what is sent ──
const only = <K extends string>(keys: readonly K[], from: Readonly<Record<K, unknown>>) => Object.fromEntries(keys.map((k) => [k, from[k]]));
/** The last two keep a dynamic head as it is. */
const EXTRAS = ["order", "puffiness", "position", "rotation", "scale", "headShape", "staticFacialAnimation"];
function extras(meta: unknown): Record<string, unknown> | null {
  if (!isObj(meta) || !Object.keys(meta).length) return null;
  const { version } = meta;
  return { version: typeof version === "number" ? version : 1, ...Object.fromEntries(EXTRAS.flatMap((k) => (meta[k] ?? null) === null ? [] : [[k, meta[k]]])) };
}
/** Same items in the same order: editor/steps.ts matches them by position. */
export const wearingPayload = (assets: readonly WAsset[]): { assets: Record<string, unknown>[] } => ({ assets: assets.map((a) => {
  const meta = extras(a.meta);
  return { id: a.id, assetType: { id: a.assetType.id, name: a.assetType.name }, ...(a.currentVersionId ? { currentVersionId: a.currentVersionId } : {}), ...(meta ? { meta } : {}) };
}) });

const post = (label: string, path: string, body: unknown): Step => ({ label, method: "POST", url: HOST + path, body });
/** Replaces the whole worn list. */
export const wearStep = (assets: readonly WAsset[], label = "Wear items"): Step => post(label, "/v2/avatar/set-wearing-assets", wearingPayload(assets));
export const layerOrderStep = (assets: readonly WAsset[]): Step => wearStep(applyLayerMeta(assets), "Set the layer order");
export const colorsStep = (c: Colors): Step => post("Set body colors", "/v2/avatar/set-body-colors", only(COLOR_KEYS, c));
export const scalesStep = (s: Scales): Step => post("Set body scales", "/v1/avatar/set-scales", only(SCALE_KEYS, s));
export const typeStep = (t: AvatarType): Step => post(`Switch to ${t}`, "/v1/avatar/set-player-avatar-type", { playerAvatarType: typeCode(t) });
/** The type goes first: it decides what can be worn. Scales go last. What the look does not say is not sent. */
export const wearOutfitSteps = (cur: Look, out: Look): Step[] => [
  ...(out.type && out.type !== cur.type ? [typeStep(out.type)] : []),
  ...(out.colors ? [colorsStep(out.colors)] : []),
  wearStep(out.assets),
  ...(out.scales ? [scalesStep(out.scales)] : []),
];

// ── outfits ──
/** The most the full editor's guard lets through. Copy outfit suggests names of up to 60, and its field takes 100: none of them may be refused here. */
export const MAX_OUTFIT_NAME = 100;
export function checkOutfitName(name: string): string | null {
  const { length } = name.trim();
  return !length ? "Enter a name for the outfit." : length > MAX_OUTFIT_NAME ? `The name can have ${MAX_OUTFIT_NAME} characters at most.` : null;
}
const outfitBody = (name: string, l: Look) => ({
  name: name.trim(), outfitType: 1, ...wearingPayload(l.assets), ...(l.type ? { playerAvatarType: l.type } : {}),
  ...(l.colors ? { bodyColor3s: only(COLOR_KEYS, l.colors) } : {}), ...(l.scales ? { scale: only(SCALE_KEYS, l.scales) } : {}),
});
export const createOutfitStep = (name: string, look: Look): Step => post("Save as outfit", "/v3/outfits/create", outfitBody(name, look));
export const overwriteOutfitStep = (id: number, name: string, look: Look): Step => ({ label: "Replace outfit", method: "PATCH", url: `${HOST}/v3/outfits/${needId(id, "outfit")}`, body: outfitBody(name, look) });

// ── the guard ──
const POSTS: readonly string[] = ["/v2/avatar/set-wearing-assets", "/v2/avatar/set-body-colors", "/v1/avatar/set-scales", "/v1/avatar/set-player-avatar-type", "/v3/outfits/create"].map((p) => HOST + p);
const OUTFIT = /^https:\/\/avatar\.roblox\.com\/v3\/outfits\/[1-9]\d{0,15}$/, V4_PARTS: readonly unknown[] = ["UpdateEmotes", "UpdateThumbnailCustomizations"];
/** v4/avatar can change anything, so only the emote bar and the profile pictures get through. */
function v4Ok(body: unknown): boolean {
  if (!isObj(body)) return false;
  const { updateTypes: parts, avatarDefinition: def } = body;
  return Array.isArray(parts) && parts.length > 0 && parts.every((p) => V4_PARTS.includes(p)) && isObj(def) && isObj(def.updateAvatarConfig) && !("updateAvatarModel" in def);
}
/** The last look before the account changes: gives the step back, or throws. */
export function assertAllowedStep(s: Step): Step {
  const { method, url, body } = s;
  if (method === "POST" ? POSTS.includes(url) : method === "PATCH" && (OUTFIT.test(url) || url === `${HOST}/v4/avatar` && v4Ok(body))) return s;
  throw new Error(`blocked request: ${method} ${url}`);
}

// ── answers ──
const listIn = (body: unknown, field: string): unknown[] => { const l = isObj(body) ? body[field] : null; return Array.isArray(l) ? l : []; };
/** Roblox can say 200 and still refuse items. An empty answer is a yes: the caller reads the avatar back. */
export function parseWearResult(res: unknown): { ok: boolean; invalid: number[] } {
  const invalid: number[] = [], saidNo = isObj(res) && res.success === false;
  for (const id of listIn(res, "invalidAssetIds")) if (typeof id === "number") invalid.push(id);
  return { ok: !(saidNo || invalid.length), invalid };
}
const TEXT_MAX = 300; // any sentence of Roblox fits, a page of HTML does not
export function errorText(body: unknown, fallback: string): string {
  const [first] = listIn(body, "errors"), { message, code }: Record<string, unknown> = isObj(first) ? first : {};
  let said = typeof message === "string" ? message.trim() : "";
  if (!said) return fallback;
  if (said.length > TEXT_MAX) said = `${said.slice(0, TEXT_MAX)}…`;
  return typeof code === "number" ? `${said} (code ${code})` : said;
}
