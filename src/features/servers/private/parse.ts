// Roblox's answer about one private server, made into a clean record. Null: it can't be trusted, so nothing is shown or changed from it.

/** The most letters Roblox takes for a private server's name. */
export const NAME_MAX = 50;
export const psUrl = (id: number): string => `https://games.roblox.com/v1/vip-servers/${id}`;

export type PsUser = { id: number; name: string; display: string };
export type Ps = {
  id: number; name: string; active: boolean;
  /** The invite link, "" when there is none. */
  link: string; joinCode: string;
  /** `id`: the universe. 0 and "": Roblox did not say. */
  game: { id: number; name: string; rootPlaceId: number };
  /** `active`: it renews by itself. `price`: NaN when Roblox did not say. `insufficient`: not enough Robux. */
  sub: { active: boolean; expired: boolean; expirationDate: string; price: number; canRenew: boolean; insufficient: boolean; priceChanged: boolean };
  friendsAllowed: boolean; users: PsUser[];
};

const record = (v: unknown): v is Record<string, unknown> => Object.prototype.toString.call(v) === "[object Object]";
/** What stands at "a.b" in an answer. Undefined when a step on the way is missing. */
const at = (answer: unknown, path: string): unknown => path.split(".").reduce<unknown>((part, key) => record(part) ? part[key] : undefined, answer);
const words = (answer: unknown, path: string): string => { const found = at(answer, path); return typeof found === "string" ? found : ""; };
const yes = (answer: unknown, path: string): boolean => at(answer, path) === true;

/** An id, sent as a number or as its digits. 0: none. */
export function asId(v: unknown): number {
  if (typeof v === "string" ? /\D/.test(v) : typeof v !== "number") return 0;
  const id = Number(v);
  return id > 0 && Number.isSafeInteger(id) ? id : 0;
}

/** NaN: Roblox did not say. That is never "free". */
export const asPrice = (v: unknown): number => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : NaN;

/** Never filled in from the page: scripts there can change it, and this name stands in the question before a payment. */
export const gameOf = (json: unknown): Ps["game"] =>
  ({ id: asId(at(json, "game.id")), name: words(json, "game.name").trim(), rootPlaceId: asId(at(json, "game.rootPlace.id")) });

/** Roblox's flag can be missing. The date counts only when the server really does not renew: it lags behind a renewal. */
export function isExpired(sub: unknown): boolean {
  return yes(sub, "expired") || (at(sub, "active") === false && Date.parse(words(sub, "expirationDate")) < Date.now());
}

/** Without one of these the answer is only a part of one. */
const PARTS = ["game.rootPlace", "subscription", "permissions"];
export function normalizePs(json: unknown): Ps | null {
  const id = asId(at(json, "id"));
  if (!id || PARTS.some((part) => !record(at(json, part)))) return null;
  const users: PsUser[] = [], listed = at(json, "permissions.users");
  if (Array.isArray(listed)) for (const one of listed) {
    const uid = asId(at(one, "id")), name = words(one, "name");
    if (uid) users.push({ id: uid, name, display: words(one, "displayName").trim() || name });
  }
  return {
    id, users, game: gameOf(json), name: words(json, "name"), active: yes(json, "active"), link: words(json, "link"), joinCode: words(json, "joinCode"),
    friendsAllowed: yes(json, "permissions.friendsAllowed"),
    sub: {
      active: yes(json, "subscription.active"), expired: isExpired(at(json, "subscription")), expirationDate: words(json, "subscription.expirationDate"),
      price: asPrice(at(json, "subscription.price")), canRenew: yes(json, "subscription.canRenew"),
      insufficient: yes(json, "subscription.hasInsufficientFunds"), priceChanged: yes(json, "subscription.hasPriceChanged"),
    },
  };
}
