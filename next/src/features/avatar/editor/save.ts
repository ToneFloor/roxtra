// The full editor's Save: one request with only the parts that changed. Its own allow list, checked again right before it is sent.
import { COLOR_KEYS, isObj, SCALE_KEYS, type Look } from "../look/types";
import { pickAll, wearingPayload, type Step } from "../look/steps";
import type { Preview, Whole } from "../api/change";

const URL_V4 = "https://avatar.roblox.com/v4/avatar";
const PART: Readonly<Record<string, string>> = { UpdateAssets: "assets", UpdateBodyColors: "bodyColors", UpdateAvatarType: "playerAvatarType", UpdateScales: "scale" };

/** null: nothing to send. */
export function lookStep({ diff: d, out }: Pick<Preview, "diff"> & { out: Look }, background?: number): Step | null {
  const updateTypes: string[] = [], updateAvatarModel: Record<string, unknown> = {};
  const add = (type: string, value: unknown) => { updateTypes.push(type); updateAvatarModel[PART[type]!] = value; };
  if (d.added.length || d.removed.length || d.metaChanged.length) add("UpdateAssets", wearingPayload(out.assets).assets);
  if (d.colors.length && out.colors) add("UpdateBodyColors", pickAll(COLOR_KEYS, out.colors));
  if (d.type && out.type) add("UpdateAvatarType", out.type);
  if (d.scales.length && out.scales) add("UpdateScales", pickAll(SCALE_KEYS, out.scales));
  if (background !== undefined) updateTypes.push("UpdateBackground");
  if (!updateTypes.length) return null;
  return { label: "Save avatar", method: "PATCH", url: URL_V4, ...(background !== undefined ? { unseen: true as const } : {}),
    body: { updateTypes, avatarDefinition: { updateAvatarModel, ...(background !== undefined ? { updateAvatarConfig: { backgroundRequestModel: { id: background } } } : {}) } } };
}
const id = (v: unknown, min: number) => typeof v === "number" && Number.isSafeInteger(v) && v >= min;
/** Throws unless every part that is named is there, whole, and nothing else is. */
export function checkLookStep(s: Step): Step {
  const no = (): never => { throw new Error("blocked request: this is not a save of the avatar"); };
  if (s.method !== "PATCH" || s.url !== URL_V4 || !isObj(s.body)) return no();
  const { updateTypes: types, avatarDefinition: def } = s.body;
  if (!Array.isArray(types) || !types.length || new Set(types).size !== types.length || !isObj(def) || !isObj(def["updateAvatarModel"])) return no();
  const model = def["updateAvatarModel"], config = def["updateAvatarConfig"], named = types.filter((t) => t !== "UpdateBackground").map((t) => PART[String(t)]);
  if (Object.keys(s.body).length !== 2 || Object.keys(def).some((k) => k !== "updateAvatarModel" && k !== "updateAvatarConfig") || Object.keys(model).sort().join() !== [...named].sort().join() || named.includes(undefined)) return no();
  if (types.includes("UpdateBackground") !== (config !== undefined)) return no();
  if (config !== undefined && !(isObj(config) && Object.keys(config).join() === "backgroundRequestModel" && isObj(config["backgroundRequestModel"]) && id(config["backgroundRequestModel"]["id"], 0))) return no();
  const { assets, bodyColors: colors, playerAvatarType: type, scale } = model;
  if (assets !== undefined && !(Array.isArray(assets) && assets.every((a) => isObj(a) && id(a["id"], 1)))) return no();
  if (colors !== undefined && !(isObj(colors) && COLOR_KEYS.every((k) => /^#[0-9A-F]{6}$/i.test(String(colors[k]))))) return no();
  if (scale !== undefined && !(isObj(scale) && SCALE_KEYS.every((k) => typeof scale[k] === "number" && Number.isFinite(scale[k])))) return no();
  if (type !== undefined && type !== "R6" && type !== "R15") return no();
  return s;
}
export const wholeLook = (background?: number): Whole => ({ steps: (p) => { const s = lookStep(p, background); return s ? [s] : []; }, check: checkLookStep });
