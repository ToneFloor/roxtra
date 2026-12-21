// roxtra_outfits, and the looks people publish.
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isObj, type Obj, pool, qs } from "../../worker/value";
import { cursor, given, ids, maybeId, maybeText, single, some, text } from "../args";
import { call, get, idOf, me, req, sent, stop, type Tools, unsent, wrong } from "../kit";
import { AV, AV4, avatar, group, isRig, parts, unread, worn } from "./look";

const LOOK = "https://apis.roblox.com/look-api";
const user = async (p: Obj, f: Fetch): Promise<number> => maybeId(p, "userId") ?? me(f);
/** Field of an outfit -> what Roblox calls changing it. */
const TYPES: Record<string, string> = { name: "UpdateName", assets: "UpdateAssets", bodyColors: "UpdateBodyColors", scale: "UpdateScales", playerAvatarType: "UpdateAvatarType" };

/** The given name and items, or with `snapshot` what is worn now. */
async function model(p: Obj, f: Fetch, snapshot: boolean): Promise<Obj> {
  if (p.assetIds !== undefined && p.fromCurrent) wrong("Give only one of assetIds, fromCurrent.");
  const name = maybeText(p, "name", 100, 1), out: Obj = name === undefined ? {} : { name };
  if (p.assetIds !== undefined) return { ...out, assets: ids(p, "assetIds", 50).map((id) => ({ id })) };
  if (!snapshot) return out;
  const d = await avatar(f), rig = (d.avatarModel as Obj).playerAvatarType;
  return { ...out, assets: worn(d), bodyColors: group(d, "bodyColors", "your body colours"), scale: group(d, "scales", "your body scales"), playerAvatarType: rig ?? unread("your body type") };
}

export const outfits: Tools[string] = {
  list: call(async (p, f) => req("GET", `${AV}/v2/avatar/users/${await user(p, f)}/outfits${qs({ paginationToken: cursor(p), outfitType: "Avatar", page: 1, itemsPerPage: clampLimit(p.limit, 50), isEditable: true })}`)),
  get: call((p) => req("GET", `${AV}/v4/outfits/${idOf(p, "outfitId")}/details`)),
  create: call(async (p, f) => req("POST", `${AV}/v4/outfits/create`, { outfitDefinition: { updateOutfitModel: await model(p, f, true) } })),
  update: call(async (p, f) => {
    const id = idOf(p, "outfitId"), m = await model(p, f, p.fromCurrent === true), updateTypes = Object.keys(m).map((k) => TYPES[k]);
    return updateTypes.length ? req("PATCH", `${AV}/v4/outfits/${id}`, { updateTypes, outfitDefinition: { updateOutfitModel: m } }) : wrong("Give name, assetIds or fromCurrent:true.");
  }),
  delete: call((p) => req("POST", `${AV}/v1/outfits/${idOf(p, "outfitId")}/delete`)),
  /** The parts you own, with the outfit's colours, sizes and body type. */
  async wear(p, f) {
    const d = await get(`${AV}/v4/outfits/${idOf(p, "outfitId")}/details`, f), o = isObj(d) && isObj(d.outfitModel) ? d.outfitModel : unread("this outfit");
    const all = parts(o.assets, "this outfit"), uid = await me(f);
    const mine = await pool(all, 4, async (x) => { const v = await get(`https://inventory.roblox.com/v1/users/${uid}/items/Asset/${x.id}/is-owned`, f); return typeof v === "boolean" ? v : unread(`whether you own item ${x.id}`); });
    const assets = all.filter((_, i) => mine[i]), skippedNotOwned = all.filter((_, i) => !mine[i]).map((x) => x.id);
    if (all.length && !assets.length) stop("not_owned", "You own none of this outfit's items, so wearing it would take everything off. Nothing was changed.", { skippedNotOwned });
    const m: Obj = { assets }, updateTypes = ["UpdateAssets"];
    if (isObj(o.bodyColors)) { m.bodyColors = o.bodyColors; updateTypes.push("UpdateBodyColors"); }
    if (isObj(o.scale)) { m.scales = o.scale; updateTypes.push("UpdateScales"); }
    if (isRig(o.playerAvatarType)) { m.playerAvatarType = o.playerAvatarType; updateTypes.push("UpdateAvatarType"); }
    const r = req("PATCH", AV4, { updateTypes, avatarDefinition: { updateAvatarModel: m } });
    return p.dryRun === true ? unsent(r, { skippedNotOwned }) : { result: await sent(r, p, f), worn: assets.length, skippedNotOwned };
  },
  pin_get: call((p) => req("GET", `${AV}/v4/outfits/pinned-outfit${qs({ universeId: idOf(p, "universeId") })}`)),
  pin: call((p) => req("PUT", `${AV}/v4/outfits/pin`, { universeId: String(idOf(p, "universeId")), outfitId: String(idOf(p, "outfitId")) })),
  unpin: call((p) => req("DELETE", `${AV}/v4/outfits/pin`, { universeId: String(idOf(p, "universeId")), ...given(p, ["outfitId"], (k) => String(idOf(p, k))) })),
  looks: call(async (p, f) => {
    single(p, "lookId", "userId");
    return req("GET", p.lookId !== undefined ? `${LOOK}/v2/looks/${idOf(p, "lookId")}` : `${LOOK}/v1/users/${await user(p, f)}/looks${qs({ limit: clampLimit(p.limit, 25, 50), cursor: cursor(p) })}`);
  }),
  look_update: call((p) => req("PATCH", `${LOOK}/v1/looks/${idOf(p, "lookId")}`, some({ ...given(p, ["name"], () => text(p, "name", 100)), ...given(p, ["description"], () => text(p, "description", 1000, 0)) }, "Give name or description."))),
  look_delete: call((p) => req("DELETE", `${LOOK}/v1/looks/${idOf(p, "lookId")}`)),
};
