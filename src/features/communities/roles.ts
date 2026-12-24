// What each role may do, side by side, and the report on two roles for agents.
import { csv } from "./format";
import type { Role } from "./members";
import { isObj, obj, words } from "./parse";
import type { RoleSnapshot, SnapRole } from "./public";

/** "groupMembershipPermissions.changeRank": true. What Roblox did not send is not in it. */
export type Perms = Readonly<Record<string, boolean>>;
/** `values`: one per role, null: unknown. */
export type PermRow = { readonly key: string; readonly group: string; readonly label: string; readonly values: readonly (boolean | null)[] };

const AREAS = new Map([
  ["groupContentModerationPermissions", "Moderation"], ["groupEconomyPermissions", "Money"], ["groupForumsPermissions", "Forums"], ["groupManagementPermissions", "Community"],
  ["groupMembershipPermissions", "Members"], ["groupOpenCloudPermissions", "Open Cloud"], ["groupPostsPermissions", "Posts"],
]);
const LABELS = new Map([
  ["addGroupPlaces", "Add places"], ["administerCloudAuthentication", "Control API keys"], ["advertiseGroup", "Advertise community"],
  ["banMembers", "Ban members"], ["bypassSlowmode", "Skip slow mode"],
  ["changeRank", "Change roles"], ["createBugReports", "Create bug reports"], ["createComments", "Write comments"], ["createItems", "Create items"], ["createPosts", "Write posts"],
  ["inviteMembers", "Answer join requests"],
  ["lockPosts", "Lock posts"],
  ["manageCategories", "Manage forum categories"], ["manageClan", "Manage clan"], ["manageGroupGames", "Manage games"], ["manageItems", "Manage items"], ["manageKeywordBlockList", "Edit forbidden words"], ["manageRelationships", "Manage allies and enemies"],
  ["pinPosts", "Pin posts"], ["postToStatus", "Post a shout"],
  ["removeComments", "Delete comments"], ["removeMembers", "Exile members"], ["removePosts", "Delete posts"],
  ["spendGroupFunds", "Spend funds"],
  ["useCloudAuthentication", "Use API keys"],
  ["viewAnalytics", "View game statistics"], ["viewAuditLogs", "View audit log"], ["viewCommunityAnalytics", "View community analytics"], ["viewForums", "View forums"], ["viewGroupPayouts", "View payouts"], ["viewKeywordBlockList", "View forbidden words"], ["viewStatus", "Read shout"],
]);

export function flatten(raw: unknown): Perms {
  const answer = obj(raw), { permissions } = answer, said: Record<string, boolean> = {};
  for (const [area, may] of Object.entries(isObj(permissions) ? permissions : answer)) {
    for (const [name, on] of Object.entries(obj(may))) if (on === true || on === false) said[`${area}.${name}`] = on;
  }
  return said;
}

/** Yes for one and no for another. Unknown is no difference. */
export function differs({ values }: PermRow): boolean {
  const known = values.filter((v) => v !== null);
  return known.some((v) => v !== known[0]);
}
export function matrix(perRole: readonly (Perms | null)[], onlyDiff = false): PermRow[] {
  const cells = new Map<string, (boolean | null)[]>(), table: PermRow[] = [];
  perRole.forEach((perms, column) => {
    for (const [key, on] of Object.entries(perms ?? {})) {
      let line = cells.get(key);
      if (!line) cells.set(key, line = perRole.map(() => null)); // unknown until a role says it
      line[column] = on;
    }
  });
  for (const [key, values] of cells) {
    const dot = key.indexOf("."), area = key.slice(0, dot), name = key.slice(dot + 1);
    const row: PermRow = { key, group: AREAS.get(area) ?? area, label: LABELS.get(name) ?? words(name), values };
    if (!onlyDiff || differs(row)) table.push(row);
  }
  return table;
}
export function countOn(p: Perms | null): number {
  let on = 0;
  for (const key in p) if (p[key]) on++;
  return on;
}

const SAID = new Map<boolean | null, string>([[true, "Yes"], [false, "No"]]); // unknown has no word: an empty cell
export function permsCsv(roles: readonly Role[], m: readonly PermRow[]): string {
  const head = ["Area", "Permission"];
  for (const { name, rank } of roles) head.push(`${name} (rank ${rank})`); // two roles can have one name
  return csv(head, m.map(({ group, label, values }) => [group, label, ...values.map((v) => SAID.get(v))]));
}

/** Two different roles by the values of two select boxes, in the order picked. */
export function pair(roles: readonly Role[], a: string, b: string): [Role, Role] | null {
  const byId = new Map(roles.map((role) => [String(role.id), role])), first = byId.get(a), second = byId.get(b);
  return !first || !second || a === b ? null : [first, second];
}

/** A copy, since the map goes on changing. */
const pictured = ({ id, name, rank }: Role, now: Perms | null = null): SnapRole => ({ id, name, rank, permissions: now && { ...now } });
/** scripts/agent.mjs and the MCP helper read this form and refuse any other. */
export function snapshot(groupId: number, viewerId: number, from: Role, to: Role, perms: ReadonlyMap<number, Perms | null>, at = Date.now()): RoleSnapshot {
  const roles: RoleSnapshot["roles"] = [pictured(from, perms.get(from.id)), pictured(to, perms.get(to.id))];
  return { kind: "roxtra.roleCompare", version: 1, takenAt: new Date(at).toISOString(), groupId, viewerId, from: from.id, to: to.id, roles };
}
