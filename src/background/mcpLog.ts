// Activity log, write detection and the short read cache for ROXTRA's live MCP bridge. Every call runs without a prompt:
// the bridge exists to control the accounts remotely, so nobody is at the browser to click.
import { MCP_LOG_KEY, type McpLogEntry } from "../shared/mcp";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const posInt = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0;
const unref = <T>(t: T): T => { (t as { unref?: () => void })?.unref?.(); return t; };

let running = 0, lastEnd = 0;
/** Runs one MCP call and counts it as running until it answered. */
export async function tracked(job: () => Promise<void>): Promise<void> { running++; try { await job(); } finally { running--; lastEnd = Date.now(); } }
/** The release updater waits while this is true: a reload would cut off a call, and a spend would be left without an answer.
 *  The minute after a call counts too, because an upload is many calls in a row. */
export const mcpBusy = () => running > 0 || Date.now() - lastEnd < 60_000;

const TOOL: Record<string, string> = {
  batch: "roxtra_batch", "accounts.list": "roxtra_accounts_list", "accounts.unlock": "roxtra_accounts_unlock", "accounts.switch": "roxtra_account_switch",
  "accounts.saveCurrent": "roxtra_account_save_current", "accounts.export": "roxtra_accounts_export", "accounts.recovery": "roxtra_accounts_recovery",
  "roblox.fetch": "roxtra_roblox_fetch", "apikeys.create": "roxtra_apikey_create", "apikeys.update": "roxtra_apikey_update", "apikeys.revoke": "roxtra_apikey_revoke",
};
// Full-control tools: op "<area>.<tool name without roxtra_>" (create.upload = roxtra_upload) with one `action` argument.
// Each area module lists its read-only actions with readActions(); every other action counts as a write.
export const ACTION_OP = /^(?:create|exp|ops|eco|social)\./;
const READ_ACTIONS = new Map<string, Set<string>>();
export const readActions = (op: string, actions: string[]) => { READ_ACTIONS.set(op, new Set(actions)); };

/** MCP tool name for an op (group.setMemberRole -> roxtra_group_set_member_role). */
export const toolName = (op: string) => TOOL[op] ?? (ACTION_OP.test(op) ? "roxtra_" + op.slice(op.indexOf(".") + 1) : op.startsWith("group.") ? "roxtra_group_" + op.slice(6).replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()) : op);

const GROUP_WRITES = new Set(["group.join", "group.acceptJoin", "group.createRole", "group.updateRole", "group.setRolePermissions", "group.setMemberRole", "group.exile"]);
const GROUP_READS = new Set(["group.info", "group.members"]);
/** Ops that a dry run answers with a preview in the worker. apikeys.create/update keep their own dry run. */
export const PREVIEW_DRY_RUN = new Set([...GROUP_WRITES, "roblox.fetch", "apikeys.revoke", "accounts.switch", "batch"]);

const has = (v: unknown) => v !== undefined && v !== null && v !== "";
const DRY_RUN_HONOURED = new Set([...PREVIEW_DRY_RUN, "apikeys.create", "apikeys.update"]);

/** True for a state-changing call: it empties the read cache and gets an undo hint in the log. A dryRun only counts
 *  as a read where the op really honours dryRun. */
export function isWrite(op: string, p: unknown): boolean {
  // Every write action of a full-control tool honours dryRun.
  if (ACTION_OP.test(op)) return isObj(p) && p.dryRun !== true && !READ_ACTIONS.get(op)?.has(String(p.action));
  if (!isObj(p) || (p.dryRun === true && DRY_RUN_HONOURED.has(op))) return false;
  if (GROUP_WRITES.has(op)) return has(p.groupId);
  switch (op) {
    case "accounts.switch": return has(p.id) || has(p.userId) || has(p.name);
    case "accounts.unlock": return has(p.passphrase);
    case "accounts.saveCurrent": return true;
    case "accounts.recovery": return p.action === "restore" || p.action === "discard";
    case "accounts.export": return p.includeCookies !== false;
    case "apikeys.create": return true;
    case "apikeys.update": case "apikeys.revoke": return has(p.apiKeyId);
    case "roblox.fetch": return typeof p.method === "string" && p.method.toUpperCase() !== "GET";
    case "batch": return Array.isArray(p.steps) && p.steps.some((s) => {
      if (!isObj(s)) return true;
      const op2 = typeof s.op === "string" ? s.op : typeof s.tool === "string" ? "group." + s.tool.replace(/^roxtra_group_/, "").replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()) : "";
      return !GROUP_READS.has(op2);
    });
    default: return false;
  }
}

/** Calls refused before they run, because their target is ambiguous. */
export function callProblem(op: string, p: unknown): string | null {
  if (!isObj(p)) return null;
  if (op === "accounts.switch" && [p.id, p.userId, p.name].filter(has).length > 1) return "Give exactly one of id, userId or name.";
  if (op === "apikeys.create" && "rawBody" in p && p.rawBody !== undefined) {
    if (!isObj(p.rawBody)) return "rawBody must be an object.";
    const extra = Object.keys(p).filter((k) => !["rawBody", "dryRun", "savePath"].includes(k) && p[k] !== undefined);
    if (extra.length) return `rawBody cannot be combined with other fields (${extra.slice(0, 5).join(", ")}).`;
  }
  return null;
}

/** A dry run needs a complete target so its preview means something. */
export function dryRunValid(op: string, p: Obj): boolean {
  if (op === "batch") return true;
  if (!isWrite(op, p)) return false;
  if (op === "group.exile") return posInt(p.userId);
  if (op === "group.setMemberRole") return posInt(p.roleId) && (posInt(p.userId) || (Array.isArray(p.userIds) && p.userIds.length > 0));
  if (op === "group.updateRole" || op === "group.setRolePermissions") return posInt(p.roleId);
  if (op === "group.acceptJoin") return posInt(p.userId) || p.all === true;
  return GROUP_WRITES.has(op) ? posInt(p.groupId) : true;
}

/** Short, secret-free description of a call's target for the activity log. */
export function targetOf(op: string, p: unknown): string {
  if (!isObj(p)) return "";
  const parts: string[] = [];
  if (ACTION_OP.test(op) && typeof p.action === "string") parts.push(p.action.slice(0, 40));
  if (posInt(p.groupId)) parts.push(`community ${p.groupId}`);
  if (posInt(p.universeId)) parts.push(`universe ${p.universeId}`);
  if (posInt(p.roleId)) parts.push(`role ${p.roleId}`);
  if (posInt(p.userId)) parts.push(`user ${p.userId}`);
  if (Array.isArray(p.userIds)) parts.push(`${p.userIds.length} users`);
  if (posInt(p.assetId)) parts.push(`asset ${p.assetId}`);
  if (posInt(p.badgeId)) parts.push(`badge ${p.badgeId}`);
  if (posInt(p.placeId)) parts.push(`place ${p.placeId}`);
  if (typeof p.apiKeyId === "string") parts.push(`key ${p.apiKeyId.slice(0, 40)}`);
  if (op === "roblox.fetch" && typeof p.url === "string") {
    try { const u = new URL(p.url); parts.push(`${(typeof p.method === "string" ? p.method : "GET").toUpperCase()} ${u.host}${u.pathname}`.slice(0, 160)); } catch { /* invalid url */ }
  }
  if (op === "accounts.switch" && typeof p.name === "string") parts.push(`account ${p.name.slice(0, 40)}`);
  if (op === "batch" && Array.isArray(p.steps)) parts.push(`${p.steps.length} steps`);
  return parts.join(", ");
}

// ── Activity log: last 100 calls, kept in memory and written to storage at most every 500 ms ──
let log: McpLogEntry[] | null = null, flushTimer: ReturnType<typeof setTimeout> | null = null;
export async function record(e: McpLogEntry) {
  if (!log) {
    try { const v = (await chrome.storage.local.get(MCP_LOG_KEY))?.[MCP_LOG_KEY]; log = Array.isArray(v) ? v.slice(-100) : []; } catch { log = []; }
  }
  log.push(e);
  if (log.length > 100) log.splice(0, log.length - 100);
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try { void chrome.storage.local.set({ [MCP_LOG_KEY]: log })?.catch?.(() => undefined); } catch { /* storage gone */ }
  }, 500);
  unref(flushTimer);
}
export async function clearLog() {
  log = [];
  try { await chrome.storage.local.set({ [MCP_LOG_KEY]: [] }); } catch { /* storage gone */ }
}

// ── Short cache for read-only ops, keyed by login and arguments. Any write or login change empties it. ──
const CACHE_TTL = 15_000, CACHE_MAX = 100;
const CACHEABLE = /^(?:group\.(?:info|members)|users\.(?:get|byNames|groups|groupSearch)|universes\.|apikeys\.(?:scopes|list|get)|dev\.(?!groupTransactions))/;
const cache = new Map<string, { at: number; value: unknown }>();
let cacheGen = 0;
const inflight = new Map<string, Promise<unknown>>();
const stable = (v: unknown): string => Array.isArray(v) ? `[${v.map(stable).join(",")}]`
  : isObj(v) ? `{${Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",")}}` : JSON.stringify(v) ?? "null";

/** Runs a read through the cache (TTL 15 s) and joins identical calls already in flight. Only successes are kept. */
export async function cachedRead<T extends { ok: boolean }>(op: string, params: unknown, mark: string | null, run: () => Promise<T>): Promise<T> {
  if (!mark || !CACHEABLE.test(op) || (isObj(params) && params.savedAccounts === true)) return run();
  const key = mark + "\0" + op + "\0" + stable(params);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.value as T;
  const flying = inflight.get(key);
  if (flying) return flying as Promise<T>;
  const gen = cacheGen;
  const job = run().then((v) => {
    if (v.ok && gen === cacheGen) {
      cache.set(key, { at: Date.now(), value: v });
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
    }
    return v;
  }).finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}
/** Call before and after a state-changing call so no read cached around it survives. */
export const invalidate = () => { cacheGen++; cache.clear(); inflight.clear(); };
