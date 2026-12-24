// A look as a short text that people send each other. The form is fixed: old codes must stay readable, and old versions must read new ones.
import { FALLBACK_TYPES } from "./plan";
import { normHex } from "./read";
import { COLOR_KEYS, isObj, posInt, SCALE_KEYS, type Colors, type Look, type Scales, type WAsset } from "./types";

export const LOOKCODE_PREFIX = "RXA1~";
/** An item takes at most 32 characters, so the longest code we accept has room for all of them. */
const MAX_ITEMS = 500, MAX_LENGTH = 30_000;
/** Roblox's own sizes end at 1.05. A wild one would keep the 3D view busy for good. */
const MAX_SCALE = 2;

export function encodeLook(look: Look): string {
  const { colors, scales } = look, json = JSON.stringify({
    v: 1, t: look.type === "R6" ? 1 : 0, a: look.assets.map((a) => [a.id, a.assetType.id]),
    c: colors && COLOR_KEYS.map((k) => colors[k].replace("#", "")), s: scales && SCALE_KEYS.map((k) => Math.round(scales[k] * 1000) / 1000),
  });
  return LOOKCODE_PREFIX + btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** null: not a whole code. The text comes from anyone, so this never throws. */
export function decodeLook(code: string): Look | null {
  const text = typeof code === "string" ? code.replace(/\s+/g, "") : ""; // mail and chat programs wrap long lines
  if (!text.startsWith(LOOKCODE_PREFIX) || text.length > MAX_LENGTH) return null;
  const packed = text.slice(LOOKCODE_PREFIX.length);
  if (!/^[\w-]+$/.test(packed)) return null;
  let raw: unknown;
  try { raw = JSON.parse(atob(packed.replace(/-/g, "+").replace(/_/g, "/"))); } catch { return null; }
  if (!isObj(raw) || raw.v !== 1 || !Array.isArray(raw.a) || raw.a.length > MAX_ITEMS || !raw.a.every(Array.isArray)) return null;
  const assets = new Map<number, WAsset>();
  for (const [rawId, rawType] of raw.a as unknown[][]) {
    const id = posInt(rawId), type = posInt(rawType) ?? 0;
    if (id && !assets.has(id)) assets.set(id, { id, name: `#${id}`, assetType: { id: type, name: FALLBACK_TYPES.find((t) => t.id === type)?.name ?? "Unknown" } });
  }
  return { type: raw.t === 1 ? "R6" : "R15", assets: [...assets.values()], colors: unpackColors(raw.c), scales: unpackScales(raw.s) };
}
function unpackColors(c: unknown): Colors | null {
  const hex = Array.isArray(c) && c.length === COLOR_KEYS.length ? c.map(normHex) : [null];
  return hex.includes(null) ? null : Object.fromEntries(COLOR_KEYS.map((k, i) => [k, hex[i]])) as Colors;
}
function unpackScales(s: unknown): Scales | null {
  if (!Array.isArray(s) || s.length !== SCALE_KEYS.length || !s.every((n) => typeof n === "number" && n >= 0 && n <= MAX_SCALE)) return null;
  return Object.fromEntries(SCALE_KEYS.map((k, i) => [k, s[i]])) as Scales;
}
