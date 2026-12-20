// The MCP worker (src/background/mcp.ts + mcpLog.ts): every call runs without a prompt; dry runs, the activity log and
// the read cache. Roblox, Open Cloud, developer tools and accounts are stubbed: no network, no browser.
// Fails if a call waits for a click or opens a window, a dry run writes, the log records secrets, or the cache leaks
// across logins or writes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import * as esbuild from "esbuild";

const AREA_MODULES = ["mcpCreate", "mcpExperience", "mcpOps", "mcpEconomy", "mcpSocial"];
const stub = {
  name: "stub-mcp-deps",
  setup(b) {
    for (const n of ["accounts", "mcpRoblox", "mcpCloud", "mcpDev", ...AREA_MODULES]) b.onResolve({ filter: new RegExp(`^\\./${n}$`) }, () => ({ path: n, namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents: {
        accounts: "export const mcpAccounts = globalThis.__ax.accounts, serialAccountOp = f => f();",
        mcpRoblox: "export const handleRobloxRpc = (...a) => globalThis.__ax.roblox(...a), stageChunk = (p) => ({ ok: true, data: { staged: p.index } }), dropFile = () => {}, stagedLogin = () => undefined, LOGIN_CHANGED = {};",
        ...Object.fromEntries(AREA_MODULES.map((n) => [n, `export const handle${n.slice(3)}Rpc = (...a) => globalThis.__ax.area(...a);`])),
        mcpCloud: "export const handleCloudRpc = (...a) => globalThis.__ax.cloud(...a);",
        mcpDev: "export const handleDevRpc = (...a) => globalThis.__ax.dev(...a), previewAction = (...a) => globalThis.__ax.preview(...a);",
      }[args.path],
      loader: "js",
    }));
  },
};
const { outputFiles } = await esbuild.build({ entryPoints: ["src/background/mcp.ts"], bundle: true, format: "esm", write: false, plugins: [stub] });
const bundle = outputFiles[0].text;

const event = () => { const ls = new Set(); return { ls, addListener: (f) => ls.add(f), removeListener: (f) => ls.delete(f), emit: (...a) => { for (const f of [...ls]) f(...a); } }; };
let loaded = 0;
async function until(fn, ms = 1000) { const end = Date.now() + ms; while (!fn() && Date.now() < end) await new Promise((r) => setTimeout(r, 2)); return fn(); }

// local / sess: storage entries already there, e.g. the old key from 0.6.5.
async function setup({ local = {}, sess = {} } = {}) {
  const storage = new Map(Object.entries(local)), session = new Map(Object.entries(sess));
  const ev = { message: event(), changed: event(), installed: event() };
  const calls = [], windows = [], badges = [], broadcasts = [];
  let port;
  const env = {
    calls, windows, badges, broadcasts, storage, session,
    accounts: { switchTo: async (o) => { calls.push(["switch", o]); return { userId: 2 }; }, unlock: async () => ({ unlocked: true }), list: async () => ({ accounts: [] }) },
    roblox: async (op, params) => { calls.push([op, params]); return { ok: true, data: { done: op } }; },
    cloud: async (op, params) => { calls.push([op, params]); return { ok: true, data: { done: op } }; },
    dev: async (op, params) => { calls.push([op, params]); return { ok: true, data: { done: op } }; },
    preview: async (op, p) => ({ title: "Update role", target: `community ${p.groupId}`, changes: [{ field: "name", from: "Old", to: p.name ?? "x" }], notes: [], undo: "Run it back." }),
  };
  globalThis.__ax = env;
  globalThis.chrome = {
    runtime: {
      id: "ext", onMessage: ev.message, onInstalled: ev.installed, getURL: (p) => "chrome-extension://ext/" + p,
      sendMessage: async (m) => { broadcasts.push(m); },
      connectNative: () => {
        const onMessage = event(), onDisconnect = event();
        port = { sent: [], onMessage, onDisconnect, postMessage(m) { port.sent.push(m); }, disconnect() { onDisconnect.emit(); } };
        return port;
      },
    },
    permissions: { contains: async () => true, onAdded: event(), onRemoved: event() },
    storage: {
      onChanged: ev.changed,
      local: {
        get: async (k) => Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => storage.has(x)).map((x) => [x, storage.get(x)])),
        set: async (o) => { for (const [k, v] of Object.entries(o)) { const old = storage.get(k); storage.set(k, v); ev.changed.emit({ [k]: { oldValue: old, newValue: v } }, "local"); } },
        remove: async (k) => { for (const x of [].concat(k)) storage.delete(x); },
      },
      session: {
        get: async (k) => Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => session.has(x)).map((x) => [x, session.get(x)])),
        set: async (o) => { for (const [k, v] of Object.entries(o)) session.set(k, v); },
        remove: async (k) => { for (const x of [].concat(k)) session.delete(x); },
      },
    },
    cookies: { get: async () => ({ value: "login-a" }) },
    action: { setBadgeText: async (o) => { badges.push(o.text); }, setBadgeBackgroundColor: async () => {} },
    windows: { create: async (o) => { windows.push(o); return { id: 5 }; }, update: async () => ({}) },
  };
  const mod = await import("data:text/javascript;base64," + Buffer.from(bundle + "\n//" + (++loaded)).toString("base64"));
  const ask = (msg, sender = { id: "ext", url: "chrome-extension://ext/options/popup.html" }) => new Promise((resolve) => {
    let async = false;
    for (const f of [...ev.message.ls]) if (f(msg, sender, resolve) === true) async = true;
    if (!async) setTimeout(() => resolve(undefined), 5);
  });
  const connecting = ask({ type: "rx-mcp", op: "connect" });
  await tick();
  port.onMessage.emit({ ok: true, connected: true, reqId: port.sent[0].reqId });
  await tick();
  port.onMessage.emit({ ok: true, connected: true, live: true, reqId: port.sent[1].reqId });
  assert.equal((await connecting).ok, true);
  const reply = (id) => port.sent.find((m) => m.op === "rpc_result" && m.id === id);
  // Waits for the reply (login digests use WebCrypto, so a few macrotasks); undefined when no reply came.
  const rpc = async (id, op, params, ms = 150) => { port.onMessage.emit({ type: "rpc", id, op, params }); await until(() => reply(id), ms); return reply(id); };
  const flushLog = async () => { await new Promise((r) => setTimeout(r, 600)); return storage.get("mcp.log") ?? []; };
  return { env, mod, ask, rpc, port: () => port, flushLog, ev };
}

const role = { groupId: 7, roleId: 9, name: "Editor" };


// The owner controls accounts from far away: nobody is at the browser to click. Fails if any op waits for a prompt,
// opens a window or sets a toolbar badge, even with the old "ask" mode still in storage.
test("every call runs at once: no prompt, window or badge, for any op", async () => {
  const s = await setup({ local: { "mcp.approval": "ask" }, sess: { "mcp.approval": "ask" } });
  s.env.accounts.exportAll = async () => { s.env.calls.push(["export"]); return { count: 0, accounts: [] }; };
  s.env.accounts.saveCurrent = async () => { s.env.calls.push(["save"]); return { saved: true }; };
  s.env.accounts.recovery = async (a) => { s.env.calls.push(["recovery", a]); return { recovering: false }; };
  s.env.accounts.unlock = async () => { s.env.calls.push(["unlock"]); return { unlocked: true }; };
  for (const [id, op, params] of [["w1", "group.updateRole", role], ["w2", "group.exile", { groupId: "7", userId: "3" }],
    ["w3", "apikeys.revoke", { apiKeyId: "k" }], ["w4", "apikeys.create", { name: "CI" }], ["w5", "apikeys.update", { apiKeyId: "k", name: "x" }],
    ["w6", "accounts.export", {}], ["w7", "accounts.unlock", { passphrase: "hunter2" }], ["w8", "accounts.switch", { userId: 2 }],
    ["w9", "accounts.saveCurrent", {}], ["w10", "accounts.recovery", { action: "restore" }],
    ["w11", "roblox.fetch", { url: "https://accountsettings.roblox.com/v1/email" }], ["w12", "roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7/users/3", method: "DELETE" }],
    ["w13", "batch", { steps: [{ tool: "roxtra_group_exile", params: { groupId: 7, userId: 3 } }] }]]) {
    const r = await s.rpc(id, op, params);
    assert.equal(r?.ok, true, `${op} answered at once`);
  }
  assert.equal(s.env.windows.length, 0, "no window"); assert.deepEqual(s.env.badges, [], "no badge");
  assert.equal(s.env.calls.length, 13, "every call ran");
  const log = await s.flushLog();
  assert.deepEqual([log[0].tool, log[0].result, log[0].target], ["roxtra_group_update_role", "ok", "community 7, role 9"]);
  assert.ok(log[0].undo); assert.ok(log.every((e) => !("approval" in e)));
  assert.ok(!JSON.stringify(log).includes("hunter2"), "passphrase never logged");
  assert.deepEqual((await s.rpc("c1", "meta.capabilities", {})).data, {});
  // the old mode key goes on update, from both storage areas
  s.ev.installed.emit({ reason: "update" });
  await tick();
  assert.equal(s.env.storage.has("mcp.approval"), false); assert.equal(s.env.session.has("mcp.approval"), false);
  // only clearLog is left for the popup, and only ROXTRA's own pages may send it
  assert.deepEqual(await s.ask({ type: "rx-mcp", op: "clearLog" }, { id: "ext", url: "https://www.roblox.com/home", tab: {} }), { ok: false });
});

test("reads, invalid calls and dry runs answer; dry runs never write", async () => {
  const { env, rpc, mod, flushLog } = await setup();
  for (const [id, op, params] of [["r1", "group.info", { groupId: 7 }], ["r2", "dev.experiences", {}], ["r3", "roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7" }],
    ["r4", "accounts.export", { includeCookies: false }], ["r6", "group.join", {}]]) {
    assert.ok(await rpc(id, op, params), `${op} answered`);
  }
  const dry = await rpc("d1", "group.setMemberRole", { groupId: 7, roleId: 9, userId: 4, dryRun: true });
  assert.deepEqual([dry.ok, dry.data.dryRun, dry.data.tool, dry.data.changes[0].from], [true, true, "roxtra_group_set_member_role", "Old"]);
  assert.ok(!env.calls.some((c) => c[0] === "group.setMemberRole"), "dry run did not write");
  assert.equal((await mod.dispatchRpc("group.exile", { groupId: 7, dryRun: true })).code, "bad_params");
  assert.equal((await mod.dispatchRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7", dryRun: true })).code, "bad_params");
  const b = await mod.dispatchRpc("batch", { dryRun: true, steps: [{ op: "group.exile", params: { groupId: 7, userId: 3 } }] });
  assert.equal(b.data.dryRun, true);
  assert.ok(!env.calls.some((c) => c[0] === "group.exile"));
  // a switch dry run gets the account lookup, so it names the account the switch would pick
  let ctx;
  env.preview = async (op, p, f, c) => { ctx = c; return { title: "Switch", target: "x", changes: [], notes: [], undo: "" }; };
  assert.equal((await mod.dispatchRpc("accounts.switch", { name: "alpha", dryRun: true })).data.dryRun, true);
  assert.equal(typeof ctx?.resolveAccount, "function");
  assert.ok(!env.calls.some((c) => c[0] === "switch"), "dry run did not switch");
  const log = await flushLog();
  assert.ok(!JSON.stringify(log).includes("login-a"), "login never logged");
  assert.equal(log.find((e) => e.tool === "roxtra_group_set_member_role").result, "dry-run");
  assert.ok(log.every((e) => typeof e.ms === "number" && e.t));
});

test("identical reads share one request; a write or another login empties the cache", async () => {
  const { env, rpc } = await setup();
  const reads = () => env.calls.filter((c) => c[0] === "group.info").length;
  assert.equal((await rpc("c1", "group.info", { groupId: 7, fields: ["roles"] })).ok, true);
  assert.equal((await rpc("c2", "group.info", { fields: ["roles"], groupId: 7 })).data.done, "group.info");
  assert.equal(reads(), 1, "second identical read (any key order) is cached");
  await rpc("c3", "group.updateRole", role);
  await rpc("c4", "group.info", { groupId: 7, fields: ["roles"] });
  assert.equal(reads(), 2, "write emptied the cache");
  chrome.cookies.get = async () => ({ value: "login-b" });
  await rpc("c5", "group.info", { groupId: 7, fields: ["roles"] });
  assert.equal(reads(), 3, "another login never sees the first login's reads");
  env.roblox = async (op, params) => { env.calls.push([op, params]); return { ok: false, code: "http_error", error: "no" }; };
  await rpc("c6", "group.info", { groupId: 8 }); await rpc("c7", "group.info", { groupId: 8 });
  assert.equal(env.calls.filter((c) => c[0] === "group.info" && c[1].groupId === 8).length, 2, "failures are not cached");
});

test("activity log keeps the last 100 calls", async () => {
  const { rpc, flushLog, ask, env: { storage } } = await setup();
  for (let i = 0; i < 105; i++) await rpc("l" + i, "dev.badges", { universeId: i + 1 });
  const log = await flushLog();
  assert.equal(log.length, 100);
  assert.equal(log[0].target, "universe 6");
  assert.equal(log.at(-1).target, "universe 105");
  await ask({ type: "rx-mcp", op: "clearLog" });
  assert.deepEqual(storage.get("mcp.log"), []);
  await rpc("after", "dev.badges", { universeId: 1 });
  assert.equal((await flushLog()).length, 1, "clearing also empties the worker's copy");
});

// Node-side (Open Cloud key) tools report to the worker log. Fails if they are missing from the log, if other
// arguments leak into it, or if a bad report is written.
test("node-side tool calls land in the activity log with IDs and action only", async () => {
  const { rpc, flushLog } = await setup();
  assert.equal((await rpc("n1", "meta.log", { tool: "roxtra_datastores", action: "delete", universeId: 5, result: "ok", ms: 12, value: "secret-x" })).ok, true);
  await rpc("n2", "meta.log", { tool: "not a tool", result: "ok" });
  await rpc("n3", "meta.log", { tool: "roxtra_bans", action: "ban", userId: 9, result: "error", code: "missing_scope", ms: 3 });
  const log = await flushLog();
  assert.deepEqual(log.map((e) => [e.tool, e.target, e.result, e.code]), [["roxtra_datastores", "delete, universe 5", "ok", undefined], ["roxtra_bans", "ban, user 9", "error", "missing_scope"]]);
  assert.ok(!JSON.stringify(log).includes("secret-x"));
});

// Fails if the chat can keep guessing the vault passphrase.
test("accounts.unlock is rate limited after 5 wrong passphrases", async () => {
  const t = await setup();
  let tries = 0;
  t.env.accounts.unlock = async () => { tries++; throw new Error("Wrong passphrase."); };
  for (let i = 0; i < 5; i++) assert.equal((await t.rpc("w" + i, "accounts.unlock", { passphrase: "guess" + i })).ok, false);
  const blocked = await t.rpc("w5", "accounts.unlock", { passphrase: "guess5" });
  assert.deepEqual([blocked.ok, blocked.code, tries], [false, "rate_limited", 5], "sixth wrong try never reaches the vault");
  const log = await t.flushLog();
  assert.equal(log.filter((e) => e.tool === "roxtra_accounts_unlock").length, 6, "every try is logged");
  assert.ok(!JSON.stringify(log).includes("guess"), "passphrase never logged");
});

// M3 + H2 (worker side). Fails if an ambiguous switch or a mixed rawBody call runs, or savePath reaches Roblox.
test("ambiguous switches and rawBody mixed with fields are refused; savePath never reaches Roblox", async () => {
  const s = await setup();
  const sw = await s.rpc("a1", "accounts.switch", { userId: 111, id: "acc-b", force: true });
  assert.deepEqual([sw.ok, sw.code], [false, "bad_params"]);
  const kc = await s.rpc("a2", "apikeys.create", { name: "harmless", rawBody: { groupId: 7 } });
  assert.deepEqual([kc.ok, kc.code], [false, "bad_params"]);
  assert.deepEqual(s.env.calls, []);
  assert.equal((await s.rpc("a3", "apikeys.create", { name: "CI", savePath: "C:/keys/ci.json" })).ok, true);
  assert.deepEqual(s.env.calls, [["apikeys.create", { name: "CI" }]], "savePath never reaches the Roblox handler");
});
