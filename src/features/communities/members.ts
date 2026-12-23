// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:79560-79830 (groups v1 schemas: role, membership permissions), 82600-82760 (users list, PATCH roleId body). Only field names and request shapes; the logic is Roxtra's.
// Members, roles and what the viewer may do, for the Configure tools and the member check. No page, no network.
import { byName } from "../../core/format";
import { csv } from "./format";
import { count, hasWords, id, isObj, obj, rows, str, time } from "./parse";

export type Role = { readonly id: number; readonly name: string; readonly rank: number; /** null: unknown. */ readonly members: number | null };
const role = (r: Record<string, unknown>): Role => ({ id: id(r["id"]), name: str(r["name"]) || `Role ${id(r["id"])}`, rank: Math.floor(count(r["rank"]) ?? 0), members: count(r["memberCount"]) });
/** Highest rank first. */
export function parseRoles(raw: unknown): Role[] {
  const list = obj(raw)["roles"];
  return (Array.isArray(list) ? list.filter(isObj) : rows(raw)).filter((r) => id(r["id"])).map(role).sort((a, b) => b.rank - a.rank || byName(a.name, b.name));
}
/** Roles someone of this rank may hand out: not Guest (0), below their own, never the owner's. */
export const assignable = (roles: readonly Role[], rank: number): Role[] => roles.filter((r) => r.rank > 0 && r.rank < rank && r.rank < 255);
/** Every role on the lowest rank above Guest: there can be several, and new members land in any of them. */
export const entryRoles = (roles: readonly { readonly id: number; readonly rank: number }[]): Set<number> => {
  const real = roles.filter((r) => r.rank > 0), low = Math.min(...real.map((r) => r.rank));
  return new Set(real.filter((r) => r.rank === low).map((r) => r.id));
};

export type Me = { readonly userId: number; readonly rank: number; readonly owner: boolean; readonly changeRank: boolean; readonly remove: boolean; readonly viewAudit: boolean; readonly money: boolean };
/** groups/{id}/membership. A permission Roblox does not name is not given. null: not readable. */
export function parseMe(raw: unknown, userId: number): Me | null {
  if (!isObj(raw)) return null;
  const all = obj(raw["permissions"]), rank = Math.floor(count(obj(obj(raw["userRole"])["role"])["rank"]) ?? 0), owner = raw["isOwner"] === true || rank === 255;
  const may = (area: string, key: string) => owner || obj(all[area])[key] === true;
  return { userId, rank, owner, changeRank: may("groupMembershipPermissions", "changeRank"), remove: may("groupMembershipPermissions", "removeMembers"),
    viewAudit: may("groupManagementPermissions", "viewAuditLogs"), money: may("groupEconomyPermissions", "spendGroupFunds") || may("groupEconomyPermissions", "viewGroupPayouts") };
}

export type Member = { readonly userId: number; readonly username: string; readonly displayName: string; readonly roleId: number; readonly role: string; readonly rank: number; readonly verified: boolean };
/** Rows of groups/{id}/users ({ user, role }) or of roles/{id}/users (the user itself; the caller knows the role). */
export const parseMembers = (raw: unknown, of?: Role): Member[] => rows(raw).flatMap((r) => {
  const u = isObj(r["user"]) ? r["user"] : r, own = isObj(r["role"]) ? role(r["role"]) : null, userId = id(u["userId"] ?? u["id"]), username = str(u["username"] ?? u["name"]);
  return userId ? [{ userId, username, displayName: str(u["displayName"]) || username, roleId: own?.id || of?.id || 0, role: (own?.id ? own.name : "") || of?.name || "", rank: own?.rank ?? of?.rank ?? 0, verified: u["hasVerifiedBadge"] === true }] : [];
});
/** Adds the rows that are new. */
export function mergeMembers(a: readonly Member[], b: readonly Member[]): Member[] {
  const seen = new Set(a.map((m) => m.userId));
  return [...a, ...b.filter((m) => !seen.has(m.userId) && !!seen.add(m.userId))];
}
export const filterMembers = (list: readonly Member[], f: { readonly q?: string; readonly roleId?: number }): Member[] =>
  list.filter((m) => (!f.roleId || m.roleId === f.roleId) && hasWords(`${m.displayName} ${m.username} ${m.userId}`, f.q ?? ""));
/** User id to the time they were last online, ISO. Roblox leaves many out. */
export const parseOnline = (raw: unknown): Map<number, string> => new Map(rows({ data: obj(raw)["userPresences"] }).flatMap((p) => { const t = time(p["lastOnline"]), uid = id(p["userId"]); return uid && t != null ? [[uid, new Date(t).toISOString()] as const] : []; }));
export const membersCsv = (list: readonly Member[], online: ReadonlyMap<number, string> = new Map()): string =>
  csv(["User ID", "Username", "Display name", "Role", "Rank", "Role ID", "Verified", "Last online (UTC)", "Profile"],
    list.map((m) => [m.userId, m.username, m.displayName, m.role, m.rank, m.roleId, m.verified, online.get(m.userId), `https://www.roblox.com/users/${m.userId}/profile`]));

// ── who a bulk action may reach ──
export type Action = { readonly kind: "role"; readonly role: Role } | { readonly kind: "exile" };
export type Plan = { readonly ok: readonly Member[]; readonly skipped: readonly { readonly m: Member; readonly why: string }[]; readonly error: string };
export const BULK_MAX = 500, BULK_GAP = 1100;
/** Never the viewer, never anyone at or above their rank, so never the owner. */
export function planBulk(picked: readonly Member[], me: Me, action: Action): Plan {
  const no = (error: string): Plan => ({ ok: [], skipped: [], error });
  if (action.kind === "role") {
    if (!me.changeRank) return no("Your role cannot change ranks in this community.");
    if (!(action.role.rank > 0 && action.role.rank < me.rank && action.role.rank < 255)) return no("You can only give out roles below your own rank.");
  } else if (!me.remove) return no("Your role cannot remove members from this community.");
  const ok: Member[] = [], skipped: { m: Member; why: string }[] = [];
  for (const m of new Map(picked.map((x) => [x.userId, x])).values()) {
    const why = m.userId === me.userId ? "you" : m.rank < 1 ? "rank not known" : m.rank >= me.rank || m.rank >= 255 ? "same or higher rank than you" : action.kind === "role" && m.roleId === action.role.id ? "already in that role" : "";
    if (why) skipped.push({ m, why }); else ok.push(m);
  }
  if (ok.length > BULK_MAX) return no(`Select at most ${BULK_MAX} members per run.`);
  return { ok, skipped, error: "" };
}

/** The Configure section the hash names: "#!/members" is "members", "#!/revenue/summary" is "revenue", "#!/auditLog" is "audit". */
export function configSection(hash: string): string {
  const s = (/^#!?\/?([A-Za-z-]+)/.exec(hash)?.[1] ?? "").toLowerCase();
  return s.startsWith("audit") ? "audit" : s;
}
