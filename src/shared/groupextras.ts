// Adapted from RoValra (GPL-3.0) features/groups/Antibots.js, hiddenGroupGames.js, placevisits.js, groupFundsPill.js, bulkLeave.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Pure logic for the group tools (no DOM, no network) so it can be unit tested. See content/groupextras.ts.

/** Group id from a roblox.com path (also /communities/ and a leading locale like /en/). Configure pages and lists return null. */
export function groupIdFromPath(pathname: string): number | null {
  const m = pathname.match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:groups|communities)\/(\d+)(?:[/?#]|$)/i);
  return m ? Number(m[1]) : null;
}
/** The "my communities" list page, where bulk leave lives. */
export const isGroupListPath = (pathname: string) => /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:groups|communities)\/?$/i.test(pathname);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Oct 31, 2014" in UTC, or "" for a missing/invalid date. */
export function fmtDate(iso: string | undefined | null): string {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return "";
  return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}, ${t.getUTCFullYear()}`;
}

// ── Place visits ─────────────────────────────────────────────────────────────
export type GroupGame = {
  id: number; name: string; created?: string; updated?: string; placeVisits?: number;
  rootPlace?: { id: number };
};
export const totalVisits = (games: GroupGame[]) => games.reduce((n, g) => n + (Number(g.placeVisits) || 0), 0);

// ── Hidden games ─────────────────────────────────────────────────────────────
/** Games in the "all" list that the public list does not contain. */
export function hiddenOnly(all: GroupGame[], pub: GroupGame[]): GroupGame[] {
  const pubIds = new Set(pub.map((g) => g.id));
  return all.filter((g) => !pubIds.has(g.id));
}
export type GameStats = { up: number; down: number; playing: number; updated: string };
export type GameSort = "updated" | "name" | "visits" | "ratio" | "likes" | "players";
/** Like ratio in whole percent, 0 when there are no votes. */
export const likeRatio = (s?: Pick<GameStats, "up" | "down">) => (s && s.up + s.down > 0 ? Math.round((s.up / (s.up + s.down)) * 100) : 0);
export function sortGames(games: GroupGame[], stats: Map<number, GameStats>, sort: GameSort, desc = true): GroupGame[] {
  const key = (g: GroupGame): number | string => {
    const s = stats.get(g.id);
    switch (sort) {
      case "name": return g.name.toLowerCase();
      case "visits": return Number(g.placeVisits) || 0;
      case "ratio": return likeRatio(s);
      case "likes": return s?.up ?? 0;
      case "players": return s?.playing ?? 0;
      default: return new Date(s?.updated ?? g.updated ?? 0).getTime() || 0;
    }
  };
  const dir = desc ? -1 : 1;
  return [...games].sort((a, b) => {
    const ka = key(a), kb = key(b);
    const c = typeof ka === "string" ? ka.localeCompare(kb as string) : (ka as number) - (kb as number);
    return c * dir || a.id - b.id;
  });
}

// ── Funds ────────────────────────────────────────────────────
export type Membership = {
  permissions?: { groupEconomyPermissions?: { spendGroupFunds?: boolean; viewGroupPayouts?: boolean } } | null;
};
/** Roblox only shows funds to members with the spend or payout-view permission. */
export const canSeeFunds = (m: Membership | null | undefined) =>
  !!(m?.permissions?.groupEconomyPermissions?.spendGroupFunds || m?.permissions?.groupEconomyPermissions?.viewGroupPayouts);

// ── Suspicious-member flagging (read-only) ───────────────────────────────────
export type GroupMember = { user: { userId: number; username: string; displayName: string }; role: { id: number; name: string; rank: number } };
export type FlaggedMember = GroupMember & { score: number; nameCount: number; avatarGroup: number };

/** Ids of the entry-level roles: every role sharing the lowest rank above guest (0). Some groups have several at the same rank, and new joiners land in any of them. */
export function baseRoleIds(roles: { id: number; rank: number }[]): Set<number> {
  const real = roles.filter((r) => r.rank > 0);
  if (!real.length) return new Set();
  const min = Math.min(...real.map((r) => r.rank));
  return new Set(real.filter((r) => r.rank === min).map((r) => r.id));
}

// The image half (hash, distance, clusters) is shared with the game page's bot chip: see bots.ts.
export { dHash, hashDistance as hamming, similarClusters } from "./bots";

const nameScore = (n: number) => (n >= 25 ? 60 : n >= 10 ? 50 : n >= 4 ? 35 : n >= 2 ? 20 : 0);
const avatarScore = (n: number) => (n >= 10 ? 40 : n >= 5 ? 30 : n >= 3 ? 15 : n >= 2 ? 10 : 0);
/**
 * Score = repeated display name (up to 60) + near-identical headshots (up to 40), capped at 100.
 * Only members scoring `minScore` or more are returned, highest first. Same weights as RoValra's Anti-bots scan.
 */
export function scoreMembers(members: GroupMember[], clusters: number[][], minScore = 20): FlaggedMember[] {
  const names = new Map<string, number>();
  for (const m of members) names.set(m.user.displayName, (names.get(m.user.displayName) ?? 0) + 1);
  const cluster = new Map<number, number>();
  for (const c of clusters) for (const id of c) cluster.set(id, c.length);
  return members
    .map((m) => {
      const nameCount = names.get(m.user.displayName) ?? 0, avatarGroup = cluster.get(m.user.userId) ?? 0;
      return { ...m, nameCount, avatarGroup, score: Math.min(nameScore(nameCount) + avatarScore(avatarGroup), 100) };
    })
    .filter((m) => m.score >= minScore)
    .sort((a, b) => b.score - a.score || a.user.userId - b.user.userId);
}

// ── Bulk leave ───────────────────────────────────────────────────────────────
export type RoleRow = { group: { id: number; name: string }; role: { rank: number; name?: string } };
export type LeaveCandidate = { id: number; name: string; role: string };
/** Communities the viewer may leave: everything except the ones they own (rank 255, Roblox refuses those). */
export function leaveCandidates(rows: RoleRow[]): LeaveCandidate[] {
  return rows
    .filter((r) => r?.group && r.role && r.role.rank !== 255)
    .map((r) => ({ id: r.group.id, name: r.group.name, role: r.role.name ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
}
/** The ids that will be left, only ever from the candidate list (so an owned group can never slip in). */
export function resolveLeave(selected: Iterable<number>, candidates: LeaveCandidate[]): LeaveCandidate[] {
  const want = new Set(selected);
  return candidates.filter((c) => want.has(c.id));
}
