// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:79560-79830 (audit-log row), 80305-80430 (audit-log actionType enum). Only field names and enum values; the logic is Roxtra's.
// The audit log: reading, filters, CSV.
import { byName } from "../../core/format";
import { csv, day } from "./format";
import { hasWords, id, isObj, obj, rows, str, time } from "./parse";

export const TYPES = [
  "ChangeRank", "RemoveMember", "AcceptJoinRequest", "DeclineJoinRequest", "BanMember", "UnbanMember", "PostStatus", "DeletePost", "SpendGroupFunds",
  "ConfigureItems", "CreateItems", "ConfigureGroupAsset", "CreateGroupAsset", "UpdateGroupAsset", "ConfigureGroupGame", "CreateGamePass",
  "CreateGroupDeveloperProduct", "CreateBadge", "ConfigureBadge", "SavePlace", "PublishPlace", "AddGroupPlace", "RemoveGroupPlace",
  "UpdateRolesetRank", "UpdateRolesetData", "UpdateRoleSetPermissions", "CreateRoleset", "DeleteRoleset", "AssignRole", "UnassignRole",
  "SendAllyRequest", "AcceptAllyRequest", "DeclineAllyRequest", "DeleteAlly", "CreateEnemy", "DeleteEnemy", "ChangeOwner", "Rename",
  "ChangeDescription", "UpdateGroupIcon", "UpdateGroupSecuritySettings", "JoinGroup", "LeaveGroup", "Lock", "Unlock", "BuyAd",
  "PublishAnnouncement", "DeleteAnnouncement", "DeleteForumPost", "DeleteForumComment", "AdjustCurrencyAmounts",
] as const;
export const typeLabel = (t: string): string => t.replace(/Role[sS]et/g, "Role").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

export type Entry = { readonly at: number; readonly actorId: number; readonly actor: string; readonly actorRole: string; readonly type: string; readonly text: string };
const plain = (v: unknown): string => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
/** "Key: value; Key: value". Roblox sends other fields for every kind of action. */
export const describe = (d: unknown): string => !isObj(d) ? plain(d)
  : Object.entries(d).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k.replace(/([a-z])([A-Z])/g, "$1 $2")}: ${plain(v)}`).join("; ").slice(0, 400);
export const parseAudit = (raw: unknown): Entry[] => rows(raw).flatMap((r) => {
  const at = time(r["created"]), actor = obj(r["actor"]), user = obj(actor["user"]);
  return at == null ? [] : [{ at, actorId: id(user["userId"] ?? user["id"]), actor: str(user["username"] ?? user["name"]) || str(user["displayName"]), actorRole: str(obj(actor["role"])["name"]), type: str(r["actionType"]), text: describe(r["description"]) }];
});
/** `from` and `to`: YYYY-MM-DD, both included. */
export function filterAudit(list: readonly Entry[], f: { readonly q?: string; readonly type?: string; readonly from?: string; readonly to?: string; readonly dayOf?: (ms: number) => string }): Entry[] {
  const dayOf = f.dayOf ?? day;
  return list.filter((r) => (!f.type || r.type === f.type) && (!f.from || dayOf(r.at) >= f.from) && (!f.to || dayOf(r.at) <= f.to)
    && hasWords(`${r.actor} ${r.actorId} ${r.actorRole} ${r.type} ${typeLabel(r.type)} ${r.text}`, f.q ?? ""));
}
/** How often each action happened, most first. */
export function counts(list: readonly Entry[]): { type: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of list) m.set(r.type, (m.get(r.type) ?? 0) + 1);
  return [...m].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count || byName(a.type, b.type));
}
export const auditCsv = (list: readonly Entry[]): string =>
  csv(["Date (UTC)", "Actor ID", "Actor", "Actor role", "Action", "Details"], list.map((r) => [new Date(r.at).toISOString(), r.actorId, r.actor, r.actorRole, r.type, r.text]));
