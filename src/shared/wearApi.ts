// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (Multiple Accessories equip toggle Ur ~4399-4460, refinement apply sn ~5040-5160). Rewritten onto Roxtra's api.ts / avatarwear.ts; no RoGold backend, licence or branding.
// The ONE request module for multi-accessory wearing, wear by ID, layered order and accessory adjust. UI-free: Roblox's item grid hook
// (content/avatarGrid.ts), its "Advanced" panel and any later editor call these. Pure planning lives in gridwear.ts.
//   rules()                  GET avatar.roblox.com/v1/avatar-rules (1 h cache) -> wearableAssetTypes maxNumber + accessoryRefinement bounds
//   assetTypes(ids)          POST catalog.roblox.com/v1/catalog/items/details (batched 120, CSRF; read) -> asset type + name, cached per visit
//   readWorn()               GET avatar.roblox.com/v2/avatar/avatar (fresh) -> worn WAsset[] with meta
//   wearList(assets, label)  POST avatar.roblox.com/v2/avatar/set-wearing-assets with the whole list, through runSteps (assertAllowedStep
//                            whitelist + fresh account re-check before the write; invalidAssetIds reported as an error)
//   toggleWorn(item)         read fresh -> toggleItem (stack accessories / replace single slots / take off) -> wearList
//   wearByIds(text)          parse ids/links -> types -> addMany -> wearList
//   adjustAccessory(id, r)   read fresh -> withRefine (clamped to avatar-rules bounds) -> wearList
//   moveLayerTo / stepLayer  read fresh -> placeLayer / moveLayer -> wearList
// Nothing here decides WHEN to write: callers only call the writers on a real user click.
import { getCatalogDetails, rbx } from "./api";
import { errMsg, runSteps } from "./avatarwear";
import { AVATAR_URL, RULES_URL, layerSequence, lookFromAvatar, wearStep, type WAsset } from "./avatareditor";
import { parseRefs } from "./ugcTester";
import { gmRefresh } from "./gridMerge";
import { addMany, gridCaps, moveLayer, placeLayer, toggleItem, withRefine, type GridRules, type Refine, type Toggle } from "./gridwear";

let rulesV: GridRules | null = null, rulesP: Promise<GridRules | null> | null = null;
/** avatar-rules (null if it failed; a later call retries). */
export const rules = (): Promise<GridRules | null> =>
  (rulesP ??= rbx<GridRules>(RULES_URL, { ttl: 3_600_000, retry429: false }).then((r) => (rulesV = r)).catch(() => { rulesP = null; return null; }));
/** The rules if already loaded (sync, for click decisions). */
export const rulesNow = () => rulesV;
export const typeName = (t: number) => rulesV?.wearableAssetTypes?.find((w) => w.id === t)?.name ?? "Item";
export const wearableType = (t: number) => !!rulesV?.wearableAssetTypes?.some((w) => w.id === t && w.maxNumber > 0);

/** asset id -> asset type id (null: not in the catalog). */
export const types = new Map<number, number | null>();
export const names = new Map<number, string>();
export async function assetTypes(ids: number[]): Promise<void> {
  const need = [...new Set(ids)].filter((id) => id > 0 && !types.has(id));
  if (!need.length) return;
  const d = await getCatalogDetails(need); // catalog rows carry assetType (number) besides the CatalogItem fields
  for (const id of need) {
    const row = d.get(id) as ({ assetType?: unknown; name?: string } | undefined);
    types.set(id, typeof row?.assetType === "number" ? row.assetType : null);
    if (row?.name) names.set(id, row.name);
  }
}

export const readWorn = async (): Promise<WAsset[]> => lookFromAvatar(await rbx<unknown>(AVATAR_URL, { fresh: true, retry429: false })).assets;

export type WearResult = { ok: true; assets: WAsset[] } | { ok: false; error: string };
/** The only writer: one whitelisted set-wearing-assets with the whole list. */
export async function wearList(assets: WAsset[], label: string): Promise<WearResult> {
  try {
    const r = await runSteps([wearStep(assets, label)], (id) => assets.find((a) => a.id === id)?.name ?? names.get(id) ?? `#${id}`);
    gmRefresh();
    return r.ok ? { ok: true, assets } : { ok: false, error: r.report.find((x) => !x.ok)?.text ?? "Roblox refused the change." };
  } catch (e) { return { ok: false, error: errMsg(e) }; }
}

/** Put on (stacking accessories) or take off one item. `before` is the fresh worn list used for the plan (also on refusal). */
export async function toggleWorn(item: WAsset): Promise<{ plan: Toggle; before: WAsset[]; result?: WearResult }> {
  const [r, before] = await Promise.all([rules(), readWorn()]);
  const plan = toggleItem(before, item, r, gridCaps(r));
  if ("error" in plan) return { plan, before };
  return { plan, before, result: await wearList(plan.assets, `${plan.action === "add" ? "Wear" : "Take off"} ${item.name}`) };
}

/** Wear pasted ids / item links on top of the current avatar. Errors list what was skipped; nothing is sent if nothing can be added. */
export async function wearByIds(text: string): Promise<{ added: WAsset[]; replaced: WAsset[]; errors: string[]; result?: WearResult }> {
  const refs = parseRefs(text);
  const errors = refs.filter((r) => r.kind === "bundle").map((b) => `Bundle ${b.id}: wear bundles from Roblox's Avatars tab`);
  const ids = refs.filter((r) => r.kind === "asset").map((r) => r.id).slice(0, 50);
  if (!ids.length) return { added: [], replaced: [], errors: errors.length ? errors : ["Paste one or more asset ids or item links."] };
  const [r, , before] = await Promise.all([rules(), assetTypes(ids).catch(() => undefined), readWorn()]);
  const items: WAsset[] = [];
  for (const id of ids) {
    const t = types.get(id);
    if (t == null) { errors.push(`#${id}: not found in the catalog`); continue; }
    if (!wearableType(t)) { errors.push(`${names.get(id) ?? "#" + id}: ${typeName(t)} cannot be worn this way`); continue; }
    items.push({ id, name: names.get(id) ?? `#${id}`, assetType: { id: t, name: typeName(t) } });
  }
  const p = addMany(before, items, r, gridCaps(r));
  errors.push(...p.errors);
  if (!p.added.length) return { added: [], replaced: [], errors };
  return { added: p.added, replaced: p.replaced, errors, result: await wearList(p.assets, `Wear ${p.added.length} item(s) by ID`) };
}

/** Move / turn / resize one worn accessory (clamped to avatar-rules accessoryRefinement bounds). */
export async function adjustAccessory(id: number, refine: Refine): Promise<WearResult> {
  const [r, before] = await Promise.all([rules(), readWorn()]);
  const w = withRefine(before, id, refine, r);
  return "error" in w ? { ok: false, error: w.error } : wearList(w.assets, `Adjust ${before.find((a) => a.id === id)?.name ?? "#" + id}`);
}
/** Layered order: one step in/out, or to position `to` of the innermost-first sequence (drag). */
export async function moveLayerTo(id: number, to: number | "in" | "out"): Promise<WearResult> {
  const before = await readWorn();
  const next = typeof to === "number" ? placeLayer(before, layerSequence(before).map((a) => a.id), id, to) : moveLayer(before, id, to);
  return next ? wearList(next, "Layer order") : { ok: false, error: "That layer is already there." };
}
/** Take one item off. */
export async function takeOff(id: number): Promise<WearResult> {
  const before = await readWorn();
  return before.some((a) => a.id === id) ? wearList(before.filter((a) => a.id !== id), `Take off #${id}`) : { ok: false, error: "That item is not worn any more." };
}
