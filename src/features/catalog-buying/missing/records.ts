// What Roblox's public records still say about an item or a game whose page it no longer shows, as plain facts. No page, no request.
import { robux } from "../../../core/format";
import { posInt, row } from "../buy/offer";

function str(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.trim();
}
const day = (v: unknown): string | null => (Number.isNaN(Date.parse(str(v))) ? null : str(v));
/** 0 is an answer: free, or no visits. */
function count(v: unknown): number | null {
  if (typeof v !== "number") return null;
  return v >= 0 && v < Infinity ? v : null; // NaN fails both
}
/** "BodyParts" to "Body Parts". */
const split = (s: string): string => s.replace(/([a-z\d])([A-Z])/g, "$1 $2");

// Roblox's own list of asset types
const TYPES: Readonly<Record<number, string>> = {
  1: "Image", 2: "T-Shirt", 3: "Audio", 4: "Mesh", 5: "Lua", 8: "Hat", 9: "Place", 10: "Model", 11: "Shirt", 12: "Pants", 13: "Decal", 17: "Head", 18: "Face", 19: "Gear", 21: "Badge", 24: "Animation",
  27: "Torso", 28: "Right Arm", 29: "Left Arm", 30: "Left Leg", 31: "Right Leg", 32: "Package", 34: "Game Pass", 38: "Plugin", 40: "MeshPart",
  ...named(41, "Accessory", "Hair Face Neck Shoulder Front Back Waist"), ...named(48, "Animation", "Climb Death Fall Idle Jump Run Swim Walk Pose"), 61: "Emote", 62: "Video",
  ...named(64, "Accessory", "T-Shirt Shirt Pants Jacket Sweater Shorts Left_Shoe Right_Shoe Dress_Skirt"), 73: "Font Family", 74: "Font Face", ...named(76, "Accessory", "Eyebrow Eyelash"), 78: "Mood Animation", 79: "Dynamic Head",
};
/** Types that follow each other and end in the same word. */
function named(first: number, end: string, list: string): Record<number, string> { return Object.fromEntries(list.split(" ").map((n, i) => [first + i, `${n.replace("_", " ")} ${end}`])); }
export const assetTypeName = (id: unknown): string => (typeof id === "number" && TYPES[id]) || "Item";

export type Creator = { id: number | null; name: string; type: "User" | "Group" };
export type HiddenItem = { kind: "Asset" | "Bundle"; id: number; name: string; creator: Creator | null; type: string; created: string | null; updated: string | null; price: number | null; forSale: boolean; limited: boolean; description: string };
const creator = (id: number | null, name: string, type: unknown): Creator | null => (name && name !== "[UNKNOWN]" ? { id, name, type: type === "Group" ? "Group" : "User" } : null);

export function normalizeAsset(v: unknown): HiddenItem | null {
  const o = row(v), id = posInt(o?.["AssetId"]), name = str(o?.["Name"]), c = row(o?.["Creator"]);
  if (!o || !id || !name) return null;
  return {
    kind: "Asset", id, name, type: assetTypeName(o["AssetTypeId"]), created: day(o["Created"]), updated: day(o["Updated"]), description: str(o["Description"]),
    creator: creator(posInt(c?.["CreatorTargetId"]) ?? (c?.["CreatorType"] === "Group" ? null : posInt(c?.["Id"])), str(c?.["Name"]), c?.["CreatorType"]), // a community's own Id is its owner's
    price: count(o["PriceInRobux"]), forSale: o["IsForSale"] === true, limited: o["IsLimited"] === true || o["IsLimitedUnique"] === true,
  };
}
export function normalizeBundle(v: unknown): HiddenItem | null {
  const o = row(v), id = posInt(o?.["id"]), name = str(o?.["name"]), c = row(o?.["creator"]), sale = row(o?.["product"]), kind = split(str(o?.["bundleType"]));
  if (!o || !id || !name) return null;
  return { kind: "Bundle", id, name, type: kind ? `Bundle (${kind})` : "Bundle", created: null, updated: null, description: str(o["description"]), creator: creator(posInt(c?.["id"]), str(c?.["name"]), c?.["type"]), price: count(sale?.["priceInRobux"]), forSale: sale?.["isForSale"] === true, limited: false };
}
export const parseRap = (v: unknown): number | null => count(row(v)?.["recentAveragePrice"]) || null;
/** Never says "for sale" unless Roblox does. A real last price tells more than an average. */
export function priceInfo(it: HiddenItem, rap: number | null): { label: string; value: string } {
  if (it.forSale && it.price !== null) return { label: "Price", value: it.price ? robux(it.price) : "Free" };
  if (it.price) return { label: "Last known price", value: `${robux(it.price)} (not for sale)` };
  return rap ? { label: "Recent average price", value: `${robux(rap)} (limited, not for sale)` } : { label: "Price", value: "Not for sale" };
}

export type Thumb = { url: string | null; note: string | null };
/** Only a finished picture on Roblox's own file servers is ever shown. */
export function thumbState(answer: unknown): Thumb {
  const o = row(answer), state = o?.["state"], at = str(o?.["imageUrl"]), u = state === "Completed" && URL.canParse(at) ? new URL(at) : null;
  return {
    url: u?.protocol === "https:" && /^(?:[^.]+\.)*rbxcdn\.com$/.test(u.hostname) ? u.href : null,
    note: state === "Blocked" ? "Roblox took this item's picture away, mostly a decision of its moderators." : null,
  };
}

export type RestrictedGame = { id: number; name: string; creator: Creator | null; created: string | null; updated: string | null; visits: number | null; playing: number | null; rootPlaceId: number | null; maxPlayers: number | null; price: number | null; genre: string | null };
/** Only the row of this very game, and not the placeholder Roblox sends to somebody who may not see it. */
export function normalizeGame(v: unknown, universeId: number): RestrictedGame | null {
  const all = row(v)?.["data"], o = row(Array.isArray(all) ? all.find((r) => row(r)?.["id"] === universeId) : null), id = posInt(o?.["id"]), name = str(o?.["name"]), c = row(o?.["creator"]);
  if (!o || !id || !name || name === "[TITLE UNAVAILABLE]") return null;
  return {
    id, name, creator: creator(posInt(c?.["id"]), str(c?.["name"]), c?.["type"]), created: day(o["created"]), updated: day(o["updated"]), visits: count(o["visits"]), playing: count(o["playing"]),
    rootPlaceId: posInt(o["rootPlaceId"]), maxPlayers: count(o["maxPlayers"]), price: count(o["price"]) || null, genre: str(o["genre_l1"]) || str(o["genre"]) || null,
  };
}
/** The ones whose name says nothing to a player. */
const SAID: Readonly<Record<string, string>> = { UniverseRootPlaceIsPrivate: "Private", InsufficientPermissionFriendsOnly: "Friends only", InsufficientPermissionGroupOnly: "Community members only", GameUnapproved: "Not approved by Roblox", UnplayableOtherReason: "Can't be played" };
export function humanizeStatus(raw: unknown): string | null {
  if (Object.hasOwn(SAID, str(raw))) return SAID[str(raw)]!;
  const said = split(str(raw).replace(/^ContextualPlayability/, "")).toLowerCase();
  return !said || said === "playable" ? null : said[0]!.toUpperCase() + said.slice(1);
}
export function playabilityOf(v: unknown, universeId: number): { status: string | null; text: string | null } {
  const o = row(Array.isArray(v) ? v.find((r) => row(r)?.["universeId"] === universeId) : null);
  return { status: humanizeStatus(o?.["playabilityStatus"]), text: str(o?.["unplayableDisplayText"]) || null };
}
/** `/my/` is a part of Roblox's site, not a language. */
export function gamePathPlaceId(path: string): number | null {
  const [start, ...parts] = path.toLowerCase().split("/");
  if (parts[0] !== "my" && /^[a-z]{2}(-[a-z]{2})?$/.test(parts[0] ?? "")) parts.shift();
  const [page, id = ""] = parts;
  return start === "" && page === "games" && !/\D/.test(id) ? posInt(Number(id)) : null;
}
