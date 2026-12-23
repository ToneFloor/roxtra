// A look as a short text to share. Reading one only shows it; nothing is worn from here.
import { FALLBACK_TYPES } from "./plan";
import { normHex } from "./read";
import { COLOR_KEYS, isObj, posInt, SCALE_KEYS, type Colors, type Look, type Scales } from "./types";

export const LOOKCODE_PREFIX = "RXA1~";
const MAX_CODE = 20_000, MAX_ITEMS = 200;
/** Names are left out: a read look shows "#id" until they are looked up. */
export function encodeLook(look: Look): string {
  const { colors: c, scales: s } = look;
  const data = { v: 1, t: look.type === "R6" ? 1 : 0, a: look.assets.map((a) => [a.id, a.assetType.id]), c: c && COLOR_KEYS.map((k) => c[k].replace("#", "")), s: s && SCALE_KEYS.map((k) => Math.round(s[k] * 1000) / 1000) };
  return LOOKCODE_PREFIX + btoa(JSON.stringify(data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** null for anything that is not a whole code. */
export function decodeLook(code: string): Look | null {
  const text = (code ?? "").trim();
  if (!text.startsWith(LOOKCODE_PREFIX) || text.length > MAX_CODE) return null;
  let p: unknown;
  try { p = JSON.parse(atob(text.slice(LOOKCODE_PREFIX.length).replace(/-/g, "+").replace(/_/g, "/"))); } catch { return null; }
  if (!isObj(p) || p.v !== 1 || !Array.isArray(p.a) || p.a.length > MAX_ITEMS || !p.a.every(Array.isArray)) return null;
  const seen = new Set<number>(), assets = (p.a as unknown[][]).flatMap(([rawId, rawType]) => {
    const id = posInt(rawId), type = posInt(rawType) ?? 0;
    if (!id || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name: `#${id}`, assetType: { id: type, name: FALLBACK_TYPES.find((t) => t.id === type)?.name ?? "Unknown" } }];
  });
  const list = <K extends string, V>(x: unknown, keys: readonly K[], read: (v: unknown) => V | null): Record<K, V> | null => {
    if (!Array.isArray(x) || x.length !== keys.length) return null;
    const got = x.map(read);
    return got.includes(null) ? null : Object.fromEntries(keys.map((k, i) => [k, got[i]])) as Record<K, V>;
  };
  return { type: p.t === 1 ? "R6" : "R15", assets, colors: list(p.c, COLOR_KEYS, normHex) as Colors | null, scales: list(p.s, SCALE_KEYS, (v) => typeof v === "number" && v >= 0 && v <= 2 ? v : null) as Scales | null }; // Roblox's sizes run from 0 to 1.05: a wild one would keep the 3D view busy for good
}
