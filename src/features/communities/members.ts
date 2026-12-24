// Roles, members, the viewer's own rights, and who a bulk action may reach. In doubt nobody is touched.
import { byName } from "../../core/format";
import { csv } from "./format";
import { count, hasWords, id, isObj, obj, rows, str, time, type Obj } from "./parse";

/** `members` null: Roblox did not say. */
export type Role = { readonly id: number; readonly name: string; readonly rank: number; readonly members: number | null };
export type Me = { readonly userId: number; readonly rank: number; readonly owner: boolean; readonly changeRank: boolean; readonly remove: boolean; readonly viewAudit: boolean; readonly money: boolean };
/** `rank` 0: not known, a real member has 1 or more. */
export type Member = { readonly userId: number; readonly username: string; readonly displayName: string; readonly roleId: number; readonly role: string; readonly rank: number; readonly verified: boolean };
export type Action = { readonly kind: "role"; readonly role: Role } | { readonly kind: "exile" };
/** `error` "": the plan stands, and `ok` is exactly who is reached. */
export type Plan = { readonly ok: readonly Member[]; readonly skipped: readonly { readonly m: Member; readonly why: string }[]; readonly error: string };

export const BULK_MAX = 300; // the confirm lists every name: more than this nobody reads
export const BULK_GAP = 1200; // ms: time to press Stop between two people, and a full run ends in 6 minutes
const OWNER = 255;

const rankOf = (v: unknown): number => Math.floor(count(v) ?? 0);
function roleOf(r: Obj): Role | null {
  const n = id(r["id"]), name = str(r["name"]);
  return n ? { id: n, name: name.trim() ? name : `Role ${n}`, rank: rankOf(r["rank"]), members: count(r["memberCount"]) } : null;
}

export function parseRoles(raw: unknown): Role[] {
  const { roles } = obj(raw), found: Role[] = [];
  for (const row of rows(Array.isArray(roles) ? { data: roles } : raw)) { const role = roleOf(row); if (role) found.push(role); }
  return found.sort((x, y) => x.rank === y.rank ? byName(x.name, y.name) : y.rank - x.rank);
}
/** Below the giver's own rank, and never Guest or the owner. */
const mayGive = (giver: number, { rank }: Role): boolean => rank > 0 && rank < Math.min(giver, OWNER);
/** The roles somebody of this rank may hand out. */
export const assignable = (roles: readonly Role[], rank: number): Role[] => roles.filter((role) => mayGive(rank, role));
/** Where new members land: every role on the lowest rank, since Roblox does not always take the first. */
export function entryRoles(roles: readonly { readonly id: number; readonly rank: number }[]): Set<number> {
  const entry = new Set<number>();
  let lowest = Infinity;
  for (const role of roles) {
    if (!(role.rank > 0) || role.rank > lowest) continue;
    if (role.rank < lowest) { lowest = role.rank; entry.clear(); }
    entry.add(role.id);
  }
  return entry;
}

export function parseMe(raw: unknown, userId: number): Me | null {
  if (!isObj(raw)) return null;
  const { isOwner, userRole, permissions } = raw, { groupMembershipPermissions, groupManagementPermissions, groupEconomyPermissions } = obj(permissions);
  const people = obj(groupMembershipPermissions), community = obj(groupManagementPermissions), economy = obj(groupEconomyPermissions);
  const rank = rankOf(obj(obj(userRole)["role"])["rank"]), owner = isOwner === true || rank === OWNER;
  const allowed = (...sent: unknown[]) => owner || sent.includes(true); // exactly true: "true" or 1 is no right
  return {
    userId, rank, owner, viewAudit: allowed(community["viewAuditLogs"]), money: allowed(economy["spendGroupFunds"], economy["viewGroupPayouts"]),
    changeRank: allowed(people["changeRank"]), remove: allowed(people["removeMembers"]),
  };
}

const NO_ROLE = { id: 0, name: "", rank: 0 };
/** `of`: the role that was asked for. Those rows are the users themselves and name no role. */
export function parseMembers(raw: unknown, of?: Role): Member[] {
  const found: Member[] = [];
  for (const row of rows(raw)) {
    const person = obj("user" in row ? row["user"] : row), userId = id(person["userId"]) || id(person["id"]);
    if (!userId) continue;
    const username = str(person["username"]) || str(person["name"]), role = roleOf(obj(row["role"])) ?? of ?? NO_ROLE; // whole from one of them, never mixed
    found.push({ userId, username, displayName: str(person["displayName"]) || username, roleId: role.id, role: role.name, rank: role.rank, verified: person["hasVerifiedBadge"] === true });
  }
  return found;
}

/** The same user once: the first record stays. */
export function mergeMembers(a: readonly Member[], b: readonly Member[]): Member[] {
  const byId = new Map<number, Member>();
  for (const list of [a, b]) for (const m of list) if (!byId.has(m.userId)) byId.set(m.userId, m);
  return [...byId.values()];
}
export const filterMembers = (list: readonly Member[], { q, roleId }: { q?: string; roleId?: number }): Member[] =>
  list.filter((m) => (!roleId || m.roleId === roleId) && (!q || hasWords(`${m.displayName}\n${m.username}\n${m.userId}`, q)));

/** User id to ISO time. Who has no readable time is not in it. */
export function parseOnline(raw: unknown): Map<number, string> {
  const seen = new Map<number, string>(), { userPresences: data } = obj(raw);
  for (const { userId, lastOnline } of rows({ data })) {
    const who = id(userId), ms = time(lastOnline);
    if (who && ms !== null && ms > 0) seen.set(who, new Date(ms).toISOString()); // the year 1 is an empty date, not a visit
  }
  return seen;
}

/** What a person reads first, the numbers last. */
export function membersCsv(list: readonly Member[], online?: ReadonlyMap<number, string>): string {
  const lines = list.map((m) => {
    const page = `https://www.roblox.com/users/${m.userId}/profile`;
    return [m.displayName, m.username, m.role, m.rank || null, m.verified, online?.get(m.userId), page, m.userId, m.roleId || null];
  });
  return csv(["Name", "User name", "Role name", "Role rank", "Verified badge", "Last seen (UTC)", "Profile link", "ID of user", "ID of role"], lines);
}

/** What stops the whole action, "" for nothing. */
function barred(me: Me, role: Role | null): string {
  if (!role) return me.remove ? "" : "You can't exile members from this community";
  if (!me.changeRank) return "You can't change roles in this community";
  return mayGive(me.rank, role) ? "" : "You can't give anyone this role";
}
/** Why this member is left alone, "" when they are reached. Without a role: whatever the action is. */
export function spared(m: Member, me: Me, role: Role | null = null): string {
  if (m.userId === me.userId) return "your own account";
  if (!(m.rank >= 1)) return "rank unclear";
  if (!(m.rank < Math.min(me.rank, OWNER))) return "not ranked below you";
  return role && role.id === m.roleId ? "no role change needed" : "";
}
export function planBulk(picked: readonly Member[], me: Me, action: Action): Plan {
  const role = action.kind === "role" ? action.role : null;
  const judged = mergeMembers(picked, []).map((m) => ({ m, why: spared(m, me, role) }));
  const reached = judged.filter((j) => !j.why).map((j) => j.m);
  const error = barred(me, role) || (reached.length > BULK_MAX ? `You can't change more than ${BULK_MAX} members at once` : "");
  return error ? { ok: [], skipped: [], error } : { ok: reached, skipped: judged.filter((j) => j.why), error };
}

/** "#!/revenue/summary" to "revenue". Roblox writes both auditLog and audit-log. */
export function configSection(hash: string): string {
  const [first = ""] = hash.toLowerCase().replace(/^[#!/]+/, "").split(/[/?&#]/);
  return first.startsWith("audit") ? "audit" : first;
}
