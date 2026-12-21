// Avatars saved on this device, the last outfit after a crash, and the editor's own settings: their stored shapes, exactly as 0.8.0 wrote them.
// The page can't write these keys, so it asks the worker, which reads the list again and changes only the one entry.
// Adapted from RoAvatar (GPL-3.0), roavatar-renderer's Outfit.toBuffer and LocalOutfit, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { message } from "../../../core/messages";
import { COLOR_KEYS, isObj, type AvatarType, type Colors, type Meta, type Scales, type WAsset } from "../look/types";

export const OUTFITS = "localOutfits", RECOVERY = "rxav.recovery-outfit", MAX_SAVED = 1000;
export type Kept = { name: string; id: number; creator: number; date: number; image?: string; buffer: string; bg: number };
export const OPTIONS = { effects: "rxav.s-postprocessing", quality: "rxav.s-rbfquality", mute: "rxav.s-mute-sounds", counters: "rxav.s-show-accessory-counter", recovery: "rxav.s-recovery-outfit" } as const;
export type OptionName = keyof typeof OPTIONS;
export const readOptions = (have: Readonly<Record<string, unknown>>): Record<OptionName, boolean> => Object.fromEntries(Object.entries(OPTIONS).map(([k, key]) => [k, typeof have[key] === "boolean" ? have[key] : k === "recovery"])) as Record<OptionName, boolean>;

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v), BUFFER = /^[A-Za-z0-9+/]{12,8000}={0,2}$/;
/** One stored entry, or null when it is not one. Nothing extra gets through. */
export function keptOf(v: unknown): Kept | null {
  if (!isObj(v) || typeof v["name"] !== "string" || !num(v["date"]) || typeof v["buffer"] !== "string" || !BUFFER.test(v["buffer"])) return null;
  const image = v["image"], n = (x: unknown) => (num(x) && x >= 0 ? x : 0);
  return { name: v["name"].slice(0, 1000), id: n(v["id"]), creator: n(v["creator"]), date: v["date"], ...(typeof image === "string" && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]{1,200000}$/.test(image) ? { image } : {}), buffer: v["buffer"], bg: n(v["bg"]) };
}
/** Same name and same date: the same one, also in an import. */
export const keptKey = (k: Pick<Kept, "name" | "date">): string => `${k.name}|${k.date}`;
export type DeviceOp = { op: "add"; rows: Kept[] } | { op: "put"; key: string; row: Kept } | { op: "remove"; key: string };
export type DeviceDone = { done: number; /** Not taken: already there, or the list is full. */ left: number };
/** The list after `o`. null: nothing to write. Entries we can't read stay as they are. */
export function applyOp(have: unknown, o: DeviceOp): { list: unknown[] | null } & DeviceDone {
  if (have !== undefined && have !== null && !Array.isArray(have)) throw new Error("The avatars on this device could not be read, so nothing was changed.");
  const list = [...(have ?? []) as unknown[]], at = (key: string) => list.findIndex((x) => { const k = keptOf(x); return !!k && keptKey(k) === key; });
  if (o.op === "add") {
    let done = 0;
    for (const r of o.rows) if (list.length < MAX_SAVED && at(keptKey(r)) < 0) { list.push(r); done++; }
    return { list: done ? list : null, done, left: o.rows.length - done };
  }
  const i = at(o.key);
  if (i < 0) return { list: null, done: 0, left: 1 };
  if (o.op === "put") list[i] = o.row; else list.splice(i, 1);
  return { list, done: 1, left: 0 };
}
const text = (v: unknown): v is string => typeof v === "string" && v.length < 1100;
export const deviceChange = /* @__PURE__ */ message<DeviceOp, DeviceDone>("rx-avatar-device", { from: "roblox", limit: [20, 500], input: (v) => {
  if (!isObj(v)) return null;
  if (v["op"] === "remove") return text(v["key"]) ? { op: "remove", key: v["key"] } : null;
  if (v["op"] === "put") { const row = keptOf(v["row"]); return row && text(v["key"]) ? { op: "put", key: v["key"], row } : null; }
  if (v["op"] !== "add" || !Array.isArray(v["rows"]) || !v["rows"].length || v["rows"].length > MAX_SAVED) return null;
  const rows = v["rows"].map(keptOf);
  return rows.every((r) => r !== null) ? { op: "add", rows } : null;
} });
/** null: there is nothing to go back to. */
export const keepLast = /* @__PURE__ */ message<{ row: Kept | null }, void>("rx-avatar-last", { from: "roblox", limit: [30, 500], input: (v) => { const row = isObj(v) ? v["row"] : 0; if (row === null) return { row: null }; const k = keptOf(row); return k ? { row: k } : null; } });
export const keepOption = /* @__PURE__ */ message<{ name: OptionName; on: boolean }, void>("rx-avatar-option", { from: "roblox", limit: [20, 500], input: (v) => isObj(v) && typeof v["name"] === "string" && Object.hasOwn(OPTIONS, v["name"]) && typeof v["on"] === "boolean" ? { name: v["name"] as OptionName, on: v["on"] } : null });

// ── the look in a few bytes ──
export type Packed = { type: AvatarType; colors: Colors; scales: Scales; /** Kind and name are not in it: the catalog knows them. */ assets: { id: number; meta?: Meta }[] };
const AXES = ["X", "Y", "Z"] as const, RANGE = { position: [-1, 1], rotation: [-90, 90], scale: [0.5, 2] } as const, FLAG = { position: 2, rotation: 4, scale: 8 } as const;
type Vec = Record<(typeof AXES)[number], number>;
const isVec = (v: unknown): v is Vec => isObj(v) && AXES.every((k) => num(v[k]));
/** Too close to normal to be worth its bytes. */
const isNothing = (k: keyof typeof RANGE, v: Vec) => k === "scale" ? AXES.every((x) => Math.round(v[x] * 100) === 100) : AXES.reduce((n, x) => n + Math.abs(v[x]), 0) < 0.01;

export function pack(l: { type: AvatarType; colors: Colors; scales: Scales; assets: readonly WAsset[] }): string {
  const out: number[] = [], byte = (n: number) => { out.push(Math.max(0, Math.min(255, Math.round(n)))); }, u32 = (n: number) => { for (let i = 0; i < 4; i++) out.push(Math.floor(n / 256 ** i) % 256); };
  const colors = COLOR_KEYS.map((k) => l.colors[k].toUpperCase()), one = colors.every((c) => c === colors[0]), s = l.scales;
  byte((l.type === "R15" ? 1 : 0) + (one ? 2 : 0));
  for (const n of [s.height, s.width, s.depth, s.head, s.bodyType]) byte(n * 100);
  if (Math.round(s.bodyType * 100) > 0) byte(s.proportion * 100);
  for (const c of one ? [colors[0]!] : colors) for (let i = 1; i < 7; i += 2) byte(parseInt(c.slice(i, i + 2), 16));
  for (const a of l.assets) {
    const m = a.meta ?? {}, places = (Object.keys(FLAG) as (keyof typeof FLAG)[]).filter((k) => isVec(m[k]) && !isNothing(k, m[k])), big = a.id >= 2 ** 32, shape = typeof m["headShape"] === "string" ? new TextEncoder().encode(m["headShape"]) : null;
    byte((num(m["order"]) ? 1 : 0) + places.reduce((n, k) => n + FLAG[k], 0) + (big ? 16 : 0) + (m["staticFacialAnimation"] === true ? 64 : 0) + (shape ? 128 : 0));
    u32(a.id % 2 ** 32); if (big) u32(Math.floor(a.id / 2 ** 32));
    if (num(m["order"])) byte(m["order"]);
    for (const k of places) { const [lo, hi] = RANGE[k], v = m[k] as Vec; for (const x of AXES) byte(((v[x] - lo) / (hi - lo)) * 255); }
    if (shape) { u32(shape.length); out.push(...shape); }
  }
  return btoa(String.fromCharCode(...out));
}
/** Throws when it is cut off or not one of ours. */
export function unpack(buffer: string): Packed {
  const b = Uint8Array.from(atob(buffer), (c) => c.charCodeAt(0));
  let at = 0;
  const byte = () => { const n = b[at++]; if (n === undefined) throw new Error("This saved avatar is damaged."); return n; }, u32 = () => { let n = 0; for (let i = 0; i < 4; i++) n += byte() * 256 ** i; return n; };
  const flags = byte();
  if (flags & 4) u32(); // who made it
  const height = byte() / 100, width = byte() / 100, depth = byte() / 100, head = byte() / 100, bodyType = byte() / 100, proportion = bodyType > 0 ? byte() / 100 : 0;
  const color = () => `#${[byte(), byte(), byte()].map((n) => n.toString(16).padStart(2, "0")).join("").toUpperCase()}`, first = flags & 2 ? color() : null;
  const colors = Object.fromEntries(COLOR_KEYS.map((k) => [k, first ?? color()])) as Colors, assets: Packed["assets"] = [];
  while (at < b.length) {
    const f = byte(), id = u32() + (f & 16 ? u32() * 2 ** 32 : 0), meta: Meta = {};
    if (f & 1) meta["order"] = byte();
    for (const k of Object.keys(FLAG) as (keyof typeof FLAG)[]) if (f & FLAG[k]) { const [lo, hi] = RANGE[k]; meta[k] = Object.fromEntries(AXES.map((x) => [x, Math.round((lo + (byte() / 255) * (hi - lo)) * 1e4) / 1e4])); }
    if (f & 32) { u32(); u32(); }
    if (f & 128) { const n = u32(); if (n > 200 || at + n > b.length) throw new Error("This saved avatar is damaged."); meta["headShape"] = new TextDecoder().decode(b.subarray(at, at + n)); at += n; }
    if (f & 64) meta["staticFacialAnimation"] = true;
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("This saved avatar is damaged.");
    assets.push({ id, ...(Object.keys(meta).length ? { meta: { version: 1, ...meta } } : {}) });
  }
  return { type: flags & 1 ? "R15" : "R6", colors, scales: { height, width, depth, head, bodyType, proportion }, assets };
}
