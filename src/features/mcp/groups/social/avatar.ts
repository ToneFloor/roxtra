// roxtra_avatar. Changes read what is worn, merge, and send that part whole.
import { isObj, type Obj, posInt } from "../../worker/value";
import { ids, oneOf } from "../args";
import { call, num, type Req, req, type Tools, wrong } from "../kit";
import { AV, AV4, avatar as now, emoteSlots, group, worn } from "./look";

/** Roblox's own editor names the parts it changes like this (UpdateBodyColors, UpdateScales and UpdateAvatarType follow its v2 docs). */
const change = (updateTypes: string[], avatarDefinition: Obj): Req => req("PATCH", AV4, { updateTypes, avatarDefinition });
const COLORS = ["headColor", "torsoColor", "rightArmColor", "leftArmColor", "rightLegColor", "leftLegColor"], SCALES = ["height", "width", "head", "depth", "proportion", "bodyType"];
/** Every key known, every value good, and at least one. */
const table = (v: unknown, keys: readonly string[], good: (x: unknown) => boolean): v is Obj => isObj(v) && Object.keys(v).length > 0 && Object.entries(v).every(([k, x]) => keys.includes(k) && good(x));

function camera(x: unknown): Obj {
  const c = isObj(x) ? x.camera : null;
  if (!isObj(x) || ![0, 1, 2].includes(x.thumbnailType as number) || !(x.emoteAssetId === 0 || posInt(x.emoteAssetId)) || !isObj(c) || [c.fieldOfViewDeg, c.yRotDeg, c.distanceScale].some((n) => num(n) === null))
    return wrong("Each thumbnail needs thumbnailType 0-2, emoteAssetId (0 = none) and camera {fieldOfViewDeg, yRotDeg, distanceScale}.");
  return { thumbnailType: x.thumbnailType, emoteAssetId: x.emoteAssetId, camera: { fieldOfViewDeg: c.fieldOfViewDeg, yRotDeg: c.yRotDeg, distanceScale: c.distanceScale } };
}

export const avatar: Tools[string] = {
  get: (_, f) => now(f),
  rules: call(() => req("GET", `${AV}/v1/avatar-rules`)),
  redraw: call(() => req("POST", `${AV}/v1/avatar/redraw-thumbnail`)),
  rig: call((p) => change(["UpdateAvatarType"], { updateAvatarModel: { playerAvatarType: oneOf(p, "avatarType", ["R6", "R15"] as const) === "R6" ? 1 : 3 } })),
  /** Only the types that are listed are sent: the other picture keeps its settings. */
  thumbnail_camera: call((p) => Array.isArray(p.thumbnails) && p.thumbnails.length > 0 && p.thumbnails.length <= 3
    ? change(["UpdateThumbnailCustomizations"], { updateAvatarConfig: { thumbnailCustomizationModels: p.thumbnails.map(camera) } }) : wrong("thumbnails must be a list of 1-3 {thumbnailType, emoteAssetId, camera}.")),
  wear: call(async (p, f) => {
    const list = ids(p, "assetIds", 50), cur = worn(await now(f));
    return change(["UpdateAssets"], { updateAvatarModel: { assets: [...cur, ...list.filter((id) => !cur.some((c) => c.id === id)).map((id) => ({ id }))] } });
  }),
  remove: call(async (p, f) => {
    const list = ids(p, "assetIds", 50);
    return change(["UpdateAssets"], { updateAvatarModel: { assets: worn(await now(f)).filter((c) => !list.includes(c.id)) } });
  }),
  body_colors: call(async (p, f) => {
    const c = p.bodyColors;
    if (!table(c, COLORS, (v) => typeof v === "string" && /^#?[0-9a-f]{6}$/i.test(v))) wrong(`bodyColors must map ${COLORS.join(", ")} to "#RRGGBB".`);
    const mine = Object.fromEntries(Object.entries(c as Obj).map(([k, v]) => [k, "#" + String(v).replace("#", "").toUpperCase()]));
    return change(["UpdateBodyColors"], { updateAvatarModel: { bodyColors: { ...group(await now(f), "bodyColors", "your body colours"), ...mine } } });
  }),
  scales: call(async (p, f) => {
    if (!table(p.scales, SCALES, (v) => typeof v === "number" && v >= 0 && v <= 2)) wrong(`scales must map ${SCALES.join(", ")} to numbers 0-2 (avatar rules give the real bounds).`);
    return change(["UpdateScales"], { updateAvatarModel: { scales: { ...group(await now(f), "scales", "your body scales"), ...p.scales as Obj } } });
  }),
  emotes: call(async (p, f) => {
    const e = p.emotes, ok = (x: unknown) => isObj(x) && !!posInt(x.position) && (x.position as number) <= 8 && (x.assetId === 0 || !!posInt(x.assetId));
    if (!Array.isArray(e) || !e.length || e.length > 8 || !e.every(ok)) wrong("emotes must be 1-8 {position 1-8, assetId} (assetId 0 empties the slot).");
    const slots = emoteSlots(await now(f));
    for (const x of e as { position: number; assetId: number }[]) if (x.assetId) slots.set(x.position, x.assetId); else slots.delete(x.position);
    // the whole bar at once: a slot that is not listed becomes empty
    return change(["UpdateEmotes"], { updateAvatarConfig: { emoteRequestModels: [...slots].sort((x, y) => x[0] - y[0]).map(([position, assetId]) => ({ assetId, position })) } });
  }),
};
