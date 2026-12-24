// Every kind of answer, and what this device knows, as one form of row for Power Search. No page, no network, no storage, and it never throws:
// what can't be read is left out.
import { ago, players, robux, short } from "../../../core/format";
import { posInt, type IdKind } from "./query";
import { cleanSummary, cut, fold, matchScore, slug, tidy } from "./text";

export type GroupId = "id" | "users" | "games" | "items" | "groups" | "pages" | "bookmarks" | "viewed" | "history" | "mygames" | "docs" | "devforum";
export type Kind = "user" | "game" | "item" | "bundle" | "group" | "page" | "viewed" | "bookmark" | "history" | "command" | "doc" | "post";
/** `id` of a game: the universe, not the place. */
export type Thumb = { type: "headshot" | "game" | "asset" | "bundle" | "group"; id: number };
export type Run = "options" | "playtime" | "clearHistory";
/** `key`: unique in its group. `id`: what "Copy ID" copies. `href`: a path on www.roblox.com or a full address. `fill`: goes into the search box.
 *  `score`: 0 to 100 how well it fits, 1000 and more: certain. */
export type Result = {
  key: string; kind: Kind; group: GroupId; title: string; score: number;
  sub?: string | undefined; id?: number | undefined; href?: string | undefined; thumb?: Thumb | undefined; badge?: string | undefined;
  fill?: string | undefined; run?: Run | undefined; manage?: string | undefined;
};

type Obj = Readonly<Record<string, unknown>>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? v as Obj : {});
const rows = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
/** A number only: digits as text are no id of Roblox's. */
const id = posInt;
/** An amount. Below 0 is none. */
function num(v: unknown): number | null { const n = Number.isFinite(v) ? v as number : -1; return n < 0 ? null : n; }
const clip = (s: string, max: number) => (s.length > max ? `${cut(s, max - 1).trimEnd()}…` : s);
/** Half an emoji would make encodeURIComponent throw. */
const whole = (s: string) => s.replace(/\p{Cs}/gu, "");
/** 90: more than any name on Roblox, and about what one line of the window holds. */
const str = (v: unknown, most = 90): string => clip(tidy(whole(typeof v === "string" ? v : "")), most);
const line = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" · ") || undefined;
const tick = (o: Obj, field = "hasVerifiedBadge"): string | undefined => { if (o[field] === true) return "Verified"; };
const once = (list: Result[]): Result[] => { const seen = new Set<string>(); return list.filter((r) => !seen.has(r.key) && seen.add(r.key)); };
/** The same key twice: the first stays. */
const from = <T = Obj>(list: T[], make: (o: T) => Result | null): Result[] => once(list.flatMap((o) => make(o) ?? []));
const omni = (raw: unknown, type: string) => rows(obj(raw)["searchResults"]).flatMap((b) => rows(b["contents"])).filter((o) => (o["contentType"] ?? type) === type);

// ── people ──
const person = (o: Obj, uid: number, name: string, score: number, note?: string): Result =>
  ({ key: `user:${uid}`, kind: "user", group: "users", title: str(o["displayName"]) || name, sub: line(`@${name}`, note), id: uid, href: `/users/${uid}/profile`, thumb: { type: "headshot", id: uid }, badge: tick(o), score });

/** Roblox also finds an account by a name it had before: that is no exact match. */
export function normalizeExact(raw: unknown, username: string): Result[] {
  return from(rows(obj(raw)["data"]), (o) => {
    const uid = id(o["id"]), name = str(o["name"]), exact = fold(name) === fold(username);
    return uid && name ? person(o, uid, name, exact ? 1000 : 100, exact ? "Exact username" : `Used to be @${str(username)}`) : null;
  }).slice(0, 1);
}
export const normalizeUsers = (raw: unknown, q: string): Result[] => from(omni(raw, "User"), (o) => {
  const uid = id(o["contentId"]), name = str(o["username"]);
  return uid && name ? person(o, uid, name, Math.max(matchScore(q, name), matchScore(q, str(o["displayName"]))), o["isPreviousUsernameMatch"] === true ? "Found by a former name" : undefined) : null;
});

// ── games ──
export const normalizeGames = (raw: unknown, q: string): Result[] => from(omni(raw, "Game"), (o) => {
  const place = id(o["rootPlaceId"]), universe = id(o["universeId"]) ?? id(o["contentId"]), name = str(o["name"]), path = o["canonicalUrlPath"];
  if (!place || !name || o["isSponsored"] === true) return null;
  const on = num(o["playerCount"]), up = num(o["totalUpVotes"]), down = num(o["totalDownVotes"]), votes = up === null || down === null ? 0 : up + down;
  return {
    key: `game:${place}`, kind: "game", group: "games", title: name, id: place, score: matchScore(q, name),
    sub: line(on !== null && `${players(on)} playing`, votes > 0 && `${Math.round((up ?? 0) / votes * 100)}% liked`, str(o["creatorName"])),
    href: typeof path === "string" && /^\/games\/\d+\/[\w-]+$/.test(path) ? path : `/games/${place}/${slug(name)}`,
    thumb: universe ? { type: "game", id: universe } : undefined,
  };
});

// ── items ──
function price(o: Obj): string | null {
  const status = o["priceStatus"], kinds = o["itemRestrictions"];
  if (Array.isArray(kinds) && kinds.some((k) => k === "Limited" || k === "LimitedUnique" || k === "Collectible")) {
    const resale = status === "No Resellers" ? 0 : num(o["lowestResalePrice"]); // 0: nobody sells one
    return resale ? `Limited from ${robux(resale)}` : "Limited";
  }
  if (o["isOffSale"] === true || status === "Off Sale") return "Off sale";
  const now = num(o["lowestPrice"]) ?? num(o["price"]);
  return now === null ? (status === "Free" ? "Free" : null) : now === 0 ? "Free" : robux(now);
}
const itemLink = (bundle: boolean, item: number, name: string) => `/${bundle ? "bundles" : "catalog"}/${item}/${slug(name)}`;
export const normalizeItems = (raw: unknown, q: string): Result[] => from(rows(obj(raw)["data"]), (o) => {
  const item = id(o["id"]), name = str(o["name"]), bundle = o["itemType"] === "Bundle";
  if (!item || !name || !(bundle || o["itemType"] === "Asset")) return null;
  return { key: `${bundle ? "bundle" : "item"}:${item}`, kind: bundle ? "bundle" : "item", group: "items", title: name, sub: line(str(o["creatorName"]), price(o)), id: item, href: itemLink(bundle, item, name), thumb: { type: bundle ? "bundle" : "asset", id: item }, badge: tick(o, "creatorHasVerifiedBadge"), score: matchScore(q, name) };
});

// ── communities ──
export const normalizeGroups = (raw: unknown, q: string): Result[] => from(rows(obj(raw)["data"]), (o) => {
  const gid = id(o["id"]), name = str(o["name"]), members = num(o["memberCount"]);
  return gid && name ? { key: `group:${gid}`, kind: "group", group: "groups", title: name, sub: line(members !== null && `${short(members)} ${members === 1 ? "member" : "members"}`), id: gid, href: `/communities/${gid}/${slug(name)}`, thumb: { type: "group", id: gid }, badge: tick(o), score: matchScore(q, name) } : null;
});

// ── the user's own games ──
export const myGamesUrl = (creator: { type: "User" | "Group"; id: number }, text: string): string =>
  `https://apis.roblox.com/universes/v1/search?CreatorType=${creator.type}&CreatorTargetId=${creator.id}&PageSize=25&Search=${encodeURIComponent(whole(text))}&SortParam=GameCreated&SortOrder=Desc&IsArchived=false`;
export const ownedGroups = (raw: unknown, max = 3): { id: number; name: string }[] => rows(obj(raw)["data"]).flatMap((o) => {
  const g = obj(o["group"]), gid = id(g["id"]), name = str(g["name"]);
  return gid && name && obj(o["role"])["rank"] === 255 ? [{ id: gid, name }] : [];
}).slice(0, max);
export function normalizeMyGames(lists: unknown, q: string, now = Date.now()): Result[] {
  const games: { o: Obj; at: number }[] = [], archived = new Set<string>();
  for (const { data } of rows(lists)) for (const o of rows(data)) games.push({ o, at: Date.parse(str(o["updated"])) || 0 }); // 0: unknown, so last
  games.sort((a, b) => b.at - a.at);
  return from(games, ({ o, at }) => {
    const place = id(o["rootPlaceId"]), universe = id(o["id"]), name = str(o["name"]), key = `mygame:${place}`;
    if (!place || !universe || !name || archived.has(key)) return null;
    if (o["isArchived"] === true) { archived.add(key); return null; } // its older copies don't know that yet
    const privacy = str(o["privacyType"]);
    return { key, kind: "game", group: "mygames", title: name, sub: line(o["creatorType"] === "Group" && str(o["creatorName"]), privacy !== "Public" && privacy, at > 0 && ago(at, now)), id: place, href: `/games/${place}/${slug(name)}`, thumb: { type: "game", id: universe }, manage: `https://create.roblox.com/dashboard/creations/experiences/${universe}/overview`, score: matchScore(q, name) };
  });
}

// ── Creator Docs and DevForum ──
export const docsBody = (text: string) => ({ keyword: whole(text.slice(0, 100)), isFuzzyMatch: false, documentationContentType: "", documentationSubType: "", documentationThirdType: "", tag: "", locale: "en-US", pageSize: 20 });
export const normalizeDocs = (raw: unknown, q: string): Result[] => from(rows(obj(raw)["results"]), (o) => {
  const title = str(o["title"]), path = o["resultTargetReference"], tags = Array.isArray(o["tags"]) ? o["tags"] : [], labels = Array.isArray(o["labels"]) ? o["labels"] : [];
  if (!title || typeof path !== "string" || !/^\/(?!\/)[\w\-./#%]+$/.test(path) || tags.includes("Hidden")) return null;
  const engine = o["documentationContentType"] === "LuaApi";
  return { key: `doc:${path}`, kind: "doc", group: "docs", title, href: `https://create.roblox.com/docs${path}`, score: matchScore(q, title),
    sub: line(str(labels[0]) || (engine ? "Engine API" : "Guide"), engine && [str(o["documentationSubType"]), str(o["documentationThirdType"])].filter(Boolean).join(" "), tags.includes("Deprecated") && "Deprecated", cleanSummary(str(o["displayedSummary"], 600), 140)) };
});

/** The text without the title it starts with. "Dev" is not the start of "Developers". */
function snippet(blurb: unknown, title: string): string {
  const text = cleanSummary(str(blurb, 600), 400), head = text.slice(0, title.length), rest = text.slice(title.length);
  const again = fold(head) === fold(title) && !/^[\p{L}\p{N}]/u.test(rest);
  return clip(again ? rest.replace(/^[\s:.,;|–—-]+/, "") : text, 140);
}
export function normalizeDevforum(raw: unknown, q: string, now = Date.now()): Result[] {
  const { topics, posts, categories } = obj(raw), said = new Map<unknown, unknown>(), names = new Map(rows(categories).map((c) => [c["id"], str(c["name"])]));
  for (const p of rows(posts)) if (!said.has(p["topic_id"])) said.set(p["topic_id"], p["blurb"]);
  return from(rows(topics), (o) => {
    const topic = id(o["id"]), title = str(o["title"], 200), replies = num(o["reply_count"]), path = o["slug"];
    if (!topic || !title) return null;
    return { key: `post:${topic}`, kind: "post", group: "devforum", title, href: `https://devforum.roblox.com/t/${typeof path === "string" && /^[\w%-]+$/.test(path) ? path : "topic"}/${topic}`, score: matchScore(q, title),
      sub: line(names.get(o["category_id"]), o["has_accepted_answer"] === true && "Solved", !!replies && `${short(replies)} ${replies === 1 ? "reply" : "replies"}`, ago(str(o["last_posted_at"]), now), snippet(said.get(topic), title)) };
  });
}

// ── pages ──
type Page = { id: string; title: string; /** Also found by these, and by these together with the title: "avatar editor". */ words: string; href?: string; run?: Run; /** Needs a signed-in user. */ user?: true };
export const PAGES: readonly Page[] = [
  { id: "home", title: "Home", words: "start front page continue playing recommended", href: "/home" },
  { id: "charts", title: "Charts", words: "games discover popular top trending experiences", href: "/charts" },
  { id: "catalog", title: "Marketplace", words: "catalog avatar shop store items clothes hats hair limiteds bundles", href: "/catalog" },
  { id: "avatar", title: "Avatar", words: "my character editor customize customise outfits wardrobe wear body skin", href: "/my/avatar" },
  { id: "inventory", title: "Inventory", words: "my items owned things bought collection", href: "/users/{id}/inventory", user: true },
  { id: "favorites", title: "Favorites", words: "my favourites starred liked saved", href: "/users/{id}/favorites", user: true },
  { id: "profile", title: "My profile", words: "about me bio description account page", href: "/users/{id}/profile", user: true },
  { id: "trades", title: "Trades", words: "my trading offers limiteds inbound outbound", href: "/trades" },
  { id: "transactions", title: "Transactions", words: "my robux history purchases sales pending spent spending earned money balance", href: "/transactions" },
  { id: "friends", title: "Friends", words: "my connections requests followers following people", href: "/users/friends" },
  { id: "messages", title: "Messages", words: "my inbox mail notifications", href: "/my/messages" },
  { id: "communities", title: "Communities", words: "my community groups clans", href: "/my/communities" },
  { id: "account", title: "Account settings", words: "my password email security privacy parental controls two step billing language", href: "/my/account" },
  { id: "robux", title: "Get Robux", words: "buy purchase money currency top up", href: "/upgrades/robux" },
  { id: "plus", title: "Roblox Plus", words: "premium membership subscription", href: "/plus" },
  { id: "create", title: "Creator Hub", words: "create my creations studio developer make games experiences dashboard", href: "https://create.roblox.com/dashboard/creations" },
  { id: "rx-options", title: "ROXTRA settings", words: "options extension features switches preferences keyboard shortcuts", run: "options" },
  { id: "rx-playtime", title: "Playtime", words: "roxtra my time played hours statistics stats", run: "playtime" },
  { id: "rx-creator", title: "Creator dashboard", words: "sales revenue earnings my games statistics stats", href: "/my/account?roxtra=creator", user: true }, // not found by "roxtra": those rows all run something
  { id: "rx-clear", title: "Clear recent searches", words: "roxtra delete erase forget search history", run: "clearHistory", user: true },
];
/** 0 to 1. Only where a word starts: "me" is not in "games". */
const byWords = (q: string, words: string) => { const s = matchScore(q, words); return s > 50 ? s / 100 : 0; };
/** `all`: every page the user may see, whatever the text. `creator`: the Creator dashboard is switched on. */
export function matchPages(q: string, me: number | null, all = false, creator = true): Result[] {
  const list = PAGES.filter((p) => (me || !p.user) && (creator || p.id !== "rx-creator"));
  const every = all || !q.trim(), titles = list.map((p) => matchScore(q, p.title, true)), low = Math.min(40, ...titles.filter((s) => s > 0));
  return list.map((p, i): Result => ({
    key: `page:${p.id}`, kind: p.id === "rx-clear" ? "command" : "page", group: "pages", title: p.title, href: p.href?.replace("{id}", String(me)), run: p.run,
    sub: p.id === "rx-clear" ? "ROXTRA command" : p.id.startsWith("rx-") ? "ROXTRA" : p.id === "create" ? "Opens create.roblox.com" : undefined,
    score: every ? 60 - i : titles[i] || byWords(q, `${p.words} ${p.title}`) * low * 0.9, // below every match in a title
  })).filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
}

// ── this device: newest first. In an empty box bookmarks, then viewed items, stand above the recent searches (below 50) ──
export const matchViewed = (list: readonly { id: number; type: "Asset" | "Bundle"; name: string; price?: number | null | undefined }[], q: string): Result[] => from(rows(list), (o) => {
  const item = id(o["id"]), name = str(o["name"]), bundle = o["type"] === "Bundle", was = num(o["price"]);
  if (!item || !name || !(bundle || o["type"] === "Asset")) return null;
  return { key: `${bundle ? "bundle" : "item"}:${item}`, kind: "viewed", group: "viewed", title: name, sub: line("Viewed", was === null ? "" : was ? `was ${robux(was)}` : "was free"), id: item, href: itemLink(bundle, item, name), thumb: { type: bundle ? "bundle" : "asset", id: item }, score: matchScore(q, name, true) };
}).map((r, i) => (q.trim() ? r : { ...r, score: 50 + 4 / (i + 1) })).filter((r) => r.score > 0);
export const matchBookmarks = (list: readonly { universeId: number; placeId: number; name: string }[], q: string): Result[] => from(rows(list), (o) => {
  const place = id(o["placeId"]), universe = id(o["universeId"]), name = str(o["name"]), title = name || `Game ${place}`, fits = matchScore(q, title, true);
  if (!place) return null;
  return { key: `game:${place}`, kind: "bookmark", group: "bookmarks", title, sub: "Bookmarked", id: place, href: `/games/${place}/${slug(name)}`, thumb: universe ? { type: "game", id: universe } : undefined, score: fits && fits + 1 }; // + 1: before a game of Roblox's list that fits as well
}).map((r, i) => (q.trim() ? r : { ...r, score: 55 + 5 / (i + 1) })).filter((r) => r.score > 0);

// ── a pasted number or link: nobody has asked yet whether it exists, so no picture ──
const CHOICE: Record<IdKind, [word: string, hint: string, href: (n: number) => string]> = {
  user: ["user", "The number in a profile's address", (n) => `/users/${n}/profile`],
  game: ["game", "The place ID, the number in a game's address", (n) => `/games/${n}/`],
  item: ["item", "The number in a Marketplace item's address", (n) => `/catalog/${n}/`],
  bundle: ["bundle", "The number in a bundle's address", (n) => `/bundles/${n}/`],
  group: ["community", "The number in a community's address", (n) => `/communities/${n}/`],
};
export const idChoices = (o: { id: number; kinds: readonly IdKind[] }): Result[] => o.kinds.map((kind, i) => {
  const [word, hint, href] = CHOICE[kind];
  return { key: `id:${kind}:${o.id}`, kind, group: "id", title: `Open ${word} ${o.id}`, sub: hint, id: o.id, href: href(o.id), score: 1100 - i };
});
