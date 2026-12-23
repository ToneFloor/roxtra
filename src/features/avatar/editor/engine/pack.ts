// The saved form of an avatar ("buffer" of a device avatar): bytes in base64. Roxtra has stored this form since 0.8.0, written by the
// 3D package it used until 1.0.1. It is kept so that old saves still open. Numbers are rounded to the nearest step: packing what was just unpacked gives the same bytes.
import { COLOR_KEYS, isObj, type Colors, type Look, type Scales, type WAsset } from "../../look/types";
import type { Doc } from "../page/state";
import { CAP } from "./caps";
import { askNames } from "./names";

export type LocalJson = { name: string; id: number; creator?: number; date: number; image?: string; buffer: string; bg?: number };
/** What Roblox says about an item: the saved form has only its number. */
export type Known = { name: string; type: number };

const R15 = 1, ONE_COLOR = 2, CREATOR = 4;
const ORDER = 1, PLACE = 2, TURN = 4, SCALE = 8, LONG = 16, OLD_SHAPE = 32, STILL = 64, SHAPE = 128;
const SIZES = ["height", "width", "depth", "head", "bodyType", "proportion"] as const, AXES = ["X", "Y", "Z"] as const;
export const LAYERED = new Set([64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77]);
const NAMES: Record<number, string> = { 2: "TShirt", 8: "Hat", 11: "Shirt", 12: "Pants", 17: "Head", 18: "Face", 19: "Gear", 27: "Torso", 28: "RightArm", 29: "LeftArm", 30: "LeftLeg", 31: "RightLeg", 41: "HairAccessory", 42: "FaceAccessory", 43: "NeckAccessory", 44: "ShoulderAccessory", 45: "FrontAccessory",
  46: "BackAccessory", 47: "WaistAccessory", 48: "ClimbAnimation", 50: "FallAnimation", 51: "IdleAnimation", 52: "JumpAnimation", 53: "RunAnimation", 54: "SwimAnimation", 55: "WalkAnimation", 56: "PoseAnimation", 57: "EarAccessory", 58: "EyeAccessory", 61: "EmoteAnimation", 64: "TShirtAccessory", 65: "ShirtAccessory",
  66: "PantsAccessory", 67: "JacketAccessory", 68: "SweaterAccessory", 69: "ShortsAccessory", 70: "LeftShoeAccessory", 71: "RightShoeAccessory", 72: "DressSkirtAccessory", 76: "EyebrowAccessory", 77: "EyelashAccessory", 78: "MoodAnimation", 79: "DynamicHead", 88: "FaceMakeup", 89: "LipMakeup", 90: "EyeMakeup", 92: "AvatarBackground" };
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
/** 0 to 255 for lo to hi. */
const step = (v: number, lo: number, hi: number) => byte((v - lo) / (hi - lo) * 255);
const value = (b: number, lo: number, hi: number) => Math.round((lo + b / 255 * (hi - lo)) * 1e4) / 1e4;
/** Zero lies between two steps. Files from before we rounded have the one below it. */
const signed = (b: number, most: number) => b === 127 || b === 128 ? 0 : value(b, -most, most);
type Vec = Record<(typeof AXES)[number], number>;
/** Three finite numbers, or nothing. */
export function vec(meta: WAsset["meta"], key: string): [number, number, number] | null {
  const v = meta?.[key]; if (!isObj(v)) return null;
  const n = AXES.map((a) => { const x = v[a] ?? v[a.toLowerCase()]; return typeof x === "number" && Number.isFinite(x) ? x : key === "scale" ? 1 : 0; });
  return n as [number, number, number];
}
const count = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(255, Math.round(v)) : null;

export function packLook(look: Look, creator: number): string {
  const out: number[] = [], whole = (n: number, size: number) => { for (let i = 0; i < size; i++) out.push(Math.floor(n / 256 ** i) % 256); };
  const colors = COLOR_KEYS.map((k) => (look.colors?.[k] ?? "A3A2A5").replace("#", "").toUpperCase()), one = colors.every((c) => c === colors[0]), id = creator > 0 && creator < 2 ** 32;
  out.push((look.type === "R6" ? 0 : R15) | (one ? ONE_COLOR : 0) | (id ? CREATOR : 0));
  if (id) whole(creator, 4);
  for (const k of SIZES) { const b = byte((look.scales?.[k] ?? (k === "bodyType" || k === "proportion" ? 0 : 1)) * 100); if (k !== "proportion" || out.at(-1)) out.push(b); }
  // head, torso, left arm, right arm, left leg, right leg: the order of COLOR_KEYS
  for (const c of one ? colors.slice(0, 1) : colors) whole(parseInt(c.slice(4, 6) + c.slice(2, 4) + c.slice(0, 2), 16) || 0, 3);
  for (const a of look.assets) {
    const m = a.meta, order = count(m?.["order"]), p = vec(m, "position"), r = vec(m, "rotation"), s = vec(m, "scale");
    /** The three bytes, or nothing when they would say nothing. */
    const three = (v: number[] | null, lo: number, hi: number, nothing: number[]) => { const b = v?.map((x) => step(x, lo, hi)) ?? []; return b.every((x) => nothing.includes(x)) ? [] : b; }, place = three(p, -1, 1, [127, 128]), turn = three(r, -90, 90, [127, 128]), size = three(s, 0.5, 2, [85]);
    const shape = typeof m?.["headShape"] === "string" && m["headShape"] ? new TextEncoder().encode(m["headShape"]) : null, long = a.id >= 2 ** 32;
    out.push((order !== null ? ORDER : 0) | (place.length ? PLACE : 0) | (turn.length ? TURN : 0) | (size.length ? SCALE : 0) | (long ? LONG : 0) | (m?.["staticFacialAnimation"] === true ? STILL : 0) | (shape ? SHAPE : 0));
    whole(a.id, long ? 8 : 4);
    if (order !== null) out.push(order);
    out.push(...place, ...turn, ...size);
    if (shape) { whole(shape.length, 4); out.push(...shape); }
  }
  let text = ""; for (const b of out) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_");
}

const broken = () => new Error("This saved avatar is damaged and can't be opened.");
type Item = { id: number; meta?: NonNullable<WAsset["meta"]> };
/** Throws on data that is cut off or broken: never half an avatar. shortcut: the form doesn't say how many items it has, so a cut exactly between two items and four letters can't be seen. */
export function unpackLook(buffer: string): Omit<Look, "assets"> & { items: Item[] } {
  if (buffer.trim().length % 4) throw broken(); // we always fill up to four letters
  let raw: string; try { raw = atob(buffer.trim().replace(/-/g, "+").replace(/_/g, "/")); } catch { throw broken(); }
  let at = 0;
  const u8 = () => { if (at >= raw.length) throw broken(); return raw.charCodeAt(at++); }, whole = (n: number) => { let v = 0; for (let i = 0; i < n; i++) v += u8() * 256 ** i; return v; };
  const three = (f: (b: number) => number): Vec => ({ X: f(u8()), Y: f(u8()), Z: f(u8()) });
  const flags = u8(); if (flags & CREATOR) whole(4);
  const scales = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 } as Scales;
  for (const k of SIZES) if (k !== "proportion" || scales.bodyType > 0) scales[k] = u8() / 100;
  const hex = () => `#${[u8(), u8(), u8()].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase()}`, first = hex();
  const colors = Object.fromEntries(COLOR_KEYS.map((k, i) => [k, i && !(flags & ONE_COLOR) ? hex() : first])) as Colors, items: Item[] = [];
  while (at < raw.length) {
    const f = u8(), id = whole(f & LONG ? 8 : 4), meta: NonNullable<WAsset["meta"]> = {};
    if (f & ORDER) meta["order"] = u8();
    if (f & PLACE) meta["position"] = three((b) => signed(b, 1));
    if (f & TURN) meta["rotation"] = three((b) => signed(b, 90));
    if (f & SCALE) meta["scale"] = three((b) => value(b, 0.5, 2));
    if (f & OLD_SHAPE) whole(8);
    if (f & STILL) meta["staticFacialAnimation"] = true;
    if (f & SHAPE) { const n = whole(4); if (n > raw.length - at || n > CAP.shape) throw broken(); meta["headShape"] = new TextDecoder().decode(Uint8Array.from({ length: n }, u8)); }
    if (!Number.isSafeInteger(id) || id <= 0 || items.length >= CAP.items) throw broken();
    items.push({ id, ...(Object.keys(meta).length ? { meta: { version: 1, ...meta } } : {}) });
  }
  return { type: flags & R15 ? "R15" : "R6", colors, scales, items };
}

/** Layers that share a number, or have none, get numbers of their own again, in the order they came. */
function inOrder(assets: WAsset[]): WAsset[] {
  const layers = assets.filter((a) => LAYERED.has(a.assetType.id)), have = layers.map((a) => count(a.meta?.["order"]));
  if (new Set(have).size === have.length && !have.includes(null)) return assets;
  const sorted = [...layers].sort((a, b) => (count(a.meta?.["order"]) ?? 256) - (count(b.meta?.["order"]) ?? 256)), place = new Map(sorted.map((a, i) => [a.id, i + 1]));
  return assets.map((a) => place.has(a.id) ? { ...a, meta: { version: 1, ...a.meta, order: place.get(a.id)! } } : a);
}
/** For the items of an avatar opened here: numbers no one at Roblox knows any more. The 3D view names them. */
export const gone = new WeakMap<WAsset[], number[]>();
/** Works without the 3D view. Rejects with a sentence for the user when the avatar is damaged, or when Roblox gives no answer about an item (an ApiError: worth another try). */
export async function openSaved(j: LocalJson, ask = askNames): Promise<Doc> {
  const { items, ...rest } = unpackLook(j.buffer), bg = Number.isSafeInteger(j.bg) && j.bg! > 0 ? j.bg! : 0, seen = new Set<number>(), once = items.filter((a) => !seen.has(a.id) && !!seen.add(a.id));
  const known = await ask([...seen, ...(bg && !seen.has(bg) ? [bg] : [])]);
  const as = (x: Item): WAsset | null => { const k = known.get(x.id); return k ? { id: x.id, name: k.name || `#${x.id}`, assetType: { id: k.type, name: NAMES[k.type] ?? "Item" }, ...(x.meta ? { meta: x.meta } : {}) } : null; };
  const assets = inOrder(once.map(as).filter((a) => a !== null)); if (assets.filter((a) => LAYERED.has(a.assetType.id)).length > CAP.layers) throw broken();
  gone.set(assets, [...seen, ...(bg ? [bg] : [])].filter((id) => !known.has(id))); return { look: { ...rest, assets }, bg: bg ? as({ id: bg }) : null };
}
export const savedForm = (d: Doc, name: string, me: number): LocalJson => ({ name, id: 0, ...(me > 0 ? { creator: me } : {}), date: Date.now(), buffer: packLook(d.look, me), bg: d.bg?.id ?? 0 });
