// What Roblox's answer about one of your own private servers says. A field that is missing is unknown: never "no" and never "free".
import { asPrice, gameOf, isExpired, type Ps } from "./parse";

export type VipDetails = {
  /** "" when there is none. */
  link: string;
  /** null, here and below: Roblox did not say. */
  active: boolean | null; expired: boolean;
  /** End of the paid time, ms. */
  expiresAt: number | null;
  /** Robux a month, NaN when Roblox did not say. */
  price: number;
  /** false: it will end. */
  renews: boolean | null; friendsAllowed: boolean | null;
};

type Part = { readonly [field: string]: unknown };
/** The tag tells a plain object from a list, null and simple values in one check. */
const partOf = (json: unknown) => ({}).toString.call(json) === "[object Object]" ? json as Part : null;
const said = (v: unknown): boolean | null => typeof v === "boolean" ? v : null;

export function normalizeVipDetails(raw: unknown): VipDetails | null {
  const top = partOf(raw);
  if (!top) return null;
  const sub = partOf(top["subscription"]) ?? {}, expirationDate = sub["expirationDate"] ?? top["expirationDate"]; // older answers have these outside
  const end = typeof expirationDate === "string" ? Date.parse(expirationDate) : NaN;
  return {
    link: typeof top["link"] === "string" ? top["link"] : "",
    active: said(top["active"]),
    expired: isExpired({ ...sub, expirationDate }),
    expiresAt: Number.isNaN(end) ? null : end,
    price: asPrice(sub["price"] ?? top["priceInRobux"]),
    renews: said(sub["hasRecurringProfile"] ?? sub["willRenew"] ?? top["willRenew"]),
    friendsAllowed: said(partOf(top["permissions"])?.["friendsAllowed"]),
  };
}

/** One answer in two forms: `d` to show, `ps` for a change and its question. null: it is not about server `id`. */
export function seenServer(raw: unknown, id: string): { d: VipDetails; ps: Ps } | null {
  const top = partOf(raw), d = normalizeVipDetails(raw);
  if (!top || !d || String(top["id"]) !== id) return null;
  return { d, ps: {
    id: Number(id), name: typeof top["name"] === "string" ? top["name"].trim() : "", game: gameOf(raw), link: d.link,
    active: d.active === true, friendsAllowed: d.friendsAllowed === true,
    sub: {
      active: partOf(top["subscription"])?.["active"] === true, expired: d.expired, price: d.price, expirationDate: d.expiresAt === null ? "" : new Date(d.expiresAt).toISOString(),
      priceChanged: partOf(top["subscription"])?.["hasPriceChanged"] === true,
      canRenew: false, insufficient: false, // not checked here, so nothing can be paid from this
    },
    joinCode: "", users: [],
  } };
}

/** The address when it is an invite link of Roblox with a code in it. It goes to the clipboard, so everything else is null. */
export function safeInviteLink(link: string): string | null {
  if (!URL.canParse(link)) return null;
  const u = new URL(link);
  if (u.protocol !== "https:" || !["www.roblox.com", "roblox.com"].includes(u.host) || u.username || u.password) return null;
  const has = (key: string) => !!u.searchParams.get(key)?.trim();
  const game = /^\/games\/\d+(\/[^/]*)?\/?$/i.test(u.pathname) && has("privateServerLinkCode");
  const share = /^\/share\/*$/i.test(u.pathname) && has("code") && u.searchParams.get("type")?.toLowerCase() === "server";
  return game || share ? u.href : null;
}

export function canRegenerate(d: VipDetails | null): boolean {
  if (d === null || d.expired) return false;
  return d.active ?? true; // not said: Roblox decides
}
