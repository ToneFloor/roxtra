// MCP bridge (scripts/mcp.mjs): one persistent native port (com.roxtra.roles) for the worker's lifetime, recreated on demand.
// The host reaches this worker with rpc frames (accounts.* and Roblox API tools); replies go back on the same port.
// The open port keeps the MV3 worker alive while connected; a 20 s ping keeps the pipe warm.
import { MCP_HOST, MCP_PERM, MCP_RPC, MCP_SHARE, shareRequest, type McpStatus } from "../shared/mcp";
import type { RoleSnapshot } from "../shared/groupadmin";
import { mcpAccounts, serialAccountOp } from "./accounts";
import { loginMark } from "./accountSession";
import { handleCloudRpc } from "./mcpCloud";
import { dropFile, handleRobloxRpc, LOGIN_CHANGED, stageChunk, stagedLogin } from "./mcpRoblox";
import { handleCreateRpc } from "./mcpCreate";
import { handleExperienceRpc } from "./mcpExperience";
import { handleOpsRpc } from "./mcpOps";
import { handleEconomyRpc } from "./mcpEconomy";
import { handleSocialRpc } from "./mcpSocial";
import { handleDevRpc, previewAction } from "./mcpDev";
import { PREVIEW_DRY_RUN, callProblem, dryRunValid, cachedRead, clearLog, invalidate, isWrite, record, targetOf, toolName, tracked } from "./mcpLog";

type RpcFail = { ok: false; error: string; code?: string; details?: unknown };
type RpcOut = { ok: true; data: unknown } | RpcFail;
type Pending = { resolve: (msg: Record<string, unknown>) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };

const HELPER_DOWN = "The MCP helper is not installed or did not answer.";
const NOT_CONNECTED = "Connect MCP in the ROXTRA toolbar panel first.";
const BAD_PARAMS: RpcFail = { ok: false, code: "bad_params", error: "params must be object." };

let port: chrome.runtime.Port | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let seq = 0;
const pending = new Map<string, Pending>();

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const errText = (e: unknown) => (e && typeof e === "object" && "message" in e && typeof e.message === "string" && e.message) ? e.message : "Operation failed.";
const unref = (t: unknown) => {
  if (t && typeof t === "object" && "unref" in t && typeof t.unref === "function") t.unref();
};
const nextReqId = () => `rx-${Date.now().toString(36)}-${++seq}`;

function stopPing() {
  if (pingTimer !== null) { clearInterval(pingTimer); pingTimer = null; }
}

function rejectPending() {
  for (const [id, p] of pending) { clearTimeout(p.timer); pending.delete(id); p.reject(new Error("The MCP helper disconnected.")); }
}

function closePort(disconnect: boolean) {
  const p = port;
  if (!p) return;
  port = null;
  stopPing();
  rejectPending();
  invalidate();
  if (disconnect) { try { p.disconnect(); } catch { /* already gone */ } }
}

function startPing() {
  stopPing();
  pingTimer = setInterval(() => { if (port) void send("ping").catch(() => undefined); }, 20_000);
  unref(pingTimer);
}

function openPort(): chrome.runtime.Port | null {
  if (port) return port;
  try {
    const p = chrome.runtime.connectNative(MCP_HOST);
    if (!p) return null;
    port = p;
    p.onMessage.addListener((msg: unknown) => { if (port === p) onPortMessage(msg); });
    p.onDisconnect.addListener(() => {
      try { void chrome.runtime.lastError; } catch { /* no lastError outside Chrome */ }
      if (port !== p) return;
      port = null;
      stopPing();
      rejectPending();
      invalidate();
    });
    startPing();
    return p;
  } catch {
    return null;
  }
}

function send(op: string, extra: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const p = openPort();
  if (!p) return Promise.reject(new Error(HELPER_DOWN));
  const reqId = nextReqId();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(reqId); reject(new Error("The MCP helper did not answer.")); }, 30_000);
    unref(timer);
    pending.set(reqId, { resolve, reject, timer });
    try { p.postMessage({ op, ...extra, reqId }); }
    catch (e) {
      clearTimeout(timer);
      pending.delete(reqId);
      if (port === p) closePort(false);
      reject(e instanceof Error ? e : new Error("The MCP helper disconnected."));
    }
  });
}

function onPortMessage(msg: unknown) {
  if (!isObj(msg)) return;
  if (msg.type === "rpc") { void tracked(() => handleRpc(msg)); return; }
  if (typeof msg.reqId !== "string") return;
  const p = pending.get(msg.reqId);
  if (!p) return;
  pending.delete(msg.reqId);
  clearTimeout(p.timer);
  p.resolve(msg);
}

// accounts.unlock: on top of the vault's own 500 ms per wrong passphrase, the bridge allows 5 wrong tries per 10 minutes.
const UNLOCK_WINDOW = 10 * 60_000, UNLOCK_MAX_FAILS = 5;
let unlockFails: number[] = [];
const unlockBlocked = () => { const now = Date.now(); unlockFails = unlockFails.filter((t) => now - t < UNLOCK_WINDOW); return unlockFails.length >= UNLOCK_MAX_FAILS; };
const PREVIEW_CTX = { resolveAccount: (sel: { id?: string; userId?: number; name?: string }) => mcpAccounts.resolve(sel) };

async function handleRpc(msg: Record<string, unknown>) {
  const source = port;
  // Upload chunks only fill memory until the upload op takes them: no log entry and no wait in the login queue.
  if (msg.op === "file.chunk" || msg.op === "file.drop") {
    let r: RpcOut = { ok: true, data: {} };
    if (msg.op === "file.drop") dropFile(msg.params); else r = stageChunk(msg.params, await loginMark());
    try { source?.postMessage({ op: "rpc_result", id: msg.id, ...r }); } catch { /* port closed */ }
    return;
  }
  // Node-side tools (Open Cloud keys) run in the helper, which reports each call here for the activity log.
  if (msg.op === "meta.log") {
    const p = isObj(msg.params) ? msg.params : {};
    if (typeof p.tool === "string" && /^roxtra_[a-z_]{1,60}$/.test(p.tool) && (p.result === "ok" || p.result === "error" || p.result === "dry-run")) {
      void record({ t: new Date().toISOString(), tool: p.tool, target: targetOf("ops.node", p), result: p.result,
        ...(typeof p.code === "string" ? { code: p.code.slice(0, 40) } : {}), ms: Number.isSafeInteger(p.ms) ? p.ms as number : 0 }).catch(() => undefined);
    }
    try { source?.postMessage({ op: "rpc_result", id: msg.id, ok: true, data: {} }); } catch { /* port closed */ }
    return;
  }
  const op = typeof msg.op === "string" ? msg.op : "", started = Date.now();
  let out: RpcOut, ran = false;
  const write = isWrite(op, msg.params);
  // savePath (apikeys.create) is the local helper's file for the secret: never sent to Roblox.
  let params = msg.params;
  if (op === "apikeys.create" && isObj(params) && "savePath" in params) { const { savePath: _sp, ...rest } = params; params = rest; }
  try {
    if (op === "meta.capabilities") out = { ok: true, data: {} };
    else {
      const problem = callProblem(op, msg.params);
      if (problem) { out = { ok: false, code: "bad_params", error: problem }; throw out; }
      if (op === "accounts.unlock" && unlockBlocked()) { out = { ok: false, code: "rate_limited", error: "Too many wrong passphrases from the chat. Wait 10 minutes or unlock in ROXTRA's account switcher." }; throw out; }
      ran = true;
      if (write) invalidate();
      if (op.startsWith("accounts.")) out = await dispatchRpc(op, params);
      else {
        // Include queue time. Never start a write after the 120s native bridge deadline, a disconnect or a switch.
        const deadline = AbortSignal.timeout(105_000);
        // Leave the final 15 seconds for the last request and its result.
        const stopWrites = AbortSignal.timeout(90_000);
        // An extension-wide header rule cannot isolate concurrent jobs. Fetch with omitted credentials ignores renewals.
        const mark = await loginMark(), file = isObj(params) ? params.file : undefined, fileLogin = stagedLogin(file);
        // The file belongs to the login it was sent under: never upload it as another account.
        if (fileLogin !== undefined && fileLogin !== mark) throw LOGIN_CHANGED;
        const guarded: typeof fetch = async (url, init) => {
          if (mark === null || await loginMark() !== mark) throw new DOMException("Login unavailable or changed. Check the active account.", "AbortError");
          if (port !== source) throw new DOMException("Bridge disconnected.", "AbortError");
          if (stopWrites.aborted && init?.method && init.method !== "GET") {
            throw new DOMException("ROXTRA reached its time limit before the next request. Check progress before continuing.", "NotSentError");
          }
          deadline.throwIfAborted();
          return fetch(url, { ...init, signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline });
        };
        // shortcut: viewing the switcher also waits because it may run recovery. Split out a read-only view if waits become frequent.
        // Reads repeat often in a chat: identical ones share one request and a 15 s cache (emptied by any write or login change).
        const run = () => serialAccountOp(() => dispatchRpc(msg.op, params, guarded));
        out = write ? await run() : await cachedRead(op, params, mark, run);
      }
      if (write) invalidate();
    }
  }
  catch (e) { out = isObj(e) && e.ok === false ? e as RpcFail : { ok: false, error: errText(e) }; }
  finally { if (isObj(msg.params)) dropFile(msg.params.file); }
  // A wrong passphrase (the unlock ran and failed) counts toward the bridge's limit; refusals do not.
  if (op === "accounts.unlock" && !out.ok && ran && write) unlockFails.push(Date.now());
  const dry = isObj(msg.params) && msg.params.dryRun === true;
  void record({
    t: new Date(started).toISOString(), tool: toolName(op), target: targetOf(op, msg.params),
    result: !out.ok ? "error" : dry ? "dry-run" : "ok", ...(!out.ok && out.code ? { code: out.code } : {}),
    ...(write && out.ok ? { undo: undoText(op, out) } : {}), ms: Date.now() - started,
  }).catch(() => undefined);
  if (source !== port) return;
  const reply = { op: "rpc_result", id: msg.id, ...out };
  try {
    // Oversized native frames kill the host along with unrelated pending calls.
    source?.postMessage(new TextEncoder().encode(JSON.stringify(reply)).length > 2 * 1024 * 1024
      ? { op: "rpc_result", id: msg.id, ok: false, code: "too_large", error: "Reply too large. Use compact results or fewer pages." }
      : reply);
  } catch { /* port closed */ }
}

const UNDO_SHORT: Record<string, string> = {
  "group.join": "Leave the community on Roblox.", "group.acceptJoin": "Exile the accepted users.", "group.createRole": "Delete the role on Roblox.",
  "group.updateRole": "Update the role back.", "group.setRolePermissions": "Set the permissions back.", "group.setMemberRole": "Set the previous role again.",
  "group.exile": "Not undoable: the user must rejoin.", "apikeys.create": "Revoke the new key.", "apikeys.update": "Update the key back.",
  "apikeys.revoke": "Not undoable: create a new key.", "roblox.fetch": "Depends on the endpoint.", "accounts.switch": "Switch back.",
  "accounts.saveCurrent": "Remove the saved account.", "accounts.export": "Sign out exported sessions on Roblox.", batch: "See each step.",
  "accounts.unlock": "Lock the vault in ROXTRA.",
};
function undoText(op: string, out: RpcOut): string {
  const d = out.ok && isObj(out.data) ? out.data : {};
  if (op === "apikeys.create") { const info = isObj(d.cloudAuthInfo) ? d.cloudAuthInfo : d; if (typeof info.id === "string") return `Revoke key ${info.id.slice(0, 40)}.`; }
  if (op === "group.createRole" && isObj(d.role) && Number.isSafeInteger(d.role.id)) return `Delete role ${d.role.id} on Roblox.`;
  return UNDO_SHORT[op] ?? "Check the change on Roblox.";
}

// Full-control tools: one module per area (see ACTION_OP in mcpLog.ts).
const AREAS: Record<string, (op: string, p: Record<string, unknown>, f: typeof fetch) => Promise<RpcOut>> = {
  create: handleCreateRpc, exp: handleExperienceRpc, ops: handleOpsRpc, eco: handleEconomyRpc, social: handleSocialRpc,
};

export async function dispatchRpc(opRaw: unknown, paramsRaw: unknown, fetchImpl: typeof fetch = fetch): Promise<RpcOut> {
  const op = typeof opRaw === "string" ? opRaw : "";
  if (isObj(paramsRaw) && paramsRaw.dryRun === true && PREVIEW_DRY_RUN.has(op)) {
    // Dry run: describe the change from current values. Nothing is written.
    const { dryRun: _, ...rest } = paramsRaw;
    if (!dryRunValid(op, rest)) return { ok: false, code: "bad_params", error: "A dry run needs a valid target (and a non-GET method for roblox.fetch)." };
    return { ok: true, data: { dryRun: true, tool: toolName(op), ...await previewAction(op, rest, fetchImpl, PREVIEW_CTX) } };
  }
  if (op.startsWith("accounts.")) {
    if (paramsRaw !== undefined && !isObj(paramsRaw)) return BAD_PARAMS;
    const params = isObj(paramsRaw) ? paramsRaw : {};
    switch (op) {
      case "accounts.list": {
        const check = typeof params.check === "boolean" ? params.check : undefined;
        return { ok: true, data: await mcpAccounts.list(check === undefined ? {} : { check }) };
      }
      case "accounts.unlock": {
        if (typeof params.passphrase !== "string" || !params.passphrase) return { ok: false, error: "passphrase is required." };
        return { ok: true, data: await mcpAccounts.unlock(params.passphrase) };
      }
      case "accounts.switch": {
        const problem = callProblem(op, params);
        if (problem) return { ok: false, code: "bad_params", error: problem };
        const id = typeof params.id === "string" && params.id ? params.id : undefined;
        const userId = Number.isSafeInteger(params.userId) ? params.userId as number : undefined;
        const name = typeof params.name === "string" && params.name ? params.name : undefined;
        if (id === undefined && userId === undefined && name === undefined) return { ok: false, error: "Provide id, userId or name." };
        const opts: { id?: string; userId?: number; name?: string; force?: boolean; reloadTabs?: boolean } = {};
        if (id !== undefined) opts.id = id;
        if (userId !== undefined) opts.userId = userId;
        if (name !== undefined) opts.name = name;
        if (typeof params.force === "boolean") opts.force = params.force;
        if (typeof params.reloadTabs === "boolean") opts.reloadTabs = params.reloadTabs;
        return { ok: true, data: await mcpAccounts.switchTo(opts) };
      }
      case "accounts.saveCurrent":
        return { ok: true, data: await mcpAccounts.saveCurrent() };
      case "accounts.export": {
        const opts: { includeCookies?: boolean } = {};
        if (typeof params.includeCookies === "boolean") opts.includeCookies = params.includeCookies;
        return { ok: true, data: await mcpAccounts.exportAll(opts) };
      }
      case "accounts.recovery": {
        const action = params.action;
        if (action !== "status" && action !== "restore" && action !== "discard") return { ok: false, error: "Provide action: status, restore or discard." };
        return { ok: true, data: await mcpAccounts.recovery(action) };
      }
      default:
        break; // unknown accounts.* ops fall through to handleRobloxRpc
    }
  }
  if (!isObj(paramsRaw)) return BAD_PARAMS;
  if (op === "batch") return batch(paramsRaw, fetchImpl);
  if (op === "users.groups" && paramsRaw.savedAccounts === true) {
    if (paramsRaw.userId || paramsRaw.userIds) return BAD_PARAMS;
    const userIds = await mcpAccounts.savedUserIds();
    return handleCloudRpc(op, { ...paramsRaw, userIds }, fetchImpl);
  }
  if (/^(?:apikeys|universes|users)\./.test(op)) return handleCloudRpc(op, paramsRaw, fetchImpl);
  if (op.startsWith("dev.")) return handleDevRpc(op, paramsRaw, fetchImpl);
  const prefix = op.slice(0, op.indexOf("."));
  if (Object.hasOwn(AREAS, prefix)) return AREAS[prefix](op, paramsRaw, fetchImpl);
  const r = await handleRobloxRpc(op, paramsRaw, fetchImpl);
  if (isObj(r) && r.ok === true) return { ok: true, data: r.data };
  const out: RpcFail = { ok: false, error: isObj(r) && typeof r.error === "string" ? r.error : "Operation failed." };
  if (isObj(r)) {
    if (r.code !== undefined) out.code = r.code as string;
    if (r.details !== undefined) out.details = r.details;
  }
  return out;
}

// One active login per batch. No nested batches, vault access, key operations or arbitrary requests.
const groupOps = ["info", "members", "join", "acceptJoin", "createRole", "updateRole", "setRolePermissions", "setMemberRole", "exile"];
const groupTools = new Map(groupOps.map(name => ["roxtra_group_" + name.replace(/[A-Z]/g, c => "_" + c.toLowerCase()), "group." + name]));

function reference(key: string, value: unknown, results: RpcOut[]) {
  if (!isObj(value) || !Object.hasOwn(value, "$ref")) return value;
  const ref = value.$ref;
  if (Object.keys(value).length !== 1 || typeof ref !== "string" || !/^steps\.\d+\.data(\.\w+)*$/.test(ref)) throw new Error("Expected steps.0.data.field.");
  const [, index, ...path] = ref.split(".");
  let current: unknown = results[Number(index)];
  for (const key of path) {
    if (!current || typeof current !== "object" || !Object.hasOwn(current, key)) throw new Error("Missing or failed reference: " + ref);
    current = (current as Record<string, unknown>)[key];
  }
  if (key === "userIds" ? !Array.isArray(current) : !["userId", "groupId", "roleId"].includes(key) || !Number.isSafeInteger(current))
    throw new Error("Expected an ID or userIds reference.");
  return current;
}

async function batch(p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcOut> {
  const invalid = (error: string): RpcFail => ({ ok: false, code: "bad_params", error });
  const concurrency = p.concurrency ?? 1;
  if (!Array.isArray(p.steps) || !p.steps.length || p.steps.length > 50) return invalid("Give 1-50 steps.");
  if (typeof concurrency !== "number" || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) return invalid("Concurrency must be 1-4.");
  if (p.stopOnError !== undefined && typeof p.stopOnError !== "boolean") return invalid("stopOnError must be a boolean.");
  const plan = [];
  for (const step of p.steps) {
    if (!isObj(step) || !isObj(step.params) || ("op" in step) === ("tool" in step)) return invalid("Each step needs op or tool and params.");
    const op = typeof step.tool === "string" ? groupTools.get(step.tool) : step.op;
    if (typeof op !== "string" || !op.startsWith("group.") || !groupOps.includes(op.slice(6))) return invalid("Only group tools can run in a batch.");
    const parallel = (op === "group.info" || op === "group.members") && !Object.values(step.params).some(v => isObj(v) && "$ref" in v);
    plan.push({ op, params: step.params, parallel });
  }
  const steps: RpcOut[] = [];
  let bytes = 0;
  for (let i = 0; i < plan.length;) {
    // Independent reads form a wave. All writes and references wait for the previous wave.
    let end = i + 1;
    while (plan[i].parallel && end < plan.length && end - i < concurrency && plan[end].parallel) end++;
    const wave = await Promise.all(plan.slice(i, end).map(async ({ op, params }): Promise<RpcOut> => {
      try {
        const args = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, reference(k, v, steps)]));
        return await dispatchRpc(op, args, fetchImpl);
      } catch (e) { return invalid(errText(e)); }
    }));
    for (const r of wave) {
      bytes += new TextEncoder().encode(JSON.stringify(r)).length;
      steps.push(bytes < 1_900_000 ? r : invalid("Batch output too large. Use compact or fields. Check any writes before retrying."));
    }
    if (bytes >= 1_900_000 || wave.some(r => !r.ok && (p.stopOnError !== false || r.code === "challenge" || r.code === "captcha" || r.code === "two_step_failed" || r.code === "timeout" || r.code === "aborted"))) break;
    i = end;
  }
  const failed = steps.filter(r => !r.ok).length;
  return { ok: true, data: { steps, summary: { succeeded: steps.length - failed, failed, skipped: plan.length - steps.length } } };
}

function mapReply(r: Record<string, unknown>, op: string, live = false): McpStatus {
  if (r.ok === true) {
    return {
      ok: true,
      connected: r.connected === true,
      hasReport: r.hasReport === true,
      takenAt: typeof r.takenAt === "string" ? r.takenAt : null,
      live: live || r.live === true,
    };
  }
  if (r.error === "not connected") return { ok: false, error: NOT_CONNECTED };
  return { ok: false, error: op === "share" ? "The MCP helper did not accept this report." : "The MCP helper did not accept the request." };
}

const setConnected = (v: boolean) => chrome.storage.local.set({ "mcp.connected": v }).catch(() => undefined);

async function connectFlow(): Promise<McpStatus> {
  const p = openPort();
  if (!p) return { ok: false, error: HELPER_DOWN };
  try {
    const c = await send("connect");
    if (c.ok !== true) { closePort(true); return mapReply(c, "connect"); }
    const h = await send("hello");
    if (h.ok !== true) { closePort(true); return mapReply(h, "connect"); }
    await setConnected(true);
    return { ok: true, connected: true, hasReport: h.hasReport === true, takenAt: typeof h.takenAt === "string" ? h.takenAt : null, live: true };
  } catch {
    closePort(false);
    return { ok: false, error: HELPER_DOWN };
  }
}

async function statusFlow(): Promise<McpStatus> {
  if (port) {
    try { return mapReply(await send("status"), "status", true); }
    catch { return { ok: false, error: HELPER_DOWN }; }
  }
  const permitted = await chrome.permissions.contains(MCP_PERM).catch(() => false);
  const stored = await chrome.storage.local.get("mcp.connected").catch(() => ({} as Record<string, unknown>));
  if (permitted && isObj(stored) && stored["mcp.connected"] === true) return connectFlow();
  return { ok: true, connected: false, hasReport: false, takenAt: null, live: false };
}

async function disconnectFlow(): Promise<McpStatus> {
  try {
    // send() reopens a dropped port: the helper owns the shared report, so a dead port cannot prove it is gone
    const r = await send("disconnect");
    if (r.ok === true) {
      closePort(true);
      await setConnected(false);
      return { ok: true, connected: false, hasReport: false, takenAt: null };
    }
    return mapReply(r, "disconnect");
  } catch {
    return { ok: false, error: HELPER_DOWN };
  }
}

async function shareOnPort(snapshot: RoleSnapshot | null): Promise<McpStatus> {
  if (!snapshot) return { ok: false, error: "Could not share from this page. Reload it and try again." };
  if (!port) return { ok: false, error: NOT_CONNECTED };
  try { return mapReply(await send("share", { snapshot }), "share"); }
  catch { return { ok: false, error: HELPER_DOWN }; }
}

async function runtimeOp(msg: Record<string, unknown>, sender: chrome.runtime.MessageSender): Promise<McpStatus> {
  switch (msg.op) {
    case "connect": return connectFlow();
    case "status": return statusFlow();
    case "disconnect": return disconnectFlow();
    case "share": return shareOnPort(shareRequest({ type: MCP_SHARE, snapshot: msg.snapshot }, sender, chrome.runtime.id));
    default: return { ok: false, error: "The MCP helper did not accept the request." };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (!isObj(msg)) return;
  if (msg.type === MCP_SHARE) {
    const snapshot = shareRequest(msg, sender, chrome.runtime.id);
    void (async () => {
      if (!snapshot) return { ok: false, error: "Could not share from this page. Reload it and try again." } as McpStatus;
      if (!await chrome.permissions.contains(MCP_PERM).catch(() => false)) return { ok: false, error: NOT_CONNECTED } as McpStatus;
      return shareOnPort(snapshot);
    })().then(respond);
    return true; // async response
  }
  if (msg.type !== MCP_RPC) return;
  if (sender.id !== chrome.runtime.id) return;
  if (msg.op === "clearLog") {
    // Only ROXTRA's own pages (the popup) may clear the log: never a content script.
    const own = typeof sender.url === "string" && sender.url.startsWith(chrome.runtime.getURL?.("options/") ?? "\0");
    if (!own) { respond({ ok: false }); return; }
    void clearLog().then(() => respond({ ok: true }));
    return true;
  }
  void runtimeOp(msg, sender).then(respond);
  return true;
});

chrome.permissions?.onAdded?.addListener((perms) => {
  if (perms?.permissions?.includes("nativeMessaging")) void connectFlow();
});

chrome.permissions?.onRemoved?.addListener((perms) => {
  if (!perms?.permissions?.includes("nativeMessaging")) return;
  void (async () => {
    try { if (port) await send("disconnect"); } catch { /* best effort */ }
    closePort(true);
    await setConnected(false);
  })();
});

// An extension reload or a browser start drops the port. statusFlow() reopens it only for a bridge that was connected and still has
// its permission: a disconnect clears the flag, so the owner's choice stays.
chrome.runtime.onInstalled?.addListener(() => void statusFlow());
chrome.runtime.onStartup?.addListener(() => void statusFlow());

// 0.6.5 and earlier kept an approval mode under this key (session storage, local before 0.6.2). Nothing reads it now: drop it once.
chrome.runtime.onInstalled?.addListener(() => {
  for (const area of [chrome.storage.local, chrome.storage.session]) void area?.remove?.("mcp.approval")?.catch?.(() => undefined);
});
