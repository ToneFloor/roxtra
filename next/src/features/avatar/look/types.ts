// One avatar or outfit, whichever of Roblox's shapes it came from. Everything in this area works on a Look.
export type Meta = Record<string, unknown>;
export type WAsset = { id: number; name: string; assetType: { id: number; name: string }; currentVersionId?: number; meta?: Meta };
export const SCALE_KEYS = ["height", "width", "head", "depth", "proportion", "bodyType"] as const;
export type ScaleKey = (typeof SCALE_KEYS)[number];
export type Scales = Record<ScaleKey, number>;
export const COLOR_KEYS = ["headColor3", "torsoColor3", "leftArmColor3", "rightArmColor3", "leftLegColor3", "rightLegColor3"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
export type Colors = Record<ColorKey, string>;
export type AvatarType = "R6" | "R15";
/** `null`: this answer does not say. Then nothing is shown for it and nothing is written for it. */
export type Look = { type: AvatarType | null; assets: WAsset[]; colors: Colors | null; scales: Scales | null };

export type WearableType = { id: number; name: string; maxNumber: number };
export type PaletteEntry = { brickColorId: number; hexColor: string; name: string };
export type ScaleRule = { min: number; max: number; increment: number };
export type RefineBound = { position?: Record<string, number>; rotation?: Record<string, number>; scale?: Record<string, number> };
/** GET avatar.roblox.com/v1/avatar-rules */
export type Rules = {
  wearableAssetTypes?: WearableType[];
  scales?: Partial<Record<string, ScaleRule>>;
  bodyColorsPalette?: PaletteEntry[];
  accessoryRefinementTypes?: number[];
  accessoryRefinementLowerBounds?: Record<string, RefineBound>;
  accessoryRefinementUpperBounds?: Record<string, RefineBound>;
};

export const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
export const posInt = (n: unknown): number | null => (typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null);
/** For ids that go into an address: a wrong one is a bug, not a request. */
export function needId(n: number, what: string): number {
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`bad ${what} id: ${n}`);
  return n;
}
