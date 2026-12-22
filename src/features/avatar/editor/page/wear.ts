// Adapted from RoAvatar (GPL-3.0) src/react/categoryShared.ts@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// What a press on an item does to the look. Looks in, looks out. The editor lets you go over Roblox's limits while you try things; Save says so.
import { addAsset } from "../../look/plan";
import type { Look, WAsset } from "../../look/types";
import { BACKGROUND_TYPE, type Doc } from "./state";

export const EMOTE = 61, HEAD = 17, DYNAMIC_HEAD = 79;
const FREE = { accessories: 1000, layered: 1000 };
/** What makes room for a set of its kind. */
export const CLEARS = {
  DynamicHead: [78, 79, 76, 77, 17], Shoes: [70, 71], AnimationPack: [48, 49, 50, 51, 52, 53, 54, 55, 56, 78], Character: [79, 17, 27, 29, 28, 30, 31], MakeupLook: [88, 90, 89, 76, 77],
} as const satisfies Record<string, readonly number[]>;
export type SetKind = keyof typeof CLEARS;

const without = (l: Look, types: readonly number[]): Look => ({ ...l, assets: l.assets.filter((a) => !types.includes(a.assetType.id)) });
export function putOn(l: Look, item: WAsset): Look {
  const base = item.assetType.id === HEAD ? without(l, CLEARS.DynamicHead) : l, r = addAsset(base.assets, item, null, FREE);
  return "error" in r ? l : { ...base, assets: r.assets };
}
export const takeOff = (l: Look, ids: readonly number[]): Look => ({ ...l, assets: l.assets.filter((a) => !ids.includes(a.id)) });
export const isOn = (l: Look, id: number): boolean => l.assets.some((a) => a.id === id);
/** Everything of a set is on. An empty set is not "on". */
export const allOn = (l: Look, ids: readonly number[]): boolean => ids.length > 0 && ids.every((id) => isOn(l, id));

/** A press on one item. An emote changes nothing worn: null, play it. */
export function press(d: Doc, item: WAsset): Doc | null {
  const t = item.assetType.id;
  if (t === EMOTE) return null;
  if (t === BACKGROUND_TYPE) return { ...d, bg: d.bg?.id === item.id ? null : item };
  return { ...d, look: isOn(d.look, item.id) ? takeOff(d.look, [item.id]) : putOn(d.look, item) };
}
/** A press on a bundle, a head, shoes, an animation pack, a makeup look or a character: on, or off again when all of it is worn. */
export function pressSet(d: Doc, set: Look, kind: SetKind | null): Doc {
  const ids = set.assets.map((a) => a.id);
  if (allOn(d.look, ids)) return { ...d, look: takeOff(d.look, ids) };
  let look = kind ? without(d.look, CLEARS[kind]) : d.look;
  for (const a of set.assets) look = putOn(look, a);
  if (kind === "Character" && set.scales) look = { ...look, scales: set.scales };
  return { ...d, look };
}
/** A whole avatar: an outfit, someone else's look, a device avatar. What it does not say stays as it is. */
export const wearAll = (d: Doc, look: Look, bg?: WAsset | null): Doc => ({ bg: bg === undefined ? d.bg : bg, look: { assets: look.assets, type: look.type ?? d.look.type, colors: look.colors ?? d.look.colors, scales: look.scales ?? d.look.scales } });

/** Depth is not on a slider of its own: it follows the new width. */
export const depthFor = (width: number): number => Math.round((1 - (1 - width) / 2) * 1000) / 1000;

/** The animation to show after wearing an item of this kind. */
export const animationFor = (type: number): string => ({ 48: "climb", 50: "fall", 51: "idle", 52: "jump", 53: "run", 54: "swim", 55: "walk", 56: "pose" } as Record<number, string>)[type] ?? "idle";
