// MCP bridge (scripts/mcp.mjs): one persistent native port (com.roxtra.roles) for the worker's lifetime, recreated on demand.
// The host reaches this worker with rpc frames (accounts.* and Roblox API tools); replies go back on the same port.
// The open port keeps the MV3 worker alive while connected; a 20 s ping keeps the pipe warm.
import { MCP_HOST, MCP_PERM, MCP_RPC, MCP_SHARE, shareRequest, type McpStatus } from "../shared/mcp";
import type { RoleSnapshot } from "../shared/groupadmin";
import { mcpAccounts } from "./accounts";
import { handleRobloxRpc } from "./mcpRoblox";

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
    p.onMessage.addListener((msg: unknown) => onPortMessage(msg));
    p.onDisconnect.addListener(() => {
      try { void chrome.runtime.lastError; } catch { /* no lastError outside Chrome */ }
      if (port !== p) return;
      port = null;
      stopPing();
      rejectPending();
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
  if (msg.type === "rpc") { void handleRpc(msg); return; }
  if (typeof msg.reqId !== "string") return;
  const p = pending.get(msg.reqId);
  if (!p) return;
  pending.delete(msg.reqId);
  clearTimeout(p.timer);
  p.resolve(msg);
}

async function handleRpc(msg: Record<string, unknown>) {
  let out: RpcOut;
  try { out = await dispatchRpc(msg.op, msg.params); }
  catch (e) { out = { ok: false, error: errText(e) }; }
  try { port?.postMessage({ op: "rpc_result", id: msg.id, ...out }); } catch { /* port closed */ }
}

async function dispatchRpc(opRaw: unknown, paramsRaw: unknown): Promise<RpcOut> {
  const op = typeof opRaw === "string" ? opRaw : "";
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
  const r = await handleRobloxRpc(op, paramsRaw);
  if (isObj(r) && r.ok === true) return { ok: true, data: r.data };
  const out: RpcFail = { ok: false, error: isObj(r) && typeof r.error === "string" ? r.error : "Operation failed." };
  if (isObj(r)) {
    if (r.code !== undefined) out.code = r.code as string;
    if (r.details !== undefined) out.details = r.details;
  }
  return out;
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
