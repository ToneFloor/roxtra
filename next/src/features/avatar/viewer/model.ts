// The 3D view's rules without a browser: what we ask Roblox to build, where the files may come from, and "this item on that avatar".
import { isObj } from "../look/types";

export type V2Avatar = {
  playerAvatarType: "R6" | "R15";
  scales?: Record<string, number>;
  bodyColor3s?: Record<string, string>;
  assets?: { id: number; assetType?: { id: number; name: string }; currentVersionId?: number; meta?: unknown }[];
};
export type Vec3 = { x: number; y: number; z: number };
export type Thumb3d = { camera?: { position: Vec3; direction: Vec3; fov: number }; aabb?: { min: Vec3; max: Vec3 }; obj: string; mtl?: string; textures?: string[] };

export type Fail = "login" | "nowebgl" | "error" | "rate";
export class Avatar3dError extends Error {
  readonly kind: Fail;
  /** Seconds. */
  readonly retryAfter: number;
  constructor(kind: Fail, msg: string = kind, retryAfter = 0) { super(msg); this.kind = kind; this.retryAfter = retryAfter; }
}
export function asAvatar3dError(e: unknown): Avatar3dError {
  if (e instanceof Avatar3dError) return e;
  const x = (e ?? {}) as { kind?: Fail; message?: string; retryAfter?: number };
  return typeof x.kind === "string" ? new Avatar3dError(x.kind, x.message, x.retryAfter ?? 0) : new Avatar3dError("error", String(x.message ?? e));
}
const seconds = (n: number) => Math.max(1, Math.round(n || 30));
export function plainNote(kind: Fail, retryAfter = 0): string {
  return kind === "login" ? "Log in to Roblox to see 3D models (Roblox only builds them for signed-in viewers)."
    : kind === "nowebgl" ? "3D view unavailable: WebGL is off in this browser."
    : kind === "rate" ? `Roblox limits how often 3D models can be built. Try again in ${seconds(retryAfter)} s.`
    : "Couldn't build the 3D model right now. Try again in a moment.";
}
/** The same, above a list of the avatar's items. */
export const failNote = (k: Fail, retryAfter = 0): string =>
  (k === "login" ? "Log in to Roblox to see this avatar in 3D (Roblox only renders it for signed-in viewers)."
    : k === "error" ? "Couldn't build the 3D avatar right now." : plainNote(k, retryAfter)) + " Item list below.";

const PARTS = ["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"] as const;
/** Body of POST avatar.roblox.com/v1/avatar/render for a 3D model. That request changes nothing. */
export function renderBody(av: V2Avatar) {
  const bodyColors: Record<string, string> = {};
  for (const p of PARTS) { const hex = av.bodyColor3s?.[`${p}Color3`]; if (hex) bodyColors[`${p}Color`] = hex.startsWith("#") ? hex : `#${hex}`; }
  return {
    thumbnailConfig: { thumbnailId: 3, thumbnailType: "3d", size: "420x420" },
    avatarDefinition: {
      assets: (av.assets ?? []).map((a): Record<string, unknown> => ({ id: a.id, ...(a.assetType ? { assetType: a.assetType } : {}), ...(a.currentVersionId ? { currentVersionId: a.currentVersionId } : {}), ...(a.meta ? { meta: a.meta } : {}) })),
      bodyColors, scales: av.scales ?? {}, playerAvatarType: { playerAvatarType: av.playerAvatarType },
    },
  };
}
export type RenderBody = ReturnType<typeof renderBody>;

/** A file on Roblox's CDN: a bare hash, or a full address on *.rbxcdn.com. Anything else throws, so no answer can send us elsewhere. */
export function hashUrl(hash: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(hash) || hash.startsWith("//")) {
    const u = URL.canParse(hash) ? new URL(hash) : null;
    if (!u) throw new Error("3D: bad model URL");
    if (u.protocol !== "https:" || !/^[a-z0-9-]+\.rbxcdn\.com$/i.test(u.hostname)) throw new Error("3D: model URL is not on the Roblox CDN");
    return u.href;
  }
  if (!/^[A-Za-z0-9_-]{4,160}$/.test(hash)) throw new Error("3D: bad model hash");
  let n = 31;
  for (let i = 0; i < hash.length; i++) n ^= hash.charCodeAt(i);
  return `https://t${n % 8}.rbxcdn.com/${hash}`;
}
/** Waits between asking again while Roblox builds (ms); null: give up, after about 25 s. */
export const pollDelay = (attempt: number): number | null => (attempt >= 10 ? null : Math.min(1000 + attempt * 500, 3000));

/** The same value always gives the same text, whatever the order of its keys. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (isObj(v)) return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}
/** A short key for a text. Not for secrets. */
export function fnvKey(s: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0xdeadbeef;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ ((c << 5) | (c >>> 3)), 0x85ebca6b) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
/** Same avatar, same key, in any order of items. */
export function definitionKey(body: RenderBody): string {
  const def = body.avatarDefinition, assets = [...def.assets].sort((x, y) => Number(x.id) - Number(y.id));
  return fnvKey(stableStringify({ cfg: body.thumbnailConfig, def: { ...def, assets } }));
}

// ── this item on that avatar ──
export const ASSET_NAME: Readonly<Record<number, string>> = {
  2: "TShirt", 8: "Hat", 11: "Shirt", 12: "Pants", 17: "Head", 18: "Face", 19: "Gear", 27: "Torso", 28: "RightArm", 29: "LeftArm",
  30: "LeftLeg", 31: "RightLeg", 41: "HairAccessory", 42: "FaceAccessory", 43: "NeckAccessory", 44: "ShoulderAccessory",
  45: "FrontAccessory", 46: "BackAccessory", 47: "WaistAccessory", 57: "EarAccessory", 58: "EyeAccessory",
  64: "TShirtAccessory", 65: "ShirtAccessory", 66: "PantsAccessory", 67: "JacketAccessory", 68: "SweaterAccessory",
  69: "ShortsAccessory", 70: "LeftShoeAccessory", 71: "RightShoeAccessory", 72: "DressSkirtAccessory", 79: "DynamicHead",
};
/** People stack these; every other type in ASSET_NAME takes the place of the worn one. */
const STACK = new Set([8, 42, 43, 44, 45, 46, 47, 57, 58]), isAccessory = (t = -1) => STACK.has(t) || t === 41;
const HEADS = [17, 79];
export const MAX_ACCESSORIES = 10;
/** Can this type be shown on an avatar? Animations, places, audio and bundles can't. */
export const previewable = (assetTypeId: number | undefined): boolean => assetTypeId != null && Object.hasOwn(ASSET_NAME, assetTypeId);

/** A plain grey R15 body. */
export function mannequinAvatar(): V2Avatar {
  return {
    playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 },
    bodyColor3s: Object.fromEntries(PARTS.map((p) => [`${p}Color3`, "A3A2A5"])), assets: [],
  };
}
/** `base` null: the mannequin. null back: this type can't be shown. `base` is never changed. */
export function buildItemAvatar(base: V2Avatar | null, item: { id: number; assetTypeId: number }): V2Avatar | null {
  const t = item.assetTypeId, name = ASSET_NAME[t];
  if (!previewable(t) || !name) return null;
  const av = base ?? mannequinAvatar();
  let assets = (av.assets ?? []).map((a) => ({ ...a }));
  if (assets.some((a) => a.id === item.id)) return { ...av, assets };
  if (!STACK.has(t)) {
    const clash = HEADS.includes(t) ? HEADS : [t];
    assets = assets.filter((a) => !clash.includes(a.assetType?.id ?? -1));
  } else if (assets.filter((a) => isAccessory(a.assetType?.id)).length >= MAX_ACCESSORIES) {
    const same = assets.findIndex((a) => a.assetType?.id === t);
    assets.splice(same >= 0 ? same : assets.findIndex((a) => isAccessory(a.assetType?.id)), 1);
  }
  assets.push({ id: item.id, assetType: { id: t, name } });
  return { ...av, assets };
}
