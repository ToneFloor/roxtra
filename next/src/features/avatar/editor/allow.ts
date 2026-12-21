// What the framed editor may ask Roblox. The worker checks every request against these two tables; an address that is not here is not sent.
//   READS   change nothing. Asked as they are, with the viewer's login.
//   WRITES  change the account. Sent once, for the account the editor was opened with, and only in the shapes in steps.ts.
import { allowed } from "./steps";

export type Method = "GET" | "POST" | "PATCH" | "DELETE";
const ID = "[1-9]\\d{0,15}", V = "https://", R = "\\.roblox\\.com";
const at = (host: string, path: string) => new RegExp(`^${V}${host}${R}${path}(?:\\?[^#]*)?$`);
const GET: readonly RegExp[] = [
  at("users", `/v1/users/(?:authenticated|${ID})`),
  at("avatar", "/v1/(?:avatar-rules|emotes|avatar-inventory|avatar/thumbnail-customizations|game-start-info)"),
  at("avatar", "/v2/avatar/avatar"), at("avatar", `/v2/avatar/users/${ID}/(?:avatar|outfits)`), at("avatar", `/v3/outfits/${ID}/details`),
  at("avatar", "/v4/avatar"), at("avatar", `/v4/avatar/users/${ID}`), at("avatar", `/v4/outfits/${ID}/details`),
  at("catalog", "/v1/search/navigation-menu-items"), at("catalog", "/v2/search/items/details"), at("catalog", `/v1/catalog/items/${ID}/details`), at("catalog", `/v1/favorites/users/${ID}/favorites/\\w{1,40}(?:/\\w{1,40})?`),
  at("economy", `/v2/assets/${ID}/details`), at("inventory", `/v2/users/${ID}/inventory/${ID}`), at("inventory", `/v1/users/${ID}/items/\\w{1,20}/${ID}/is-owned`),
  at("premiumfeatures", `/v1/users/${ID}/subscriptions`), at("thumbnails", "/v1/[\\w/-]{1,60}"), at("assetdelivery", "/v[12]/asset/?"),
  at("apis", "/search-api/omni-search"), at("apis", `/look-api/v2/looks/[\\w-]{1,60}`), at("apis", "/look-api/v1/looks/favorites"), at("apis", `/look-api/v1/users/${ID}/looks`),
  at("apis", "/marketplace-widgets/v1/widgets(?:/search)?"), at("apis", "/subscriptions/v2/user/subscriptions"),
  at("games", "/v1/games(?:/[\\w/-]{1,60})?"),
];
/** Lookups Roblox wants as POST. Drawing a picture of an avatar is one too: it changes nothing that is worn. */
const POST: readonly RegExp[] = [
  at("catalog", "/v1/catalog/items/details"), at("thumbnails", "/v1/batch"), at("users", "/v1/usernames/users"), at("users", "/v1/users"), at("avatar", "/v1/avatar/render"), at("apis", "/user-profile-api/v1/user/profiles/get-profiles"),
  at("apis", "/marketplace-widgets/v1/widgets(?:/search)?"),
];
export const mayRead = (method: string, url: string): boolean => url.length <= 4096 && (method === "GET" ? GET : method === "POST" ? POST : []).some((r) => r.test(url));
export function mayWrite(method: Method, url: string, body: unknown): boolean {
  try { allowed({ label: "", method: method as "POST", url, body }); return true; } catch { return false; }
}

/** Only headers a lookup needs. Never the token: the worker has its own. */
const HEADERS = /^(?:accept|content-type|roblox-assetformat|roblox-place-id|roblox-browser-asset-request)$/;
export function cleanHeaders(h: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (h && typeof h === "object") for (const [k, v] of Object.entries(h)) if (typeof v === "string" && v.length < 300 && HEADERS.test(k.toLowerCase())) out[k.toLowerCase()] = v;
  return out;
}
