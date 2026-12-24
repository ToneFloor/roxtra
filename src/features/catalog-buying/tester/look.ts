// Which figure the UGC Tester shows: the base, the items that are on, the rig and the body colour. No page, no request.
import { buildItemAvatar, mannequinAvatar, type V2Avatar } from "../../avatar/public";

export { MAX_REFS, parseRefs, type Ref } from "./refs";

export type TestItem = {
  id: number;
  name: string;
  /** 0: Roblox names no kind. */
  assetTypeId: number;
  on: boolean;
  /** The bundle it came with. */
  from?: number;
  /** Roblox gave no answer. That is not "not found". */
  lost?: true;
};
export type Rig = "R15" | "R6";
/** null: the grey mannequin as `base`, and the base's own `rig` and `color`. */
export type Look = { base: V2Avatar | null; items: readonly TestItem[]; rig: Rig | null; color: string | null };

const COLOR_FIELDS = ["headColor3", "torsoColor3", "rightArmColor3", "leftArmColor3", "rightLegColor3", "leftLegColor3"];

/** Six capital digits, the way Roblox writes a colour. */
export function hex6(text: string | null | undefined): string | null {
  const said = text?.trim() ?? "", digits = said.startsWith("#") ? said.slice(1) : said;
  return digits.length === 6 && !/[^\da-f]/i.test(digits) ? digits.toUpperCase() : null;
}

export function composeLook({ base, items, rig, color }: Look): { avatar: V2Avatar; skipped: number[] } {
  const skipped: number[] = [], hex = hex6(color);
  let avatar: V2Avatar = { ...(base ?? mannequinAvatar()) };
  for (const item of items) {
    if (!item.on) continue;
    const dressed = buildItemAvatar(avatar, item);
    if (dressed) avatar = dressed; else skipped.push(item.id);
  }
  if (rig) avatar.playerAvatarType = rig;
  if (hex) avatar.bodyColor3s = Object.fromEntries(COLOR_FIELDS.map((field) => [field, hex]));
  return { avatar, skipped };
}

const LAYERED = new Set([64, 65, 66, 67, 68, 69, 70, 71, 72]);
/** Roblox shows no layered clothing on R6 bodies. */
export function layeredOnR6(look: Look): boolean {
  const body = look.rig || look.base?.playerAvatarType;
  if (body !== "R6") return false;
  for (const { on, assetTypeId } of look.items) if (on && LAYERED.has(assetTypeId)) return true;
  return false;
}

const MOVES = new Set([48, 49, 50, 51, 52, 53, 54, 55, 56, 61, 78]);
export function whyNot(type: number): string {
  if (type === 0) return "Roblox knows no such item, or it is nothing for an avatar.";
  if (type === 1 || type === 13) return "This is only a picture. Paste the ID of the shirt, pants or T-shirt that uses it.";
  if (MOVES.has(type)) return "This is a movement, and the model here stands still.";
  return `This view can't show this kind of item (type ${type}).`;
}
