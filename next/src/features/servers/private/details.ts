// What the private servers block shows about your own server. Every field may be missing in Roblox's answer, and missing is never "no".
import { gameOf, type Ps } from "./parse";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null;
const flag = (v: unknown): boolean | null => typeof v === "boolean" ? v : null;

export type VipDetails = { link: string; active: boolean | null; expired: boolean; expiresAt: number | null; price: number | null; /** false: it will end. */ renews: boolean | null; friendsAllowed: boolean | null };
/** GET games/v1/vip-servers/{id}. The subscription fields are not checked signed in. */
export function normalizeVipDetails(raw: unknown): VipDetails | null {
  const r = obj(raw), s = obj(r?.["subscription"]);
  if (!r) return null;
  const date = s?.["expirationDate"] ?? r["expirationDate"], end = Date.parse(typeof date === "string" ? date : ""), price = s?.["price"] ?? r["priceInRobux"], known = Number.isFinite(end);
  return {
    link: typeof r["link"] === "string" ? r["link"] : "", active: flag(r["active"]), expired: s?.["expired"] === true || (s?.["active"] === false && known && end < Date.now()),
    expiresAt: known ? end : null, price: typeof price === "number" && Number.isFinite(price) ? price : null,
    renews: flag(s?.["hasRecurringProfile"] ?? s?.["willRenew"] ?? r["willRenew"]), friendsAllowed: flag(obj(r["permissions"])?.["friendsAllowed"]),
  };
}
/** The same server for a change and its confirm. Everything is from this one answer about this id. null: the answer is about something else. */
export function seenServer(raw: unknown, id: string): { d: VipDetails; ps: Ps } | null {
  const d = normalizeVipDetails(raw), o = obj(raw);
  if (!d || String(o?.["id"]) !== id) return null;
  return { d, ps: { id: Number(id), name: typeof o?.["name"] === "string" ? o["name"].trim() : "", active: d.active === true, link: d.link, joinCode: "", game: gameOf(raw),
    sub: { active: d.renews === true, expired: d.expired, expirationDate: d.expiresAt ? new Date(d.expiresAt).toISOString() : "", price: d.price ?? 0, canRenew: false, insufficient: false, priceChanged: false }, friendsAllowed: d.friendsAllowed === true, users: [] } };
}
/** Only Roblox's own two kinds of invite link reach the clipboard. */
export function safeInviteLink(link: string): string | null {
  let u: URL;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== "https:" || !["www.roblox.com", "roblox.com"].includes(u.hostname)) return null;
  return /^\/games\//i.test(u.pathname) || (/^\/share\/*$/i.test(u.pathname) && u.searchParams.has("code") && /^server$/i.test(u.searchParams.get("type") ?? "")) ? u.href : null;
}
export const canRegenerate = (d: VipDetails | null): boolean => !!d && !d.expired && d.active !== false;
export function renewalText(d: VipDetails | null, now: number, day: (ms: number) => string): string {
  if (!d) return "Details unavailable";
  const on = d.expiresAt === null ? "" : ` ${day(d.expiresAt)}`;
  if (d.expired || (d.expiresAt !== null && d.expiresAt < now)) return `Expired${on}`;
  if (!on) return d.renews === false ? "Will not renew" : "Subscription active";
  return d.renews === false ? `Ends${on} (will not renew)` : `Renews${on}${d.price ? ` for R$ ${d.price.toLocaleString("en-US")}` : ""}`;
}
