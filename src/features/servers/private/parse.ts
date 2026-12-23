// Roblox's answer about one private server.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-215.js:63-115 (the tolerant parse), src/main-1.js:56200-56300 (the fields).
export const NAME_MAX = 50;
const API = "https://games.roblox.com/v1/vip-servers/";
export const psUrl = (id: number): string => API + id;

export type PsUser = { id: number; name: string; display: string };
export type Ps = {
  id: number; name: string; active: boolean; link: string; joinCode: string;
  game: { id: number; name: string; rootPlaceId: number };
  sub: { active: boolean; expired: boolean; expirationDate: string; /** NaN: Roblox did not say. */ price: number; canRenew: boolean; insufficient: boolean; priceChanged: boolean };
  friendsAllowed: boolean; users: PsUser[];
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null;
const text = (v: unknown): string => typeof v === "string" ? v : "";
/** Only a real number of 0 or more is a price. NaN: Roblox did not say, and that is never "free". */
export const asPrice = (v: unknown): number => typeof v === "number" && v >= 0 && v < Infinity ? v : NaN;
const id = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

/** The game as Roblox names it in this answer. Missing: "" and 0, never a guess from the page, which any script there can change. */
export function gameOf(json: unknown): Ps["game"] {
  const game = obj(obj(json)?.["game"]);
  return { id: id(game?.["id"]), name: text(game?.["name"]).trim(), rootPlaceId: id(obj(game?.["rootPlace"])?.["id"]) };
}
/** Roblox's flag can be missing. One that still renews is not over: its date can be a moment behind. */
export const isExpired = (sub: Obj | null): boolean => sub?.["expired"] === true || (sub?.["active"] === false && Date.parse(text(sub["expirationDate"])) < Date.now());
/** null: a part is missing, so nothing may be shown or changed from it. */
export function normalizePs(json: unknown): Ps | null {
  const o = obj(json), game = obj(o?.["game"]), root = obj(game?.["rootPlace"]), sub = obj(o?.["subscription"]), perm = obj(o?.["permissions"]);
  if (!o || !game || !root || !sub || !perm || !id(o["id"]) || !Number.isSafeInteger(Number(root["id"]))) return null;
  const users = (Array.isArray(perm["users"]) ? perm["users"] : []).map(obj).filter((u): u is Obj => !!u && id(u["id"]) > 0)
    .map((u) => ({ id: id(u["id"]), name: text(u["name"]), display: text(u["displayName"]) || text(u["name"]) }));
  return {
    id: id(o["id"]), name: text(o["name"]), active: o["active"] === true, link: text(o["link"]), joinCode: text(o["joinCode"]),
    game: gameOf(o),
    sub: { active: sub["active"] === true, expired: isExpired(sub), expirationDate: text(sub["expirationDate"]), price: asPrice(sub["price"]),
      canRenew: sub["canRenew"] === true, insufficient: sub["hasInsufficientFunds"] === true, priceChanged: sub["hasPriceChanged"] === true },
    friendsAllowed: perm["friendsAllowed"] === true, users,
  };
}
