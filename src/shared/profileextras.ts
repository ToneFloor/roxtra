// Pure logic for the "Roxtra details" profile card (no DOM, no network), so it can be unit tested.
// Adapted from RoValra (GPL-3.0) content/core/apis/users.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/friends/friendsSince.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/friends/mutualFriends.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/profileNotes.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/socialLinks.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/creatorStats.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/profile/header/lastplayed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.

// ── Roblox profile-insights (apis.roblox.com/profile-insights-api/v1/multiProfileInsights) ──────────
// insightCase numbers are Roblox's own (the same ones Roblox's website reads).
export const INSIGHT = { MUTUAL: 1, ORIGIN: 2, FRIENDSHIP_AGE: 4, AGE_VERIFIED: 5, ACCOUNT_CREATED: 6, PLAYED_TOGETHER: 8 } as const;
export const STRATEGY = { TC: "tc_info_boost", PROFILE: "profile_info_boost" } as const;

export const insightsBody = (ids: number[], rankingStrategy: string) => ({ userIds: ids.map(String), rankingStrategy });

export type Mutual = { id: number; name: string };
export type Insights = {
  mutual: Mutual[];
  friendsSince: number | null;      // ms epoch
  ageBand: string | null;           // e.g. "18+" (Roblox's verified age band label)
  accountCreated: number | null;    // ms epoch
  playedTogether: { have: boolean; universeId: number | null } | null;
};
export const EMPTY_INSIGHTS: Insights = { mutual: [], friendsSince: null, ageBand: null, accountCreated: null, playedTogether: null };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const secondsToMs = (v: unknown): number | null => {
  const n = Number(isObj(v) ? v.seconds : NaN);
  return Number.isFinite(n) && n > 0 ? n * 1000 : null;
};

/** Pick the target user's insights out of Roblox's response and tolerate any missing/garbled piece. */
export function parseInsights(resp: unknown, userId: number): Insights {
  const out: Insights = { ...EMPTY_INSIGHTS, mutual: [] };
  if (!isObj(resp) || !Array.isArray(resp.userInsights)) return out;
  const entry = (resp.userInsights as unknown[]).find((e) => isObj(e) && String(e.targetUser) === String(userId));
  if (!isObj(entry) || !Array.isArray(entry.profileInsights)) return out;
  for (const raw of entry.profileInsights as unknown[]) {
    if (!isObj(raw)) continue;
    switch (raw.insightCase) {
      case INSIGHT.MUTUAL: {
        const m = isObj(raw.mutualFriendInsight) && isObj(raw.mutualFriendInsight.mutualFriends) ? raw.mutualFriendInsight.mutualFriends : {};
        out.mutual = Object.entries(m)
          .map(([id, v]) => {
            const o = isObj(v) ? v : {};
            return { id: Number(id), name: String(o.displayName || o.username || o.name || "") };
          })
          .filter((x) => Number.isSafeInteger(x.id) && x.id > 0);
        break;
      }
      case INSIGHT.FRIENDSHIP_AGE:
        if (isObj(raw.friendshipAgeInsight)) out.friendsSince = secondsToMs(raw.friendshipAgeInsight.friendsSinceDateTime);
        break;
      case INSIGHT.AGE_VERIFIED:
        if (isObj(raw.userAgeVerifiedInsight) && typeof raw.userAgeVerifiedInsight.verifiedAgeBandLabel === "string" && raw.userAgeVerifiedInsight.verifiedAgeBandLabel)
          out.ageBand = raw.userAgeVerifiedInsight.verifiedAgeBandLabel;
        break;
      case INSIGHT.ACCOUNT_CREATED:
        if (isObj(raw.accountCreationDateInsight)) out.accountCreated = secondsToMs(raw.accountCreationDateInsight.accountCreatedDateTime);
        break;
      case INSIGHT.PLAYED_TOGETHER:
        if (isObj(raw.playedTogetherInsight)) {
          const u = Number(raw.playedTogetherInsight.mostFrequentUniverseId);
          out.playedTogether = { have: raw.playedTogetherInsight.havePlayedTogether === true, universeId: Number.isSafeInteger(u) && u > 0 ? u : null };
        }
        break;
    }
  }
  return out;
}

// ── Private notes (local storage only) ───────────────────────────────────────────────────────────
export const MAX_NOTE = 256;
export type NotesMap = Record<string, string>;

export function normalizeNote(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/\r\n?/g, "\n").trim().slice(0, MAX_NOTE);
}
export function normalizeNotes(v: unknown): NotesMap {
  if (!isObj(v)) return {};
  const out: NotesMap = {};
  for (const [k, val] of Object.entries(v)) { const n = normalizeNote(val); if (n && /^\d+$/.test(k)) out[k] = n; }
  return out;
}
/** Returns a NEW map; an empty note removes the entry. Never touches other users' notes. */
export function withNote(map: NotesMap, userId: number, note: string): NotesMap {
  const next = { ...map };
  const n = normalizeNote(note);
  if (n) next[String(userId)] = n; else delete next[String(userId)];
  return next;
}

// ── Social links (Roblox profile-platform "About" component) ─────────────────────────────────────
const SOCIAL: [string, string][] = [["facebook", "Facebook"], ["x", "X"], ["twitter", "Twitter"], ["youtube", "YouTube"], ["twitch", "Twitch"], ["guilded", "Guilded"], ["discord", "Discord"]];
export type SocialLink = { type: string; label: string; url: string; text: string };

export function parseSocialLinks(data: unknown): SocialLink[] {
  const about = isObj(data) && isObj(data.components) && isObj(data.components.About) ? data.components.About : null;
  const links = about && isObj(about.socialLinks) ? about.socialLinks : null;
  if (!links) return [];
  const seen = new Set<string>();
  const out: SocialLink[] = [];
  for (const [type, label] of SOCIAL) {
    const l = links[type];
    if (!isObj(l) || typeof l.url !== "string" || !l.url) continue;
    let u: URL;
    try { u = new URL(l.url); } catch { continue; }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue; // never javascript:, data: ...
    if (seen.has(u.href)) continue;
    seen.add(u.href);
    out.push({ type, label, url: u.href, text: typeof l.target === "string" && l.target ? l.target.slice(0, 40) : label });
  }
  return out;
}

// ── Creator stats ────────────────────────────────────────────────────────────────────────────────
export type GameStat = { playing?: unknown; visits?: unknown };
const nonNeg = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };

export function aggregateGames(games: GameStat[]): { count: number; playing: number; visits: number } {
  let playing = 0, visits = 0;
  for (const g of games) { playing += nonNeg(g?.playing); visits += nonNeg(g?.visits); }
  return { count: games.length, playing, visits };
}

export const OWNER_RANK = 255;
export type Membership = { group?: { id?: number; memberCount?: number; owner?: { userId?: number; id?: number } | null }; role?: { rank?: number } };
/** Communities the user owns (owner rank 255, or listed as the owner), de-duplicated, with the summed member count. */
export function ownedCommunities(memberships: Membership[], userId: number): { count: number; members: number } {
  const seen = new Set<number>();
  let members = 0;
  for (const m of memberships) {
    const gid = Number(m?.group?.id);
    if (!Number.isSafeInteger(gid) || seen.has(gid)) continue;
    const ownerId = Number(m.group?.owner?.userId ?? m.group?.owner?.id);
    if (Number(m.role?.rank) !== OWNER_RANK && ownerId !== userId) continue;
    seen.add(gid);
    members += nonNeg(m.group?.memberCount);
  }
  return { count: seen.size, members };
}

// ── Formatting ───────────────────────────────────────────────────────────────────────────────────
/** 999 -> "999", 1234 -> "1.2K", 999999 -> "1M" (rounds up to the next unit instead of "1000K"). */
export function compact(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0";
  if (n < 1000) return String(Math.round(n));
  const units: [number, string][] = [[1e9, "B"], [1e6, "M"], [1e3, "K"]]; // largest first
  for (let i = 0; i < units.length; i++) {
    const [size, suffix] = units[i];
    if (n < size) continue;
    const v = Math.round((n / size) * 10) / 10;
    if (v >= 1000 && i > 0) return `1${units[i - 1][1]}`; // 999,999 -> "1M", not "1000K"
    return `${Number.isInteger(v) ? v : v.toFixed(1)}${suffix}`;
  }
  return String(n);
}

/** "3y 2m", "5m 3d", "12d", "today". Calendar-approximate (365/30 days), good enough for a badge. */
export function spanLabel(fromMs: number, nowMs: number): string {
  const days = Math.floor((nowMs - fromMs) / 86_400_000);
  if (!Number.isFinite(days) || days < 0) return "";
  if (days < 1) return "today";
  const y = Math.floor(days / 365), m = Math.floor((days % 365) / 30), d = (days % 365) % 30;
  if (y > 0) return m ? `${y}y ${m}m` : `${y}y`;
  if (m > 0) return d ? `${m}m ${d}d` : `${m}m`;
  return `${d}d`;
}
