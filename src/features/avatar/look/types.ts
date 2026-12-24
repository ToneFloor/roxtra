// The shared types of the avatar area, and three small checks.

export type Meta = Record<string, unknown>;
/** One item. `meta`: its layer order, puffiness, position and so on. */
export type WAsset = { id: number; name: string; assetType: { id: number; name: string }; currentVersionId?: number; meta?: Meta };

// Both orders are part of the look code (code.ts): another order breaks the codes people have shared.
export const SCALE_KEYS = ["height", "width", "head", "depth", "proportion", "bodyType"] as const;
export type ScaleKey = (typeof SCALE_KEYS)[number];
export type Scales = Record<ScaleKey, number>;
export const COLOR_KEYS = ["headColor3", "torsoColor3", "leftArmColor3", "rightArmColor3", "leftLegColor3", "rightLegColor3"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
/** Always "#" and six capital hex digits. */
export type Colors = Record<ColorKey, string>;

export type AvatarType = "R6" | "R15";
/** One avatar or outfit. null means "this answer does not say": nothing is shown for it and nothing is written for it. */
export type Look = { type: AvatarType | null; assets: WAsset[]; colors: Colors | null; scales: Scales | null };

export type WearableType = { id: number; name: string; maxNumber: number };
export type PaletteEntry = { brickColorId: number; hexColor: string; name: string };
export type ScaleRule = { min: number; max: number; increment: number };
/** Each a record of axis to number. */
export type RefineBound = { position?: Record<string, number>; rotation?: Record<string, number>; scale?: Record<string, number> };
/** GET avatar.roblox.com/v1/avatar-rules, as far as we use it. */
export type Rules = {
  wearableAssetTypes?: WearableType[];
  scales?: Partial<Record<ScaleKey, ScaleRule>>;
  bodyColorsPalette?: PaletteEntry[];
  accessoryRefinementTypes?: number[];
  accessoryRefinementLowerBounds?: Record<string, RefineBound>;
  accessoryRefinementUpperBounds?: Record<string, RefineBound>;
};

export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
/** A whole number above 0 that JavaScript holds exactly. Text is no number. */
export const posInt = (n: unknown): number | null => typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
/** For ids that go into an address. */
export function needId(n: number, what: string): number {
  if (posInt(n) === null) throw new Error(`Not a usable ${what} id: ${String(n)}`);
  return n;
}
