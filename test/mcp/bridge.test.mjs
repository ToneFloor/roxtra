// 0.8.0's test/unit/mcp-bg.test.mjs, assertions unchanged. The MCP background bridge: native port handshake, rpc dispatch to accounts/roblox handlers, disconnect, and permission wake.
// Fails if the rpc_result wiring, try/catch guard, disconnect close, or permissions.onAdded handshake breaks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { loadOld } from "./old.mjs";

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
  const events = { message: makeEvent(), onAdded: makeEvent(), onRemoved: makeEvent(), onInstalled: makeEvent(), onStartup: makeEvent() };
  const hosts = [], ports = [], accountsCalls = [], robloxCalls = [], cloudCalls = [];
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
      onInstalled: events.onInstalled,
      onStartup: events.onStartup,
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
    chrome, events, hosts, ports, accounts, accountsCalls, robloxCalls, cloudCalls, storage,
    setPermission: (v) => { perm = v; },
    roblox: async (op, params) => { robloxCalls.push([op, params]); return { ok: true, data: null }; },
    cloud: async (op, params) => { cloudCalls.push([op, params]); return { ok: true, data: null }; },
  };
}

async function load(env) {
  globalThis.__accounts = env.accounts;
  globalThis.__rxRoblox = env.roblox;
  const cloud = env.cloud, roblox = (...a) => globalThis.__rxRoblox(...a);
  globalThis.__groups = { apikeys: cloud, universes: cloud, users: cloud, group: roblox, roblox };
  globalThis.chrome = env.chrome;
  return loadOld({ groups: true, listen: true });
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

// Fails if a helper that went away by itself is never asked again, or if a browser with remote control disconnected keeps asking.
test("a helper that goes away by itself is asked again later; after Disconnect it is not", async () => {
  const env = makeEnv({ permission: true }), alarms = [];
  env.chrome.alarms = { create: async (name, o) => { alarms.push([name, o.delayInMinutes]); } };
  const { mcpStart } = await load(env);
  const port = await openConnected(env);
  port.disconnect(); await tick();
  assert.deepEqual(alarms, [["mcp.again", 1]]);
  const retry = mcpStart(); await tick();
  env.ports.at(-1).disconnect(); await retry; // still down
  assert.deepEqual(alarms.at(-1), ["mcp.again", 5]);
  const back = await openConnected(env); alarms.length = 0;
  const off = ask(env, { type: "rx-mcp", op: "disconnect" }); await tick();
  for (const f of back.sent.filter((m) => m.op === "disconnect")) reply(back, f, { ok: true, connected: false });
  await off; await mcpStart(); await tick();
  assert.deepEqual(alarms, []);
});

// Fails if a reconnect that was already under way finishes after Disconnect and switches remote control back on.
test("Disconnect also ends a reconnect that is still waiting", async () => {
  const env = makeEnv({ permission: true }), { mcpStart } = await load(env);
  env.storage.set("mcp.connected", true);
  let go; env.chrome.permissions.contains = () => new Promise((r) => { go = () => r(true); });
  const retry = mcpStart(); await tick();
  const off = ask(env, { type: "rx-mcp", op: "disconnect" }); await tick();
  const port = env.ports.at(-1); reply(port, port.sent.find((m) => m.op === "disconnect"), { ok: true, connected: false });
  assert.equal((await off).connected, false);
  go(); await retry; await tick();
  assert.equal(env.storage.get("mcp.connected"), false);
  assert.equal(env.ports.flatMap((p) => p.sent).some((m) => m.op === "connect"), false);
});

// Fails if remote control can't be switched off while the helper is away: it would come back by itself later.
test("the helper is away: the panel can tell, and Disconnect holds", async () => {
  const env = makeEnv({ permission: true }), { mcpStart, toStatus } = await load(env);
  env.storage.set("mcp.connected", true);
  const status = ask(env, { type: "rx-mcp", op: "status" }); await tick(); env.ports.at(-1).disconnect();
  assert.deepEqual([(await status).ok, (await status).waiting], [false, true]);
  const port = await openConnected(env), late = ask(env, { type: "rx-mcp", op: "status" }); await tick(); port.disconnect();
  assert.equal((await late).waiting, true, "also when it goes silent on an open connection: the button must stay Disconnect");
  const off = ask(env, { type: "rx-mcp", op: "disconnect" }); await tick(); env.ports.at(-1).disconnect();
  assert.deepEqual(await off, { ok: true, connected: false, hasReport: true, takenAt: null });
  assert.equal(env.storage.get("mcp.connected"), false);
  const n = env.ports.length; await mcpStart(); await tick();
  assert.equal(env.ports.length, n, "nobody asks the helper any more");
  assert.equal(toStatus({ ok: false, error: "x", waiting: true }, "").waiting, true); assert.equal("waiting" in toStatus({ ok: false }, ""), false);
});
// Fails if the panel says "it stays off" while the browser still holds that MCP is on: the next start would connect again.
test("Disconnect that can't be saved is not called done", async () => {
  const env = makeEnv({ permission: true }); await load(env);
  env.storage.set("mcp.connected", true); env.chrome.storage.local.set = async () => { throw new Error("full"); };
  const off = ask(env, { type: "rx-mcp", op: "disconnect" }); await tick(); env.ports.at(-1).disconnect();
  assert.equal((await off).ok, false);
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

// Fails if dispatchRpc stops routing apikeys.*, universes.*, or users.* ops to handleCloudRpc.
test("rpc apikeys.*, universes.*, and users.* route to handleCloudRpc instead of handleRobloxRpc", async () => {
  const env = makeEnv();
  env.cloud = async (op, params) => {
    env.cloudCalls.push([op, params]);
    return { ok: true, data: { routed: op } };
  };
  await load(env);
  const port = await openConnected(env);
  for (const [id, op, params] of [
    ["c1", "apikeys.list", { groupId: 7 }],
    ["c2", "universes.list", { groupId: 7 }],
    ["c3", "users.get", { userId: 1 }],
  ]) {
    emit(port, { type: "rpc", id, op, params });
    await tick();
    assert.deepEqual(port.sent.at(-1), { op: "rpc_result", id, ok: true, data: { routed: op } });
  }
  assert.equal(env.robloxCalls.length, 0);
  assert.deepEqual(env.cloudCalls.map(([op]) => op), ["apikeys.list", "universes.list", "users.get"]);
});

test("saved-account role checks pass only public IDs and never switch logins", async () => {
  const env = makeEnv();
  env.accounts.savedUserIds = async () => [11, 22];
  const { dispatchRpc } = await load(env);
  const params = { savedAccounts: true, groupId: 5 };
  const r = await dispatchRpc("users.groups", params);
  assert.equal(r.ok, true);
  assert.deepEqual(env.cloudCalls, [["users.groups", { ...params, userIds: [11, 22] }]]);
  assert.deepEqual(env.accountsCalls, []);
  assert.equal((await dispatchRpc("users.groups", { ...params, userId: 11 })).ok, false);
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

// Fails if a write overlaps reads, reads serialize, or zero-based references address completion order.
test("batch runs independent reads together and waits at writes and dependencies", async () => {
  const env = makeEnv(), calls = [];
  let release;
  const first = new Promise(resolve => { release = resolve; });
  env.roblox = async (op, params) => {
    calls.push([op, params]);
    if (calls.length === 1) await first;
    return { ok: true, data: { groupId: params.groupId, rows: [12, 13] } };
  };
  const { dispatchRpc } = await load(env);
  const job = dispatchRpc("batch", { concurrency: 2, steps: [
    { op: "group.info", params: { groupId: 1 } },
    { tool: "roxtra_group_members", params: { groupId: 2 } },
    { op: "group.members", params: { groupId: { $ref: "steps.0.data.groupId" } } },
    { tool: "roxtra_group_set_member_role", params: { groupId: 1, roleId: 25, userIds: { $ref: "steps.2.data.rows" } } },
  ] });
  await tick();
  assert.deepEqual(calls, [["group.info", { groupId: 1 }], ["group.members", { groupId: 2 }]]);
  release();
  const r = await job;
  assert.deepEqual(calls.slice(2), [["group.members", { groupId: 1 }], ["group.setMemberRole", { groupId: 1, roleId: 25, userIds: [12, 13] }]]);
  assert.deepEqual(r.data.summary, { succeeded: 4, failed: 0, skipped: 0 });
});

// Fails if invalid steps execute earlier writes, a failed reference resolves, or a challenge is ignored.
test("batch preflights scope, catches exceptions and counts skipped steps", async () => {
  const env = makeEnv(), read = { op: "group.info", params: { groupId: 7 } };
  let count = 0;
  env.roblox = async () => {
    if (++count === 1) throw new Error("failed step");
    if (count === 2) return { ok: false, code: "challenge", error: "verification" };
    return { ok: true, data: {} };
  };
  const { dispatchRpc } = await load(env);
  for (const op of ["accounts.switch", "accounts.export", "roblox.fetch", "batch", "apikeys.create", "group.typo"]) {
    const r = await dispatchRpc("batch", { steps: [read, { op, params: {} }] });
    assert.equal(r.ok, false);
  }
  assert.equal(count, 0);
  const badRef = { op: "group.join", params: { groupId: { $ref: "steps.0.data.id" } } };
  const r = await dispatchRpc("batch", { steps: [read, badRef, read, read], stopOnError: false });
  assert.deepEqual(r.data.summary, { succeeded: 0, failed: 3, skipped: 1 });
  assert.match(r.data.steps[0].error, /failed step/);
  assert.match(r.data.steps[1].error, /reference/);
  assert.equal(r.data.steps[2].code, "challenge");
  assert.equal(count, 2);
  const stop = await dispatchRpc("batch", { steps: [badRef, read] });
  assert.equal(stop.data.summary.skipped, 1);
});

// Fails if a changed login is allowed to continue a batch or the port receives an oversized frame.
test("live RPC stops on login change and limits UTF-8 output size", async () => {
  const env = makeEnv();
  let reads = 0, requests = 0;
  env.chrome.cookies = { get: async () => ({ value: ++reads === 1 ? "a" : "b" }) };
  const old = globalThis.fetch;
  globalThis.fetch = async () => { requests++; return Response.json({}); };
  try {
    env.roblox = async (op, _, f) => {
      if (op === "group.join") await f("https://groups.roblox.com/");
      return { ok: true, data: "界".repeat(710_000) };
    };
    await load(env);
    const port = await openConnected(env);
    const request = op => new Promise(resolve => {
      port.postMessage = resolve;
      emit(port, { type: "rpc", id: "1", op, params: {} });
    });
    const failure = await request("group.join");
    assert.equal(requests, 0);
    assert.match(failure.error, /changed/);
    assert.equal((await request("group.info")).code, "too_large");
  } finally { globalThis.fetch = old; }
});

test("a queued write cannot start during the final request timeout window", async t => {
  const env = makeEnv();
  env.chrome.cookies = { get: async () => null };
  const now = Date.now.bind(Date); let late = 0;
  t.mock.method(Date, "now", () => now() + late);
  const network = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  env.roblox = async (_, params, request) => {
    late = 91_000; // breaks if only a timer is looked at: it sleeps with the computer
    await request("https://groups.roblox.com/", { method: "PATCH" });
    return { ok: true, data: {} };
  };
  await load(env);
  const port = await openConnected(env);
  const reply = await new Promise(resolve => {
    port.postMessage = resolve;
    emit(port, { type: "rpc", id: "expired", op: "group.updateRole", params: {} });
  });
  assert.equal(network.mock.callCount(), 0);
  assert.match(reply.error, /time limit/);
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

// After a reload or a browser start: nobody is at the PC to open the popup. Fails if the worker stops reconnecting, or reconnects against the owner's choice.
async function wake(event, { connected, permission }) {
  const env = makeEnv({ permission });
  if (connected !== undefined) env.storage.set("mcp.connected", connected);
  await load(env);
  env.events[event].emit({ reason: "update" });
  for (let i = 0; i < 5; i++) await tick();
  return env;
}
for (const [event, when] of [["onInstalled", "an extension reload"], ["onStartup", "a browser start"]]) {
  test(`the bridge comes back by itself after ${when}`, async () => {
    const env = await wake(event, { connected: true, permission: true }), port = env.ports[0];
    assert.equal(env.ports.length, 1); assert.equal(port.sent[0].op, "connect");
    reply(port, port.sent[0], { ok: true, connected: true, hasReport: false, takenAt: null });
    await tick();
    assert.equal(port.sent[1].op, "hello");
    reply(port, port.sent[1], { ok: true, connected: true, live: true, hasReport: false, takenAt: null });
    await tick();
    const status = ask(env, { type: "rx-mcp", op: "status" });
    await tick();
    reply(port, port.sent.at(-1), { ok: true, connected: true, hasReport: false, takenAt: null });
    assert.deepEqual([(await status).connected, env.ports.length], [true, 1], "live, on one port");
  });
  test(`after ${when}, a bridge the owner disconnected stays disconnected`, async () => {
    const env = await wake(event, { connected: false, permission: true });
    assert.equal(env.ports.length, 0); assert.equal(env.storage.get("mcp.connected"), false);
  });
  test(`after ${when}, a bridge that was never connected stays off`, async () => {
    assert.equal((await wake(event, { permission: true })).ports.length, 0);
  });
  test(`after ${when}, a bridge without its permission stays off`, async () => {
    assert.equal((await wake(event, { connected: true, permission: false })).ports.length, 0);
  });
}
