// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (GameOutfitAssignments 127046-127177).
// An outfit per game: place id -> one for any body type, or one each for R6 and R15.
import { isObj, needId, posInt } from "./types";

export const GAME_OUTFITS_KEY = "roxtra.gameOutfits";
export type GameSlot = "default" | "R6" | "R15";
export const GAME_SLOTS: readonly GameSlot[] = ["default", "R6", "R15"];
export type GameEntry = Partial<Record<GameSlot, number>>;
export type GameOutfits = Record<string, GameEntry>;
function normEntry(e: unknown): GameEntry {
  const single = posInt(e), out: GameEntry = {};
  if (single) return { default: single }; // how it was saved first
  if (isObj(e)) for (const s of GAME_SLOTS) { const id = posInt(e[s]); if (id) out[s] = id; }
  return out;
}
export const normalizeGameOutfits = (raw: unknown): GameOutfits => !isObj(raw) ? {}
  : Object.fromEntries(Object.entries(raw).filter(([k]) => /^[1-9]\d{0,15}$/.test(k)).map(([k, v]) => [k, normEntry(v)] as const).filter(([, e]) => Object.keys(e).length));
/** undefined clears the slot. A game without slots goes. */
export function setGameOutfit(map: GameOutfits, placeId: number, slot: GameSlot, outfitId: number | undefined): GameOutfits {
  const entry = { ...normEntry(map[String(needId(placeId, "place"))]) }, out = { ...map };
  if (outfitId === undefined) delete entry[slot]; else entry[slot] = needId(outfitId, "outfit");
  if (Object.keys(entry).length) out[String(placeId)] = entry; else delete out[String(placeId)];
  return out;
}
export type GameAvatarType = "R6" | "R15" | "PlayerChoice";
export const resolveGameOutfit = (entry: GameEntry | undefined, type: GameAvatarType | null): number | null =>
  (type === "R6" || type === "R15" ? entry?.[type] : undefined) ?? entry?.default ?? null;
/** A game link or a bare place id. */
export function parsePlaceId(text: string): number | null {
  const t = (text ?? "").trim(), id = Number(/^\d{1,15}$/.exec(t)?.[0] ?? /^https?:\/\/(?:www\.)?roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d{1,15})(?:[/?#]|$)/i.exec(t)?.[1]);
  return id > 0 ? id : null;
}
export function placeIdFromPath(pathname: string): number | null {
  const id = Number(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d{1,15})(?:\/|$)/i.exec(pathname)?.[1]);
  return id > 0 ? id : null;
}
/** What the game forces. null: unreadable. */
export const parseGameStartType = (raw: unknown): GameAvatarType | null =>
  !isObj(raw) || typeof raw.gameAvatarType !== "string" ? null : raw.gameAvatarType === "MorphToR6" ? "R6" : raw.gameAvatarType === "MorphToR15" ? "R15" : "PlayerChoice";
