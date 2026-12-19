// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:79560-79830 (groups v1 schemas: role, audit-log row, membership permissions), 80305-80430 (audit-log actionType enum), 82600-82760 (users list, PATCH roleId body). Only field names, enum values and request shapes; the logic is Roxtra's.
// Community Configure tools: pure logic (no DOM, no network), unit-tested in test/unit/groupadmin.test.mjs.
// Shapes: groups.roblox.com v1 roles, users, roles/{id}/users, roles/{id}/permissions, audit-log, membership (field names from the
// RoGold 2.1.2 schemas; see docs/port/specs/transactions.md "Community Configure tools"). Parsed tolerantly: unknown fields are ignored, missing ones defaulted.
import { csvCell } from "./transactions";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const posInt = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const int0 = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0; };
const str = (v: unknown) => (typeof v === "string" ? v : "");
const rows = (r: unknown): Obj[] => (isObj(r) && Array.isArray(r.data) ? (r.data as unknown[]).filter(isObj) : []);
const csv = (head: string[], body: (string | number | boolean | null)[][]) => [head, ...body].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

/** Configure page id from `?id=` (null when missing or not a positive integer). */
export function configureId(search: string): number | null { return posInt(new URLSearchParams(search).get("id")); }
/** Configure page path, with or without a locale prefix: /communities/configure, /de/groups/configure/. */
export const isConfigurePath = (p: string) => /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:groups|communities)\/configure\/?$/i.test(p);
/** Which Configure section the hash names: "#!/members" -> "members", "#!/revenue/summary" -> "revenue". */
export function configSection(hash: string): string {
  const m = /^#!?\/?([A-Za-z-]+)/.exec(hash);
  const s = (m?.[1] ?? "").toLowerCase();
  return s.startsWith("audit") ? "audit" : s;
}

// ── Roles ──
export type Role = { id: number; name: string; rank: number; members: number };
export function parseRoles(resp: unknown): Role[] {
  const list = isObj(resp) && Array.isArray(resp.roles) ? (resp.roles as unknown[]).filter(isObj) : rows(resp);
  const out: Role[] = [];
  for (const r of list) { const id = posInt(r.id); if (id) out.push({ id, name: str(r.name) || `Role ${id}`, rank: int0(r.rank), members: int0(r.memberCount) }); }
  return out.sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name));
}
/** Roles a member of rank `myRank` may hand out: above Guest (0), below their own rank. */
export const assignableRoles = (roles: Role[], myRank: number) => roles.filter((r) => r.rank > 0 && r.rank < myRank && r.rank < 255);

// ── Me (membership) ──
export type Me = { userId: number; rank: number; owner: boolean; changeRank: boolean; remove: boolean; viewAudit: boolean; spend: boolean; payouts: boolean };
export function parseMe(m: unknown, userId: number): Me | null {
  if (!isObj(m)) return null;
  const role = isObj(m.userRole) && isObj(m.userRole.role) ? m.userRole.role : null;
  const p = isObj(m.permissions) ? m.permissions : {};
  const mem = isObj(p.groupMembershipPermissions) ? p.groupMembershipPermissions : {};
  const mng = isObj(p.groupManagementPermissions) ? p.groupManagementPermissions : {};
  const eco = isObj(p.groupEconomyPermissions) ? p.groupEconomyPermissions : {};
  const rank = int0(role?.rank);
  const owner = m.isOwner === true || rank === 255;
  return { userId, rank, owner, changeRank: owner || mem.changeRank === true, remove: owner || mem.removeMembers === true,
    viewAudit: owner || mng.viewAuditLogs === true, spend: owner || eco.spendGroupFunds === true, payouts: owner || eco.viewGroupPayouts === true };
}

// ── Members ──
export type Member = { userId: number; username: string; displayName: string; roleId: number; role: string; rank: number; verified: boolean };
/** groups/{id}/users rows ({user, role}) or roles/{id}/users rows (the user itself, with `role` given by the caller). */
export function parseMembers(resp: unknown, role?: Role): Member[] {
  const out: Member[] = [];
  for (const r of rows(resp)) {
    const u = isObj(r.user) ? r.user : r;
    const rr = isObj(r.role) ? r.role : null;
    const userId = posInt(u.userId ?? u.id);
    if (!userId) continue;
    out.push({ userId, username: str(u.username ?? u.name), displayName: str(u.displayName) || str(u.username ?? u.name),
      roleId: posInt(rr?.id) ?? role?.id ?? 0, role: str(rr?.name) || role?.name || "", rank: rr ? int0(rr.rank) : role?.rank ?? 0, verified: u.hasVerifiedBadge === true });
  }
  return out;
}
/** Adds rows not seen yet (by user id), keeps the first copy. */
export function mergeMembers(a: Member[], b: Member[]): Member[] {
  const seen = new Set(a.map((m) => m.userId));
  return a.concat(b.filter((m) => !seen.has(m.userId) && (seen.add(m.userId), true)));
}
/** Text matches display name, username or id (every word); `roleId` 0 = any role. */
export function filterMembers(list: Member[], f: { q?: string; roleId?: number }): Member[] {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((m) => (!f.roleId || m.roleId === f.roleId) &&
    (!words.length || words.every((w) => `${m.displayName} ${m.username} ${m.userId}`.toLowerCase().includes(w))));
}
export const membersCsv = (list: Member[], lastOnline: Map<number, string> = new Map()) =>
  csv(["User ID", "Username", "Display name", "Role", "Rank", "Role ID", "Verified", "Last online (UTC)", "Profile"],
    list.map((m) => [m.userId, m.username, m.displayName, m.role, m.rank, m.roleId, m.verified, lastOnline.get(m.userId) ?? "", `https://www.roblox.com/users/${m.userId}/profile`]));

/** presence.roblox.com/v1/presence/users -> userId -> ISO last online (only rows that carry one). */
export function parseLastOnline(resp: unknown): Map<number, string> {
  const out = new Map<number, string>();
  const list = isObj(resp) && Array.isArray(resp.userPresences) ? (resp.userPresences as unknown[]).filter(isObj) : [];
  for (const p of list) { const id = posInt(p.userId); const t = str(p.lastOnline); if (id && t && Number.isFinite(Date.parse(t))) out.set(id, new Date(Date.parse(t)).toISOString()); }
  return out;
}

// ── Bulk actions (the guard that decides who may be touched) ──
export type BulkAction = { kind: "role"; role: Role } | { kind: "exile" };
export type BulkPlan = { ok: Member[]; skipped: { m: Member; why: string }[]; error: string };
/** Who the action will really reach. Never: yourself, anyone at or above your rank (so never the owner), members already in the
 *  target role. A role change needs the change-rank permission and a target role below your rank; exile needs remove-members. */
export function planBulk(selected: Member[], me: Me, action: BulkAction): BulkPlan {
  const plan: BulkPlan = { ok: [], skipped: [], error: "" };
  if (action.kind === "role") {
    if (!me.changeRank) return { ...plan, error: "Your role cannot change ranks in this community." };
    if (!(action.role.rank > 0 && action.role.rank < me.rank && action.role.rank < 255)) return { ...plan, error: "You can only give out roles below your own rank." };
  } else if (!me.remove) return { ...plan, error: "Your role cannot remove members from this community." };
  const seen = new Set<number>();
  for (const m of selected) {
    if (seen.has(m.userId)) continue;
    seen.add(m.userId);
    if (m.userId === me.userId) plan.skipped.push({ m, why: "you" });
    else if (m.rank >= me.rank || m.rank >= 255) plan.skipped.push({ m, why: "same or higher rank than you" });
    else if (action.kind === "role" && m.roleId === action.role.id) plan.skipped.push({ m, why: "already in that role" });
    else plan.ok.push(m);
  }
  return plan;
}
export const BULK_MAX = 500;           // members per bulk run
export const BULK_DELAY_MS = 1100;     // between two writes (about 55 a minute)

// ── Role permissions ──
const PERM_GROUPS: Record<string, string> = {
  groupPostsPermissions: "Posts", groupForumsPermissions: "Forums", groupContentModerationPermissions: "Moderation", groupMembershipPermissions: "Members",
  groupManagementPermissions: "Management", groupEconomyPermissions: "Economy", groupOpenCloudPermissions: "Open Cloud",
};
const PERM_LABELS: Record<string, string> = {
  viewStatus: "View shout", postToStatus: "Post shout", viewForums: "View forums", manageCategories: "Manage categories", createPosts: "Create posts",
  removePosts: "Remove posts", lockPosts: "Lock posts", pinPosts: "Pin posts", createComments: "Comment", removeComments: "Remove comments",
  createBugReports: "Bug reports", manageKeywordBlockList: "Manage blocked words", viewKeywordBlockList: "View blocked words", changeRank: "Change ranks",
  inviteMembers: "Accept join requests", removeMembers: "Kick members", banMembers: "Ban members", manageRelationships: "Manage allies",
  manageClan: "Manage clan", viewAuditLogs: "View audit log", bypassSlowmode: "Bypass slow mode", viewCommunityAnalytics: "View analytics",
  spendGroupFunds: "Spend funds", advertiseGroup: "Advertise", createItems: "Create items", manageItems: "Configure items", addGroupPlaces: "Add places",
  manageGroupGames: "Manage experiences", viewGroupPayouts: "View payouts", viewAnalytics: "View experience analytics",
  useCloudAuthentication: "Use API keys", administerCloudAuthentication: "Manage API keys",
};
const label = (k: string) => PERM_LABELS[k] ?? k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
/** roles/{id}/permissions -> "group.key" -> boolean (only boolean leaves). */
export function flattenPerms(resp: unknown): Record<string, boolean> {
  const p = isObj(resp) && isObj(resp.permissions) ? resp.permissions : isObj(resp) ? resp : {};
  const out: Record<string, boolean> = {};
  for (const [g, v] of Object.entries(p)) if (isObj(v)) for (const [k, b] of Object.entries(v)) if (typeof b === "boolean") out[`${g}.${k}`] = b;
  return out;
}
export type PermRow = { key: string; group: string; label: string; values: (boolean | null)[] };
/** One row per permission, one value per role (null = unknown: the role's permissions could not be read, or Roblox sent no such key for it).
 *  `onlyDiff` keeps rows with a confirmed difference (two known values that differ). */
export function permMatrix(perRole: (Record<string, boolean> | null)[], onlyDiff = false): PermRow[] {
  const keys: string[] = [];
  for (const p of perRole) if (p) for (const k of Object.keys(p)) if (!keys.includes(k)) keys.push(k);
  const out = keys.map((key) => {
    const [g, k] = key.split(".");
    return { key, group: PERM_GROUPS[g] ?? g, label: label(k ?? key), values: perRole.map((p) => p?.[key] ?? null) };
  });
  return onlyDiff ? out.filter((r) => new Set(r.values.filter((v) => v !== null)).size > 1) : out;
}
export const permCount = (p: Record<string, boolean> | null) => (p ? Object.values(p).filter(Boolean).length : 0);
export const permsCsv = (roles: Role[], matrix: PermRow[]) =>
  csv(["Area", "Permission", ...roles.map((r) => `${r.name} (${r.rank})`)], matrix.map((m) => [m.group, m.label, ...m.values.map((v) => (v === null ? "" : v ? "yes" : "no"))]));

// Agent JSON (read by scripts/agent.mjs): only the two roles the user picked, A -> B. permissions null = Roblox did not show them;
// a key missing from one role is unknown, never "off". No member data.
/** The explicit A -> B pair from the Compare / With pickers, or null (All roles, With not picked, same role, or a role that is gone). */
export function comparePair(roles: Role[], a: string, b: string): [Role, Role] | null {
  const ra = roles.find((r) => String(r.id) === a), rb = roles.find((r) => String(r.id) === b);
  return ra && rb && ra !== rb ? [ra, rb] : null;
}
export type SnapRole = { id: number; name: string; rank: number; permissions: Record<string, boolean> | null };
export type RoleSnapshot = { kind: "roxtra.roleCompare"; version: 1; takenAt: string; groupId: number; viewerId: number; from: number; to: number; roles: [SnapRole, SnapRole] };
export function roleSnapshot(groupId: number, viewerId: number, from: Role, to: Role, perms: Map<number, Record<string, boolean> | null>, at = Date.now()): RoleSnapshot {
  const one = (r: Role): SnapRole => { const p = perms.get(r.id); return { id: r.id, name: r.name, rank: r.rank, permissions: p ? { ...p } : null }; };
  return { kind: "roxtra.roleCompare", version: 1, takenAt: new Date(at).toISOString(), groupId, viewerId, from: from.id, to: to.id, roles: [one(from), one(to)] };
}

// ── Audit log ──
export const AUDIT_TYPES = [
  "ChangeRank", "RemoveMember", "AcceptJoinRequest", "DeclineJoinRequest", "BanMember", "UnbanMember", "PostStatus", "DeletePost", "SpendGroupFunds",
  "ConfigureItems", "CreateItems", "ConfigureGroupAsset", "CreateGroupAsset", "UpdateGroupAsset", "ConfigureGroupGame", "CreateGamePass",
  "CreateGroupDeveloperProduct", "CreateBadge", "ConfigureBadge", "SavePlace", "PublishPlace", "AddGroupPlace", "RemoveGroupPlace",
  "UpdateRolesetRank", "UpdateRolesetData", "UpdateRoleSetPermissions", "CreateRoleset", "DeleteRoleset", "AssignRole", "UnassignRole",
  "SendAllyRequest", "AcceptAllyRequest", "DeclineAllyRequest", "DeleteAlly", "CreateEnemy", "DeleteEnemy", "ChangeOwner", "Rename",
  "ChangeDescription", "UpdateGroupIcon", "UpdateGroupSecuritySettings", "JoinGroup", "LeaveGroup", "Lock", "Unlock", "BuyAd",
  "PublishAnnouncement", "DeleteAnnouncement", "DeleteForumPost", "DeleteForumComment", "AdjustCurrencyAmounts",
] as const;
export const auditLabel = (t: string) => t.replace(/Roleset|RoleSet/g, "Role").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

export type AuditRow = { at: number; actorId: number; actor: string; actorRole: string; type: string; text: string };
const short = (v: unknown): string => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
/** Flat "Key: value" text of an audit description (Roblox's object differs per action type). */
export function describe(d: unknown): string {
  if (!isObj(d)) return short(d);
  return Object.entries(d).filter(([, v]) => v !== null && v !== "" && v !== undefined)
    .map(([k, v]) => `${k.replace(/([a-z])([A-Z])/g, "$1 $2")}: ${short(v)}`).join("; ").slice(0, 400);
}
export function parseAudit(resp: unknown): AuditRow[] {
  const out: AuditRow[] = [];
  for (const r of rows(resp)) {
    const at = Date.parse(str(r.created));
    if (!Number.isFinite(at)) continue;
    const a = isObj(r.actor) ? r.actor : {};
    const u = isObj(a.user) ? a.user : {};
    const role = isObj(a.role) ? a.role : {};
    out.push({ at, actorId: posInt(u.userId ?? u.id) ?? 0, actor: str(u.username ?? u.name) || str(u.displayName), actorRole: str(role.name), type: str(r.actionType), text: describe(r.description) });
  }
  return out;
}
/** Every word must match the actor, role, action or description; from/to are inclusive YYYY-MM-DD (local day). */
export function filterAudit(list: AuditRow[], f: { q?: string; type?: string; from?: string; to?: string; dayOf?: (ms: number) => string }): AuditRow[] {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const day = f.dayOf ?? ((ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  return list.filter((r) => {
    if (f.type && r.type !== f.type) return false;
    if (f.from || f.to) { const k = day(r.at); if (f.from && k < f.from) return false; if (f.to && k > f.to) return false; }
    if (!words.length) return true;
    const hay = `${r.actor} ${r.actorId} ${r.actorRole} ${r.type} ${auditLabel(r.type)} ${r.text}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
export const auditCsv = (list: AuditRow[]) =>
  csv(["Date (UTC)", "Actor ID", "Actor", "Actor role", "Action", "Details"], list.map((r) => [new Date(r.at).toISOString(), r.actorId, r.actor, r.actorRole, r.type, r.text]));
/** Count per action type, biggest first. */
export function auditCounts(list: AuditRow[]): { type: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of list) m.set(r.type, (m.get(r.type) ?? 0) + 1);
  return [...m].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}
