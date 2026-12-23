// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112292-112300 (UGC Tester
// setting: what it tries), 153045 (/ugc-tester page route), src/main-deferred/chunk-121.js:2680, 3322 (page title and heading). Feature scope and naming only.
// The avatar the tester shows: a base, the tried items on it, the rig, one body colour. Pure.
import { buildItemAvatar, mannequinAvatar, previewable, type V2Avatar } from "../../avatar/public";
export { MAX_REFS, parseRefs, type Ref } from "./refs";

export type TestItem = { id: number; name: string; assetTypeId: number; on: boolean; /** The bundle it came with. */ from?: number; /** Roblox did not answer: not the same as "not found". */ lost?: true };
export type Rig = "R15" | "R6";
/** `base` null: the grey mannequin. */
export type Look = { base: V2Avatar | null; items: readonly TestItem[]; rig: Rig | null; color: string | null };

const PARTS = ["headColor3", "torsoColor3", "rightArmColor3", "leftArmColor3", "rightLegColor3", "leftLegColor3"] as const;
/** "#aabbcc" is "AABBCC". null: not a colour. */
export const hex6 = (c: string | null | undefined): string | null => /^#?([0-9a-f]{6})$/i.exec(String(c ?? "").trim())?.[1]?.toUpperCase() ?? null;

/** Every item that is on, in the order of the list, with the rules of item try-on: one shirt, one head, accessories stack. Changes nothing it was given. */
export function composeLook(l: Look): { avatar: V2Avatar; skipped: number[] } {
  let avatar: V2Avatar = l.base ? { ...l.base, assets: (l.base.assets ?? []).map((a) => ({ ...a })) } : mannequinAvatar();
  const skipped: number[] = [], color = hex6(l.color);
  for (const i of l.items) if (i.on) {
    const next = previewable(i.assetTypeId) ? buildItemAvatar(avatar, { id: i.id, assetTypeId: i.assetTypeId }) : null;
    if (next) avatar = next; else skipped.push(i.id);
  }
  if (l.rig) avatar = { ...avatar, playerAvatarType: l.rig };
  if (color) avatar = { ...avatar, bodyColor3s: Object.fromEntries(PARTS.map((p) => [p, color])) };
  return { avatar, skipped };
}
/** Layered clothing does not show on R6 bodies. */
export const layeredOnR6 = (l: Look): boolean => (l.rig ?? l.base?.playerAvatarType) === "R6" && l.items.some((i) => i.on && i.assetTypeId >= 64 && i.assetTypeId <= 72);
/** Why this kind of asset can't be shown. */
export const whyNot = (type: number): string => type === 1 || type === 13 ? "An image or decal: paste the Shirt, Pants or T-Shirt ID that uses it"
  : type === 61 || type === 78 || (type >= 48 && type <= 56) ? "Animations and emotes cannot be shown on a still model" : type === 0 ? "Not found, or not an avatar item" : "This kind of asset cannot be worn";
export const SKIN = ["FFCC99", "EAB892", "CC8E69", "A05F35", "7C5C46", "694028", "F8F8F8", "A3A2A5", "635F62", "1B2A35"] as const;
