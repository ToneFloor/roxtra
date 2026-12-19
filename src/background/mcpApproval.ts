// Per-action approval, activity log and the short read cache for ROXTRA's live MCP bridge.
// Approval runs in the extension (not the helper), so nothing local that reaches the pipe can skip it.
// Modes (chrome.storage.session "mcp.approval", never storage.local: content scripts can write local storage, and the
// mode must not survive a browser restart): "ask" (default) every state-changing call waits for a click in the browser;
// "session" asks once per tool and target class (method + host/path class, community, key, account) until the bridge
// disconnects; "never" trusts the chat. Reads are never prompted, except authenticated GETs outside the public read hosts.
// Cookie exports always ask, in every mode.
import { MCP_APPROVAL_KEY, MCP_LOG_KEY, MCP_PENDING, type McpApproval, type McpLogEntry, type McpPending } from "../shared/mcp";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const posInt = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0;
const unref = <T>(t: T): T => { (t as { unref?: () => void })?.unref?.(); return t; };

export const APPROVAL_TIMEOUT = 90_000;
export const MODES: McpApproval[] = ["ask", "session", "never"];

const TOOL: Record<string, string> = {
  batch: "roxtra_batch", "accounts.list": "roxtra_accounts_list", "accounts.unlock": "roxtra_accounts_unlock", "accounts.switch": "roxtra_account_switch",
  "accounts.saveCurrent": "roxtra_account_save_current", "accounts.export": "roxtra_accounts_export", "accounts.recovery": "roxtra_accounts_recovery",
  "roblox.fetch": "roxtra_roblox_fetch", "apikeys.create": "roxtra_apikey_create", "apikeys.update": "roxtra_apikey_update", "apikeys.revoke": "roxtra_apikey_revoke",
};
/** MCP tool name for an op (group.setMemberRole -> roxtra_group_set_member_role). */
export const toolName = (op: string) => TOOL[op] ?? (op.startsWith("group.") ? "roxtra_group_" + op.slice(6).replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()) : op);

const GROUP_WRITES = new Set(["group.join", "group.acceptJoin", "group.createRole", "group.updateRole", "group.setRolePermissions", "group.setMemberRole", "group.exile"]);
const GROUP_READS = new Set(["group.info", "group.members"]);
/** Ops that a dry run answers with a preview in the worker. apikeys.create/update keep their own dry run. */
export const PREVIEW_DRY_RUN = new Set([...GROUP_WRITES, "roblox.fetch", "apikeys.revoke", "accounts.switch", "batch"]);

const has = (v: unknown) => v !== undefined && v !== null && v !== "";
const DRY_RUN_HONOURED = new Set([...PREVIEW_DRY_RUN, "apikeys.create", "apikeys.update"]);

// Authenticated GETs run without a prompt only on hosts (and apis.roblox.com path prefixes) that serve the public or
// developer data the read tools already cover. Anything else (account settings, billing, messages, www pages ...) asks:
// a GET there can read private account data, and a prompt-injected chat could pass it on.
const READ_HOSTS = new Set(["groups", "users", "games", "catalog", "economy", "develop", "badges", "thumbnails", "inventory", "friends",
  "presence", "avatar", "itemconfiguration", "gamepasses", "followings", "points", "clientsettings"].map((h) => h + ".roblox.com"));
const READ_APIS = ["/universes/", "/cloud-authentication/", "/transaction-records/", "/game-passes/", "/developer-products/", "/assets/",
  "/toolbox-service/", "/search-api/", "/explore-api/", "/legacy-"];
function getNeedsApproval(url: unknown): boolean {
  let u: URL;
  try { u = new URL(String(url)); } catch { return false; } // the handler rejects it without sending anything
  if (u.protocol !== "https:") return false;
  if (READ_HOSTS.has(u.hostname)) return false;
  if (u.hostname === "apis.roblox.com" && READ_APIS.some((p) => u.pathname.startsWith(p))) return false;
  return true;
}

/** True for a state-changing call. Deliberately loose (any target present): only calls the handler rejects outright
 *  (no target at all) skip the prompt. dryRun skips it only where the op really honours dryRun. */
export function needsApproval(op: string, p: unknown): boolean {
  if (!isObj(p) || (p.dryRun === true && DRY_RUN_HONOURED.has(op))) return false;
  if (GROUP_WRITES.has(op)) return has(p.groupId);
  switch (op) {
    case "accounts.switch": return has(p.id) || has(p.userId) || has(p.name);
    case "accounts.unlock": return has(p.passphrase); // unlocking hands the chat every saved login the other tools reach
    case "accounts.saveCurrent": return true;
    case "accounts.recovery": return p.action === "restore" || p.action === "discard";
    case "accounts.export": return p.includeCookies !== false; // the reply carries login cookies
    case "apikeys.create": return true;
    case "apikeys.update": case "apikeys.revoke": return has(p.apiKeyId);
    case "roblox.fetch": return typeof p.method === "string" && p.method.toUpperCase() !== "GET" ? true : getNeedsApproval(p.url);
    case "batch": return Array.isArray(p.steps) && p.steps.some((s) => {
      if (!isObj(s)) return true;
      const op2 = typeof s.op === "string" ? s.op : typeof s.tool === "string" ? "group." + s.tool.replace(/^roxtra_group_/, "").replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()) : "";
      return !GROUP_READS.has(op2);
    });
    default: return false;
  }
}

/** Calls that must ask in every mode, and are never remembered for the session. */
export const alwaysAsk = (op: string, p: unknown) => op === "accounts.export" && isObj(p) && p.includeCookies !== false;

/** Calls refused before any prompt, because the approval could not truthfully describe them. */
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

const idClass = (path: string) => path.replace(/\/\d+(?=\/|$)/g, "/{id}").slice(0, 200);
/** Session grants are per tool AND per target class, so one approved call does not unlock every method, host or community. */
export function grantKey(op: string, p: unknown): string {
  const t = toolName(op);
  if (!isObj(p)) return t;
  const v = (x: unknown) => JSON.stringify(x ?? null).slice(0, 80);
  if (GROUP_WRITES.has(op)) return `${t}|community ${v(p.groupId)}`;
  switch (op) {
    case "roblox.fetch": {
      const m = (typeof p.method === "string" ? p.method : "GET").toUpperCase();
      try { const u = new URL(String(p.url)); return `${t}|${m}|${u.hostname}${idClass(u.pathname)}`; } catch { return `${t}|${m}|invalid`; }
    }
    case "apikeys.create": {
      const rb = isObj(p.rawBody) ? p.rawBody : null;
      const owner = rb ? (rb.groupId !== undefined ? `group ${v(rb.groupId)}` : `raw ${v(Object.keys(rb).filter((k) => k !== "cloudAuthUserConfiguredProperties").sort())}`)
        : has(p.groupId) ? `group ${v(p.groupId)}` : p.creatorType === "Group" ? `group ${v(p.creatorId)}` : "user";
      return `${t}|${owner}`;
    }
    case "apikeys.update": case "apikeys.revoke": return `${t}|key ${v(p.apiKeyId)}`;
    case "accounts.switch": return `${t}|${v([p.id, p.userId, typeof p.name === "string" ? p.name.trim().toLowerCase() : p.name])}`;
    case "accounts.recovery": return `${t}|${v(p.action)}`;
    case "batch": {
      const steps = Array.isArray(p.steps) ? p.steps : [];
      const parts = steps.map((s) => isObj(s) ? `${typeof s.op === "string" ? s.op : String(s.tool)}@${v(isObj(s.params) ? s.params.groupId : null)}` : "?");
      return `${t}|${[...new Set(parts)].sort().join(",")}`;
    }
    default: return t;
  }
}

/** A dry run needs a complete target so its preview means something. */
export function dryRunValid(op: string, p: Obj): boolean {
  if (op === "batch") return true;
  if (!needsApproval(op, p)) return false;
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

// ── Mode: chrome.storage.session only (security report M5). Content scripts cannot reach session storage (no
// setAccessLevel call anywhere), and it is empty after a browser restart, so the mode falls back to "ask". The old
// storage.local copy is never read; it is deleted once (migration from 0.6.1 and earlier). ──
let mode: McpApproval | null = null, migrated = false;
const asMode = (v: unknown): McpApproval => MODES.includes(v as McpApproval) ? v as McpApproval : "ask";
async function dropLegacyMode() {
  if (migrated) return;
  migrated = true;
  try { await chrome.storage.local?.remove?.(MCP_APPROVAL_KEY); } catch { /* nothing to remove */ }
}
export async function getMode(): Promise<McpApproval> {
  if (mode) return mode;
  void dropLegacyMode();
  try { mode = asMode((await chrome.storage.session.get(MCP_APPROVAL_KEY))?.[MCP_APPROVAL_KEY]); } catch { return "ask"; }
  return mode;
}
/** Popup setting. Goes through the worker (no storage.onChanged listener: that would wake the worker on every write). */
export async function setMode(v: unknown): Promise<boolean> {
  if (!MODES.includes(v as McpApproval)) return false;
  mode = v as McpApproval;
  if (mode !== "session") sessionGrants.clear();
  void dropLegacyMode();
  try { await chrome.storage.session.set({ [MCP_APPROVAL_KEY]: mode }); } catch { /* cached value still applies until the worker stops */ }
  return true;
}

// ── Pending approvals ──
type Waiter = McpPending & { resolve: (ok: boolean, why: string) => void; timer: ReturnType<typeof setTimeout> };
const pending = new Map<string, Waiter>();
const sessionGrants = new Set<string>();
let seq = 0, approvalWindow: number | null = null;

const notify = () => {
  const n = pending.size;
  try { void chrome.action?.setBadgeText?.({ text: n ? String(n) : "" })?.catch?.(() => undefined); } catch { /* no toolbar */ }
  try { void chrome.action?.setBadgeBackgroundColor?.({ color: "#d4202a" })?.catch?.(() => undefined); } catch { /* no toolbar */ }
  try { void chrome.runtime.sendMessage({ type: MCP_PENDING })?.catch?.(() => undefined); } catch { /* no listeners */ }
};

async function showWindow() {
  const url = chrome.runtime.getURL?.("options/mcpApprove.html");
  if (!url || !chrome.windows?.create) return;
  try {
    if (approvalWindow !== null) { await chrome.windows.update(approvalWindow, { focused: true, drawAttention: true }); return; }
  } catch { approvalWindow = null; }
  try {
    const w = await chrome.windows.create({ url, type: "popup", width: 480, height: 620, focused: true });
    approvalWindow = w?.id ?? null;
  } catch { /* the toolbar badge still shows the request */ }
}

export type Decision = { ok: true; via: "asked" | "session" | "trusted" } | { ok: false; code: "approval_denied" | "approval_timeout" | "disconnected"; error: string };

// The approval shows every parameter in full (scrollable). Above this size it refuses instead of cutting anything.
export const PREVIEW_MAX = 256 * 1024;
const SECRET_KEYS = new Set(["passphrase"]);
/** The chat's exact parameters, pretty-printed, with only the vault passphrase hidden. */
export const showParams = (p: unknown) => JSON.stringify(p, (k, v) => SECRET_KEYS.has(k) ? "(hidden)" : v, 2) ?? "null";

/** Waits for the user's decision on one state-changing call. `describe` builds the preview shown in the browser. */
export async function approve(op: string, params: Obj, describe: () => Promise<McpPending["preview"]>): Promise<Decision> {
  const m = await getMode();
  const tool = toolName(op), always = alwaysAsk(op, params), grant = grantKey(op, params);
  if (m === "never" && !always) return { ok: true, via: "trusted" };
  if (m === "session" && !always && sessionGrants.has(grant)) return { ok: true, via: "session" };
  let preview: McpPending["preview"] = await Promise.race([describe(), new Promise<null>((r) => unref(setTimeout(() => r(null), 8000)))]).catch(() => null);
  const raw = showParams(params);
  // No preview in time: the exact parameters are still shown in full, so the user decides on what will be sent.
  preview = preview ? { ...preview, notes: [...preview.notes], params: raw, complete: true }
    : { title: tool, target: targetOf(op, params), changes: [], notes: ["The preview did not load in time. The exact parameters are below: check the target on Roblox before approving."],
      undo: "Check the change on Roblox.", params: raw, complete: true };
  if (JSON.stringify(preview).length > PREVIEW_MAX) {
    preview = { title: preview.title, target: preview.target, changes: [], notes: ["This call is too large to show in full, so it cannot be approved. Ask the chat to split it into smaller calls."],
      undo: preview.undo, params: raw.slice(0, 4000) + "\n…", complete: false };
  }
  const id = `ap-${Date.now().toString(36)}-${++seq}`;
  return new Promise<Decision>((resolve) => {
    const w: Waiter = {
      id, tool, op, target: targetOf(op, params), createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + APPROVAL_TIMEOUT).toISOString(),
      mode: m, preview,
      resolve: (ok, why) => {
        if (!pending.delete(id)) return;
        clearTimeout(w.timer);
        notify();
        if (ok) { if (m === "session" && !always) sessionGrants.add(grant); resolve({ ok: true, via: "asked" }); }
        else resolve(why === "timeout" ? { ok: false, code: "approval_timeout", error: "Nobody approved this action in the browser within 90 seconds. Nothing was changed." }
          : why === "disconnected" ? { ok: false, code: "disconnected", error: "The MCP bridge disconnected before approval. Nothing was changed." }
          : { ok: false, code: "approval_denied", error: "The user denied this action in ROXTRA. Nothing was changed. Do not retry unless the user asks." });
      },
      timer: unref(setTimeout(() => w.resolve(false, "timeout"), APPROVAL_TIMEOUT)),
    };
    pending.set(id, w);
    notify();
    void showWindow();
  });
}

export const listPending = (): McpPending[] => [...pending.values()].map(({ resolve: _r, timer: _t, ...rest }) => rest);
export function decide(id: unknown, allow: unknown): boolean {
  const w = typeof id === "string" ? pending.get(id) : undefined;
  if (!w) return false;
  // A preview that could not be shown in full (or not at all) cannot be approved: only denied.
  if (allow === true && w.preview?.complete !== true) return false;
  w.resolve(allow === true, "denied");
  return true;
}
/** Bridge closed or disconnect clicked: deny everything waiting and forget session grants. */
export function endSession() {
  for (const w of [...pending.values()]) w.resolve(false, "disconnected");
  sessionGrants.clear();
  invalidate();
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
