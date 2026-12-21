// How a look's items are sorted for people.
import { COLOR_KEYS, type ColorKey, type Colors, type Look } from "./types";
import type { V2Avatar } from "../viewer/model.shared";

type Typed = { assetType: { id: number } };
const GROUPS: readonly (readonly [string, readonly number[]])[] = [
  ["Accessories", [8, 41, 42, 43, 44, 45, 46, 47, 57, 58]],
  ["Clothing", [2, 11, 12]],
  ["Layered clothing", [64, 65, 66, 67, 68, 69, 70, 71, 72]],
  ["Head & face", [17, 18, 79]],
  ["Body", [27, 28, 29, 30, 31]],
  ["Animations & emotes", [48, 49, 50, 51, 52, 53, 54, 55, 56, 61, 78]],
  ["Gear", [19]],
];
export function groupAssets<T extends Typed>(assets: readonly T[]): { title: string; items: T[] }[] {
  const out = [...GROUPS.map(([title, ids]) => ({ title, items: assets.filter((a) => ids.includes(a.assetType.id)) })),
    { title: "Other", items: assets.filter((a) => !GROUPS.some(([, ids]) => ids.includes(a.assetType.id))) }];
  return out.filter((g) => g.items.length);
}
/** What people want to see at a glance: no animations, no body parts. */
export const isShowcaseAsset = (a: Typed): boolean => GROUPS.some(([title, ids]) => title !== "Body" && title !== "Animations & emotes" && ids.includes(a.assetType.id) && a.assetType.id !== 17);

export const COLOR_LABEL: Record<ColorKey, string> = {
  headColor3: "Head", torsoColor3: "Torso", leftArmColor3: "Left arm", rightArmColor3: "Right arm", leftLegColor3: "Left leg", rightLegColor3: "Right leg",
};
export const colorList = (c: Colors): { key: ColorKey; label: string; hex: string }[] => COLOR_KEYS.map((key) => ({ key, label: COLOR_LABEL[key], hex: c[key] }));

/** A look as the shape renderBody() takes. */
export const lookToV2 = (look: Look): V2Avatar => ({
  playerAvatarType: look.type ?? "R15", scales: look.scales ? { ...look.scales } : {}, bodyColor3s: look.colors ? { ...look.colors } : {},
  assets: look.assets.map((a) => ({ id: a.id, assetType: { ...a.assetType }, ...(a.currentVersionId ? { currentVersionId: a.currentVersionId } : {}), ...(a.meta ? { meta: a.meta } : {}) })),
});
