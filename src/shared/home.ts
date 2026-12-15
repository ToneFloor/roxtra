// Pure helpers for the Home page upgrades (src/content/home.ts). No DOM, no network, no chrome.*: unit tested.
// Adapted from RoValra (GPL-3.0) content/features/home/friendsCarouselRedesign.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/navigation/privacyToggles/{joinStatus,onlineStatus}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/sitewide/pinnedFriends.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { dayTotals, topGames, totalInWindow, type DayMap } from "./playtime";

const posInt = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
export const chunk = <T>(a: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** `/users/123/profile` (any host/locale prefix) -> 123, else null. */
export const userIdFromHref = (href: string): number | null => posInt(/\/users\/(\d+)(?:\/|$|\?)/.exec(href)?.[1]) || null;

// ── Presence ─────────────────────────────────────────────────────────────────
export type Kind = "ingame" | "studio" | "online" | "offline";
/** One row of presence.roblox.com/v1/presence/users, cleaned. Ids are 0 / "" when Roblox hides them. */
export type Presence = { userId: number; kind: Kind; location: string; placeId: number; rootPlaceId: number; universeId: number; gameId: string; lastOnline: string };

/** 0 offline, 1 website, 2 in a game, 3 Studio (4 = invisible is shown as offline). */
export function normalizePresence(raw: unknown): Presence | null {
  const r = raw as Record<string, unknown> | null;
  const userId = posInt(r?.userId);
  if (!r || !userId || typeof r.userPresenceType !== "number") return null;
  const kind: Kind = r.userPresenceType === 2 ? "ingame" : r.userPresenceType === 3 ? "studio" : r.userPresenceType === 1 ? "online" : "offline";
  return {
    userId, kind,
    location: kind === "ingame" || kind === "studio" ? str(r.lastLocation).trim() : "",
    placeId: posInt(r.placeId), rootPlaceId: posInt(r.rootPlaceId), universeId: posInt(r.universeId),
    gameId: str(r.gameId), lastOnline: str(r.lastOnline),
  };
}

/** All usable rows of a presence response, by user id. A malformed row never hides the others. */
export function presenceMap(responses: unknown[]): Map<number, Presence> {
  const m = new Map<number, Presence>();
  for (const res of responses) {
    const list = (res as { userPresences?: unknown })?.userPresences;
    if (!Array.isArray(list)) continue;
    for (const raw of list) { const p = normalizePresence(raw); if (p) m.set(p.userId, p); }
  }
  return m;
}

/** Roblox's "never" is year 1 (or a pre-2006 date); anything unparsable is also "unknown". */
export function parseLastOnline(iso: unknown): number | null {
  if (typeof iso !== "string" || !iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t) || t < Date.UTC(2006, 0, 1)) return null;
  return t;
}

/** "just now", "5m ago", "3h ago", "2d ago", "3w ago", "4mo ago", "2y ago"; "" when unknown. A clock a bit ahead of Roblox's never gives a negative age. */
export function formatLastOnline(iso: unknown, now: number): string {
  const t = parseLastOnline(iso);
  if (t === null) return "";
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const hr = Math.floor(m / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  if (d < 14) return `${d}d ago`;
  if (d < 60) return `${Math.floor(d / 7)}w ago`;
  if (d < 365) return `${Math.floor(d / 30)}mo ago`;
  return `${Math.floor(d / 365)}y ago`;
}

/** The status line shown under a friend: kind drives the colour, text is plain text (never HTML). */
export function statusLine(p: Presence | undefined, now: number): { kind: Kind | "unknown"; text: string } {
  if (!p) return { kind: "unknown", text: "" };
  if (p.kind === "ingame") return { kind: "ingame", text: p.location ? `Playing ${p.location}` : "In a game" };
  if (p.kind === "studio") return { kind: "studio", text: p.location ? `In Studio: ${p.location}` : "In Studio" };
  if (p.kind === "online") return { kind: "online", text: "Online" };
  const ago = formatLastOnline(p.lastOnline, now);
  return { kind: "offline", text: ago ? `Last online ${ago}` : "Offline" };
}

const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Deep link into the Roblox app for this friend's own server, or null when Roblox does not expose it
 * (privacy "who can join me", or no game id). A link only: nothing is opened until the person clicks it.
 */
export function joinLink(p: Presence): string | null {
  if (p.kind !== "ingame" || !p.placeId || !JOB_ID.test(p.gameId)) return null;
  return `roblox://experiences/start?placeId=${p.placeId}&gameInstanceId=${p.gameId.toLowerCase()}`;
}

export type FriendRef = { id: number; name: string; displayName: string };
export type PlayingGroup = {
  key: string; name: string; placeId: number; gameUrl: string | null;
  friends: { id: number; name: string; displayName: string; join: string | null; location: string }[];
};

/**
 * Friends who are in a game, grouped by game (universe id; else root place; else place; else the game name),
 * biggest group first, then by name. Studio, online and offline friends never appear. Sorted inside a group by display name.
 */
export function groupPlaying(friends: FriendRef[], presence: Map<number, Presence>): PlayingGroup[] {
  const groups = new Map<string, PlayingGroup>();
  for (const f of friends) {
    const p = presence.get(f.id);
    if (!p || p.kind !== "ingame") continue;
    const root = p.rootPlaceId || p.placeId;
    const key = p.universeId ? `u${p.universeId}` : root ? `p${root}` : `n${p.location.toLowerCase()}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, name: p.location || "A game", placeId: root, gameUrl: root ? `/games/${root}` : null, friends: [] };
      groups.set(key, g);
    } else if (g.name === "A game" && p.location) g.name = p.location;
    g.friends.push({ id: f.id, name: f.name, displayName: f.displayName || f.name, join: joinLink(p), location: p.location });
  }
  const out = [...groups.values()];
  for (const g of out) g.friends.sort((a, b) => a.displayName.localeCompare(b.displayName, "en", { sensitivity: "base" }) || a.id - b.id);
  return out.sort((a, b) => b.friends.length - a.friends.length || a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.key.localeCompare(b.key));
}

// ── Pinned friends (same storage as the Friends page tools: number[] of user ids, oldest pin first) ───────────────
export const normalizePins = (v: unknown): number[] => {
  const out: number[] = [];
  for (const x of Array.isArray(v) ? v : []) { const n = posInt(x); if (n && !out.includes(n)) out.push(n); }
  return out;
};
export const togglePinned = (pins: number[], id: number): number[] => (pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id]);
/** CSS `order` for a tile: pinned friends first in pin order (negative), everyone else 0 (Roblox's own order). */
export function pinOrder(pins: number[], id: number): number {
  const i = pins.indexOf(id);
  return i < 0 ? 0 : i - pins.length;
}

// ── Quick privacy (state-changing; see content/home.ts, default OFF, click + confirm) ───────────────────────────
export type PrivacyKey = "whoCanJoinMeInExperiences" | "whoCanSeeMyOnlineStatus";
export type PrivacyOpt = { value: string; label: string };
export type PrivacySetting = { key: PrivacyKey; current: string; options: PrivacyOpt[] };

// Both lists run from widest (0) to narrowest (5). Roblox does not allow "who can join me" to be wider than "who sees me online".
const ONLINE_RANK: Record<string, number> = { AllUsers: 0, Everyone: 0, FriendsFollowingAndFollowers: 1, FriendsAndFollowing: 2, Friends: 3, TrustedFriends: 4, NoOne: 5 };
const JOIN_RANK: Record<string, number> = { All: 0, Everyone: 0, Followers: 1, Following: 2, Friends: 3, TrustedFriends: 4, NoOne: 5 };
const LABELS: Record<string, string> = {
  AllUsers: "Everyone", All: "Everyone", Everyone: "Everyone",
  FriendsFollowingAndFollowers: "Friends, people I follow and my followers", Followers: "Friends, people I follow and my followers",
  FriendsAndFollowing: "Friends and people I follow", Following: "Friends and people I follow",
  Friends: "Friends", TrustedFriends: "Trusted friends", NoOne: "No one",
};
export const privacyLabel = (value: string): string => LABELS[value] ?? value.replace(/([a-z])([A-Z])/g, "$1 $2");
const rankOf = (key: PrivacyKey, v: string): number | undefined => (key === "whoCanSeeMyOnlineStatus" ? ONLINE_RANK : JOIN_RANK)[v];

/** Reads the `settings-and-options` response for the two settings we expose. Anything missing is simply left out. */
export function parsePrivacy(res: unknown): PrivacySetting[] {
  const out: PrivacySetting[] = [];
  for (const key of ["whoCanJoinMeInExperiences", "whoCanSeeMyOnlineStatus"] as PrivacyKey[]) {
    const s = (res as Record<string, unknown> | null)?.[key] as { currentValue?: unknown; options?: unknown } | undefined;
    const current = str(s?.currentValue);
    const opts: PrivacyOpt[] = [];
    for (const o of Array.isArray(s?.options) ? (s!.options as unknown[]) : []) {
      const v = str((o as { option?: { optionValue?: unknown } })?.option?.optionValue);
      if (v && !opts.some((x) => x.value === v)) opts.push({ value: v, label: privacyLabel(v) });
    }
    if (current && opts.length) out.push({ key, current, options: opts });
  }
  return out;
}

/**
 * Options of `target` that Roblox will take given the other setting: "who can join me" may not be wider than "who sees me online".
 * Choosing a narrower online status is always allowed, because planPrivacy narrows join with it.
 */
export function selectable(target: PrivacySetting, other: PrivacySetting | undefined): PrivacyOpt[] {
  if (target.key !== "whoCanJoinMeInExperiences" || !other) return target.options;
  const floor = rankOf("whoCanSeeMyOnlineStatus", other.current);
  if (floor === undefined) return target.options;
  return target.options.filter((o) => (rankOf("whoCanJoinMeInExperiences", o.value) ?? 99) >= floor);
}

export type Change = { key: PrivacyKey; from: string; to: string };
/**
 * The exact changes one click will make, in the order they must be sent. [] when nothing changes. Narrowing "who sees me
 * online" below "who can join me" also narrows join to the matching option, so the confirm box shows both.
 */
export function planPrivacy(key: PrivacyKey, to: string, all: PrivacySetting[]): Change[] {
  const me = all.find((s) => s.key === key);
  if (!me || to === me.current || !me.options.some((o) => o.value === to)) return [];
  const plan: Change[] = [{ key, from: me.current, to }];
  if (key === "whoCanSeeMyOnlineStatus") {
    const join = all.find((s) => s.key === "whoCanJoinMeInExperiences");
    const floor = rankOf(key, to);
    const jr = join ? rankOf("whoCanJoinMeInExperiences", join.current) : undefined;
    if (join && floor !== undefined && jr !== undefined && jr < floor) {
      const fix = join.options.find((o) => rankOf("whoCanJoinMeInExperiences", o.value) === floor);
      // applied first: while join is still wider than the new online status Roblox may refuse the online change
      if (fix) plan.unshift({ key: "whoCanJoinMeInExperiences", from: join.current, to: fix.value });
    }
  }
  return plan;
}
export const settingTitle = (k: PrivacyKey): string => (k === "whoCanJoinMeInExperiences" ? "Who can join me in experiences" : "Who can see my online status");

// ── Playtime strip (local data only) ─────────────────────────────────────────
export type PlaytimeSummary = { today: number; week: number; month: number; top: { u: string; minutes: number }[] };
/** null = nothing tracked yet (the strip stays hidden). Untracked/"other" buckets never count as a top game. */
export function playtimeSummary(days: DayMap, today: string, topN = 3): PlaytimeSummary | null {
  if (!Object.keys(dayTotals(days)).length) return null;
  const week = totalInWindow(days, today, 7), month = totalInWindow(days, today, 30);
  const all = totalInWindow(days, today, 400);
  if (all <= 0) return null;
  return {
    today: totalInWindow(days, today, 1), week, month,
    top: topGames(days, today, 30, 20).filter((g) => g.u !== "-1" && g.u !== "0").slice(0, topN),
  };
}

// ── Games you develop ────────────────────────────────────────────────────────
export type DevGame = { universeId: number; placeId: number; name: string; visits: number; updated: string };
/** `games.roblox.com/v2/users/{id}/games` rows -> clean list (newest update first; bad rows and duplicate ids dropped). */
export function normalizeDevGames(rows: unknown): DevGame[] {
  const seen = new Set<number>(), out: DevGame[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const universeId = posInt(r?.id);
    const name = str(r?.name).trim();
    if (!universeId || !name || seen.has(universeId)) continue;
    seen.add(universeId);
    out.push({ universeId, placeId: posInt(r?.rootPlace?.id), name, visits: Math.max(0, Number(r?.placeVisits) || 0), updated: str(r?.updated) });
  }
  return out.sort((a, b) => (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0) || a.universeId - b.universeId);
}
export function compact(n: number): string {
  if (n < 1000) return String(Math.floor(n));
  const units: [number, string][] = [[1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [u, s] of units) if (n >= u) { const v = Math.floor((n / u) * 10) / 10; return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)}${s}`; }
  return String(n);
}
