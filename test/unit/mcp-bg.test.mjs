// The MCP background bridge: native port handshake, rpc dispatch to accounts/roblox handlers, disconnect, and permission wake.
// Fails if the rpc_result wiring, try/catch guard, disconnect close, or permissions.onAdded handshake breaks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import * as esbuild from "esbuild";

const stub = {
  name: "stub-mcp-deps",
  setup(b) {
    b.onResolve({ filter: /^\.\/accounts$/ }, () => ({ path: "accounts", namespace: "stub" }));
    b.onResolve({ filter: /^\.\/mcpRoblox$/ }, () => ({ path: "mcpRoblox", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents: args.path === "accounts"
        ? "export const mcpAccounts = globalThis.__rxAccounts;"
        : "export const handleRobloxRpc = (...a) => globalThis.__rxRoblox(...a);",
      loader: "js",
    }));
  },
};
const { outputFiles } = await esbuild.build({ entryPoints: ["src/background/mcp.ts"], bundle: true, format: "esm", write: false, plugins: [stub] });
const bundle = outputFiles[0].text;

function makeEvent() {
  const ls = new Set();
  return {
    ls,
    addListener(f) { ls.add(f); },
    removeListener(f) { ls.delete(f); },
    hasListener(f) { return ls.has(f); },
    emit(...a) { for (const f of [...ls]) f(...a); },
  };
}

function makePort() {
  const onMessage = makeEvent(), onDisconnect = makeEvent();
  const port = {
    sent: [],
    disconnected: 0,
    onMessage,
    onDisconnect,
    postMessage(msg) {
      if (port.disconnected) throw new Error("disconnected");
      port.sent.push(msg);
    },
    disconnect() {
      port.disconnected++;
      for (const f of [...onDisconnect.ls]) f();
    },
  };
  return port;
}

function makeEnv({ permission = false } = {}) {
  const storage = new Map();
  const events = { message: makeEvent(), onAdded: makeEvent(), onRemoved: makeEvent() };
  const hosts = [], ports = [], accountsCalls = [], robloxCalls = [];
  let perm = permission;
  const accounts = {
    list: async (opts) => { accountsCalls.push(["list", opts]); return { accounts: [] }; },
    unlock: async (passphrase) => { accountsCalls.push(["unlock", passphrase]); return { unlocked: true }; },
    switchTo: async (opts) => { accountsCalls.push(["switchTo", opts]); return { switched: true }; },
    saveCurrent: async () => { accountsCalls.push(["saveCurrent"]); return { saved: true }; },
    exportAll: async (opts) => { accountsCalls.push(["exportAll", opts]); return { exported: true }; },
    recovery: async (action) => { accountsCalls.push(["recovery", action]); return { action }; },
  };
  const chrome = {
    runtime: {
      id: "ext",
      lastError: undefined,
      onMessage: events.message,
      connectNative(host) {
        hosts.push(host);
        const p = makePort();
        ports.push(p);
        return p;
      },
    },
    permissions: {
      contains: async (p) => perm && !!p?.permissions?.includes("nativeMessaging"),
      onAdded: events.onAdded,
      onRemoved: events.onRemoved,
    },
    storage: {
      local: {
        get: async (k) => {
          const keys = typeof k === "string" ? [k] : Array.isArray(k) ? k : Object.keys(k ?? {});
          return Object.fromEntries(keys.filter((x) => storage.has(x)).map((x) => [x, storage.get(x)]));
        },
        set: async (o) => { for (const [k, v] of Object.entries(o)) storage.set(k, v); },
      },
    },
  };
  return {
    chrome, events, hosts, ports, accounts, accountsCalls, robloxCalls, storage,
    setPermission: (v) => { perm = v; },
    roblox: async (op, params) => { robloxCalls.push([op, params]); return { ok: true, data: null }; },
  };
}

let loaded = 0;
async function load(env) {
  globalThis.__rxAccounts = env.accounts;
  globalThis.__rxRoblox = env.roblox;
  globalThis.chrome = env.chrome;
  return import("data:text/javascript;base64," + Buffer.from(bundle + "\n//" + (++loaded)).toString("base64"));
}

const ask = (env, msg, sender = { id: "ext" }) => new Promise((resolve) => {
  let answered = false, async = false;
  const respond = (v) => { if (!answered) { answered = true; resolve(v); } };
  for (const f of [...env.events.message.ls]) if (f(msg, sender, respond) === true) async = true;
  if (!async) resolve(undefined);
});
const emit = (port, msg) => port.onMessage.emit(msg);
const reply = (port, frame, body) => emit(port, { ...body, reqId: frame.reqId });

async function openConnected(env) {
  const pending = ask(env, { type: "rx-mcp", op: "connect" });
  await tick();
  const port = env.ports.at(-1);
  assert.ok(port, "connect opened the native port");
  assert.equal(port.sent[0].op, "connect");
  reply(port, port.sent[0], { ok: true, connected: true, hasReport: false, takenAt: null });
  await tick();
  assert.equal(port.sent[1].op, "hello");
  reply(port, port.sent[1], { ok: true, connected: true, live: true, hasReport: false, takenAt: null });
  const res = await pending;
  assert.equal(res.ok, true, "connect resolved");
  return port;
}

test("connect opens the port, sends connect then hello, and reports live", async () => {
  const env = makeEnv();
  await load(env);
  const pending = ask(env, { type: "rx-mcp", op: "connect" });
  await tick();
  assert.deepEqual(env.hosts, ["com.roxtra.roles"]);
  const port = env.ports[0];
  assert.equal(port.sent[0].op, "connect");
  assert.equal(typeof port.sent[0].reqId, "string");
  assert.equal(env.storage.get("mcp.connected"), undefined, "not persisted before hello replies");
  reply(port, port.sent[0], { ok: true, connected: true, hasReport: false, takenAt: null });
  await tick();
  assert.equal(port.sent[1].op, "hello");
  assert.equal(typeof port.sent[1].reqId, "string");
  assert.notEqual(port.sent[1].reqId, port.sent[0].reqId);
  assert.equal(env.storage.get("mcp.connected"), undefined, "still not persisted before hello replies");
  reply(port, port.sent[1], { ok: true, connected: true, live: true, hasReport: true, takenAt: "2026-01-02T03:04:05.000Z" });
  const res = await pending;
  assert.deepEqual(res, { ok: true, connected: true, hasReport: true, takenAt: "2026-01-02T03:04:05.000Z", live: true });
  assert.equal(env.storage.get("mcp.connected"), true);
});

test("rpc accounts.list calls mcpAccounts.list and posts rpc_result", async () => {
  const env = makeEnv();
  await load(env);
  const port = await openConnected(env);
  emit(port, { type: "rpc", id: "1", op: "accounts.list", params: {} });
  await tick();
  assert.deepEqual(env.accountsCalls, [["list", {}]]);
  assert.deepEqual(port.sent.at(-1), { op: "rpc_result", id: "1", ok: true, data: { accounts: [] } });
});

test("rpc roblox.fetch forwards failure fields intact", async () => {
  const env = makeEnv();
  env.roblox = async (op, params) => {
    env.robloxCalls.push([op, params]);
    return { ok: false, error: "Nope.", code: "forbidden", details: { status: 403 } };
  };
  await load(env);
  const port = await openConnected(env);
  const params = { url: "https://groups.roblox.com/v1/groups/1" };
  emit(port, { type: "rpc", id: "r2", op: "roblox.fetch", params });
  await tick();
  assert.deepEqual(env.robloxCalls, [["roblox.fetch", params]]);
  assert.deepEqual(port.sent.at(-1), { op: "rpc_result", id: "r2", ok: false, error: "Nope.", code: "forbidden", details: { status: 403 } });
});

test("a throwing handler returns an error and never throws out of the listener", async () => {
  const env = makeEnv();
  env.accounts.list = async () => { throw new Error("boom"); };
  await load(env);
  const port = await openConnected(env);
  emit(port, { type: "rpc", id: "t1", op: "accounts.list", params: {} });
  await tick();
  assert.deepEqual(port.sent.at(-1), { op: "rpc_result", id: "t1", ok: false, error: "boom" });
  globalThis.__rxRoblox = async () => { throw { cookie: "secret" }; };
  emit(port, { type: "rpc", id: "t2", op: "roblox.fetch", params: {} });
  await tick();
  assert.deepEqual(port.sent.at(-1), { op: "rpc_result", id: "t2", ok: false, error: "Operation failed." });
});

test("disconnect closes the port and a later status reports disconnected", async () => {
  const env = makeEnv({ permission: true });
  await load(env);
  const port = await openConnected(env);
  const pending = ask(env, { type: "rx-mcp", op: "disconnect" });
  await tick();
  const frame = port.sent.at(-1);
  assert.equal(frame.op, "disconnect");
  assert.equal(typeof frame.reqId, "string");
  reply(port, frame, { ok: true, connected: false, hasReport: false, takenAt: null });
  const res = await pending;
  assert.deepEqual(res, { ok: true, connected: false, hasReport: false, takenAt: null });
  assert.ok(port.disconnected > 0, "port was closed");
  assert.equal(env.storage.get("mcp.connected"), false);
  const before = env.ports.length;
  const status = await ask(env, { type: "rx-mcp", op: "status" });
  assert.equal(status.ok, true);
  assert.equal(status.connected, false);
  assert.equal(env.ports.length, before, "no reconnect while stored connected is false");
});

test("disconnect after the native port dropped still asks the helper to delete the report", async () => {
  const env = makeEnv({ permission: true });
  await load(env);
  const port = await openConnected(env);
  port.onDisconnect.emit(); // helper or browser closed the port; a shared report may still be on disk
  const first = ask(env, { type: "rx-mcp", op: "disconnect" });
  await tick();
  const next = env.ports.at(-1);
  assert.ok(next && next !== port, "disconnect opens a new native port");
  assert.equal(next.sent[0].op, "disconnect");
  reply(next, next.sent[0], { ok: false, error: "could not disconnect" });
  const failed = await first;
  assert.equal(failed.ok, false, "a failed delete is not reported as success");
  assert.equal(env.storage.get("mcp.connected"), true, "still marked connected for a retry");
  const stillAsk = ask(env, { type: "rx-mcp", op: "status" });
  await tick();
  reply(next, next.sent.at(-1), { ok: true, connected: true, hasReport: true, takenAt: null, live: true });
  const still = await stillAsk;
  assert.deepEqual([still.ok, still.connected, still.hasReport, still.live], [true, true, true, true], "a failed disconnect keeps the live link");
  const second = ask(env, { type: "rx-mcp", op: "disconnect" });
  await tick();
  reply(next, next.sent.at(-1), { ok: true, connected: false, hasReport: false, takenAt: null });
  assert.deepEqual(await second, { ok: true, connected: false, hasReport: false, takenAt: null });
  assert.ok(next.disconnected > 0, "port was closed after the helper confirmed");
  assert.equal(env.storage.get("mcp.connected"), false);
});

test("permissions.onAdded with nativeMessaging starts connect and hello", async () => {
  const env = makeEnv();
  await load(env);
  env.events.onAdded.emit({ permissions: ["nativeMessaging"] });
  await tick();
  const port = env.ports.at(-1);
  assert.ok(port, "onAdded opened the native port");
  assert.equal(port.sent[0].op, "connect");
  reply(port, port.sent[0], { ok: true, connected: true, hasReport: false, takenAt: null });
  await tick();
  assert.equal(port.sent[1].op, "hello");
  reply(port, port.sent[1], { ok: true, connected: true, live: true, hasReport: false, takenAt: null });
  await tick();
  assert.equal(env.storage.get("mcp.connected"), true);
});
