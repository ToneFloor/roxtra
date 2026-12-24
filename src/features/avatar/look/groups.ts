// A look's items sorted for people, the names of body parts and sizes, and a look in the form the 3D drawing takes.
import type { V2Avatar } from "../viewer/model.shared";
import { COLOR_KEYS, type ColorKey, type Colors, type Look, type ScaleKey } from "./types";

type Typed = { assetType: { id: number } };

const OTHER = "Other";
const GROUPS: readonly (readonly [title: string, types: readonly number[]])[] = [
  ["Accessories", [8, 41, 42, 43, 44, 45, 46, 47, 57, 58]],
  ["Clothing", [2, 11, 12]],
  ["Layered clothing", [64, 65, 66, 67, 68, 69, 70, 71, 72]],
  ["Head & face", [17, 18, 79, 76, 77, 88, 89, 90]], // 76 and up: brows, lashes and makeup
  ["Body", [27, 28, 29, 30, 31]],
  ["Animations & emotes", [48, 49, 50, 51, 52, 53, 54, 55, 56, 61, 78]],
  ["Gear", [19]],
];
const titleOf = (a: Typed): string => GROUPS.find(([, types]) => types.includes(a.assetType.id))?.[0] ?? OTHER;

export function groupAssets<T extends Typed>(assets: readonly T[]): { title: string; items: T[] }[] {
  return [...GROUPS.map(([title]) => title), OTHER].map((title) => ({ title, items: assets.filter((a) => titleOf(a) === title) })).filter((g) => g.items.length);
}

const PLAIN_HEAD = 17, NOT_SHOWN = ["Body", "Animations & emotes", OTHER];
/** Something people want to see at a glance? */
export const isShowcaseAsset = (a: Typed): boolean => a.assetType.id !== PLAIN_HEAD && !NOT_SHOWN.includes(titleOf(a));

export const COLOR_LABEL: Record<ColorKey, string> = {
  headColor3: "Head", torsoColor3: "Torso", leftArmColor3: "Left arm", rightArmColor3: "Right arm", leftLegColor3: "Left leg", rightLegColor3: "Right leg",
};
/** As the sliders of the editor say it. */
export const SCALE_LABEL: Record<ScaleKey, string> = { height: "Height", width: "Width", head: "Head", depth: "Depth", proportion: "Proportions", bodyType: "Body type" };

/** Under every list of layered clothes: the outermost stands first. */
export const LAYER_HINT = "Pieces higher up are worn further out.";

export const colorList = (c: Colors): { key: ColorKey; label: string; hex: string }[] => COLOR_KEYS.map((key) => ({ key, label: COLOR_LABEL[key], hex: c[key] }));

export const lookToV2 = (look: Look): V2Avatar => ({
  playerAvatarType: look.type ?? "R15", scales: { ...look.scales }, bodyColor3s: { ...look.colors },
  assets: look.assets.map(({ id, assetType, currentVersionId, meta }) => ({ id, assetType, ...(currentVersionId === undefined ? {} : { currentVersionId }), ...(meta ? { meta } : {}) })),
});
