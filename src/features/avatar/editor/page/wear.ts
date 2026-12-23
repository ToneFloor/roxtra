// What a press on an item does to the avatar. No page, no requests: a state goes in, a new one comes out. Going over Roblox's limits is fine here, only Save minds.
import { addAsset } from "../../look/plan";
import type { Look, WAsset } from "../../look/types";
import type { Move } from "./engine";
import { BACKGROUND_TYPE, type Doc } from "./state";

export const EMOTE = 61, DYNAMIC_HEAD = 79;
/** What moves the body, and the movement that shows it. 49 is the fall apart at the end: nothing to show. */
const MOVES: Readonly<Record<number, Move>> = { 48: "climb", 50: "fall", 51: "idle", 52: "jump", 53: "run", 54: "swim", 55: "walk", 56: "pose" };
/** Types that share one place on the avatar. Every other type is a place of its own. */
const HEADS = [17, DYNAMIC_HEAD], SHARED: readonly (readonly number[])[] = [HEADS, [70, 71], [48, 49, 50, 51, 52, 53, 54, 55, 56], [88, 89, 90]];
const placeOf = (t: number): readonly number[] => SHARED.find((p) => p.includes(t)) ?? [];
export type SetKind = "character" | "head" | "shoes" | "moves" | "makeup";
const MANY = { accessories: 1000, layered: 1000 };

const without = (assets: readonly WAsset[], types: readonly number[]): readonly WAsset[] => types.length ? assets.filter((a) => !types.includes(a.assetType.id)) : assets;
/** null: it can't be added. */
const add = (assets: readonly WAsset[], item: WAsset): WAsset[] | null => { const r = addAsset(assets, item, null, MANY); return "error" in r ? null : r.assets; };
/** Alone, a shoe, a movement or a piece of makeup only takes off its own type; the rest of the pair or pack stays. */
function putOn(l: Look, item: WAsset): Look {
  const t = item.assetType.id, place = placeOf(t), assets = add(without(l.assets, place === HEADS ? place : place.length ? [t] : []), item);
  return assets ? { ...l, assets } : l;
}
export const takeOff = (l: Look, ids: readonly number[]): Look => ({ ...l, assets: l.assets.filter((a) => !ids.includes(a.id)) });
export const isOn = (l: Look, id: number): boolean => l.assets.some((a) => a.id === id);
/** An empty list is never on, or its card would look pressed. */
export const allOn = (l: Look, ids: readonly number[]): boolean => ids.length > 0 && ids.every((id) => isOn(l, id));

/** null: play it, nothing changes. */
export function press(d: Doc, item: WAsset): Doc | null {
  if (item.assetType.id === EMOTE) return null;
  if (item.assetType.id === BACKGROUND_TYPE) return { ...d, bg: d.bg?.id === item.id ? null : item };
  return { ...d, look: isOn(d.look, item.id) ? takeOff(d.look, [item.id]) : putOn(d.look, item) };
}
/** A set clears the places of what it brings, and nothing else. `kind` null: not known, and then it brings no body size. */
export function pressSet(d: Doc, set: Look, kind: SetKind | null): Doc {
  const items = set.assets.filter((a) => a.assetType.id !== EMOTE), ids = items.map((a) => a.id);
  if (allOn(d.look, ids)) return { ...d, look: takeOff(d.look, ids) };
  if (!items.length) return d;
  const look = items.reduce(putOn, { ...d.look, assets: [...without(d.look.assets, items.flatMap((a) => placeOf(a.assetType.id)))] });
  return { ...d, look: kind === "character" && set.scales ? { ...look, scales: set.scales } : look };
}
/** What `look` does not say stays as it is. `bg` null: none. Not given: Roblox did not say, so the user's stays. */
export const wearAll = (d: Doc, look: Look, bg?: WAsset | null): Doc => ({
  bg: bg === undefined ? d.bg : bg, look: { assets: look.assets.filter((a) => a.assetType.id !== EMOTE), type: look.type ?? d.look.type, colors: look.colors ?? d.look.colors, scales: look.scales ?? d.look.scales } });

/** Roblox moves the depth half as far from 1 as the width. */
export const depthFor = (width: number): number => Math.round((1 + (width - 1) / 2) * 1000) / 1000;
export const animationFor = (type: number): Move => MOVES[type] ?? "idle";
