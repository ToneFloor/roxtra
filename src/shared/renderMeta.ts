// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js 31160-31247 (O9 / Knt / kZ / xge "avatarRender", Om / ub type sets).
// Per-asset `meta` that POST avatar.roblox.com/v1/avatar/render accepts. Avatar and outfit reads (v2 avatar, v3 outfit details) return
// meta with extra fields (staticFacialAnimation, identity position/rotation/scale on every rigid accessory...). RoGold never forwards
// that raw: it rebuilds meta per asset type for each target. Applied when sending (shared/avatarRender.ts), not in renderBody, so the
// many bundles that only build bodies stay small. Pure, unit tested (test/unit/rendermeta.test.mjs).

type V3 = { X: number; Y: number; Z: number };
export type AssetMeta = {
  order?: number; puffiness?: number; version?: number; headShape?: unknown; staticFacialAnimation?: unknown;
  position?: V3; rotation?: V3; scale?: V3;
};
/** Layered clothing (and eyebrow / eyelash): order + puffiness. */
export const LAYERED = new Set([64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77]);
/** Rigid accessories that can carry a position / rotation / scale refinement. */
export const RIGID = new Set([8, 41, 42, 43, 44, 45, 46, 47, 57, 58]);

const vec = (v: unknown): v is V3 => !!v && typeof v === "object" && ["X", "Y", "Z"].every((k) => Number.isFinite((v as Record<string, unknown>)[k]));
const ver = (m: AssetMeta) => (m.version !== undefined ? { version: m.version } : {});

/** The meta to send to the render route for an asset of this type, or undefined (send none). Never mutates `meta`. */
export function renderMeta(typeId: number | undefined, raw: unknown): AssetMeta | undefined {
  if (!raw || typeof raw !== "object" || typeId == null) return undefined;
  const m = raw as AssetMeta;
  if (LAYERED.has(typeId)) {
    if ((m.order ?? 0) === 0 && (m.puffiness ?? 0) === 0) return undefined;
    return { order: m.order ?? 0, puffiness: m.puffiness ?? 1, ...ver(m) };
  }
  if (typeId === 79) {
    // dynamic head: the head shape only; the render route does not take staticFacialAnimation
    return m.headShape !== undefined && m.headShape !== 0 ? { headShape: m.headShape, ...ver(m) } : undefined;
  }
  if (RIGID.has(typeId) && vec(m.position) && vec(m.rotation) && vec(m.scale)) {
    const { position: p, rotation: r, scale: s } = m;
    const moved = p.X !== 0 || p.Y !== 0 || p.Z !== 0 || r.X !== 0 || r.Y !== 0 || r.Z !== 0 || s.X !== 1 || s.Y !== 1 || s.Z !== 1;
    if (!moved) return undefined;
    const u = (s.X + s.Y + s.Z) / 3; // Roblox only renders a uniform scale
    return { position: { ...p }, rotation: { ...r }, scale: { X: u, Y: u, Z: u }, ...ver(m) };
  }
  return undefined;
}

/** The render body with every asset's meta rebuilt by renderMeta (assets without a type or a usable meta send none). */
export function cleanRenderBody<B extends { avatarDefinition: { assets: Record<string, unknown>[] } }>(body: B): B {
  return { ...body, avatarDefinition: { ...body.avatarDefinition, assets: body.avatarDefinition.assets.map((a) => {
    const { meta, ...rest } = a;
    const m = renderMeta((a.assetType as { id?: number } | undefined)?.id, meta);
    return m ? { ...rest, meta: m } : rest;
  }) } };
}
