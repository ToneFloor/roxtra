// The rules of "an outfit per game": the saved list, which outfit counts for a game, and a game's id out of a link. Only computes.
import { isObj, needId, posInt } from "./types";

export const GAME_OUTFITS_KEY = "roxtra.gameOutfits";
/** `default`: any body type. */
export type GameSlot = "default" | "R6" | "R15";
export const GAME_SLOTS: readonly GameSlot[] = ["default", "R6", "R15"];
export type GameEntry = Partial<Record<GameSlot, number>>;
/** By place id. */
export type GameOutfits = Record<string, GameEntry>;
export type GameAvatarType = "R6" | "R15" | "PlayerChoice";

export function normalizeGameOutfits(raw: unknown): GameOutfits {
  const out: GameOutfits = {};
  for (const [place, v] of isObj(raw) ? Object.entries(raw) : []) {
    if (!/^[1-9]\d{0,15}$/.test(place)) continue;
    const from: Record<string, unknown> = isObj(v) ? v : { default: v }, entry: GameEntry = {}; // the first version saved the bare id
    for (const slot of GAME_SLOTS) { const id = posInt(from[slot]); if (id) entry[slot] = id; }
    if (Object.keys(entry).length) out[place] = entry;
  }
  return out;
}
/** A new list; `undefined` empties the slot, and a game without any leaves. */
export function setGameOutfit(map: GameOutfits, placeId: number, slot: GameSlot, outfitId: number | undefined): GameOutfits {
  needId(placeId, "place");
  if (outfitId !== undefined) needId(outfitId, "outfit");
  // the cleaning makes the new list, and leaves out the empty slot and a game without any
  return normalizeGameOutfits({ ...map, [placeId]: { ...map[placeId], [slot]: outfitId } });
}
/** `type` null: not known, so only what fits any body. */
export function resolveGameOutfit(entry: GameEntry | undefined, type: GameAvatarType | null): number | null {
  const { default: fitsAny = null, ...forced } = entry ?? {};
  return type === null || type === "PlayerChoice" ? fitsAny : forced[type] ?? fitsAny;
}

/** /games/<id>, also with a language in front: /de/games/<id>/<name>. */
export const placeIdFromPath = (pathname: string): number | null => Number(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/games\/(\d{1,15})(?:\/|$)/i.exec(pathname)?.[1]) || null;
/** What the user typed: an id, or the whole link of a game page. */
export function parsePlaceId(text: string): number | null {
  const t = text.trim();
  if (/^\d{1,15}$/.test(t)) return Number(t) || null;
  if (!/^https?:\/\//i.test(t) || !URL.canParse(t)) return null;
  const { host, pathname } = new URL(t);
  return host === "roblox.com" || host === "www.roblox.com" ? placeIdFromPath(pathname) : null;
}
export function parseGameStartType(raw: unknown): GameAvatarType | null {
  const type = isObj(raw) ? raw["gameAvatarType"] : null;
  return typeof type !== "string" ? null : type === "MorphToR6" ? "R6" : type === "MorphToR15" ? "R15" : "PlayerChoice";
}
