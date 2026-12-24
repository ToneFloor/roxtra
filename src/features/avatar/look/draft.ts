// The rules of an unsaved avatar: undo steps, what counts as a change, the changes made again on a newer list, what is sent and what the model is built from.
import { stableStringify } from "../viewer/model.shared";
import { buildPlan, gridCaps, isAccessory, LAYERED_TYPES, toggleItem, type Toggle } from "./plan";
import { AXES, canRefine, mergeRefine, refineOf, withRefine } from "./refine";
import { wearingPayload } from "./steps";
import { isObj, posInt, type Meta, type Rules, type WAsset } from "./types";

const HEAD = 79, PLACE = ["position", "rotation", "scale"] as const;
type List = readonly WAsset[];

// ── undo ──
export class History<T> {
  #past: T[] = [];
  #next: T[] = [];
  readonly #max: number;
  constructor(max = 200) { this.#max = max; }
  get canUndo(): boolean { return this.#past.length > 0; }
  get canRedo(): boolean { return this.#next.length > 0; }
  /** `before`: the state the change started from. */
  record(before: T): void { this.#past.push(before); this.#next = []; if (this.#past.length > this.#max) this.#past.shift(); }
  undo(current: T): T | undefined { return History.#go(this.#past, this.#next, current); }
  redo(current: T): T | undefined { return History.#go(this.#next, this.#past, current); }
  clear(): void { this.#past = []; this.#next = []; }
  static #go<S>(from: S[], to: S[], current: S): S | undefined {
    if (!from.length) return undefined;
    to.push(current);
    return from.pop();
  }
}

// ── comparing ──
/** One text per item, so the order of the list does not count. */
export const lookKey = (assets: List): string => assets.map((a) => stableStringify(wearingPayload([a]))).sort().join();
export const sameLook = (a: List, b: List): boolean => lookKey(a) === lookKey(b);

// ── changes ──
export const stageToggle = (draft: List, item: WAsset, rules: Rules): Toggle => toggleItem(draft, item, rules, gridCaps(rules));

/** Roblox stores the opposite: true is a face that stands still. */
export function facialOn(draft: List): boolean | null {
  for (const { assetType, meta } of draft) if (assetType.id === HEAD) return meta?.staticFacialAnimation !== true;
  return null;
}
export const withFacial = (draft: List, on: boolean): WAsset[] =>
  draft.map((a) => a.assetType.id === HEAD ? { ...a, meta: { ...a.meta, version: posInt(a.meta?.version) ?? 1, staticFacialAnimation: !on } } : a);

const placed = (a: WAsset): boolean => PLACE.some((k) => isObj(a.meta?.[k]));
/** Inside Roblox's limits once more: a saved place can be from before they changed. */
export const savePlan = (draft: List, rules: Rules): WAsset[] => draft.map((a) => {
  const r = placed(a) && canRefine(rules, a.assetType.id) ? withRefine([a], a.id, refineOf(a), rules) : null;
  return r && "assets" in r ? r.assets[0]! : a;
});

/** What the user changed from `was` to `mine`, made on `now`. */
function onTop(was: WAsset | undefined, mine: WAsset, now: WAsset): WAsset {
  const w = was?.meta ?? {}, m = mine.meta ?? {}, meta: Meta = { ...now.meta };
  let changed = false;
  const put = (k: string, v: unknown) => { changed = true; if (v === undefined) delete meta[k]; else meta[k] = v; };
  for (const k of new Set([...Object.keys(w), ...Object.keys(m)])) {
    if (k !== "version" && !PLACE.some((p) => p === k) && stableStringify(w[k]) !== stableStringify(m[k])) put(k, m[k]);
  }
  const there = refineOf(now), start = refineOf(was ?? { ...mine, meta: {} }), next = mergeRefine(start, refineOf(mine), there), none = refineOf({ ...now, meta: {} });
  for (const k of PLACE) {
    const equal = (x: typeof next) => AXES.every((a) => next[k][a] === x[k][a]);
    const gone = m[k] === undefined && equal(none); // a place taken away is gone, not zeros
    if (!equal(there) || gone && w[k] !== undefined) put(k, gone ? undefined : next[k]);
  }
  if (!changed) return now;
  if (!mine.meta && Object.keys(meta).every((k) => k === "version")) { const { meta: _, ...bare } = now; return bare; }
  return { ...now, meta: { ...(m["version"] === undefined ? {} : { version: m["version"] }), ...meta } };
}
/** The user's changes since `oldBase`, made again on what is worn now. What does not fit any more is left out: compare to find it. */
export function rebase(oldBase: List, draft: List, fresh: List, rules?: Rules | null): WAsset[] {
  if (sameLook(oldBase, fresh)) return [...draft];
  const by = (list: List, id: number) => list.find((a) => a.id === id);
  const added = draft.filter(({ id }) => !by(oldBase, id) && !by(fresh, id)), gone = new Set<number>();
  for (const { id } of oldBase) if (!by(draft, id)) gone.add(id);
  return buildPlan(fresh, added, gone, rules, gridCaps(rules)).assets.map((planned) => {
    const { id } = planned, mine = by(draft, id);
    if (!mine) return planned;
    return by(fresh, id) ? onTop(by(oldBase, id), mine, planned) : mine; // a new one as the user made it, whatever layer the plan gave it
  });
}

// ── the model ──
const RIGID = (t: number): boolean => isAccessory(t) || t === 57 || t === 58, LAYERED = new Set<number>(LAYERED_TYPES);
export const isHandleType = (typeId: number): boolean => RIGID(typeId);
/** Item id to the name of its part. Roblox does not document it, so the numbers must match exactly: a wrong guess would move another hat. */
export function mapParts(groupNames: readonly string[], assets: List): Map<number, string> {
  const no = (name: string) => { const m = /^handle(\d*)$/i.exec(name); return m ? m[1] ? Number(m[1]) : -1 : null; };
  const parts = [...new Set(groupNames)].flatMap((name) => { const n = no(name); return n === null ? [] : [{ name, n }]; }).sort((a, b) => a.n - b.n);
  for (const layeredToo of [false, true]) {
    const owners: number[] = [];
    for (const { id, assetType } of assets) if (RIGID(assetType.id) || layeredToo && LAYERED.has(assetType.id)) owners.push(id);
    if (owners.length === parts.length) return new Map(parts.map(({ name }, i) => [owners[i]!, name]));
  }
  return new Map();
}
/** Every item in its saved place: the preview moves the part itself, so a slider asks for no new model. */
export function renderAssets(draft: List, base: List): WAsset[] {
  const nowhere = { position: undefined, rotation: undefined, scale: undefined };
  const text = (meta?: Meta) => stableStringify({ ...meta, ...nowhere, version: undefined }); // it leaves out what is undefined
  return draft.map((mine) => {
    if (!placed(mine)) return mine;
    const { meta, ...bare } = mine, old = base.find((b) => b.id === mine.id);
    if (old && text(old.meta) === text(meta)) return old.meta ? { ...bare, meta: old.meta } : bare;
    const mix: Meta = { ...meta, ...nowhere };
    for (const k of PLACE) if (old?.meta?.[k] === undefined) delete mix[k]; else mix[k] = old.meta[k];
    return Object.keys(mix).length ? { ...bare, meta: mix } : bare; // empty extras would be another model than none
  });
}

// ── "Currently wearing" ──
export type Kind = "clothing" | "accessories" | "body" | "animations" | "other";
const BODY = new Set([17, 18, 27, 28, 29, 30, 31, 76, 77, HEAD, 88, 89, 90]);
/** 78 is a mood: a face animation. 61 is an emote. */
export const kindOf = (t: number): Kind =>
  t === 2 || t === 11 || t === 12 || LAYERED.has(t) ? "clothing" : RIGID(t) ? "accessories" : BODY.has(t) ? "body" : t >= 48 && t <= 56 || t === 61 || t === 78 ? "animations" : "other";
const LABELS: readonly (readonly [Kind, string])[] = [["clothing", "Clothing"], ["accessories", "Accessories"], ["body", "Body"], ["animations", "Animations"], ["other", "Other"]];
export type WornGroup = { key: Kind; label: string; items: WAsset[] };
export function groupWorn(assets: List): WornGroup[] {
  const sorted = new Map<Kind, WAsset[]>(LABELS.map(([key]) => [key, []]));
  for (const a of assets) sorted.get(kindOf(a.assetType.id))!.push(a);
  return LABELS.flatMap(([key, label]) => { const items = sorted.get(key)!; return items.length ? [{ key, label, items }] : []; });
}
