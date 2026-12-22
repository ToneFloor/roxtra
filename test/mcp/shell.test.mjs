// MCP inside core's real worker shell: the messages the pages send, and what is loaded while it is off.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, later, startWorker } from "../kit.mjs";

const EXT = { id: "roxtra-test", url: "chrome-extension://roxtra-test/options/index.html" };
const start = async (local = {}) => {
  const c = fakeChrome({ local }), ports = [];
  c.cookies = { get: async () => ({ value: "x" }) };
  c.permissions = { contains: async () => true, onAdded: { list: [], addListener(f) { this.list.push(f); } }, onRemoved: { list: [], addListener(f) { this.list.push(f); } } };
  c.runtime.connectNative = (name) => { const p = { name, sent: [], onMessage: { addListener() {} }, onDisconnect: { addListener() {} }, postMessage(m) { this.sent.push(m); }, disconnect() {} }; ports.push(p); return p; };
  const w = await startWorker('export { worker } from "./features/mcp/worker"; export { mcpAsk, mcpShare } from "./features/mcp/messages";');
  return { c, w, ports };
};
// Break: start the bridge in started() without looking at the saved flag.
test("MCP off: a browser start opens nothing and writes nothing", async () => {
  const { c, w, ports } = await start();
  c.runtime.onStartup.fire(); await later(20);
  assert.equal(ports.length, 0);
  assert.deepEqual(Object.keys(c.storage.local.data).filter((k) => k.startsWith("mcp.")), []);
  assert.equal(await w.shell?.busy?.() ?? false, false);
});
// Break: skip mcpStart in started().
test("MCP on: a browser start opens the port again", async () => {
  const { c, ports } = await start({ "mcp.connected": true });
  c.runtime.onStartup.fire(); await later(50);
  assert.equal(ports.length, 1); assert.equal(ports[0].name, "com.roxtra.roles");
});
// Break: connect() without the restart (Connect fails for everybody who just pressed Allow), or a restart from a browser start (it never ends).
test("the permission was just allowed: ROXTRA restarts once, and that start opens the port", async () => {
  const { c, w, ports } = await start(); let reloads = 0;
  c.runtime.reload = () => { reloads++; }; const native = c.runtime.connectNative; delete c.runtime.connectNative;
  c.runtime.onStartup.fire(); await later(20); assert.equal(reloads, 0, "not connected: nothing to restart for");
  void w.send(w.mod.mcpAsk, { op: "connect" }, EXT); await later(50);
  assert.deepEqual([reloads, ports.length, c.storage.local.data["mcp.connected"]], [1, 0, true]);
  c.runtime.onStartup.fire(); await later(50); assert.equal(reloads, 1, "a start never restarts");
  c.runtime.connectNative = native; c.runtime.onStartup.fire(); await later(50); assert.equal(ports.length, 1);
});
// Break: from: "any" on mcpAsk.
test("a page on roblox.com cannot connect MCP or empty the list; our own page can", async () => {
  const { w, ports } = await start(), page = { id: "roxtra-test", url: "https://www.roblox.com/home", frameId: 0, tab: { id: 1 } };
  for (const op of ["connect", "clearLog", "status"]) { const r = await w.send(w.mod.mcpAsk, { op }, page); assert.notEqual(r?.ok, true, op); }
  assert.equal(ports.length, 0);
  assert.equal((await w.send(w.mod.mcpAsk, { op: "clearLog" }, EXT)).ok, true);
});
