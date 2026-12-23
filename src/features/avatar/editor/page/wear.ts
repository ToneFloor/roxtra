// What a press on an item does to the avatar. No page, no requests: a state goes in, a new one comes out. Going over Roblox's limits is fine here, only Save minds.
import { addAsset, hasLayerOrder, isStackType, noTies } from "../../look/plan";
import type { Look, WAsset } from "../../look/types";
import type { Move } from "./engine";
import { BACKGROUND_TYPE, type Doc } from "./state";

export const EMOTE = 61, DYNAMIC_HEAD = 79;
/** What moves the body, and the movement that shows it. 49 is the fall apart at the end: nothing to show. */
const MOVES: Readonly<Record<number, Move>> = { 48: "climb", 50: "fall", 51: "idle", 52: "jump", 53: "run", 54: "swim", 55: "walk", 56: "pose" };
/** Types that share one place on the avatar. Every other type is a place of its own. */
const HEAD = 17, HEADS = [HEAD, DYNAMIC_HEAD], SHARED: readonly (readonly number[])[] = [HEADS, [70, 71], [48, 49, 50, 51, 52, 53, 54, 55, 56], [88, 89, 90]];
const placeOf = (t: number): readonly number[] => SHARED.find((p) => p.includes(t)) ?? [];
/** A classic head has no face that moves: brows, lashes and mood go with the head before it. */
const roomFor = (t: number): readonly number[] => t === HEAD ? [...HEADS, 76, 77, 78] : placeOf(t);
/** What a set puts on: no emotes, and of two for the same spot the later one. A type of 0 is not known, and never in the way. */
export const putsOn = <T>(items: readonly T[], typeOf: (x: T) => number): T[] => items.filter((x, i) => {
  const t = typeOf(x), alone = t > 0 && (!isStackType(t) || placeOf(t).length > 0);
  return t !== EMOTE && !(alone && items.slice(i + 1).some((y) => typeOf(y) === t || HEADS.includes(t) && HEADS.includes(typeOf(y))));
});
const partsOf = (set: Look) => { const all = putsOn(set.assets, (a) => a.assetType.id); return { ids: all.map((a) => a.id), items: all.filter((a) => a.assetType.id !== BACKGROUND_TYPE), back: all.find((a) => a.assetType.id === BACKGROUND_TYPE) }; };
export type SetKind = "character" | "head" | "shoes" | "moves" | "makeup";
const MANY = { accessories: 1000, layered: 1000 };

const without = (assets: readonly WAsset[], types: readonly number[]): readonly WAsset[] => types.length ? assets.filter((a) => !types.includes(a.assetType.id)) : assets;
/** null: it can't be added. */
const add = (assets: readonly WAsset[], item: WAsset): WAsset[] | null => { const r = addAsset(assets, item, null, MANY); return "error" in r ? null : r.assets; };
/** Alone, a shoe, a movement or a piece of makeup only takes off its own type; the rest of the pair or pack stays. */
const roomAlone = (t: number): readonly number[] => HEADS.includes(t) ? roomFor(t) : placeOf(t).length ? [t] : [];
function putOn(l: Look, item: WAsset): Look {
  const assets = add(without(l.assets, roomAlone(item.assetType.id)), item);
  return assets ? { ...l, assets } : l;
}
/** `mine` are in `l` already, with their layers and extras. The rest makes room for them, as it does for a press. */
export function keepOn(l: Look, mine: readonly WAsset[]): Look {
  const room = mine.flatMap((a) => roomAlone(a.assetType.id)), assets = l.assets.filter((a) => mine.some((x) => x.id === a.id) || !room.includes(a.assetType.id));
  return { ...l, assets: mine.some((a) => hasLayerOrder(a.assetType.id)) ? noTies(assets) : assets };
}
export const takeOff = (l: Look, ids: readonly number[]): Look => ({ ...l, assets: l.assets.filter((a) => !ids.includes(a.id)) });
export const isOn = (d: Doc, id: number): boolean => d.bg?.id === id || d.look.assets.some((a) => a.id === id);
/** An empty list is never on, or its card would look pressed. */
export const allOn = (d: Doc, ids: readonly number[]): boolean => ids.length > 0 && ids.every((id) => isOn(d, id));
export const setOn = (d: Doc, set: Look): boolean => allOn(d, partsOf(set).ids);

/** null: play it, nothing changes. */
export function press(d: Doc, item: WAsset): Doc | null {
  if (item.assetType.id === EMOTE) return null;
  if (item.assetType.id === BACKGROUND_TYPE) return { ...d, bg: d.bg?.id === item.id ? null : item };
  return { ...d, look: isOn(d, item.id) ? takeOff(d.look, [item.id]) : putOn(d.look, item) };
}
/** A set clears the places of what it brings, and nothing else. `kind` null: not known, and then it brings no body size. */
export function pressSet(d: Doc, set: Look, kind: SetKind | null): Doc {
  const { ids, items, back } = partsOf(set);
  if (allOn(d, ids)) return { bg: d.bg && ids.includes(d.bg.id) ? null : d.bg, look: takeOff(d.look, ids) };
  if (!ids.length) return d;
  const look = { ...d.look, assets: items.reduce<readonly WAsset[]>((on, a) => add(on, a) ?? on, without(d.look.assets, items.flatMap((a) => roomFor(a.assetType.id)))) as WAsset[] };
  return { bg: back ?? d.bg, look: kind === "character" && set.scales ? { ...look, scales: set.scales } : look };
}
/** What `look` does not say stays as it is. `bg` null: none. Not given: Roblox did not say, so the user's stays. */
export function wearAll(d: Doc, look: Look, bg?: WAsset | null): Doc {
  const { items, back } = partsOf(look);
  if (back && !items.length) return { ...d, bg: back }; // a background and nothing else undresses nobody
  return { bg: back ?? (bg === undefined ? d.bg : bg), look: { assets: items, type: look.type ?? d.look.type, colors: look.colors ?? d.look.colors, scales: look.scales ?? d.look.scales } };
}

/** Roblox moves the depth half as far from 1 as the width. */
export const depthFor = (width: number): number => Math.round((1 + (width - 1) / 2) * 1000) / 1000;
export const animationFor = (type: number): Move => MOVES[type] ?? "idle";
