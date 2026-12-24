// Roblox's audit log: read, filtered, counted, and as CSV.
import { byName } from "../../core/format";
import { csv, day } from "./format";
import { hasWords, id, isObj, obj, rows, str, time, words } from "./parse";

/** Roblox's names, in the order of the select box: people, roles, posts, the community, allies and enemies, money, games and items. */
export const TYPES = [
  "JoinGroup", "LeaveGroup", "AcceptJoinRequest", "DeclineJoinRequest", "RemoveMember", "BanMember", "UnbanMember",
  "ChangeRank", "AssignRole", "UnassignRole", "CreateRoleset", "DeleteRoleset", "UpdateRolesetData", "UpdateRolesetRank", "UpdateRoleSetPermissions",
  "PostStatus", "PublishAnnouncement", "DeleteAnnouncement", "DeletePost", "DeleteForumPost", "DeleteForumComment",
  "Rename", "ChangeDescription", "UpdateGroupIcon", "UpdateGroupSecuritySettings", "ChangeOwner", "Lock", "Unlock",
  "SendAllyRequest", "AcceptAllyRequest", "DeclineAllyRequest", "DeleteAlly", "CreateEnemy", "DeleteEnemy",
  "SpendGroupFunds", "AdjustCurrencyAmounts", "BuyAd",
  "AddGroupPlace", "RemoveGroupPlace", "SavePlace", "PublishPlace", "ConfigureGroupGame", "CreateGamePass", "CreateGroupDeveloperProduct", "CreateBadge", "ConfigureBadge",
  "CreateItems", "ConfigureItems", "CreateGroupAsset", "UpdateGroupAsset", "ConfigureGroupAsset",
] as const;

const labels = new Map<string, string>(); // the search asks for every row at every key
export function typeLabel(t: string): string { let l = labels.get(t); if (l === undefined) labels.set(t, l = words(t)); return l; }

/** `actorId` 0: unknown. `text`: all details, never cut. */
export type Entry = { readonly at: number; readonly actorId: number; readonly actor: string; readonly actorRole: string; readonly type: string; readonly text: string };

/** One value, "" when there is none. */
const said = (v: unknown): string => typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "");
/** "Target name: alice · New role name: Mod". */
export function describe(d: unknown): string {
  if (!isObj(d)) return said(d);
  const parts: string[] = [];
  for (const field of Object.keys(d)) { const value = said(d[field]); if (value) parts.push(`${words(field)}: ${value}`); }
  return parts.join(" · ");
}

export function parseAudit(raw: unknown): Entry[] {
  const log: Entry[] = [];
  for (const { created, actor: by, actionType, description } of rows(raw)) {
    const at = time(created), { user, role } = obj(by), who = obj(user);
    if (at !== null) log.push({ at, actorId: id(who["userId"]), actor: str(who["username"]) || str(who["displayName"]), actorRole: str(obj(role)["name"]), type: str(actionType), text: describe(description) });
  }
  return log;
}

/** `from` and `to`: YYYY-MM-DD, the user's own days, both included. */
export function filterAudit(list: readonly Entry[], f: { q?: string; type?: string; from?: string; to?: string; dayOf?: (ms: number) => string }): Entry[] {
  const { q = "", type, from, to, dayOf = day } = f;
  return list.filter((e) => {
    if (type && e.type !== type) return false;
    if (from || to) { const d = dayOf(e.at); if ((from && d < from) || (to && d > to)) return false; }
    return !q || hasWords([e.actor, e.actorId || "", e.actorRole, e.type, typeLabel(e.type), e.text].join("\n"), q);
  });
}

/** How often each action happened. Entries without an action name are left out: "" means "all actions" in the filter. */
export function counts(list: readonly Entry[]): { type: string; count: number }[] {
  const found = new Map<string, { type: string; count: number }>();
  for (const { type } of list) {
    const known = found.get(type);
    if (known) known.count++; else if (type.trim()) found.set(type, { type, count: 1 });
  }
  return [...found.values()].sort((x, y) => byName(x.type, y.type)).sort((x, y) => y.count - x.count); // the second sort keeps equals by name
}

export function auditCsv(list: readonly Entry[]): string {
  const lines = list.map(({ at, type, actor, actorRole, actorId, text }) => [new Date(at).toISOString(), type, actor, actorRole, actorId || null, text]);
  return csv(["When (UTC)", "Action", "Done by", "Their role", "Their user ID", "Details"], lines);
}
