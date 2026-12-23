// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. rogold-deob/src/main-1.js (My Games
// ~212416, Docs ~218311-218521, DevForum ~217631). Roblox's search answers as rows. Pure.
import { posInt } from "./query";
import { ago, players, robux, short } from "../../../core/format";
import { cleanSummary, fold, matchScore, slug } from "./text";

export type GroupId = "id" | "users" | "games" | "items" | "groups" | "pages" | "bookmarks" | "viewed" | "history" | "mygames" | "docs" | "devforum";
export type Kind = "user" | "game" | "item" | "bundle" | "group" | "page" | "viewed" | "bookmark" | "history" | "command" | "doc" | "post";
export type Thumb = { type: "headshot" | "game" | "asset" | "bundle" | "group"; id: number };
/** Instead of a link: our own pages open through the worker. */
export type Run = "options" | "playtime" | "clearHistory";
export type Result = {
  key: string; kind: Kind; group: GroupId; title: string; sub?: string | undefined; score: number; id?: number | undefined; href?: string | undefined;
  thumb?: Thumb | undefined; badge?: string | undefined; /** Goes into the search box. */ fill?: string; run?: Run | undefined; exact?: boolean;
  /** Its Creator Hub page. */ manage?: string;
};
type Row = Record<string, unknown>;
export const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);
const under = (v: unknown, key: string): Row[] => rows((v as Row | null | undefined)?.[key]);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown, max = 120): string => (typeof v === "string" ? v.slice(0, max) : "");
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const line = (...bits: string[]): string => bits.filter(Boolean).join(" · ");
const verified = (v: unknown) => (v === true ? "Verified" : undefined);
/** Every row that can be read, each once: the first copy stays. */
function collect(list: readonly Row[], read: (r: Row) => Result | null): Result[] {
  const out = new Map<string, Result>();
  for (const r of list) { const x = read(r); if (x && !out.has(x.key)) out.set(x.key, x); }
  return [...out.values()];
}
const omni = (raw: unknown, type: string): Row[] => under(raw, "searchResults").flatMap((g) => under(g, "contents")).filter((c) => !c["contentType"] || c["contentType"] === type);

const user = (id: number, name: string, display: string, r: Row, score: number, note = ""): Result => ({ key: `user:${id}`, kind: "user", group: "users", id, title: display || name, score, exact: score >= 1000 || note === "exact match",
  sub: line(`@${name}`, note), href: `/users/${id}/profile`, thumb: { type: "headshot", id }, badge: verified(r["hasVerifiedBadge"]) });
/** The account with this name, above everything else. */
export function normalizeExact(raw: unknown, username: string): Result[] {
  const r = under(raw, "data")[0], id = posInt(r?.["id"]), name = str(r?.["name"], 40);
  return r && id && name ? [user(id, name, str(r["displayName"], 40), r, fold(name) === fold(username) ? 1000 : 100, "exact match")] : [];
}
export const normalizeUsers = (raw: unknown, q: string): Result[] => collect(omni(raw, "User"), (c) => {
  const id = posInt(c["contentId"]), name = str(c["username"], 40), display = str(c["displayName"], 40);
  return id && name ? user(id, name, display, c, Math.max(matchScore(q, name), matchScore(q, display)), c["isPreviousUsernameMatch"] === true ? "previously known as this" : "") : null;
});
/** Adverts are no results. */
export const normalizeGames = (raw: unknown, q: string): Result[] => collect(omni(raw, "Game"), (c) => {
  const place = posInt(c["rootPlaceId"]), universe = posInt(c["universeId"] ?? c["contentId"]), name = str(c["name"]), path = str(c["canonicalUrlPath"], 200);
  if (!place || !name || c["isSponsored"] === true) return null;
  const up = num(c["totalUpVotes"]) ?? 0, all = up + (num(c["totalDownVotes"]) ?? 0), playing = num(c["playerCount"]);
  return { key: `game:${place}`, kind: "game", group: "games", id: place, title: name, score: matchScore(q, name), thumb: universe ? { type: "game", id: universe } : undefined,
    sub: line(playing === null ? "" : `${players(playing)} playing`, all > 0 ? `${Math.round(up / all * 100)}% liked` : "", str(c["creatorName"], 40)),
    href: /^\/games\/\d+(\/[\w-]*)?$/.test(path) ? path : `/games/${place}/${slug(name)}` };
});
export function itemPriceText(d: Row): string {
  const resale = num(d["lowestResalePrice"]) || null; // 0: nobody sells one
  if (strings(d["itemRestrictions"]).some((x) => x === "Limited" || x === "LimitedUnique" || x === "Collectible")) return resale === null ? "Limited" : `Limited · from ${robux(resale)}`;
  if (d["isOffSale"] === true || d["priceStatus"] === "Off Sale") return "Off sale";
  const p = num(d["lowestPrice"]) ?? num(d["price"]);
  return p === 0 || (p === null && d["priceStatus"] === "Free") ? "Free" : p === null ? "" : robux(p);
}
const itemLink = (bundle: boolean, id: number, name: string) => ({ key: `${bundle ? "bundle" : "item"}:${id}`, kind: bundle ? "bundle" : "item", id, title: name, href: `/${bundle ? "bundles" : "catalog"}/${id}/${slug(name)}`, thumb: { type: bundle ? "bundle" : "asset", id } }) as const;
export const normalizeItems = (raw: unknown, q: string): Result[] => collect(under(raw, "data"), (d) => {
  const id = posInt(d["id"]), name = str(d["name"]), bundle = d["itemType"] === "Bundle";
  return id && name && (bundle || d["itemType"] === "Asset") ? { ...itemLink(bundle, id, name), group: "items", sub: line(str(d["creatorName"], 40), itemPriceText(d)), score: matchScore(q, name), badge: verified(d["creatorHasVerifiedBadge"]) } : null;
});
export const normalizeGroups = (raw: unknown, q: string): Result[] => collect(under(raw, "data"), (g) => {
  const id = posInt(g["id"]), name = str(g["name"]), members = num(g["memberCount"]);
  return id && name ? { key: `group:${id}`, kind: "group", group: "groups", id, title: name, score: matchScore(q, name), sub: members === null ? "" : `${short(members)} member${members === 1 ? "" : "s"}`, href: `/communities/${id}/${slug(name)}`,
    thumb: { type: "group", id }, badge: verified(g["hasVerifiedBadge"]) } : null;
});

// ── my experiences ──
export const myGamesUrl = (c: { type: "User" | "Group"; id: number }, text: string): string =>
  `https://apis.roblox.com/universes/v1/search?CreatorType=${c.type}&CreatorTargetId=${c.id}&PageSize=20&Search=${encodeURIComponent(text.slice(0, 60))}&SortParam=GameCreated&SortOrder=Desc&IsArchived=false`;
/** Communities the viewer owns: their experiences are "mine" too. */
export const ownedGroups = (raw: unknown, max = 3): { id: number; name: string }[] => under(raw, "data").flatMap((e) => {
  const g = (e["group"] ?? {}) as Row, id = posInt(g["id"]);
  return id && (e["role"] as Row | undefined)?.["rank"] === 255 ? [{ id, name: str(g["name"], 60) }] : [];
}).slice(0, max);
/** One answer per creator, together, last updated first. */
export function normalizeMyGames(lists: unknown, q: string, now = Date.now()): Result[] {
  const time = (g: Row) => Date.parse(str(g["updated"], 40)) || 0;
  return collect(rows(lists).flatMap((l) => under(l, "data")).sort((a, b) => time(b) - time(a)), (g) => {
    const universe = posInt(g["id"]), place = posInt(g["rootPlaceId"]), name = str(g["name"]), when = ago(str(g["updated"], 40), now);
    return universe && place && name && g["isArchived"] !== true ? { key: `mygame:${place}`, kind: "game", group: "mygames", id: place, title: name, score: matchScore(q, name),
      sub: line(g["creatorType"] === "Group" ? str(g["creatorName"], 40) : "", g["privacyType"] !== "Public" ? str(g["privacyType"], 20) : "", when && `updated ${when}`),
      href: `/games/${place}/${slug(name)}`, thumb: { type: "game", id: universe }, manage: `https://create.roblox.com/dashboard/creations/experiences/${universe}/overview` } : null;
  });
}

// ── Creator Docs and DevForum ──
export const docsBody = (text: string) => ({ keyword: text.slice(0, 100), isFuzzyMatch: false, documentationContentType: "", documentationSubType: "", documentationThirdType: "", tag: "", locale: "en-US", pageSize: 10 });
/** Hidden pages and links that leave the docs are dropped, deprecated ones are marked. */
export const normalizeDocs = (raw: unknown, q: string): Result[] => collect(under(raw, "results"), (d) => {
  const title = str(d["title"]), ref = str(d["resultTargetReference"], 300), tags = strings(d["tags"]), api = str(d["documentationContentType"], 20).toLowerCase() === "luaapi";
  if (!title || !/^\/(?!\/)[\w\-./#%]*$/.test(ref) || tags.includes("Hidden")) return null;
  return { key: `doc:${ref}`, kind: "doc", group: "docs", title, score: matchScore(q, title), href: `https://create.roblox.com/docs${ref}`,
    sub: line(strings(d["labels"])[0] ?? (api ? "Engine API" : "Guide"), api ? [str(d["documentationSubType"], 30), str(d["documentationThirdType"], 30)].filter(Boolean).join(" ") : "", tags.includes("Deprecated") ? "Deprecated" : "", cleanSummary(str(d["displayedSummary"], 400))) };
});
export function normalizeDevforum(raw: unknown, q: string, now = Date.now()): Result[] {
  const names = new Map(under(raw, "categories").map((c) => [posInt(c["id"]), str(c["name"], 60)])), texts = new Map<number, string>();
  for (const p of under(raw, "posts")) { const id = posInt(p["topic_id"]); if (id && !texts.has(id)) texts.set(id, str(p["blurb"], 240)); }
  return collect(under(raw, "topics"), (t) => {
    const id = posInt(t["id"]), title = str(t["title"], 200), path = str(t["slug"], 300), replies = num(t["reply_count"]) ?? 0;
    if (!id || !title) return null;
    let text = cleanSummary(texts.get(id) ?? "", 400);
    if (text.toLowerCase().startsWith(title.toLowerCase())) text = text.slice(title.length).trim(); // the first post often starts with the title again
    const about = line(names.get(posInt(t["category_id"])) ?? "", t["has_accepted_answer"] === true ? "Solved" : "", replies > 0 ? `${short(replies)} ${replies === 1 ? "reply" : "replies"}` : "", ago(str(t["last_posted_at"], 40), now));
    return { key: `post:${id}`, kind: "post", group: "devforum", title, score: matchScore(q, title), sub: [about, cleanSummary(text, 110)].filter(Boolean).join(" — "),
      href: `https://devforum.roblox.com/t/${/^[\w%-]{1,300}$/.test(path) ? path : "topic"}/${id}` };
  });
}

// ── from this device ──
type PageDef = { id: string; title: string; href?: string; run?: Run; words: string; user?: boolean; creator?: boolean; sub?: string };
/** `user` pages need the viewer's id. */
export const PAGES: readonly PageDef[] = [
  { id: "home", title: "Home", href: "/home", words: "start friends" },
  { id: "charts", title: "Charts (Discover)", href: "/charts", words: "discover games experiences popular" },
  { id: "catalog", title: "Marketplace (Catalog)", href: "/catalog", words: "shop items avatar shop store" },
  { id: "avatar", title: "Avatar editor", href: "/my/avatar", words: "outfits wear customize character" },
  { id: "inventory", title: "My inventory", href: "/users/{id}/inventory", words: "items owned limiteds hats", user: true },
  { id: "favorites", title: "My favorites", href: "/users/{id}/favorites", words: "favorites favourites saved", user: true },
  { id: "profile", title: "My profile", href: "/users/{id}/profile", words: "me about", user: true },
  { id: "trades", title: "Trades", href: "/trades", words: "trading inbound outbound offers" },
  { id: "transactions", title: "Transactions (Spending)", href: "/transactions", words: "robux purchases sales history money" },
  { id: "friends", title: "Friends", href: "/users/friends", words: "requests following" },
  { id: "messages", title: "Messages", href: "/my/messages", words: "inbox chat mail" },
  { id: "communities", title: "My communities", href: "/my/communities", words: "groups" },
  { id: "account", title: "Account settings", href: "/my/account", words: "settings privacy security password parental billing notifications" },
  { id: "robux", title: "Get Robux", href: "/upgrades/robux", words: "buy currency topup purchase" },
  { id: "plus", title: "Roblox Plus", href: "/plus", words: "subscription premium membership" },
  { id: "create", title: "Create (Creator Hub)", href: "https://create.roblox.com/dashboard/creations", words: "develop studio my creations publish" },
  { id: "rx-options", title: "ROXTRA settings", run: "options", words: "extension options preferences power search shortcut", sub: "ROXTRA" },
  { id: "rx-playtime", title: "ROXTRA playtime", run: "playtime", words: "extension hours heatmap time played", sub: "ROXTRA" },
  { id: "rx-creator", title: "Creator dashboard", href: "/my/account?roxtra=creator", words: "developer my games experiences visits revenue community funds devex analytics", user: true, creator: true, sub: "ROXTRA" },
  { id: "rx-clear", title: "Clear recent searches", run: "clearHistory", words: "history forget delete remove", user: true, sub: "Command" },
];
/** `all`: every page, for ">" alone. `creator`: the Creator dashboard is on. */
export const matchPages = (q: string, me: number | null, all = false, creator = true): Result[] => PAGES.flatMap((p, i): Result[] => {
  if ((p.user && !me) || (p.creator && !creator)) return [];
  // a keyword counts for less than the title: "avatar" finds the Avatar editor before the Marketplace ("avatar shop")
  const score = all || !q.trim() ? 50 - i / 100 : Math.max(matchScore(q, p.title, true), Math.min(55, matchScore(q, p.words) * 0.8));
  const href = p.href?.replace("{id}", String(me));
  return score > 0 ? [{ key: `page:${p.id}`, kind: p.run === "clearHistory" ? "command" : "page", group: "pages", title: p.title, sub: p.sub ?? (href?.startsWith("http") ? "Opens create.roblox.com" : ""), score, href, run: p.run }] : [];
});
const local = (q: string, name: string, i: number) => (q.trim() ? matchScore(q, name, true) : 40 - i / 100);
export const matchViewed = (list: readonly { id: number; type: "Asset" | "Bundle"; name: string; price?: number | null }[], q: string): Result[] => list.flatMap((e, i): Result[] => {
  const score = local(q, e.name, i);
  return score > 0 ? [{ ...itemLink(e.type === "Bundle", e.id, e.name), group: "viewed", score, sub: e.price == null ? "Viewed" : `was ${e.price === 0 ? "free" : robux(e.price)}` }] : []; // the price of that day, as "Recently viewed" says it
});
export const matchBookmarks = (list: readonly { universeId: number; placeId: number; name: string }[], q: string): Result[] => list.flatMap((b, i): Result[] => {
  const title = b.name || `Game ${b.placeId}`, score = local(q, title, i);
  return score > 0 ? [{ key: `game:${b.placeId}`, kind: "bookmark", group: "bookmarks", id: b.placeId, title, sub: "Bookmarked", score: score + 1, href: `/games/${b.placeId}/${slug(title)}`, thumb: { type: "game", id: b.universeId } }] : [];
});
/** What a pasted number could be. Nothing is asked. */
export function idChoices({ id, kinds }: { id: number; kinds: readonly ("user" | "game" | "item" | "bundle" | "group")[] }): Result[] {
  const say = { user: ["user", "Profile page", `/users/${id}/profile`], game: ["game", "Place ID (the number in a /games/ link)", `/games/${id}/`], item: ["item", "Marketplace item (asset ID)", `/catalog/${id}/`],
    bundle: ["bundle", "Marketplace bundle", `/bundles/${id}/`], group: ["community", "Community page", `/communities/${id}/`] } as const;
  return kinds.map((k, i) => ({ key: `id:${k}:${id}`, kind: k, group: "id", id, title: `Open ${say[k][0]} ${id}`, sub: say[k][1], score: 2000 - i, href: say[k][2] }));
}
