// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant ("View Hidden Items", "View Restricted Games").
// Adapted from RoValra (GPL-3.0) content/features/catalog/hiddenCatalog.js, content/features/games/privateGames.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// What Roblox's public records still say about an item or game whose page it no longer shows. Pure.
import { robux } from "../buy/words";

type Rec = Record<string, unknown>;
const obj = (v: unknown): Rec | null => (v && typeof v === "object" ? v as Rec : null);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const num = (v: unknown): number | null => (isNum(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const iso = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

/** `status`: of the page's own request (undefined where the browser does not say). */
export const isMissingPage = (status: number | undefined, errorShown: boolean): "yes" | "no" | "unknown" => (status === 404 || errorShown ? "yes" : status === 200 ? "no" : "unknown");

const TYPES: Readonly<Record<number, string>> = {
  1: "Image", 2: "T-Shirt", 3: "Audio", 4: "Mesh", 5: "Lua", 8: "Hat", 9: "Place", 10: "Model", 11: "Shirt", 12: "Pants", 13: "Decal",
  17: "Head", 18: "Face", 19: "Gear", 21: "Badge", 24: "Animation", 27: "Torso", 28: "Right Arm", 29: "Left Arm", 30: "Left Leg",
  31: "Right Leg", 32: "Package", 34: "Game Pass", 38: "Plugin", 40: "MeshPart", 41: "Hair Accessory", 42: "Face Accessory",
  43: "Neck Accessory", 44: "Shoulder Accessory", 45: "Front Accessory", 46: "Back Accessory", 47: "Waist Accessory", 48: "Climb Animation",
  49: "Death Animation", 50: "Fall Animation", 51: "Idle Animation", 52: "Jump Animation", 53: "Run Animation", 54: "Swim Animation",
  55: "Walk Animation", 56: "Pose Animation", 61: "Emote", 62: "Video", 64: "T-Shirt Accessory", 65: "Shirt Accessory", 66: "Pants Accessory",
  67: "Jacket Accessory", 68: "Sweater Accessory", 69: "Shorts Accessory", 70: "Left Shoe Accessory", 71: "Right Shoe Accessory",
  72: "Dress Skirt Accessory", 73: "Font Family", 74: "Font Face", 76: "Eyebrow Accessory", 77: "Eyelash Accessory", 78: "Mood Animation",
  79: "Dynamic Head",
};
export const assetTypeName = (id: unknown): string => (isNum(id) && TYPES[id]) || "Item";

export type Creator = { id: number | null; name: string; type: "User" | "Group" };
const creator = (name: unknown, id: unknown, type: unknown): Creator | null => (str(name) ? { id: num(id), name: str(name), type: type === "Group" ? "Group" : "User" } : null);

export type HiddenItem = {
  kind: "Asset" | "Bundle"; id: number; name: string; creator: Creator | null; type: string; created: string | null; updated: string | null;
  /** What Roblox still reports; null when it reports none. */
  price: number | null; forSale: boolean; limited: boolean; description: string;
};
/** economy v2/assets/{id}/details. The seller is CreatorTargetId: Id is the owner of a community. */
export function normalizeAsset(v: unknown): HiddenItem | null {
  const x = obj(v), c = obj(x?.["Creator"]);
  if (!x || !isNum(x["AssetId"]) || !str(x["Name"])) return null;
  return {
    kind: "Asset", id: x["AssetId"], name: str(x["Name"]), creator: c && creator(c["Name"], num(c["CreatorTargetId"]) ?? c["Id"], c["CreatorType"]),
    type: assetTypeName(x["AssetTypeId"]), created: iso(x["Created"]), updated: iso(x["Updated"]), price: num(x["PriceInRobux"]), forSale: x["IsForSale"] === true,
    limited: x["IsLimited"] === true || x["IsLimitedUnique"] === true, description: str(x["Description"]),
  };
}
/** catalog v1/bundles/{id}/details: no dates. */
export function normalizeBundle(v: unknown): HiddenItem | null {
  const x = obj(v), c = obj(x?.["creator"]), p = obj(x?.["product"]), type = str(x?.["bundleType"]);
  if (!x || !isNum(x["id"]) || !str(x["name"])) return null;
  return {
    kind: "Bundle", id: x["id"], name: str(x["name"]), creator: c && creator(c["name"], c["id"], c["type"]),
    type: type ? `Bundle (${type.replace(/([a-z])([A-Z])/g, "$1 $2")})` : "Bundle", created: null, updated: null,
    price: num(p?.["priceInRobux"]), forSale: p?.["isForSale"] === true, limited: false, description: str(x["description"]),
  };
}
export function parseRap(v: unknown): number | null {
  const n = num(obj(v)?.["recentAveragePrice"]);
  return n !== null && n > 0 ? n : null;
}
/** Never says an item is for sale unless Roblox does. */
export function priceInfo(it: HiddenItem, rap: number | null): { label: string; value: string } {
  if (it.forSale && it.price !== null) return { label: "Price", value: it.price === 0 ? "Free" : robux(it.price) };
  if (it.price !== null && it.price > 0) return { label: "Last known price", value: `${robux(it.price)} (not for sale)` };
  return rap !== null ? { label: "Recent average price", value: `${robux(rap)} (limited, not for sale)` } : { label: "Price", value: "Not for sale" };
}

export type Thumb = { url: string | null; note: string | null };
/** A row of thumbnails.roblox.com. "Blocked": Roblox took the picture away. */
export function thumbState(v: unknown): Thumb {
  const r = obj(v), url = str(r?.["imageUrl"]);
  if (r?.["state"] === "Completed" && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(url)) return { url, note: null };
  return { url: null, note: r?.["state"] === "Blocked" ? "Roblox removed this item's image (usually moderation)." : null };
}

export type RestrictedGame = { id: number; name: string; creator: Creator | null; created: string | null; updated: string | null; visits: number | null; playing: number | null; rootPlaceId: number | null; genre: string | null; maxPlayers: number | null; price: number | null };
/** The row of this very game. Roblox sends a placeholder ("[TITLE UNAVAILABLE]", id 0) to someone who may not see it: that is no record. */
export function normalizeGame(v: unknown, universeId: number): RestrictedGame | null {
  const data = obj(v)?.["data"], g = Array.isArray(data) ? data.map(obj).find((r) => r?.["id"] === universeId) : null;
  if (!g || !str(g["name"]) || /^\[[A-Z ]*UNAVAILABLE\]$/.test(str(g["name"]))) return null;
  const c = obj(g["creator"]), price = num(g["price"]);
  return {
    id: universeId, name: str(g["name"]), creator: c && creator(c["name"], c["id"], c["type"]), created: iso(g["created"]), updated: iso(g["updated"]),
    visits: num(g["visits"]), playing: num(g["playing"]), rootPlaceId: num(g["rootPlaceId"]), genre: str(g["genre_l1"]) || str(g["genre"]) || null,
    maxPlayers: num(g["maxPlayers"]), price: price !== null && price > 0 ? price : null,
  };
}
/** "ContextualPlayabilityUnrated" is "Unrated", "UnderReview" is "Under review". */
export function humanizeStatus(raw: unknown): string | null {
  const t = raw === "Playable" ? "" : str(raw).replace(/^ContextualPlayability/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : null;
}
export function playabilityOf(v: unknown, universeId: number): { status: string | null; text: string | null } {
  const row = Array.isArray(v) ? v.map(obj).find((r) => r?.["universeId"] === universeId) : null;
  return { status: humanizeStatus(row?.["playabilityStatus"]), text: str(row?.["unplayableDisplayText"]) || null };
}
export function gamePathPlaceId(pathname: string): number | null {
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/games\/(\d{1,15})(?:\/|$)/i.exec(pathname);
  return m ? Number(m[1]) : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "31 Oct 2013", in UTC. "" for no date. */
export function fmtDate(s: string | null | undefined): string {
  const d = new Date(s ? Date.parse(s) : NaN);
  return Number.isNaN(+d) ? "" : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** "13 years ago", "today". */
export function ago(s: string | null | undefined, now: number): string {
  const t = s ? Date.parse(s) : NaN;
  if (Number.isNaN(t) || t > now) return "";
  const days = Math.floor((now - t) / 86_400_000), months = Math.floor(days / 30.44);
  return days < 1 ? "today" : days < 60 ? `${days} day${days === 1 ? "" : "s"} ago` : months < 24 ? `${months} months ago` : `${Math.floor(days / 365.25)} years ago`;
}
