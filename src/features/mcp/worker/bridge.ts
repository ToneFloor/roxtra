// The one native port to the helper (com.roxtra.roles). Open while connected: that keeps the worker alive, and a ping every 20 s keeps the pipe warm.
import { MCP_AGAIN, MCP_HOST, MCP_PERM, type McpStatus, type RoleSnapshot, guestsOf, toStatus } from "../messages";
import type { AccountsForMcp } from "../areas";
import { tracked } from "./busy";
import { invalidate } from "./cache";
import { answerCall, guestCall, sideCall } from "./call";
import { use } from "./host";
import { makeHost } from "./own";
import { shareRequest } from "./share";
import { isObj, type Obj, unref } from "./value";
export { mcpBusy } from "./busy";
export { clearLog } from "./log";

/** Before anything else here. `accounts` comes from background.js, where the switcher lives. */
export const begin = async (accounts: () => AccountsForMcp): Promise<void> => use(await makeHost(accounts));

const DOWN: McpStatus = { ok: false, error: "The MCP helper is not installed or did not answer." };
export const NOT_CONNECTED: McpStatus = { ok: false, error: "Connect MCP in the ROXTRA toolbar panel first." };
export const NOT_SHARED: McpStatus = { ok: false, error: "Could not share from this page. Reload it and try again." };
const REFUSED = "The MCP helper did not accept the request.";
const FLAG = "mcp.connected";

type Waiting = { done(m: Obj): void; fail(e: Error): void; timer: ReturnType<typeof setTimeout> };
let port: chrome.runtime.Port | null = null, ping: ReturnType<typeof setInterval> | undefined, asked = 0;
let turn = 0; // Disconnect ends every connect that is still on its way
const waiting = new Map<string, Waiting>();
const settle = (id: string): Waiting | undefined => { const w = waiting.get(id); if (w) { waiting.delete(id); clearTimeout(w.timer); } return w; };

function closed(): void {
  port = null;
  clearInterval(ping);
  for (const id of [...waiting.keys()]) settle(id)?.fail(new Error("The MCP helper disconnected."));
  invalidate();
}
function close(tell: boolean): void {
  const p = port; if (!p) return;
  closed();
  if (tell) try { p.disconnect(); } catch { /* already gone */ }
}
function open(): chrome.runtime.Port | null {
  if (port) return port;
  let p: chrome.runtime.Port;
  try { p = chrome.runtime.connectNative(MCP_HOST); } catch { return null; }
  if (!p) return null;
  port = p;
  p.onMessage.addListener((m: unknown) => { if (port === p && isObj(m)) receive(p, m); });
  p.onDisconnect.addListener(() => { void chrome.runtime.lastError; if (port === p) { closed(); void chrome.alarms?.create(MCP_AGAIN, { delayInMinutes: 1 }); } }); // it went away by itself
  ping = unref(setInterval(() => { void send("ping").catch(() => undefined); }, 20_000));
  return p;
}
/** Calls of guests that were cut off: no new request goes out for them. The helper gives every call a new id. */
const gone = new Set<string>();
function receive(p: chrome.runtime.Port, m: Obj): void {
  if (m.type !== "rpc") { if (typeof m.reqId === "string") settle(m.reqId)?.done(m); return; }
  if (m.op === "guest.gone") { if (isObj(m.params) && typeof m.params.id === "string") { gone.add(m.params.id); if (gone.size > 500) gone.delete(gone.keys().next().value!); } return; }
  void tracked(async () => {
    const r = m.op === "guest" ? await guestCall(m.params, () => port === p && !gone.has(String(m.id))) : await sideCall(m.op, m.params) ?? await answerCall(typeof m.op === "string" ? m.op : "", m.params, () => port === p);
    if (r) try { p.postMessage({ op: "rpc_result", id: m.id, ...r }); } catch { /* the port closed meanwhile */ }
  });
}
function send(op: string, extra: Obj = {}, ms = 30_000): Promise<Obj> {
  const p = open(); if (!p) return Promise.reject(new Error("no port"));
  const reqId = `rx-${Date.now().toString(36)}-${++asked}`;
  return new Promise((done, fail) => {
    const timer = unref(setTimeout(() => settle(reqId)?.fail(new Error("The MCP helper did not answer.")), ms));
    waiting.set(reqId, { done, fail, timer });
    try { p.postMessage({ op, ...extra, reqId }); } catch (e) { settle(reqId); if (port === p) close(false); fail(e instanceof Error ? e : new Error("The MCP helper disconnected.")); }
  });
}

/** The helper's answer in our words; its own are never shown. */
function reply(r: Obj, refused = REFUSED): McpStatus {
  if (r.ok === true) return toStatus(r, refused);
  return r.error === "not connected" ? NOT_CONNECTED : { ok: false, error: refused };
}
const remember = (on: boolean): Promise<boolean> => chrome.storage.local.set({ [FLAG]: on }).then(() => true, () => false);
const STUCK: McpStatus = { ok: false, error: "The browser could not save that MCP is off. Try again." }; // it would come back by itself
const permitted = () => chrome.permissions.contains(MCP_PERM).catch(() => false);

/** The user asked for it. Chrome gives a running extension no connectNative when its permission is allowed; only a restart does. So: note that we are
 *  wanted and restart, and the start opens the port. Never from a start itself: that could go round for ever. */
export async function connect(): Promise<McpStatus> {
  if (typeof chrome.runtime.connectNative === "function" || !await permitted()) return begun(turn, 15_000);
  await remember(true);
  chrome.runtime.reload();
  return DOWN;
}
/** `ms`: for both steps together. Somebody who pressed Connect looks at the button all that time; the first start of the helper takes a slow computer some seconds. */
async function begun(mine = turn, ms = 60_000): Promise<McpStatus> {
  const end = Date.now() + ms;
  try {
    for (const op of ["connect", "hello"] as const) {
      if (mine !== turn) return DOWN;
      const r = await send(op, {}, Math.min(30_000, end - Date.now()));
      if (r.ok !== true) { close(true); return reply(r); }
      if (op === "hello" && mine === turn) { await remember(true); return { ...toStatus({ ...r, connected: true, live: true }, REFUSED) }; }
    }
  } catch { close(false); }
  return DOWN;
}
/** No answer, but the port opens again by itself. */
const waits = (s: McpStatus): McpStatus => s.ok ? s : { ...s, waiting: true };
/** Also opens the port again after a browser start or an update, but only for a bridge the user connected and did not disconnect.
 *  Somebody looks at the popup: a silent helper is called away after 8 s, while the try goes on. */
export const status = (): Promise<McpStatus> => Promise.race([now(), new Promise<McpStatus>((r) => { unref(setTimeout(() => r(waits(DOWN)), 8000)); })]);
async function now(): Promise<McpStatus> {
  const wanted = async () => (await chrome.storage.local.get(FLAG).catch((): Obj => ({})))?.[FLAG] === true;
  if (port) try { const s = reply(await send("status")); return s.ok ? { ...s, live: true } : s; } catch { return await wanted() ? waits(DOWN) : DOWN; }
  const mine = turn;
  if (await wanted() && await permitted()) { const s = await begun(mine); return mine !== turn ? s : waits(s); }
  return { ok: true, connected: false, hasReport: false, takenAt: null, live: false };
}
/** The helper owns the shared report, so a dead port proves nothing: open it again and ask. It does not answer: off all the same, and it stays off. */
export async function disconnect(): Promise<McpStatus> {
  turn++;
  try {
    const r = await send("disconnect", {}, 8000);
    if (r.ok !== true) return reply(r);
    close(true);
    return await remember(false) ? { ok: true, connected: false, hasReport: false, takenAt: null, ...guestsOf(r) } : STUCK;
  } catch {
    turn++; close(true); // also a reconnect that began while we waited
    return await remember(false) ? { ok: true, connected: false, hasReport: true, takenAt: null } : STUCK;
  }
}
/** The browser permission went away: same as Disconnect, as far as it still works. */
export async function revoked(): Promise<void> {
  turn++;
  if (port) await send("disconnect").catch(() => undefined);
  close(true);
  await remember(false);
}
export const shareFrom = (m: unknown, sender: chrome.runtime.MessageSender): Promise<McpStatus> => share(shareRequest(m, sender, chrome.runtime.id));
async function share(snapshot: RoleSnapshot | null): Promise<McpStatus> {
  if (!snapshot) return NOT_SHARED;
  if (!await permitted() || !port) return NOT_CONNECTED;
  try { return reply(await send("share", { snapshot }), "The MCP helper did not accept this report."); } catch { return DOWN; }
}
