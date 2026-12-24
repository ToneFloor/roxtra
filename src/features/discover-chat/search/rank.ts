// What the suggestions show, in which order, and how Roblox's four searches are read. No DOM, no network.
import { players, robux, short } from "../../../core/format";
import { currentPrice, parseDetails } from "../../items/public";
import { rowsOf } from "../notify/model";
import { posInt, str, type Sug } from "./people";
import { matchScore, slug } from "./text";

export const SECTIONS = ["friends", "users", "games", "groups", "items"] as const;
export type SectionId = (typeof SECTIONS)[number];
export type Section = { id: SectionId; label: string; items: Sug[] };
export type Pools = { friends: Sug[]; exact: Sug | null; users: Sug[]; games: Sug[]; groups: Sug[]; items: Sug[] };
export type Source = "users" | "games" | "groups" | "items";
export const NAV_CAPS: Record<SectionId, number> = { friends: 4, users: 3, games: 3, groups: 2, items: 2 };
export const LABEL: Record<SectionId, string> = { friends: "Friends", users: "People", games: "Games", groups: "Communities", items: "Marketplace" };

/** Friends, then people (the exact username first), then the rest. Nobody appears twice; a friend who is the exact match stays with the friends. */
export function buildSections(p: Pools): Section[] {
  const isFriend = new Set(p.friends.map((f) => f.id)), exact = p.exact && !isFriend.has(p.exact.id) ? p.exact : null;
  const best = (list: readonly Sug[]) => [...list].sort((a, b) => b.score - a.score);
  const items: Record<SectionId, Sug[]> = {
    friends: p.friends.map((f) => f.id === p.exact?.id ? { ...f, exact: true, sub: `${f.sub} · exact match` } : f),
    users: [...(exact ? [exact] : []), ...best(p.users.filter((u) => u.id !== exact?.id && !isFriend.has(u.id)))],
    games: best(p.games), groups: best(p.groups), items: best(p.items),
  };
  return SECTIONS.map((id) => ({ id, label: LABEL[id], items: items[id].slice(0, NAV_CAPS[id]) })).filter((s) => s.items.length);
}
/** Down past the last row, or up from the first: -1, then Roblox's own rows have the keyboard. */
export const stepSelection = (len: number, at: number, dir: 1 | -1): number => len <= 0 ? -1 : dir === 1 ? (at >= len - 1 ? -1 : at + 1) : at < 0 ? len - 1 : at - 1;

// ── the four searches ──
type Row = Record<string, unknown>;
const n = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const verified = (yes: unknown) => yes === true ? { badge: "Verified" } : {};
const omni = (v: unknown, type: string): Row[] | null => rowsOf(v, "searchResults")?.flatMap((g) => rowsOf(g, "contents") ?? []).filter((c) => !c["contentType"] || c["contentType"] === type) ?? null;

function user(c: Row, q: string): Sug | null {
  const id = posInt(c["contentId"]), name = str(c["username"], 40), display = str(c["displayName"], 40);
  return id && name ? { key: `user:${id}`, kind: "user", id, title: display || name, sub: `@${name}${c["isPreviousUsernameMatch"] === true ? " · previously known as this" : ""}`, score: Math.max(matchScore(q, name), matchScore(q, display)), href: `/users/${id}/profile`, thumb: { type: "headshot", id }, ...verified(c["hasVerifiedBadge"]) } : null;
}
function game(c: Row, q: string): Sug | null {
  const id = posInt(c["rootPlaceId"]), universe = posInt(c["universeId"] ?? c["contentId"]), title = str(c["name"], 100), up = n(c["totalUpVotes"]) ?? 0, all = up + (n(c["totalDownVotes"]) ?? 0), playing = n(c["playerCount"]), path = str(c["canonicalUrlPath"], 200);
  if (!id || !title || c["isSponsored"] === true) return null; // an advert is no suggestion
  return { key: `game:${id}`, kind: "game", id, title, sub: [playing === null ? "" : `${players(playing)} playing`, all > 0 ? `${Math.round(up / all * 100)}% liked` : "", str(c["creatorName"], 40)].filter(Boolean).join(" · "), score: matchScore(q, title),
    href: /^\/games\/\d+(\/[\w-]*)?$/.test(path) ? path : `/games/${id}/${slug(title)}`, ...(universe ? { thumb: { type: "game", id: universe } } : {}) };
}
function group(g: Row, q: string): Sug | null {
  const id = posInt(g["id"]), title = str(g["name"], 100), members = n(g["memberCount"]);
  return id && title ? { key: `group:${id}`, kind: "group", id, title, sub: members === null ? "" : `${short(members)} ${members === 1 ? "member" : "members"}`, score: matchScore(q, title), href: `/communities/${id}/${slug(title)}`, thumb: { type: "group", id }, ...verified(g["hasVerifiedBadge"]) } : null;
}
export function priceText(d: Row): string {
  const limited = Array.isArray(d["itemRestrictions"]) && d["itemRestrictions"].some((x) => x === "Limited" || x === "LimitedUnique" || x === "Collectible");
  if (limited) { const i = parseDetails(d), from = i && currentPrice(i); return from ? `Limited · from ${robux(from)}` : "Limited"; }
  if (d["isOffSale"] === true || d["priceStatus"] === "Off Sale") return "Off sale";
  const p = n(d["lowestPrice"]) ?? n(d["price"]);
  return p === 0 || (p === null && d["priceStatus"] === "Free") ? "Free" : p === null ? "" : robux(p);
}
function item(d: Row, q: string): Sug | null {
  const id = posInt(d["id"]), title = str(d["name"], 100), bundle = d["itemType"] === "Bundle", kind = bundle ? "bundle" : "item";
  return id && title && (bundle || d["itemType"] === "Asset") ? { key: `${kind}:${id}`, kind, id, title, sub: [str(d["creatorName"], 40), priceText(d)].filter(Boolean).join(" · "), score: matchScore(q, title), href: `/${bundle ? "bundles" : "catalog"}/${id}/${slug(title)}`, thumb: { type: bundle ? "bundle" : "asset", id }, ...verified(d["creatorHasVerifiedBadge"]) } : null;
}

/** One search answer as rows, each once. null: this is no search answer (an error, not "nothing found"). */
export function readSearch(source: Source, v: unknown, query: string): Sug[] | null {
  const [rows, read] = source === "users" ? [omni(v, "User"), user] as const : source === "games" ? [omni(v, "Game"), game] as const : source === "groups" ? [rowsOf(v), group] as const : [rowsOf(v), item] as const;
  if (!rows) return null;
  const out = new Map<string, Sug>();
  for (const r of rows) { const s = read(r, query); if (s && !out.has(s.key)) out.set(s.key, s); }
  return [...out.values()];
}
export function searchUrl(source: Source, text: string, session: string): string {
  const q = encodeURIComponent(text.slice(0, 60));
  return source === "groups" ? `https://groups.roblox.com/v1/groups/search?keyword=${q}&prefix=false&limit=10` : source === "items" ? `https://catalog.roblox.com/v1/search/items/details?Keyword=${q}&Limit=10`
    : `https://apis.roblox.com/search-api/omni-search?searchQuery=${q}&sessionId=${session}&verticalType=${source === "users" ? "user" : "game"}`;
}
