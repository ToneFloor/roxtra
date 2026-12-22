// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js 31160-31247 (meta per asset type for the avatar render request).
// What Roblox's render request accepts as `meta`, per kind of item. The avatar and outfit answers carry more than that, and one wrong field
// costs the whole picture (400), so meta is always built again here.
import { isObj } from "../look/types";

type V3 = { X: number; Y: number; Z: number };
export type AssetMeta = { order?: number; puffiness?: number; version?: number; headShape?: unknown; position?: V3; rotation?: V3; scale?: V3 };
/** Layered clothing, eyebrows and eyelashes. */
export const LAYERED: ReadonlySet<number> = new Set([64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77]);
/** Accessories that can be moved, turned and resized. */
export const RIGID: ReadonlySet<number> = new Set([8, 41, 42, 43, 44, 45, 46, 47, 57, 58]);
const vec = (v: unknown): v is V3 => isObj(v) && ["X", "Y", "Z"].every((k) => Number.isFinite(v[k]));
const all = (v: V3, n: number) => v.X === n && v.Y === n && v.Z === n;

/** undefined: send none. */
export function renderMeta(typeId: number | undefined, raw: unknown): AssetMeta | undefined {
  if (!isObj(raw) || typeId == null) return undefined;
  const m = raw as AssetMeta, version = m.version !== undefined ? { version: m.version } : {};
  if (LAYERED.has(typeId)) return (m.order ?? 0) === 0 && (m.puffiness ?? 0) === 0 ? undefined : { order: m.order ?? 0, puffiness: m.puffiness ?? 1, ...version };
  if (typeId === 79) return m.headShape !== undefined && m.headShape !== 0 ? { headShape: m.headShape, ...version } : undefined;
  if (!RIGID.has(typeId) || !vec(m.position) || !vec(m.rotation) || !vec(m.scale)) return undefined;
  if (all(m.position, 0) && all(m.rotation, 0) && all(m.scale, 1)) return undefined;
  const u = (m.scale.X + m.scale.Y + m.scale.Z) / 3; // Roblox renders one size for all three axes
  return { position: { ...m.position }, rotation: { ...m.rotation }, scale: { X: u, Y: u, Z: u }, ...version };
}
/** The body with every item's meta built again. */
export function cleanRenderBody<B extends { avatarDefinition: { assets: Record<string, unknown>[] } }>(body: B): B {
  const assets = body.avatarDefinition.assets.map(({ meta, ...rest }) => {
    const m = renderMeta(isObj(rest.assetType) ? rest.assetType.id as number : undefined, meta);
    return m ? { ...rest, meta: m } : rest;
  });
  return { ...body, avatarDefinition: { ...body.avatarDefinition, assets } };
}
