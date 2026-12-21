// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:79560-79830 (membership permissions). Only field names; the logic and labels are Roxtra's.
// Role permissions side by side, and the report for agents.
import { csv } from "./format";
import type { Role } from "./members";
import { isObj, obj } from "./parse";
import type { RoleSnapshot, SnapRole } from "./public.shared";

const AREAS: Readonly<Record<string, string>> = {
  groupPostsPermissions: "Posts", groupForumsPermissions: "Forums", groupContentModerationPermissions: "Moderation", groupMembershipPermissions: "Members",
  groupManagementPermissions: "Management", groupEconomyPermissions: "Economy", groupOpenCloudPermissions: "Open Cloud",
};
const LABELS: Readonly<Record<string, string>> = {
  viewStatus: "View shout", postToStatus: "Post shout", viewForums: "View forums", manageCategories: "Manage categories", createPosts: "Create posts",
  removePosts: "Remove posts", lockPosts: "Lock posts", pinPosts: "Pin posts", createComments: "Comment", removeComments: "Remove comments",
  createBugReports: "Bug reports", manageKeywordBlockList: "Manage blocked words", viewKeywordBlockList: "View blocked words", changeRank: "Change ranks",
  inviteMembers: "Accept join requests", removeMembers: "Kick members", banMembers: "Ban members", manageRelationships: "Manage allies",
  manageClan: "Manage clan", viewAuditLogs: "View audit log", bypassSlowmode: "Bypass slow mode", viewCommunityAnalytics: "View analytics",
  spendGroupFunds: "Spend funds", advertiseGroup: "Advertise", createItems: "Create items", manageItems: "Configure items", addGroupPlaces: "Add places",
  manageGroupGames: "Manage experiences", viewGroupPayouts: "View payouts", viewAnalytics: "View experience analytics",
  useCloudAuthentication: "Use API keys", administerCloudAuthentication: "Manage API keys",
};
const words = (k: string) => k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

export type Perms = Readonly<Record<string, boolean>>;
/** roles/{id}/permissions as "area.key": on or off. */
export function flatten(raw: unknown): Perms {
  const all = isObj(obj(raw)["permissions"]) ? obj(obj(raw)["permissions"]) : obj(raw);
  return Object.fromEntries(Object.entries(all).flatMap(([area, v]) => Object.entries(obj(v)).flatMap(([k, on]) => (typeof on === "boolean" ? [[`${area}.${k}`, on] as const] : []))));
}
export type PermRow = { readonly key: string; readonly group: string; readonly label: string; /** null: unknown, never "no". */ readonly values: readonly (boolean | null)[] };
export const differs = (r: PermRow): boolean => r.values.includes(true) && r.values.includes(false);
export function matrix(perRole: readonly (Perms | null)[], onlyDiff = false): PermRow[] {
  const all = [...new Set(perRole.flatMap((p) => Object.keys(p ?? {})))].map((key) => {
    const [area = "", k = key] = key.split(".");
    return { key, group: AREAS[area] ?? area, label: LABELS[k] ?? words(k), values: perRole.map((p) => p?.[key] ?? null) };
  });
  return onlyDiff ? all.filter(differs) : all;
}
export const countOn = (p: Perms | null): number => Object.values(p ?? {}).filter(Boolean).length;
export const permsCsv = (roles: readonly Role[], m: readonly PermRow[]): string =>
  csv(["Area", "Permission", ...roles.map((r) => `${r.name} (${r.rank})`)], m.map((r) => [r.group, r.label, ...r.values.map((v) => (v === null ? "" : v ? "yes" : "no"))]));

/** The two picked roles in picked order. null: not two different roles that exist. */
export function pair(roles: readonly Role[], a: string, b: string): [Role, Role] | null {
  const x = roles.find((r) => String(r.id) === a), y = roles.find((r) => String(r.id) === b);
  return x && y && x !== y ? [x, y] : null;
}
/** Read by mcp and scripts/agent.mjs: the format may not change. */
export function snapshot(groupId: number, viewerId: number, from: Role, to: Role, perms: ReadonlyMap<number, Perms | null>, at = Date.now()): RoleSnapshot {
  const one = (r: Role): SnapRole => { const p = perms.get(r.id); return { id: r.id, name: r.name, rank: r.rank, permissions: p ? { ...p } : null }; };
  return { kind: "roxtra.roleCompare", version: 1, takenAt: new Date(at).toISOString(), groupId, viewerId, from: from.id, to: to.id, roles: [one(from), one(to)] };
}
