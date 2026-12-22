// What a call is: its tool name, whether it changes something, what it aims at, and how to undo it.
import { READS } from "../../../../scripts/tools/shared.mjs";
import { isObj, type Obj, type Result } from "./value";

/** create.upload = roxtra_upload with an `action` argument. */
export const ACTION_OP = /^(?:create|exp|ops|eco|social)\./;
const RENAMED: Record<string, string> = {
  batch: "roxtra_batch", "accounts.list": "roxtra_accounts_list", "accounts.unlock": "roxtra_accounts_unlock", "accounts.switch": "roxtra_account_switch",
  "accounts.saveCurrent": "roxtra_account_save_current", "accounts.export": "roxtra_accounts_export", "accounts.recovery": "roxtra_accounts_recovery",
  "roblox.fetch": "roxtra_roblox_fetch", "apikeys.create": "roxtra_apikey_create", "apikeys.update": "roxtra_apikey_update", "apikeys.revoke": "roxtra_apikey_revoke",
};
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
const last = (op: string) => op.slice(op.indexOf(".") + 1);
export const toolName = (op: string): string => (Object.hasOwn(RENAMED, op) ? RENAMED[op] : undefined) ?? (ACTION_OP.test(op) ? "roxtra_" + last(op) : op.startsWith("group.") ? "roxtra_group_" + snake(last(op)) : op);

export const GROUP_READS = ["group.info", "group.members"];
export const GROUP_WRITES = ["group.join", "group.acceptJoin", "group.createRole", "group.updateRole", "group.setRolePermissions", "group.setMemberRole", "group.exile"];
const GROUP_TOOLS = new Map([...GROUP_READS, ...GROUP_WRITES].map((op) => [toolName(op), op]));
/** The group op a batch step names by op or by tool, else null: nothing else may run in a batch. */
export const stepOp = (s: Obj): string | null => {
  const op = typeof s.tool === "string" ? GROUP_TOOLS.get(s.tool) : s.op;
  return typeof op === "string" && [...GROUP_READS, ...GROUP_WRITES].includes(op) ? op : null;
};
/** A dry run of these is answered with a preview here. apikeys.create and .update show the request themselves. */
export const PREVIEWED = new Set([...GROUP_WRITES, "roblox.fetch", "apikeys.revoke", "accounts.switch", "batch"]);

/** An action in READS, without its "!". */
const reads = (op: string): string[] => (READS[last(op)] ?? "").split(" ");
const has = (v: unknown) => v !== undefined && v !== null && v !== "";
/** It changes something: it runs alone, empties the read cache and gets an undo hint. A dry run counts as a read only where it really is one.
 *  Whatever is not known to be a read counts as a write. */
export function isWrite(op: string, p: unknown): boolean {
  if (ACTION_OP.test(op)) return isObj(p) && p.dryRun !== true && !reads(op).some((a) => a.replace("!", "") === String(p.action));
  if (!isObj(p) || (p.dryRun === true && (PREVIEWED.has(op) || op === "apikeys.create" || op === "apikeys.update"))) return false;
  if (GROUP_WRITES.includes(op)) return has(p.groupId);
  switch (op) {
    case "accounts.switch": return has(p.id) || has(p.userId) || has(p.name);
    case "accounts.unlock": return has(p.passphrase);
    case "accounts.saveCurrent": case "apikeys.create": return true;
    case "accounts.recovery": return p.action === "restore" || p.action === "discard";
    case "accounts.export": return p.includeCookies !== false;
    case "apikeys.update": case "apikeys.revoke": return has(p.apiKeyId);
    case "roblox.fetch": return typeof p.method === "string" && p.method.toUpperCase() !== "GET";
    case "batch": return Array.isArray(p.steps) && p.steps.some((s) => !isObj(s) || !GROUP_READS.includes(stepOp(s) ?? ""));
    default: return false;
  }
}
/** May an answer to this read be used again for 15 s? */
export const keeps = (op: string, p: unknown): boolean => ACTION_OP.test(op) ? isObj(p) && p.dryRun !== true && reads(op).includes(String(p.action))
  : /^(?:group\.(?:info|members)|users\.(?:get|byNames|groups|groupSearch)|universes\.|apikeys\.(?:scopes|list|get)|dev\.(?!groupTransactions))/.test(op);

/** Refused before it runs: the target or the request is ambiguous. */
export function callProblem(op: string, p: unknown): string | null {
  if (!isObj(p)) return null;
  if (op === "accounts.switch" && [p.id, p.userId, p.name].filter(has).length > 1) return "Give exactly one of id, userId or name.";
  if (op !== "apikeys.create" || p.rawBody === undefined) return null;
  if (!isObj(p.rawBody)) return "rawBody must be an object.";
  const extra = Object.keys(p).filter((k) => !["rawBody", "dryRun", "savePath"].includes(k) && p[k] !== undefined);
  return extra.length ? `rawBody cannot be combined with other fields (${extra.slice(0, 5).join(", ")}).` : null;
}
const id = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0;
/** A preview means something only with a whole target. */
export function dryRunValid(op: string, p: Obj): boolean {
  if (op === "batch") return true;
  if (!isWrite(op, p)) return false;
  switch (op) {
    case "group.exile": return id(p.userId);
    case "group.setMemberRole": return id(p.roleId) && (id(p.userId) || (Array.isArray(p.userIds) && p.userIds.length > 0));
    case "group.updateRole": case "group.setRolePermissions": return id(p.roleId);
    case "group.acceptJoin": return id(p.userId) || p.all === true;
    default: return !GROUP_WRITES.includes(op) || id(p.groupId);
  }
}

/** What the call aims at, for the activity list. Never a secret, a message or an address's query. */
export function targetOf(op: string, p: unknown): string {
  if (!isObj(p)) return "";
  const out: string[] = [], add = (key: string, word: string) => { if (id(p[key])) out.push(`${word} ${p[key]}`); };
  if (ACTION_OP.test(op) && typeof p.action === "string") out.push(p.action.slice(0, 40));
  add("groupId", "community"); add("universeId", "universe"); add("roleId", "role"); add("userId", "user");
  if (Array.isArray(p.userIds)) out.push(`${p.userIds.length} users`);
  add("assetId", "asset"); add("badgeId", "badge"); add("placeId", "place");
  if (typeof p.apiKeyId === "string") out.push(`key ${p.apiKeyId.slice(0, 40)}`);
  if (op === "roblox.fetch" && typeof p.url === "string" && URL.canParse(p.url)) { const u = new URL(p.url); out.push(`${typeof p.method === "string" ? p.method.toUpperCase() : "GET"} ${u.host}${u.pathname}`.slice(0, 160)); }
  if (op === "accounts.switch" && typeof p.name === "string") out.push(`account ${p.name.slice(0, 40)}`);
  if (op === "batch" && Array.isArray(p.steps)) out.push(`${p.steps.length} steps`);
  return out.join(", ");
}

const UNDO: Record<string, string> = {
  "group.join": "Leave the community on Roblox.", "group.acceptJoin": "Exile the accepted users.", "group.createRole": "Delete the role on Roblox.",
  "group.updateRole": "Update the role back.", "group.setRolePermissions": "Set the permissions back.", "group.setMemberRole": "Set the previous role again.",
  "group.exile": "Not undoable: the user must rejoin.", "apikeys.create": "Revoke the new key.", "apikeys.update": "Update the key back.",
  "apikeys.revoke": "Not undoable: create a new key.", "roblox.fetch": "Depends on the endpoint.", "accounts.switch": "Switch back.",
  "accounts.saveCurrent": "Remove the saved account.", "accounts.export": "Sign out exported sessions on Roblox.", batch: "See each step.", "accounts.unlock": "Lock the vault in ROXTRA.",
};
export function undoText(op: string, r: Result): string {
  const d = r.ok && isObj(r.data) ? r.data : {}, key = isObj(d.cloudAuthInfo) ? d.cloudAuthInfo : d;
  if (op === "apikeys.create" && typeof key.id === "string") return `Revoke key ${key.id.slice(0, 40)}.`;
  if (op === "group.createRole" && isObj(d.role) && Number.isSafeInteger(d.role.id)) return `Delete role ${d.role.id} on Roblox.`;
  return UNDO[op] ?? "Check the change on Roblox.";
}
