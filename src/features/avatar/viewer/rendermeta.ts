// The extra data (`meta`) of each item in a request to draw an avatar, built anew: one field Roblox doesn't take costs the whole picture.
import { isObj } from "../look/types";

const LAYERED = new Set([64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77]), MOVABLE = new Set([8, 41, 42, 43, 44, 45, 46, 47, 57, 58]), HEAD = 79;
type Meta = Record<string, unknown>;
type Point = { X: number; Y: number; Z: number };

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
function point(v: unknown): Point | null {
  if (!isObj(v)) return null;
  const X = num(v.X), Y = num(v.Y), Z = num(v.Z);
  return X === undefined || Y === undefined || Z === undefined ? null : { X, Y, Z };
}
const all = ({ X, Y, Z }: Point, n: number) => [X, Y, Z].every((v) => v === n);
/** Roblox draws one size: the average. Kept between the ends, or three equal sizes could come out a digit off. */
function even({ X, Y, Z }: Point): Point {
  const size = Math.min(Math.max(X, Y, Z), Math.max(Math.min(X, Y, Z), (X + Y + Z) / 3));
  return { X: size, Y: size, Z: size };
}

function layered(raw: Meta): Meta | undefined {
  const order = num(raw.order) ?? 0, puffiness = num(raw.puffiness);
  return order || puffiness ? { order, puffiness: puffiness ?? 1 } : undefined;
}
function moved(raw: Meta): Meta | undefined {
  const position = point(raw.position), rotation = point(raw.rotation), scale = point(raw.scale);
  if (!position || !rotation || !scale || (all(position, 0) && all(rotation, 0) && all(scale, 1))) return undefined;
  return { position, rotation, scale: even(scale) };
}
function head({ headShape: shape }: Meta): Meta | undefined {
  return (typeof shape === "string" ? shape.trim() : num(shape)) ? { headShape: shape } : undefined;
}

/** What goes along with an item of this kind. undefined: nothing. */
export function renderMeta(typeId: number | undefined, raw: unknown): Meta | undefined {
  if (typeId === undefined || !isObj(raw)) return undefined;
  const meta = LAYERED.has(typeId) ? layered(raw) : MOVABLE.has(typeId) ? moved(raw) : typeId === HEAD ? head(raw) : undefined, version = num(raw.version);
  return meta && version !== undefined ? { ...meta, version } : meta;
}

/** A copy of the item. `meta` is rebuilt, or not there at all. */
function cleanItem(item: object): object {
  const copy: { assetType?: { id?: number }; meta?: unknown } = { ...item }, clean = renderMeta(copy.assetType?.id, copy.meta);
  if (clean) copy.meta = clean;
  else delete copy.meta;
  return copy;
}
/** A new body: callers use the one they gave as a key. */
export function cleanRenderBody<B extends { avatarDefinition: { assets: readonly object[] } }>(body: B): B {
  const { avatarDefinition: avatar } = body;
  return { ...body, avatarDefinition: { ...avatar, assets: avatar.assets.map(cleanItem) } };
}
