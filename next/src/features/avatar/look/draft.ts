// The staged editor's rules: a draft on top of what you wear, undo and redo, what Save would send, and which part of the 3D model is which item.
import { buildPlan, gridCaps, isAccessory, LAYERED_TYPES, toggleItem, type Toggle } from "./plan";
import { canRefine, mergeRefine, refineOf, withRefine } from "./refine";
import { wearingPayload } from "./steps";
import type { Meta, Rules, WAsset } from "./types";
import { stableStringify } from "../viewer/model.shared";

/** Snapshots. One record per finished edit: a whole drag is one step. */
export class History<T> {
  past: T[] = []; future: T[] = [];
  constructor(public cap = 100) {}
  record(before: T): void { this.past.push(before); if (this.past.length > this.cap) this.past.shift(); this.future = []; }
  undo(cur: T): T | undefined { const p = this.past.pop(); if (p !== undefined) this.future.push(cur); return p; }
  redo(cur: T): T | undefined { const n = this.future.pop(); if (n !== undefined) this.past.push(cur); return n; }
  clear(): void { this.past = []; this.future = []; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
}
type List = readonly WAsset[];
/** The worn list as Roblox would get it, in any order. Same key: nothing to save. */
export const lookKey = (assets: List): string => JSON.stringify(wearingPayload(assets).assets.map(stableStringify).sort());
export const sameLook = (a: List, b: List): boolean => lookKey(a) === lookKey(b);
/** A press on a card: accessories stack, single slots replace, a worn one comes off. */
export const stageToggle = (draft: List, item: WAsset, rules: Rules | null | undefined): Toggle => toggleItem(draft, item, rules, gridCaps(rules));

const DYNAMIC_HEAD = 79;
export const withFacial = (draft: List, on: boolean): WAsset[] => draft.map((a) => (a.assetType.id === DYNAMIC_HEAD ? { ...a, meta: { ...a.meta, version: typeof a.meta?.version === "number" ? a.meta.version : 1, staticFacialAnimation: !on } } : a));
/** null: no dynamic head. */
export const facialOn = (draft: List): boolean | null => { const h = draft.find((a) => a.assetType.id === DYNAMIC_HEAD); return h ? h.meta?.["staticFacialAnimation"] !== true : null; };

const PLACED = ["position", "rotation", "scale"] as const;
const isPlaced = (a: WAsset) => !!a.meta && PLACED.some((k) => k in a.meta!);
/** What Save sends: every adjustment is put inside Roblox's limits once more. */
export function savePlan(draft: List, rules: Rules | null | undefined): WAsset[] {
  let out = [...draft];
  for (const a of draft) {
    if (!isPlaced(a) || !canRefine(rules, a.assetType.id)) continue;
    const w = withRefine(out, a.id, refineOf(a), rules);
    if ("assets" in w) out = w.assets;
  }
  return out;
}
/** The user's changes (`draft` against `oldBase`) made again on what is worn now. What was taken off stays off, what was added goes on under
 *  Roblox's limits, adjustments stay. Something changed elsewhere is kept. */
export function rebase(oldBase: List, draft: List, fresh: List, rules?: Rules | null): WAsset[] {
  if (sameLook(oldBase, fresh)) return [...draft];
  const was = new Map(oldBase.map((a) => [a.id, a])), mine = new Map(draft.map((a) => [a.id, a])), now = new Set(mine.keys());
  const removed = new Set([...was.keys()].filter((id) => !now.has(id))), added = draft.filter((a) => !was.has(a.id) && !fresh.some((f) => f.id === a.id));
  return buildPlan(fresh, added, removed, rules, gridCaps(rules)).assets.map((a) => {
    const old = was.get(a.id), my = mine.get(a.id);
    if (!my?.meta) return a;
    return old ? withMyMeta(old, my, a) : { ...a, meta: my.meta }; // added by the user: its layer is the one they gave it
  });
}
/** Only the extras the user changed, on top of the ones there now. */
function withMyMeta(was: WAsset, mine: WAsset, now: WAsset): WAsset {
  const json = (v: unknown) => stableStringify(v ?? null), old = was.meta ?? {}, my = mine.meta ?? {}, place = isPlaced(mine) ? mergeRefine(refineOf(was), refineOf(mine), refineOf(now)) : null;
  const keys = Object.keys(my).filter((k) => (place && (PLACED as readonly string[]).includes(k) ? json(place[k as (typeof PLACED)[number]]) !== json(refineOf(now)[k as (typeof PLACED)[number]]) : json(my[k]) !== json(old[k]) && !(k === "version" && !was.meta)));
  if (!keys.length) return now;
  const meta: Meta = { version: 1, ...now.meta };
  for (const k of keys) meta[k] = place && (PLACED as readonly string[]).includes(k) ? place[k as (typeof PLACED)[number]] : my[k];
  return { ...now, meta };
}

// ── 3D ──
const isRigid = (t: number) => isAccessory(t) || t === 57 || t === 58;
/** Drawn as a "Handle" in Roblox's model. */
export const isHandleType = (t: number): boolean => isRigid(t) || LAYERED_TYPES.includes(t);
/** Which group of the model is which item. Assumed, not documented: one "Handle<n>" per accessory, in the order of the worn list. When the
 *  numbers don't add up it is empty: then the sliders work and the model waits for Save. */
export function mapParts(groups: readonly string[], assets: List): Map<number, string> {
  const num = (g: string) => Number(/(\d+)$/.exec(g)?.[1] ?? 0), handles = groups.filter((g) => /^handle\d*$/i.test(g)).sort((a, b) => num(a) - num(b));
  const rigid = assets.filter((a) => isRigid(a.assetType.id)), both = assets.filter((a) => isHandleType(a.assetType.id));
  const pick = handles.length === rigid.length ? rigid : handles.length === both.length ? both : [];
  return new Map(pick.map((a, i) => [a.id, handles[i]!]));
}
/** What the model is built from: the draft's items with the adjustments as last saved. So a slider never asks Roblox for a new model. */
export function renderAssets(draft: List, base: List): WAsset[] {
  const rest = (m: WAsset["meta"]) => stableStringify(Object.fromEntries(Object.entries(m ?? {}).filter(([k]) => k !== "version" && !(PLACED as readonly string[]).includes(k))));
  return draft.map((a) => {
    if (!isPlaced(a)) return a;
    const was = base.find((x) => x.id === a.id);
    if (was && rest(was.meta) === rest(a.meta)) { if (was.meta === a.meta) return a; const { meta: _gone, ...bare } = a; return was.meta ? { ...bare, meta: was.meta } : bare; }
    const meta: Record<string, unknown> = { ...a.meta };
    for (const k of PLACED) { if (was?.meta?.[k] !== undefined) meta[k] = was.meta[k]; else delete meta[k]; }
    return { ...a, meta: meta as NonNullable<WAsset["meta"]> };
  });
}

// ── what you wear, in groups ──
export type Kind = "clothing" | "accessories" | "body" | "animations" | "other";
export type WornGroup = { key: Kind; label: string; items: WAsset[] };
const CLOTHING = [2, 11, 12, ...LAYERED_TYPES], BODY = [17, 18, 27, 28, 29, 30, 31, 76, 77, 79, 88, 89, 90], ANIM = [48, 49, 50, 51, 52, 53, 54, 55, 56, 61];
export const kindOf = (t: number): Kind => (CLOTHING.includes(t) ? "clothing" : isRigid(t) ? "accessories" : BODY.includes(t) ? "body" : ANIM.includes(t) ? "animations" : "other");
const LABEL: Record<Kind, string> = { clothing: "Clothing", accessories: "Accessories", body: "Body", animations: "Animations", other: "Other" };
export const groupWorn = (assets: List): WornGroup[] => (Object.keys(LABEL) as Kind[]).map((key) => ({ key, label: LABEL[key], items: assets.filter((a) => kindOf(a.assetType.id) === key) })).filter((g) => g.items.length);
