// Pure user-tag engine (no DOM, no network): turns public Roblox facts about a user into small labelled tags
// (Verified, Roblox staff, Video Star, Plus, Banned, New account, Veteran, Friend, mutuals, your own categories),
// plus the parsers for the Roblox responses the facts come from, the per-day cache rules and the custom-category store.
// Unit tested in test/unit/usertags.test.mjs. Signals checked logged-out on real accounts: see docs/port/specs/usertags.md.
//
// Staff and Video Star idea (group membership as the signal) follows RoValra:
// Adapted from RoValra (GPL-3.0) content/features/profile/header/RoValraBadges.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/core/xhr/intercept.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.

// ── Real Roblox ids (public groups, verified live logged-out 2026-12-15) ─────────────────────────────────────────
/** "Official Group of Roblox": owner Games (21557), roles Team Member / Intern / Group Lead / Core. Staff are members. */
export const STAFF_GROUP_ID = 1200769;
/** "Roblox Video Stars": roles Video Star / Admin / Owner, 642 members. */
export const VIDEO_STAR_GROUP_ID = 4199740;

export type TagKind = "staff" | "star" | "verified" | "plus" | "banned" | "new" | "veteran" | "friend" | "mutual" | "custom";

/** One row per built-in tag type: the order here is the order chips are drawn in, and `setting` is the registry id of its toggle. */
export const TAG_KINDS: { kind: Exclude<TagKind, "custom">; label: string; color: string; setting: string; desc: string }[] = [
  { kind: "staff", label: "Roblox Staff", color: "#d13438", setting: "tags.staff", desc: "Member of Roblox's official staff group" },
  { kind: "star", label: "Video Star", color: "#c98a00", setting: "tags.star", desc: "Member of the Roblox Video Stars group" },
  { kind: "verified", label: "Verified", color: "#0f766e", setting: "tags.verified", desc: "Has Roblox's verified badge" },
  { kind: "plus", label: "Roblox Plus", color: "#9a4d1c", setting: "tags.plus", desc: "Has a Roblox Plus subscription" },
  { kind: "banned", label: "Banned", color: "#7a1f1f", setting: "tags.banned", desc: "Account is banned" },
  { kind: "new", label: "New account", color: "#1a9e5c", setting: "tags.new", desc: "Account is less than 30 days old" },
  { kind: "veteran", label: "Veteran", color: "#8a6d1d", setting: "tags.veteran", desc: "Account is 10 or more years old" },
  { kind: "friend", label: "Friend", color: "#14908f", setting: "tags.friend", desc: "You are friends" },
  { kind: "mutual", label: "Mutuals", color: "#59606b", setting: "tags.mutual", desc: "Number of friends you share" },
];

export const NEW_ACCOUNT_DAYS = 30;
export const VETERAN_YEARS = 10;
const DAY = 86_400_000;

// ── Facts and tags ───────────────────────────────────────────────────────────────────────────────────────────────
/** What is known about one user. `undefined` = not looked up (no tag); `null` role = looked up and not a member. */
export type Facts = {
  id: number;
  verified?: boolean; plus?: boolean; banned?: boolean;
  staffRole?: string | null; starRole?: string | null;
  created?: number;            // ms epoch
  friend?: boolean; mutual?: number;
};
export type Tag = { key: string; kind: TagKind; label: string; color: string; tooltip: string };
export type TagToggles = Partial<Record<TagKind, boolean>>;

export const DEFAULT_CATEGORY_COLOR = "#59606b";

export function accountAgeDays(created: number | undefined, now: number): number | null {
  if (typeof created !== "number" || !Number.isFinite(created) || created <= 0 || created > now) return null;
  return (now - created) / DAY;
}

export function computeTags(f: Facts, o: { now: number; on?: TagToggles; cats?: CategoryState }): Tag[] {
  const on = (k: TagKind) => o.on?.[k] !== false;
  const meta = (k: string) => TAG_KINDS.find((t) => t.kind === k)!;
  const out: Tag[] = [];
  const add = (kind: Exclude<TagKind, "custom">, tooltip: string, label?: string) => {
    if (on(kind)) out.push({ key: kind, kind, label: label ?? meta(kind).label, color: meta(kind).color, tooltip });
  };
  if (typeof f.staffRole === "string")
    add("staff", `Member of the Official Group of Roblox (role: ${f.staffRole}). Public group membership; it is not proof of current employment.`);
  if (typeof f.starRole === "string")
    add("star", `Member of the Roblox Video Stars group (role: ${f.starRole}), Roblox's program for video creators.`);
  if (f.verified === true) add("verified", "Has the verified badge Roblox gives to notable accounts.");
  if (f.plus === true) add("plus", "Has an active Roblox Plus subscription.");
  if (f.banned === true) add("banned", "Roblox has banned this account.");
  const age = accountAgeDays(f.created, o.now);
  if (age !== null && age < NEW_ACCOUNT_DAYS) add("new", `Account created ${Math.floor(age) <= 0 ? "today" : `${Math.floor(age)} day${Math.floor(age) === 1 ? "" : "s"} ago`}.`);
  if (age !== null && age >= VETERAN_YEARS * 365.25) add("veteran", `Account is ${Math.floor(age / 365.25)} years old.`);
  if (f.friend === true) add("friend", "You are friends with this player.");
  if (typeof f.mutual === "number" && f.mutual > 0) add("mutual", `You share ${f.mutual} friend${f.mutual === 1 ? "" : "s"}.`, `${f.mutual} mutual`);
  if (on("custom") && o.cats) for (const c of categoriesOf(o.cats, f.id)) out.push({ key: `cat:${c.id}`, kind: "custom", label: c.name, color: c.color, tooltip: `Your category: ${c.name}` });
  return out;
}

// ── Roblox response parsers (tolerant: anything unexpected yields "unknown", never a guessed false) ─────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);

/** apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles. Users missing from the reply are NOT in the map (Roblox silently returns [] when a batch is too big). */
export function parseProfiles(resp: unknown): Map<number, { verified: boolean; plus: boolean }> {
  const out = new Map<number, { verified: boolean; plus: boolean }>();
  if (!isObj(resp) || !Array.isArray(resp.profileDetails)) return out;
  for (const p of resp.profileDetails) {
    if (!isObj(p)) continue;
    const id = posInt(p.userId);
    if (id === null || typeof p.isVerified !== "boolean") continue;
    out.set(id, { verified: p.isVerified, plus: p.hasRobloxSubscription === true });
  }
  return out;
}
/** get-profiles takes at most 200 ids (above that it answers 200 with an empty list); we use 100. */
export const PROFILE_BATCH = 100;
export const chunk = <T,>(a: T[], n: number): T[][] => { const o: T[][] = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

/** groups.roblox.com/v2/users/{id}/groups/roles -> which of the two special groups the user is in (role name, Guest rank 0 ignored). */
export function parseGroupRoles(resp: unknown): { staff: string | null; star: string | null } | null {
  if (!isObj(resp) || !Array.isArray(resp.data)) return null;
  const res = { staff: null as string | null, star: null as string | null };
  for (const row of resp.data) {
    if (!isObj(row) || !isObj(row.group) || !isObj(row.role)) continue;
    const gid = row.group.id, rank = row.role.rank, name = typeof row.role.name === "string" ? row.role.name : "Member";
    if (typeof rank === "number" && rank <= 0) continue;
    if (gid === STAFF_GROUP_ID) res.staff = name;
    else if (gid === VIDEO_STAR_GROUP_ID) res.star = name;
  }
  return res;
}

/** groups.roblox.com/v1/groups/{id}/users page -> [userId, roleName] rows + next cursor. */
export function parseRosterPage(resp: unknown): { rows: [number, string][]; next: string | null } | null {
  if (!isObj(resp) || !Array.isArray(resp.data)) return null;
  const rows: [number, string][] = [];
  for (const r of resp.data) {
    if (!isObj(r) || !isObj(r.user) || !isObj(r.role)) continue;
    const id = posInt(r.user.userId);
    if (id === null || (typeof r.role.rank === "number" && r.role.rank <= 0)) continue;
    rows.push([id, typeof r.role.name === "string" ? r.role.name : "Member"]);
  }
  return { rows, next: typeof resp.nextPageCursor === "string" && resp.nextPageCursor ? resp.nextPageCursor : null };
}

/** users.roblox.com/v1/users/{id} -> created (ms) and banned. */
export function parseUserRow(resp: unknown): { created: number | null; banned: boolean } | null {
  if (!isObj(resp) || posInt(resp.id) === null) return null;
  const t = typeof resp.created === "string" ? Date.parse(resp.created) : NaN;
  return { created: Number.isFinite(t) ? t : null, banned: resp.isBanned === true };
}

/** profile-platform UserProfileHeader (logged in only): friend status + mutual count. Returns nulls when Roblox does not say. */
export function parseHeaderRelation(h: unknown): { friend: boolean | null; mutual: number | null } {
  if (!isObj(h)) return { friend: null, mutual: null };
  const st = isObj(h.viewerRelationship) && typeof h.viewerRelationship.friendshipStatus === "string" ? h.viewerRelationship.friendshipStatus : "";
  const c = isObj(h.counts) ? h.counts : {};
  return {
    friend: st ? /^friends?$/i.test(st) : null,
    mutual: c.isMutualFriendsCountEnabled === true && typeof c.mutualFriendsCount === "number" ? c.mutualFriendsCount : null,
  };
}

// ── Per-user cache entry (kept for a day in chrome.storage.local, size capped) ────────────────────────────────────
/** Compact on purpose (stored for thousands of users). a/g/u = when each group of fields was fetched. */
export type Entry = {
  a?: number; v?: 0 | 1; p?: 0 | 1;             // get-profiles: verified, plus
  g?: number; s?: string; t?: string;            // groups: staff role, star role (absent role = not a member)
  u?: number; c?: number; b?: 0 | 1;             // users api / insights: created, banned
};
export type Cache = Record<string, Entry>;
export const TTL_MS = DAY;
export const CACHE_MAX = 4000;

export const fresh = (stamp: number | undefined, now: number, ttl = TTL_MS) => typeof stamp === "number" && now - stamp < ttl && stamp <= now + 60_000;

export function factsFromEntry(id: number, e: Entry | undefined, now: number, ttl = TTL_MS): Facts {
  const f: Facts = { id };
  if (!e) return f;
  if (fresh(e.a, now, ttl)) { f.verified = e.v === 1; f.plus = e.p === 1; }
  if (fresh(e.g, now, ttl)) { f.staffRole = e.s ?? null; f.starRole = e.t ?? null; }
  if (fresh(e.u, now, ttl)) { if (typeof e.c === "number") f.created = e.c; if (e.b !== undefined) f.banned = e.b === 1; }
  return f;
}

/** Drop entries whose newest stamp has expired, then the oldest ones beyond `max`. Returns a new object. */
export function pruneCache(cache: Cache, now: number, ttl = TTL_MS, max = CACHE_MAX): Cache {
  const stamp = (e: Entry) => Math.max(e.a ?? 0, e.g ?? 0, e.u ?? 0);
  const live = Object.entries(cache).filter(([, e]) => fresh(stamp(e), now, ttl));
  if (live.length > max) live.sort((x, y) => stamp(y[1]) - stamp(x[1])).length = max;
  return Object.fromEntries(live);
}

/** Which of `ids` still need a fetch of the field group stamped by `field`. Order kept, duplicates dropped. */
export function stale(cache: Cache, ids: number[], field: "a" | "g" | "u", now: number, ttl = TTL_MS): number[] {
  const seen = new Set<number>();
  return ids.filter((id) => !seen.has(id) && seen.add(id) && !fresh(cache[id]?.[field], now, ttl));
}

/** Per-user group lookups cost one request each; the rosters cost ~38 requests once a day. Past this many users the roster wins. */
export const ROSTER_BREAKEVEN = 40;
export type Roster = { t: number; staff: Record<string, string>; star: Record<string, string> };
export const rosterFresh = (r: Roster | null | undefined, now: number): r is Roster => !!r && fresh(r.t, now);

// ── Your own categories (Family, Duo...). Local only, per account (usertagsApi loadCats/saveCats). ────────────────
// The same store also holds the built-in "Best friend" category (assignments under the reserved id BEST_ID, never a def, so it can
// not be renamed, recoloured or deleted and is never drawn as a coloured tag) and each friend's short Title (`titles`, plain text).
export type Category = { id: string; name: string; color: string };
export type CategoryState = { defs: Category[]; assign: Record<string, string[]>; titles?: Record<string, string> };
export const EMPTY_CATS: CategoryState = { defs: [], assign: {} };
export const MAX_CATS = 30, MAX_CAT_NAME = 24;
/** Reserved assignment id of the built-in Best friend category. */
export const BEST_ID = "best";
export const BEST_LABEL = "Best friend";
/** A custom category with this name (the old panel suggested "Best friend") is the built-in one: folded into it on load, refused as a new name. */
export const isBestName = (n: string): boolean => /^best\s*friends?$/i.test(n.trim());
export const TITLE_MAX = 24, MAX_TITLES = 3000;
/** Curated category colours: mid tones that read on both Roblox themes (tags mix them at 16% fill and 62% text, see usertagsUi TAG_CSS). */
export const CAT_PALETTE = ["#59606b", "#3d7fd9", "#14908f", "#2e9e4f", "#8a6d1d", "#c46a1b", "#c2410c", "#be3455", "#9b4dca", "#6366f1"] as const;
export const isHexColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const cleanColor = (v: unknown) => (isHexColor(v) ? v.toLowerCase() : DEFAULT_CATEGORY_COLOR);
const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_CAT_NAME) : "");
// control characters, zero-width and bidi overrides (they could reorder or hide text around the title)
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
/** A friend's Title: plain text, invisible/bidi characters removed, spaces collapsed, trimmed, at most 24 characters (never splits an emoji). */
export function cleanTitle(v: unknown): string {
  if (typeof v !== "string") return "";
  return [...v.replace(/\s+/g, " ").replace(INVISIBLE, "").replace(/ {2,}/g, " ").trim()].slice(0, TITLE_MAX).join("").trim();
}

/** Reads whatever was stored and returns a clean state (bad rows dropped, assignments to deleted categories dropped). A custom "Best friend"
 *  category from before the built-in one is folded into it. `titles` is present only when there is at least one. */
export function normalizeCats(raw: unknown): CategoryState {
  if (!isObj(raw)) return { defs: [], assign: {} };
  const defs: Category[] = [];
  const ids = new Set<string>();
  const asBest = new Set<string>();
  for (const d of Array.isArray(raw.defs) ? raw.defs : []) {
    if (!isObj(d) || typeof d.id !== "string" || !/^[\w-]{1,40}$/.test(d.id) || d.id === BEST_ID || ids.has(d.id)) continue;
    const name = cleanName(d.name);
    if (!name) continue;
    if (isBestName(name)) { asBest.add(d.id); continue; }
    if (defs.length >= MAX_CATS) continue;
    ids.add(d.id); defs.push({ id: d.id, name, color: cleanColor(d.color) });
  }
  const assign: Record<string, string[]> = {};
  if (isObj(raw.assign)) for (const [uid, list] of Object.entries(raw.assign)) {
    if (!/^[1-9]\d{0,14}$/.test(uid) || !Array.isArray(list)) continue;
    const keep = [...new Set(list.filter((c): c is string => typeof c === "string" && (ids.has(c) || c === BEST_ID || asBest.has(c))).map((c) => (asBest.has(c) ? BEST_ID : c)))];
    if (keep.length) assign[uid] = keep;
  }
  const out: CategoryState = { defs, assign };
  if (isObj(raw.titles)) {
    const titles: Record<string, string> = {};
    let n = 0;
    for (const [uid, t] of Object.entries(raw.titles)) {
      if (n >= MAX_TITLES || !/^[1-9]\d{0,14}$/.test(uid)) continue;
      const c = cleanTitle(t);
      if (c) { titles[uid] = c; n++; }
    }
    if (n) out.titles = titles;
  }
  return out;
}

export function addCategory(s: CategoryState, name: string, color: string, newId: string): { state: CategoryState; id: string | null } {
  const n = cleanName(name);
  if (!n || isBestName(n) || newId === BEST_ID || s.defs.length >= MAX_CATS || s.defs.some((d) => d.name.toLowerCase() === n.toLowerCase())) return { state: s, id: null };
  return { state: { ...s, defs: [...s.defs, { id: newId, name: n, color: cleanColor(color) }] }, id: newId };
}
export function editCategory(s: CategoryState, id: string, patch: { name?: string; color?: string }): CategoryState {
  return { ...s, defs: s.defs.map((d) => {
    if (d.id !== id) return d;
    const n = patch.name === undefined ? d.name : cleanName(patch.name);
    const clash = n && (isBestName(n) || s.defs.some((o) => o.id !== id && o.name.toLowerCase() === n.toLowerCase()));
    return { id, name: n && !clash ? n : d.name, color: patch.color === undefined ? d.color : cleanColor(patch.color) };
  }) };
}
export function deleteCategory(s: CategoryState, id: string): CategoryState {
  if (id === BEST_ID) return s;
  const assign: Record<string, string[]> = {};
  for (const [u, l] of Object.entries(s.assign)) { const k = l.filter((c) => c !== id); if (k.length) assign[u] = k; }
  return { ...s, defs: s.defs.filter((d) => d.id !== id), assign };
}
export const isBest = (s: CategoryState, userId: number): boolean => (s.assign[userId] ?? []).includes(BEST_ID);
export const titleOf = (s: CategoryState, userId: number): string => s.titles?.[userId] ?? "";
/** Sets (or, with an empty/blank text, removes) a friend's Title. The text is cleaned with cleanTitle. Never mutates `s`. */
export function setTitle(s: CategoryState, userId: number, text: unknown): CategoryState {
  if (!Number.isSafeInteger(userId) || userId <= 0) return s;
  const t = cleanTitle(text);
  const titles = { ...(s.titles ?? {}) };
  if (t) titles[userId] = t; else delete titles[userId];
  const out: CategoryState = { ...s, titles };
  if (!Object.keys(titles).length) delete out.titles;
  return out;
}
/** Adds the category to the user, or removes it if they already have it. Unknown category ids are ignored; BEST_ID is the built-in Best friend. */
export function toggleAssign(s: CategoryState, userId: number, catId: string): CategoryState {
  if ((catId !== BEST_ID && !s.defs.some((d) => d.id === catId)) || !Number.isSafeInteger(userId) || userId <= 0) return s;
  const cur = s.assign[userId] ?? [];
  const next = cur.includes(catId) ? cur.filter((c) => c !== catId) : [...cur, catId];
  const assign = { ...s.assign };
  if (next.length) assign[userId] = next; else delete assign[userId];
  return { ...s, assign };
}
export function categoriesOf(s: CategoryState, userId: number): Category[] {
  const ids = s.assign[userId] ?? [];
  return s.defs.filter((d) => ids.includes(d.id));
}
