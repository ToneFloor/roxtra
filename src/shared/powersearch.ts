// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. rogold-deob/src/main-1.js (My Games ~212416, Docs ~218311-218521, DevForum ~217631)
// Pure logic for Power Search (src/content/powersearch.ts): query parsing, prefix routing, normalising the Roblox
// responses, ranking, grouping, keyboard intents, history, cache and rate-limit bookkeeping. No DOM, no network.
// Verified by test/unit/powersearch.test.mjs. Endpoints (checked live logged-out 2026-12-15) and their limits:
//   users (name match)   GET apis.roblox.com/search-api/omni-search?verticalType=user   4/s   (users.roblox.com/v1/users/search is 1 per 60 s: unusable)
//   exact username       POST users.roblox.com/v1/usernames/users                         500/min
//   experiences          GET apis.roblox.com/search-api/omni-search?verticalType=game  4/s
//   items and bundles    GET catalog.roblox.com/v1/search/items/details?Keyword=       12/min, returns names and prices in one call
//   communities          GET groups.roblox.com/v1/groups/search?keyword=               300/min
//   my experiences (~)   GET apis.roblox.com/universes/v1/search?CreatorType=User|Group&CreatorTargetId=&Search=   logged in only (401 logged out)
//   Creator Docs (/)     POST apis.roblox.com/creator-resources-search-api/v1/search/docsite   public, CORS for www.roblox.com (checked 2026-12-15)
//   DevForum (?)         GET devforum.roblox.com/search.json?q=   public; read through the background worker (shared/devforum.ts)
import { BOOKMARKS_KEY } from "./gameextras";
import { PLAYLISTS_KEY, bookmarkItems } from "./discover";
import { sanitizeRecent, type Recent } from "./itemextras";

export { BOOKMARKS_KEY, PLAYLISTS_KEY };
/** Where "Recently viewed items" are kept (written by src/content/itemextras.ts; the unit test checks both stay equal). Read-only here. */
export const RECENT_ITEMS_KEY = "roxtra.recentItems";
export const HISTORY_KEY = "roxtra.searchHistory";
export const HISTORY_MAX = 50;

// ── Types ─────────────────────────────────────────────────────────────────────
export type Source = "exact" | "users" | "games" | "items" | "groups" | "mygames" | "docs" | "devforum";
/** `~` my experiences, `/` Creator Docs, `?` DevForum: each searches ONE extra source and only when typed. */
export type Prefix = "@" | "#" | "$" | ">" | "&" | "~" | "/" | "?";
export type GroupId = "id" | "users" | "games" | "items" | "groups" | "pages" | "bookmarks" | "viewed" | "history" | "mygames" | "docs" | "devforum";
export type Kind = "user" | "game" | "item" | "bundle" | "group" | "page" | "viewed" | "bookmark" | "history" | "command" | "doc" | "post";
export type ActionId = "open" | "newtab" | "copyId" | "copyLink" | "inventory" | "trade" | "manage";
export type Thumb = { type: "headshot" | "game" | "asset" | "bundle" | "group"; id: number };
/** `run` = something the content script does instead of navigating (open Roxtra settings, clear history...). */
export type Run = "options" | "playtime" | "clearHistory";

export type Result = {
  key: string; kind: Kind; group: GroupId; title: string; sub?: string; score: number;
  id?: number; href?: string; thumb?: Thumb; badge?: string; fill?: string; run?: Run; exact?: boolean;
  /** A second page worth opening (the Creator Hub page of one of your experiences). */
  manage?: string;
};
export type Group = { id: GroupId; label: string; items: Result[] };

export const GROUP_LABEL: Record<GroupId, string> = {
  id: "Open by ID", users: "Users", games: "Experiences", items: "Marketplace", groups: "Communities",
  pages: "Pages", bookmarks: "Bookmarked experiences", viewed: "Recently viewed", history: "Recent searches",
  mygames: "My experiences", docs: "Creator Docs", devforum: "DevForum",
};
/** Tie-break order between groups with the same best score, and the order used for an empty query. */
const GROUP_BASE: GroupId[] = ["id", "users", "games", "items", "groups", "pages", "bookmarks", "viewed", "history", "mygames", "docs", "devforum"];
const GROUP_CAP: Record<GroupId, number> = { id: 5, users: 6, games: 6, items: 6, groups: 4, pages: 5, bookmarks: 3, viewed: 3, history: 8, mygames: 6, docs: 6, devforum: 6 };

// ── Text helpers ──────────────────────────────────────────────────────────────
/** Lower-case, accents removed ("Café" -> "cafe"), so matching ignores case and diacritics. */
export const fold = (s: string): string => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = (s: string) => s.split(/[^a-z0-9]+/).filter(Boolean);

/** How well `candidate` matches `query` (0 = not at all). Exact 100, prefix 85, word-prefix 65/60, substring 40/30, fuzzy 15. */
export function matchScore(query: string, candidate: string, fuzzy = false): number {
  const q = fold(query).trim().replace(/\s+/g, " ");
  const c = fold(candidate).replace(/\s+/g, " ").trim();
  if (!q || !c) return 0;
  if (c === q) return 100;
  if (c.startsWith(q)) return 85;
  const cw = words(c), qt = q.split(" ").filter(Boolean);
  if (qt.length === 1 && cw.some((w) => w.startsWith(q))) return 65;
  if (qt.length > 1 && qt.every((t) => cw.some((w) => w.startsWith(t)))) return 60;
  if (c.includes(q)) return 40;
  if (qt.length > 1 && qt.every((t) => c.includes(t))) return 30;
  if (fuzzy && q.length >= 3 && !q.includes(" ") && c.length <= 40) {
    let i = 0;
    for (const ch of c) if (ch === q[i] && ++i === q.length) return 15;
  }
  return 0;
}
const bestScore = (query: string, ...cands: (string | undefined)[]): number =>
  Math.max(0, ...cands.map((c) => (c ? matchScore(query, c) : 0)));

export function fmtCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0";
  if (n >= 1e9) return `${+(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K`;
  return String(Math.floor(n));
}
const R = (n: number) => `R$ ${Math.round(n).toLocaleString("en-US")}`;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const posInt = (v: unknown): number | null => (num(v) && Number.isSafeInteger(v) && v > 0 ? v : null);
const str = (v: unknown, max = 120): string => (typeof v === "string" ? v.slice(0, max) : "");
const slug = (s: string) => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "item";

// ── Query parsing ─────────────────────────────────────────────────────────────
export type IdKind = "user" | "game" | "item" | "bundle" | "group";
export type Parsed = {
  raw: string;
  /** Query text with the prefix removed. */
  text: string;
  prefix: Prefix | null;
  /** The whole query is one number (a pasted id), or a pasted roblox.com link. */
  id: { id: number; kinds: IdKind[] } | null;
  /** Valid username to look up exactly, or null. */
  username: string | null;
  /** Roblox sources to ask for this query (before the user's per-source settings). */
  network: Source[];
  /** Search pages, bookmarks and recently viewed items. */
  local: { pages: boolean; bookmarks: boolean; viewed: boolean; history: boolean };
};

const PREFIX_KIND: Record<Prefix, IdKind[]> = { "@": ["user"], "#": ["game"], "$": ["item", "bundle"], "&": ["group"], ">": [], "~": [], "/": [], "?": [] };
export const NETWORK_MIN_LEN = 2;
/** Pasted ids this long are never usernames or names worth searching: skip the network and just offer to open them. */
const ID_ONLY_LEN = 7;

const USERNAME_RE = /^(?!_)(?!.*_.*_)[A-Za-z0-9_]{3,20}(?<!_)$/;
export const isValidUsername = (s: string): boolean => USERNAME_RE.test(s);

/** A roblox.com link, as pasted: /users/ID, /games/ID, /catalog/ID, /bundles/ID, /communities/ID (or /groups/ID). */
export function parseRobloxLink(text: string): { id: number; kind: IdKind } | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!/^(www\.)?roblox\.com$/i.test(u.hostname) || /\s/.test(text)) return null;
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(users|games|catalog|bundles|communities|groups)\/(\d{1,16})(?:\/|$)/i.exec(u.pathname);
  const id = m ? posInt(Number(m[2])) : null;
  if (!m || !id) return null;
  const kind: IdKind = ({ users: "user", games: "game", catalog: "item", bundles: "bundle", communities: "group", groups: "group" } as const)[m[1].toLowerCase() as "users"];
  return { id, kind };
}

export function parseQuery(rawInput: string): Parsed {
  const raw = rawInput.normalize("NFC").replace(/\s+/g, " ").trim();
  const first = raw[0];
  const prefix = first && first in PREFIX_KIND ? (first as Prefix) : null;
  const text = (prefix ? raw.slice(1) : raw).trim();
  const out: Parsed = {
    raw, text, prefix, id: null, username: null, network: [],
    local: { pages: false, bookmarks: false, viewed: false, history: false },
  };
  if (!text) { // empty (or only a prefix): suggestions
    if (!prefix) out.local = { pages: false, bookmarks: true, viewed: true, history: true };
    if (prefix === ">") out.local.pages = true;
    return out;
  }

  const plain = prefix === "~" || prefix === "/" || prefix === "?"; // pure text searches: a number or a link is just words here
  const link = plain ? null : parseRobloxLink(text);
  const digits = !plain && /^\d{1,16}$/.test(text) ? posInt(Number(text)) : null;
  if (link) out.id = { id: link.id, kinds: [link.kind] };
  else if (digits) out.id = { id: digits, kinds: prefix ? PREFIX_KIND[prefix] : ["user", "game", "item", "bundle", "group"] };
  if (out.id && !prefix && text.length >= ID_ONLY_LEN) return out; // an id: no searching, only the chooser
  if (link) return out;

  const nameOk = text.length >= NETWORK_MIN_LEN;
  const bare = text.replace(/^@/, "");
  if (isValidUsername(bare) && (prefix === "@" || prefix === null)) out.username = bare;
  switch (prefix) {
    case "@": if (nameOk) out.network = ["exact", "users"]; break;
    case "#": if (nameOk) out.network = ["games"]; out.local.bookmarks = true; break;
    case "$": if (nameOk) out.network = ["items"]; out.local.viewed = true; break;
    case "&": if (nameOk) out.network = ["groups"]; break;
    case ">": out.local.pages = true; break;
    case "~": if (nameOk) out.network = ["mygames"]; break;
    case "/": if (nameOk) out.network = ["docs"]; break;
    case "?": if (nameOk) out.network = ["devforum"]; break;
    default:
      if (nameOk) out.network = ["exact", "users", "games", "items", "groups"];
      out.local = { pages: true, bookmarks: true, viewed: true, history: true };
  }
  if (!out.username) out.network = out.network.filter((s) => s !== "exact");
  return out;
}

/** Network sources minus the ones the user switched off. */
export function enabledSources(p: Parsed, on: Partial<Record<"users" | "games" | "items" | "groups" | "mygames" | "docs" | "devforum", boolean>>): Source[] {
  return p.network.filter((s) => (s === "exact" ? on.users : on[s]) !== false);
}

// ── Roblox responses -> results ───────────────────────────────────────────────
type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);

const userResult = (id: number, name: string, display: string, verified: boolean, score: number, exact: boolean): Result => ({
  key: `user:${id}`, kind: "user", group: "users", id, title: display || name, score, exact,
  sub: `@${name}${exact ? " · exact match" : ""}`, href: `/users/${id}/profile`,
  thumb: { type: "headshot", id }, badge: verified ? "Verified" : undefined,
});

/** `POST users.roblox.com/v1/usernames/users` -> the exact user, scored above everything else. */
export function normalizeExact(raw: unknown, username: string): Result[] {
  const r = rows((raw as Row | null)?.data)[0];
  const id = posInt(r?.id), name = str(r?.name, 40);
  if (!r || !id || !name) return [];
  return [userResult(id, name, str(r.displayName, 40), r.hasVerifiedBadge === true, fold(name) === fold(username) ? 1000 : 100, true)];
}

/** `GET apis.roblox.com/search-api/omni-search?verticalType=user` */
export function normalizeUsers(raw: unknown, query: string): Result[] {
  const out: Result[] = [];
  for (const g of rows((raw as Row | null)?.searchResults)) {
    for (const c of rows(g.contents)) {
      const id = posInt(c.contentId), name = str(c.username, 40);
      if (!id || !name || (c.contentType && c.contentType !== "User")) continue;
      const display = str(c.displayName, 40);
      const r = userResult(id, name, display, c.hasVerifiedBadge === true, bestScore(query, name, display), false);
      if (display && display !== name) r.sub = `@${name}`;
      if (c.isPreviousUsernameMatch === true) r.sub = `${r.sub} · previously known as this`;
      out.push(r);
    }
  }
  return dedupe(out);
}

/** `GET apis.roblox.com/search-api/omni-search?verticalType=game`: ads (isSponsored) are dropped. */
export function normalizeGames(raw: unknown, query: string): Result[] {
  const out: Result[] = [];
  for (const g of rows((raw as Row | null)?.searchResults)) {
    for (const c of rows(g.contents)) {
      if (c.isSponsored === true || (c.contentType && c.contentType !== "Game")) continue;
      const place = posInt(c.rootPlaceId), uni = posInt(c.universeId ?? c.contentId), name = str(c.name);
      if (!place || !name) continue;
      const up = num(c.totalUpVotes) ? c.totalUpVotes : 0, down = num(c.totalDownVotes) ? c.totalDownVotes : 0;
      const bits = [num(c.playerCount) ? `${fmtCount(c.playerCount)} playing` : "", up + down > 0 ? `${Math.round((up / (up + down)) * 100)}% liked` : "", str(c.creatorName, 40)].filter(Boolean);
      const path = str(c.canonicalUrlPath, 200);
      out.push({
        key: `game:${place}`, kind: "game", group: "games", id: place, title: name, sub: bits.join(" · "), score: bestScore(query, name),
        href: /^\/games\/\d+(\/[\w-]*)?$/.test(path) ? path : `/games/${place}/${slug(name)}`,
        thumb: uni ? { type: "game", id: uni } : undefined,
      });
    }
  }
  return dedupe(out);
}

/** Price line for an item row of `catalog.roblox.com/v1/search/items/details`. */
export function itemPriceText(d: Row): string {
  const limited = Array.isArray(d.itemRestrictions) && d.itemRestrictions.some((x) => x === "Limited" || x === "LimitedUnique" || x === "Collectible");
  const resale = num(d.lowestResalePrice) ? d.lowestResalePrice : null;
  if (limited && resale !== null) return `Limited · from ${R(resale)}`;
  if (limited) return "Limited";
  if (d.isOffSale === true || d.priceStatus === "Off Sale") return "Off sale";
  const p = num(d.lowestPrice) ? d.lowestPrice : num(d.price) ? d.price : null;
  if (p === null) return d.priceStatus === "Free" ? "Free" : "";
  return p === 0 ? "Free" : R(p);
}

/** `GET catalog.roblox.com/v1/search/items/details`: one request returns names, creators and prices. */
export function normalizeItems(raw: unknown, query: string): Result[] {
  const out: Result[] = [];
  for (const d of rows((raw as Row | null)?.data)) {
    const id = posInt(d.id), name = str(d.name);
    const bundle = d.itemType === "Bundle";
    if (!id || !name || (d.itemType !== "Asset" && !bundle)) continue;
    out.push({
      key: `${bundle ? "bundle" : "item"}:${id}`, kind: bundle ? "bundle" : "item", group: "items", id, title: name,
      sub: [str(d.creatorName, 40), itemPriceText(d)].filter(Boolean).join(" · "), score: bestScore(query, name),
      href: `/${bundle ? "bundles" : "catalog"}/${id}/${slug(name)}`, thumb: { type: bundle ? "bundle" : "asset", id },
      badge: d.creatorHasVerifiedBadge === true ? "Verified" : undefined,
    });
  }
  return dedupe(out);
}

/** `GET groups.roblox.com/v1/groups/search` */
export function normalizeGroups(raw: unknown, query: string): Result[] {
  const out: Result[] = [];
  for (const g of rows((raw as Row | null)?.data)) {
    const id = posInt(g.id), name = str(g.name);
    if (!id || !name) continue;
    out.push({
      key: `group:${id}`, kind: "group", group: "groups", id, title: name, score: bestScore(query, name),
      sub: num(g.memberCount) ? `${fmtCount(g.memberCount)} members` : "", href: `/communities/${id}/${slug(name)}`,
      thumb: { type: "group", id }, badge: g.hasVerifiedBadge === true ? "Verified" : undefined,
    });
  }
  return dedupe(out);
}

/** "3 d ago" for an ISO date (empty when it cannot be read). `now` is injectable for tests. */
export function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, now - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} d ago`;
  if (s < 365 * 86400) return `${Math.floor(s / (30 * 86400))} mo ago`;
  return `${Math.floor(s / (365 * 86400))} y ago`;
}

/** The universe-search request for one creator (the user, or a community they own). Page size 20, newest first, archived hidden. */
export function myGamesUrl(creator: { type: "User" | "Group"; id: number }, text: string): string {
  return `https://apis.roblox.com/universes/v1/search?CreatorType=${creator.type}&CreatorTargetId=${creator.id}&PageSize=20&Search=${encodeURIComponent(text.slice(0, 60))}&SortParam=GameCreated&SortOrder=Desc&IsArchived=false`;
}
/** Communities the viewer owns (rank 255) from `groups.roblox.com/v2/users/{id}/groups/roles`, at most `max`: their experiences are "mine" too. */
export function ownedGroups(raw: unknown, max = 3): { id: number; name: string }[] {
  return rows((raw as Row | null)?.data).flatMap((e) => {
    const g = (e.group ?? {}) as Row, role = (e.role ?? {}) as Row;
    const id = posInt(g.id);
    return id && role.rank === 255 ? [{ id, name: str(g.name, 60) }] : [];
  }).slice(0, max);
}

/**
 * `apis.roblox.com/universes/v1/search` answers (one per creator: the viewer, then communities they own), merged newest first.
 * Archived ones and rows without a start place are dropped. Roblox filters by name itself, so the score only lifts exact titles.
 */
export function normalizeMyGames(lists: unknown, query: string, now = Date.now()): Result[] {
  const found: { r: Result; t: number }[] = [];
  for (const l of Array.isArray(lists) ? lists : []) {
    for (const g of rows((l as Row | null)?.data)) {
      const uni = posInt(g.id), place = posInt(g.rootPlaceId), name = str(g.name);
      if (!uni || !place || !name || g.isArchived === true) continue;
      const t = Date.parse(str(g.updated, 40));
      const bits = [g.creatorType === "Group" ? str(g.creatorName, 40) : "", g.privacyType && g.privacyType !== "Public" ? str(g.privacyType, 20) : "", Number.isFinite(t) ? `updated ${ago(str(g.updated, 40), now)}` : ""].filter(Boolean);
      found.push({
        t: Number.isFinite(t) ? t : 0,
        r: { key: `mygame:${place}`, kind: "game", group: "mygames", id: place, title: name, sub: bits.join(" · "), score: bestScore(query, name),
          href: `/games/${place}/${slug(name)}`, thumb: { type: "game", id: uni }, manage: `https://create.roblox.com/dashboard/creations/experiences/${uni}/overview` },
      });
    }
  }
  return dedupe(found.sort((a, b) => b.t - a.t).map((x) => x.r));
}

/** Docs summaries are markdown with `Class.Name` cross-references: show them as plain words, one line. */
export function cleanSummary(s: string, max = 140): string {
  const t = s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`?\b(?:Class|Enum|Datatype|Library|Global|Function|Property|Method|Event|Callback)\.([A-Za-z_][\w.]*)`?/g, "$1")
    .replace(/[`*_]{1,2}/g, "")
    .replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export const DOCS_BASE = "https://create.roblox.com/docs";
/** Body of `POST apis.roblox.com/creator-resources-search-api/v1/search/docsite` (no filters: the Engine and Cloud labels are in each row). */
export const docsBody = (text: string) => ({
  keyword: text.slice(0, 100), isFuzzyMatch: false, documentationContentType: "", documentationSubType: "", documentationThirdType: "", tag: "", locale: "en-US", pageSize: 10,
});

/** `POST .../docsite`: hidden pages and rows without a site path are dropped (as RoGold does); deprecated ones are marked, not hidden. */
export function normalizeDocs(raw: unknown, query: string): Result[] {
  const out: Result[] = [];
  for (const d of rows((raw as Row | null)?.results)) {
    const title = str(d.title, 120), ref = str(d.resultTargetReference, 300);
    const tags = Array.isArray(d.tags) ? d.tags.filter((x): x is string => typeof x === "string") : [];
    if (!title || !/^\/(?!\/)[\w\-./#%]*$/.test(ref) || tags.includes("Hidden")) continue;
    const labels = Array.isArray(d.labels) ? d.labels.filter((x): x is string => typeof x === "string") : [];
    const api = str(d.documentationContentType, 20).toLowerCase() === "luaapi";
    const where = [labels[0] ?? (api ? "Engine API" : "Guide"), api ? [str(d.documentationSubType, 30), str(d.documentationThirdType, 30)].filter(Boolean).join(" ") : ""].filter(Boolean).join(" · ");
    const sum = cleanSummary(str(d.displayedSummary, 400));
    out.push({
      key: `doc:${ref}`, kind: "doc", group: "docs", title, score: bestScore(query, title),
      sub: [where, tags.includes("Deprecated") ? "Deprecated" : "", sum].filter(Boolean).join(" · "), href: `${DOCS_BASE}${ref}`,
    });
  }
  return dedupe(out);
}

/** `shared/devforum.ts` reply (or the raw Discourse `search.json`): topics in relevance order with category, solved mark, age and a text snippet. */
export function normalizeDevforum(raw: unknown, query: string, now = Date.now()): Result[] {
  const r = (raw ?? {}) as Row;
  const cat = new Map(rows(r.categories).map((c) => [posInt(c.id), str(c.name, 60)] as const));
  const blurb = new Map<number, string>();
  for (const p of rows(r.posts)) { const id = posInt(p.topic_id); if (id && !blurb.has(id)) blurb.set(id, str(p.blurb, 240)); }
  const out: Result[] = [];
  for (const t of rows(r.topics)) {
    const id = posInt(t.id), title = str(t.title, 200), sl = str(t.slug, 300);
    if (!id || !title) continue;
    const replies = num(t.reply_count) ? t.reply_count : 0;
    const bits = [cat.get(posInt(t.category_id)) ?? "", t.has_accepted_answer === true ? "Solved" : "", replies > 0 ? `${fmtCount(replies)} ${replies === 1 ? "reply" : "replies"}` : "", ago(str(t.last_posted_at, 40), now)].filter(Boolean);
    let snip = cleanSummary(blurb.get(id) ?? "", 400);
    if (snip.toLowerCase().startsWith(title.toLowerCase())) snip = snip.slice(title.length).trim(); // the first post often starts with the title again
    snip = snip.length > 110 ? `${snip.slice(0, 109).trimEnd()}…` : snip;
    out.push({
      key: `post:${id}`, kind: "post", group: "devforum", title, score: bestScore(query, title),
      sub: [bits.join(" · "), snip].filter(Boolean).join(" — "),
      href: `https://devforum.roblox.com/t/${/^[\w%-]{1,300}$/.test(sl) ? sl : "topic"}/${id}`,
    });
  }
  return dedupe(out);
}

function dedupe(list: Result[]): Result[] {
  const seen = new Set<string>();
  return list.filter((r) => (seen.has(r.key) ? false : (seen.add(r.key), true)));
}

// ── Local sources ─────────────────────────────────────────────────────────────
export type PageDef = { id: string; title: string; href?: string; run?: Run; keywords: string[]; user?: boolean; creator?: boolean; sub?: string };
/** Pages worth jumping to. `user` pages need the viewer's id (inventory and favorites live under /users/{id}). */
export const PAGES: PageDef[] = [
  { id: "home", title: "Home", href: "/home", keywords: ["start", "friends"] },
  { id: "charts", title: "Charts (Discover)", href: "/charts", keywords: ["discover", "games", "experiences", "popular"] },
  { id: "catalog", title: "Marketplace (Catalog)", href: "/catalog", keywords: ["shop", "items", "avatar shop", "store"] },
  { id: "avatar", title: "Avatar editor", href: "/my/avatar", keywords: ["outfits", "wear", "customize", "character"] },
  { id: "inventory", title: "My inventory", href: "/users/{id}/inventory", keywords: ["items", "owned", "limiteds", "hats"], user: true },
  { id: "favorites", title: "My favorites", href: "/users/{id}/favorites", keywords: ["favourites", "saved"], user: true },
  { id: "profile", title: "My profile", href: "/users/{id}/profile", keywords: ["me", "about"], user: true },
  { id: "trades", title: "Trades", href: "/trades", keywords: ["trading", "inbound", "outbound", "offers"] },
  { id: "transactions", title: "Transactions (Spending)", href: "/transactions", keywords: ["robux", "purchases", "sales", "history", "money"] },
  { id: "friends", title: "Friends", href: "/users/friends", keywords: ["requests", "following"] },
  { id: "messages", title: "Messages", href: "/my/messages", keywords: ["inbox", "chat", "mail"] },
  { id: "communities", title: "My communities", href: "/my/communities", keywords: ["groups"] },
  { id: "account", title: "Account settings", href: "/my/account", keywords: ["settings", "privacy", "security", "password", "parental", "billing", "notifications"] },
  { id: "robux", title: "Get Robux", href: "/upgrades/robux", keywords: ["buy", "currency", "topup", "purchase"] },
  { id: "plus", title: "Roblox Plus", href: "/plus", keywords: ["subscription", "premium", "membership"] },
  { id: "create", title: "Create (Creator Hub)", href: "https://create.roblox.com/dashboard/creations", keywords: ["develop", "studio", "my creations", "publish"] },
  { id: "rx-options", title: "Roxtra settings", run: "options", keywords: ["extension", "options", "preferences", "power search", "shortcut"], sub: "Roxtra" },
  { id: "rx-playtime", title: "Roxtra playtime", run: "playtime", keywords: ["extension", "hours", "heatmap", "time played"], sub: "Roxtra" },
  { id: "rx-creator", title: "Creator dashboard", href: "/my/account?roxtra=creator", keywords: ["developer", "my games", "experiences", "visits", "revenue", "community funds", "devex", "analytics"], user: true, creator: true, sub: "Roxtra" },
  { id: "rx-clear", title: "Clear recent searches", run: "clearHistory", keywords: ["history", "forget", "delete", "remove"], sub: "Command" },
];

/** Pages whose title or keywords match. `all` (the `>` prefix with nothing typed) lists every page. `creator` = the Creator dashboard setting is on. */
export function matchPages(query: string, viewerId: number | null, all = false, creator = true): Result[] {
  const out: Result[] = [];
  PAGES.forEach((p, i) => {
    if (p.user && !viewerId) return;
    if (p.creator && !creator) return;
    // a keyword hit counts for less than a title hit, so "avatar" finds the Avatar editor before "Marketplace" (keyword "avatar shop")
    const s = all || !query.trim() ? 50 - i / 100 : Math.max(matchScore(query, p.title, true), Math.min(55, matchScore(query, p.keywords.join(" ")) * 0.8));
    if (s <= 0) return;
    const href = p.href?.replace("{id}", String(viewerId ?? ""));
    out.push({ key: `page:${p.id}`, kind: p.run === "clearHistory" ? "command" : "page", group: "pages", title: p.title, sub: p.sub ?? (href?.startsWith("http") ? "Opens create.roblox.com" : ""), score: s, href, run: p.run });
  });
  return out;
}

export function matchViewed(raw: unknown, query: string): Result[] {
  return sanitizeRecent(raw).flatMap((e: Recent, i) => {
    const s = query.trim() ? matchScore(query, e.name, true) : 40 - i / 100;
    if (s <= 0) return [];
    return [{
      key: `${e.type === "Bundle" ? "bundle" : "item"}:${e.id}`, kind: (e.type === "Bundle" ? "bundle" : "item") as Kind, group: "viewed" as GroupId,
      id: e.id, title: e.name, sub: e.price === undefined ? "Viewed" : e.price === null ? "Off sale" : e.price === 0 ? "Free" : R(e.price),
      score: s, href: `/${e.type === "Bundle" ? "bundles" : "catalog"}/${e.id}/${slug(e.name)}`, thumb: { type: e.type === "Bundle" ? "bundle" : "asset", id: e.id } as Thumb,
    }];
  });
}

/** `playlists` = the stored roxtra.playlists, `legacy` = the old roxtra.gameBookmarks (still read until the move into the Bookmarks playlist has been written). */
export function matchBookmarks(playlists: unknown, legacy: unknown, query: string): Result[] {
  const list = bookmarkItems(playlists, legacy);
  return list.flatMap((b, i) => {
    const name = b.name || `Experience ${b.rootPlaceId}`;
    const s = query.trim() ? matchScore(query, name, true) : 40 - i / 100;
    if (s <= 0) return [];
    return [{
      key: `game:${b.rootPlaceId}`, kind: "bookmark" as Kind, group: "bookmarks" as GroupId, id: b.rootPlaceId, title: name, sub: "Bookmarked",
      score: s + 1, href: `/games/${b.rootPlaceId}/${slug(name)}`, thumb: { type: "game", id: b.universeId } as Thumb,
    }];
  });
}

/** The "paste a number or a link" chooser: one row per thing the id could be. No lookups, nothing is requested. */
export function idChoices(id: { id: number; kinds: IdKind[] }): Result[] {
  const n = id.id;
  const defs: Record<IdKind, [string, string, string]> = {
    user: ["Open user", "Profile page", `/users/${n}/profile`],
    game: ["Open experience", "Place id (the number in a /games/ link)", `/games/${n}/`],
    item: ["Open item", "Marketplace item (asset id)", `/catalog/${n}/`],
    bundle: ["Open bundle", "Marketplace bundle", `/bundles/${n}/`],
    group: ["Open community", "Community page", `/communities/${n}/`],
  };
  return id.kinds.map((k, i) => ({
    key: `id:${k}:${n}`, kind: k as Kind, group: "id" as GroupId, id: n, title: `${defs[k][0]} ${n}`, sub: defs[k][1],
    score: 2000 - i, href: defs[k][2],
  }));
}

// ── History (local, capped, clearable) ────────────────────────────────────────
export type HistoryEntry = { q: string; at: number };
export function sanitizeHistory(raw: unknown, max = HISTORY_MAX): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: HistoryEntry[] = [];
  for (const e of raw as unknown[]) {
    const r = e as Partial<HistoryEntry> | null;
    if (!r || typeof r.q !== "string" || !num(r.at)) continue;
    const q = r.q.trim().slice(0, 100);
    if (q.length < 2 || seen.has(fold(q))) continue;
    seen.add(fold(q));
    out.push({ q, at: r.at });
  }
  return out.slice(0, max);
}
/** Newest first, one entry per query (case-insensitive), capped. Queries under 2 characters are not kept. */
export function pushHistory(list: HistoryEntry[], q: string, now = Date.now(), max = HISTORY_MAX): HistoryEntry[] {
  const t = q.trim().replace(/\s+/g, " ").slice(0, 100);
  if (t.length < 2) return list.slice(0, max);
  return [{ q: t, at: now }, ...list.filter((e) => fold(e.q) !== fold(t))].slice(0, max);
}
export const removeHistory = (list: HistoryEntry[], q: string): HistoryEntry[] => list.filter((e) => fold(e.q) !== fold(q));

export function historyResults(list: HistoryEntry[], query: string): Result[] {
  const q = query.trim();
  return list.flatMap((e, i) => {
    if (q && fold(e.q) === fold(q)) return []; // already what is typed
    const s = q ? matchScore(q, e.q) * 0.5 : 30 - i / 100; // typed: only suggestions, never the lead group
    return s > 0 ? [{ key: `history:${fold(e.q)}`, kind: "history" as Kind, group: "history" as GroupId, title: e.q, score: s, fill: e.q }] : [];
  });
}

// ── Grouping ──────────────────────────────────────────────────────────────────
/**
 * Merge results of all sources into ordered groups. Within a group an exact title match comes first and the rest keep the
 * order Roblox returned (its relevance); local groups sort by match score. Groups are ordered by their best score
 * (an exact username is 1000, so it leads); `frozen` keeps an earlier order so the list does not jump while the user navigates.
 */
export function buildGroups(results: Result[], frozen: GroupId[] | null = null, caps: Partial<Record<GroupId, number>> = {}): Group[] {
  const by = new Map<GroupId, Result[]>();
  const seenKey = new Set<string>();
  for (const r of results) {
    const k = `${r.group}|${r.key}`;
    if (seenKey.has(k)) continue; // first (highest priority) copy wins; callers push exact before search
    seenKey.add(k);
    (by.get(r.group) ?? by.set(r.group, []).get(r.group)!).push(r);
  }
  const local = new Set<GroupId>(["pages", "bookmarks", "viewed", "history"]);
  const tier = (s: number) => (s >= 1000 ? 2 : s >= 100 ? 1 : 0);
  const groups: Group[] = [];
  for (const [id, list] of by) {
    const idx = new Map(list.map((r, i) => [r, i]));
    const sorted = [...list].sort((a, b) => {
      if (local.has(id)) return b.score - a.score || idx.get(a)! - idx.get(b)!;
      return tier(b.score) - tier(a.score) || idx.get(a)! - idx.get(b)!; // exact lookups, then exact titles, then Roblox's own order
    });
    groups.push({ id, label: GROUP_LABEL[id], items: sorted.slice(0, caps[id] ?? GROUP_CAP[id]) });
  }
  // a small lead for what people usually mean when they type plain words (experiences, pages) so equal matches do not put Users first
  const BIAS: Partial<Record<GroupId, number>> = { bookmarks: 6, games: 4, pages: 3, items: 2, groups: 1 };
  const best = (g: Group) => Math.max(...g.items.map((r) => r.score)) + (BIAS[g.id] ?? 0);
  const base = (g: Group) => GROUP_BASE.indexOf(g.id);
  if (frozen?.length) {
    const pos = (g: Group) => { const i = frozen.indexOf(g.id); return i < 0 ? 1000 + base(g) : i; };
    groups.sort((a, b) => pos(a) - pos(b));
  } else groups.sort((a, b) => (b.id === "id" ? 1 : 0) - (a.id === "id" ? 1 : 0) || best(b) - best(a) || base(a) - base(b));
  return groups;
}
/** Roblox's own full results page for a group ("See all"), or null for local groups. */
export function seeAllHref(g: GroupId, text: string): string | null {
  const q = encodeURIComponent(text.trim());
  if (!q) return null;
  return ({ users: `/search/users?keyword=${q}`, games: `/discover?Keyword=${q}`, items: `/catalog?Keyword=${q}`, groups: `/search/communities?keyword=${q}`, devforum: `https://devforum.roblox.com/search?q=${q}` } as Partial<Record<GroupId, string>>)[g] ?? null;
}
export const flatten = (groups: Group[]): Result[] => groups.flatMap((g) => g.items);

// ── Keyboard ──────────────────────────────────────────────────────────────────
export type KeyLike = { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; isComposing?: boolean };
export type Intent = "down" | "up" | "nextGroup" | "prevGroup" | "open" | "newtab" | "close" | "copyId" | "copyLink" | "inventory" | "trade";

export function keyIntent(e: KeyLike): Intent | null {
  if (e.isComposing) return null;
  const mod = !!(e.ctrlKey || e.metaKey);
  switch (e.key) {
    case "ArrowDown": return mod || e.altKey ? null : "down";
    case "ArrowUp": return mod || e.altKey ? null : "up";
    case "Tab": return e.shiftKey ? "prevGroup" : "nextGroup";
    case "Enter": return e.altKey ? null : mod ? "newtab" : "open";
    case "Escape": return "close";
  }
  if (e.altKey && !mod && !e.shiftKey) {
    const k = e.key.toLowerCase();
    if (k === "c") return "copyId";
    if (k === "l") return "copyLink";
    if (k === "i") return "inventory";
    if (k === "t") return "trade";
  }
  return null;
}

/** Index after pressing up/down in a list of `len` rows (wraps; -1 = nothing selected yet). */
export function moveIndex(len: number, idx: number, dir: 1 | -1): number {
  if (len <= 0) return -1;
  if (idx < 0) return dir === 1 ? 0 : len - 1;
  return (idx + dir + len) % len;
}
/** Tab: first row of the next (or previous) group, wrapping. */
export function groupJump(groups: Group[], idx: number, dir: 1 | -1): number {
  if (!groups.length) return -1;
  const starts: number[] = [];
  let n = 0;
  for (const g of groups) { starts.push(n); n += g.items.length; }
  let cur = 0;
  starts.forEach((s, i) => { if (idx >= s) cur = i; });
  if (idx >= 0 && dir === -1 && idx > starts[cur]) return starts[cur]; // Shift+Tab inside a group goes to its start first
  return starts[(cur + (idx < 0 ? 0 : dir) + groups.length) % groups.length];
}

// ── Opening shortcut ──────────────────────────────────────────────────────────
export const SHORTCUTS = [
  { value: "ctrl+k", label: "Ctrl+K (Cmd+K on Mac)" },
  { value: "alt+k", label: "Alt+K" },
  { value: "ctrl+/", label: "Ctrl+/ (Cmd+/ on Mac)" },
  { value: "off", label: "Off (use the button)" },
];
export type Combo = { mod: boolean; alt: boolean; shift: boolean; key: string };
export function parseCombo(s: string): Combo | null {
  const parts = s.toLowerCase().split("+").map((x) => x.trim()).filter(Boolean);
  const key = parts.pop();
  if (!key || s === "off" || !parts.length) return null; // a bare key is never a shortcut: typing must stay free
  const c: Combo = { mod: parts.includes("ctrl") || parts.includes("cmd"), alt: parts.includes("alt"), shift: parts.includes("shift"), key };
  return c.mod || c.alt ? c : null;
}
export function matchesCombo(e: KeyLike, c: Combo | null): boolean {
  if (!c || e.isComposing || !e.key) return false;
  const mod = !!(e.ctrlKey || e.metaKey);
  const k = e.key.toLowerCase();
  const same = /^[a-z0-9\/]$/.test(k) ? k === c.key : /^[a-z]$/.test(c.key) && e.code === `Key${c.key.toUpperCase()}`; // Mac Alt+K types a symbol: use the physical key then
  return same && mod === c.mod && !!e.altKey === c.alt && !!e.shiftKey === c.shift;
}

// ── Quick actions ─────────────────────────────────────────────────────────────
export type Action = { id: ActionId; label: string; key?: string };
/** What can be done with a result. Open/new tab/copy only; nothing here ever changes an account. */
export function actionsFor(r: Result): Action[] {
  const out: Action[] = [];
  if (r.fill) return [{ id: "open", label: "Search" }];
  if (r.run) return [{ id: "open", label: r.run === "clearHistory" ? "Run" : "Open" }];
  out.push({ id: "open", label: "Open", key: "Enter" }, { id: "newtab", label: "New tab", key: "Ctrl+Enter" });
  if (r.id && r.group !== "id") out.push({ id: "copyId", label: "Copy id", key: "Alt+C" });
  if (r.href) out.push({ id: "copyLink", label: "Copy link", key: "Alt+L" });
  if (r.manage) out.push({ id: "manage", label: "Creator Hub" });
  if (r.kind === "user" && r.id) out.push({ id: "inventory", label: "Inventory", key: "Alt+I" }, { id: "trade", label: "Trade", key: "Alt+T" });
  return out;
}
/** Where an action goes (relative to www.roblox.com), or null when it has no page. `trade` only opens the trade window page; nothing is sent. */
export function actionHref(r: Result, a: ActionId): string | null {
  if (a === "inventory") return r.kind === "user" && r.id ? `/users/${r.id}/inventory` : null;
  if (a === "trade") return r.kind === "user" && r.id ? `/users/${r.id}/trade` : null;
  if (a === "manage") return r.manage ?? null;
  return r.href ?? null;
}
export const absoluteUrl = (href: string, origin = "https://www.roblox.com"): string => (/^https?:\/\//.test(href) ? href : origin + href);

// ── Cache and rate limits ─────────────────────────────────────────────────────
/** Small TTL + size-capped cache (oldest evicted). `now` is injectable for tests. */
export class TtlCache<T> {
  private m = new Map<string, { exp: number; v: T }>();
  constructor(private ttlMs: number, private max: number, private now: () => number = Date.now) {}
  get(k: string): T | undefined {
    const e = this.m.get(k);
    if (!e) return undefined;
    if (e.exp <= this.now()) { this.m.delete(k); return undefined; }
    return e.v;
  }
  set(k: string, v: T): void {
    this.m.delete(k);
    this.m.set(k, { exp: this.now() + this.ttlMs, v });
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value as string);
  }
  get size(): number { return this.m.size; }
}

/** Per-source pacing: a minimum gap between requests (Roblox allows only 12 item searches a minute) and a cool-down after a 429. */
export class Pacer {
  private last = new Map<Source, number>();
  private cool = new Map<Source, number>();
  constructor(private gaps: Partial<Record<Source, number>>, private now: () => number = Date.now) {}
  /** ms to wait before this source may be called (0 = go). Infinity-free: a cool-down is reported separately by `blocked`. */
  wait(s: Source): number { return Math.max(0, (this.last.get(s) ?? -Infinity) + (this.gaps[s] ?? 0) - this.now()); }
  started(s: Source): void { this.last.set(s, this.now()); }
  limited(s: Source, retryAfterSec: number): void { this.cool.set(s, this.now() + Math.min(300, Math.max(2, retryAfterSec || 30)) * 1000); }
  blocked(s: Source): number { return Math.max(0, (this.cool.get(s) ?? 0) - this.now()); }
}
export const SLOW_DOWN = "Roblox is rate-limiting searches. Wait a few seconds and keep typing.";
