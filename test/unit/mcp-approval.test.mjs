// Per-action approval, dry runs, the activity log and the read cache in the MCP worker (src/background/mcp.ts +
// mcpApproval.ts). Roblox, Open Cloud, developer tools and accounts are stubbed: no network, no browser.
// Fails if a write runs without a click in "ask" mode, a denial or timeout still writes, session grants leak across
// tools or disconnects, a content script can answer an approval, a dry run writes, or the log records secrets.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import * as esbuild from "esbuild";

const stub = {
  name: "stub-mcp-deps",
  setup(b) {
    for (const n of ["accounts", "mcpRoblox", "mcpCloud", "mcpDev"]) b.onResolve({ filter: new RegExp(`^\\./${n}$`) }, () => ({ path: n, namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents: {
        accounts: "export const mcpAccounts = globalThis.__ax.accounts, serialAccountOp = f => f();",
        mcpRoblox: "export const handleRobloxRpc = (...a) => globalThis.__ax.roblox(...a);",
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

// mode: the approval mode already in chrome.storage.session (where the worker keeps it). local: extra storage.local
// entries, e.g. a planted "mcp.approval" that must be ignored.
async function setup({ mode, local = {} } = {}) {
  const storage = new Map(Object.entries(local)), session = new Map(mode ? [["mcp.approval", mode]] : []);
  const ev = { message: event(), changed: event(), winRemoved: event() };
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
      id: "ext", onMessage: ev.message, getURL: (p) => "chrome-extension://ext/" + p,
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
      },
    },
    cookies: { get: async () => ({ value: "login-a" }) },
    action: { setBadgeText: async (o) => { badges.push(o.text); }, setBadgeBackgroundColor: async () => {} },
    windows: { create: async (o) => { windows.push(o); return { id: 5 }; }, update: async () => ({}), onRemoved: ev.winRemoved },
  };
  const mod = await import("data:text/javascript;base64," + Buffer.from(bundle + "\n//" + (++loaded)).toString("base64"));
  const ask = (msg, sender = { id: "ext", url: "chrome-extension://ext/options/mcpApprove.html" }) => new Promise((resolve) => {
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
  // Waits for the reply (login digests use WebCrypto, so a few macrotasks); undefined when the call is held for approval.
  const rpc = async (id, op, params, ms = 150) => { port.onMessage.emit({ type: "rpc", id, op, params }); await until(() => reply(id), ms); return reply(id); };
  const flushLog = async () => { await new Promise((r) => setTimeout(r, 600)); return storage.get("mcp.log") ?? []; };
  return { env, mod, ask, rpc, port: () => port, flushLog, ev };
}

const role = { groupId: 7, roleId: 9, name: "Editor" };

test("ask mode: a write waits for the click, shows the diff, and runs only after Approve", async () => {
  const { env, ask, rpc, port, flushLog } = await setup();
  assert.equal(await rpc("w1", "group.updateRole", role), undefined, "no reply while waiting");
  assert.deepEqual(env.calls, [], "nothing ran before approval");
  assert.equal(env.windows.length, 1); assert.match(env.windows[0].url, /options\/mcpApprove\.html$/);
  assert.equal(env.badges.at(-1), "1");
  const { pending } = await ask({ type: "rx-mcp", op: "pending" });
  assert.equal(pending.length, 1);
  assert.deepEqual([pending[0].tool, pending[0].target, pending[0].mode], ["roxtra_group_update_role", "community 7, role 9", "ask"]);
  assert.deepEqual(pending[0].preview.changes, [{ field: "name", from: "Old", to: "Editor" }]);
  // a content script (roblox.com page) cannot answer
  assert.deepEqual(await ask({ type: "rx-mcp", op: "decide", id: pending[0].id, allow: true }, { id: "ext", url: "https://www.roblox.com/home", tab: {} }), { ok: false });
  assert.deepEqual(env.calls, []);
  const r = await ask({ type: "rx-mcp", op: "decide", id: pending[0].id, allow: true });
  assert.equal(r.ok, true); assert.deepEqual(r.pending, []);
  await until(() => port().sent.some((m) => m.id === "w1"));
  assert.deepEqual(env.calls, [["group.updateRole", role]]);
  assert.deepEqual(port().sent.at(-1), { op: "rpc_result", id: "w1", ok: true, data: { done: "group.updateRole" } });
  assert.equal(env.badges.at(-1), "");
  // second identical write asks again in "ask" mode
  await rpc("w2", "group.updateRole", role);
  const again = (await ask({ type: "rx-mcp", op: "pending" })).pending;
  assert.equal(again.length, 1);
  await ask({ type: "rx-mcp", op: "decide", id: again[0].id, allow: false });
  const log = await flushLog();
  assert.deepEqual([log[0].tool, log[0].result, log[0].approval, log[0].target], ["roxtra_group_update_role", "ok", "asked", "community 7, role 9"]);
  assert.ok(log[0].undo);
});

test("deny and timeout never write and report clear codes", async (t) => {
  const { env, ask, rpc, port, flushLog } = await setup();
  await rpc("d1", "apikeys.revoke", { apiKeyId: "key-1" });
  const { pending } = await ask({ type: "rx-mcp", op: "pending" });
  await ask({ type: "rx-mcp", op: "decide", id: pending[0].id, allow: false });
  await until(() => port().sent.some((m) => m.id === "d1"));
  const denied = port().sent.at(-1);
  assert.deepEqual([denied.id, denied.ok, denied.code], ["d1", false, "approval_denied"]);
  assert.deepEqual(env.calls, []);
  assert.deepEqual((await flushLog()).map((e) => e.result), ["denied"]);

  t.mock.timers.enable({ apis: ["setTimeout"] });
  port().onMessage.emit({ type: "rpc", id: "d2", op: "group.exile", params: { groupId: 7, userId: 3 } });
  for (let i = 0; i < 5; i++) await tick();
  t.mock.timers.tick(90_001);
  for (let i = 0; i < 5; i++) await tick();
  t.mock.timers.reset();
  const late = port().sent.find((m) => m.id === "d2");
  assert.deepEqual([late.ok, late.code], [false, "approval_timeout"]);
  assert.deepEqual(env.calls, []);
});

test("session mode asks once per tool; disconnect forgets grants; never mode runs without asking", async () => {
  const s = await setup({ mode: "session" });
  await s.rpc("s1", "group.updateRole", role);
  let { pending } = await s.ask({ type: "rx-mcp", op: "pending" });
  assert.equal(pending[0].mode, "session");
  await s.ask({ type: "rx-mcp", op: "decide", id: pending[0].id, allow: true });
  await until(() => s.port().sent.some((m) => m.id === "s1"));
  const r2 = await s.rpc("s2", "group.updateRole", { ...role, name: "Other" });
  assert.equal(r2.ok, true, "same tool runs without a second prompt");
  assert.equal(s.env.windows.length, 1);
  assert.equal(await s.rpc("s3", "group.setMemberRole", { groupId: 7, roleId: 9, userId: 4 }), undefined, "another tool asks");
  ({ pending } = await s.ask({ type: "rx-mcp", op: "pending" }));
  assert.equal(pending[0].tool, "roxtra_group_set_member_role");
  // disconnect denies what is waiting and clears grants
  const bye = s.ask({ type: "rx-mcp", op: "disconnect" });
  for (let i = 0; i < 3; i++) await tick();
  const p = s.port();
  const disc = p.sent.find((m) => m.op === "disconnect");
  p.onMessage.emit({ ok: true, connected: false, reqId: disc.reqId });
  await bye;
  assert.deepEqual((await s.ask({ type: "rx-mcp", op: "pending" })).pending, []);
  assert.deepEqual(s.env.calls.map((c) => c[0]), ["group.updateRole", "group.updateRole"], "the denied set-member-role never ran");

  const n = await setup({ mode: "never" });
  const r = await n.rpc("n1", "apikeys.revoke", { apiKeyId: "k" });
  assert.equal(r.ok, true); assert.equal(n.env.windows.length, 0);
  assert.equal((await n.flushLog())[0].approval, "trusted");
  // switching the popup to "ask" takes effect for the next call without a reload
  assert.deepEqual(await n.ask({ type: "rx-mcp", op: "mode", mode: "bogus" }), { ok: false });
  assert.deepEqual(await n.ask({ type: "rx-mcp", op: "mode", mode: "ask" }, { id: "ext", url: "https://www.roblox.com/home", tab: {} }), { ok: false }, "a page cannot lower or raise the mode");
  assert.deepEqual(await n.ask({ type: "rx-mcp", op: "mode", mode: "ask" }, { id: "ext", url: "chrome-extension://ext/options/popup.html" }), { ok: true });
  assert.equal(n.env.session.get("mcp.approval"), "ask", "the mode is kept in session storage");
  assert.equal(n.env.storage.has("mcp.approval"), false, "never in local storage");
  assert.equal(await n.rpc("n2", "apikeys.revoke", { apiKeyId: "k" }), undefined);
  const held = (await n.ask({ type: "rx-mcp", op: "pending" })).pending;
  await n.ask({ type: "rx-mcp", op: "decide", id: held[0].id, allow: false });
});

test("reads, invalid calls and dry runs are never prompted; dry runs never write", async () => {
  const { env, rpc, mod, flushLog } = await setup();
  for (const [id, op, params] of [["r1", "group.info", { groupId: 7 }], ["r2", "dev.experiences", {}], ["r3", "roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7" }],
    ["r4", "accounts.export", { includeCookies: false }], ["r6", "group.join", {}]]) {
    assert.ok(await rpc(id, op, params), `${op} answered without a prompt`);
  }
  assert.equal(env.windows.length, 0);
  const dry = await rpc("d1", "group.setMemberRole", { groupId: 7, roleId: 9, userId: 4, dryRun: true });
  assert.deepEqual([dry.ok, dry.data.dryRun, dry.data.tool, dry.data.changes[0].from], [true, true, "roxtra_group_set_member_role", "Old"]);
  assert.ok(!env.calls.some((c) => c[0] === "group.setMemberRole"), "dry run did not write");
  assert.equal(env.windows.length, 0, "dry run did not prompt");
  assert.equal((await mod.dispatchRpc("group.exile", { groupId: 7, dryRun: true })).code, "bad_params");
  assert.equal((await mod.dispatchRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7", dryRun: true })).code, "bad_params");
  const b = await mod.dispatchRpc("batch", { dryRun: true, steps: [{ op: "group.exile", params: { groupId: 7, userId: 3 } }] });
  assert.equal(b.data.dryRun, true);
  assert.ok(!env.calls.some((c) => c[0] === "group.exile"));
  const log = await flushLog();
  assert.ok(!JSON.stringify(log).includes("hunter2"), "passphrase never logged");
  assert.ok(!JSON.stringify(log).includes("login-a"), "login never logged");
  assert.equal(log.find((e) => e.tool === "roxtra_group_set_member_role").result, "dry-run");
  assert.ok(log.every((e) => typeof e.ms === "number" && e.t));
});

test("identical reads share one request; a write or another login empties the cache", async () => {
  const { env, rpc } = await setup({ mode: "never" });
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
  const { rpc, flushLog, ask, env: { storage } } = await setup({ mode: "never" });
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

// Fails if a write slips past approval with string IDs (the handlers accept "7") or a dryRun flag the op ignores.
test("loose targets and ignored dryRun flags still ask", async () => {
  const { env, ask, rpc } = await setup();
  for (const [id, op, params] of [["x1", "group.exile", { groupId: "7", userId: "3" }], ["x2", "accounts.saveCurrent", { dryRun: true }],
    ["x3", "accounts.export", { dryRun: true }], ["x4", "roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7/users/3", method: "delete" }],
    ["x5", "batch", { steps: [{ tool: "roxtra_group_exile", params: { groupId: 7, userId: 3 } }] }]]) {
    assert.equal(await rpc(id, op, params, 60), undefined, `${op} waits for approval`);
  }
  const { pending } = await ask({ type: "rx-mcp", op: "pending" });
  assert.equal(pending.length, 5);
  for (const p of pending) await ask({ type: "rx-mcp", op: "decide", id: p.id, allow: false });
  await until(() => false, 50);
  assert.deepEqual(env.calls, []);
});

// ── Security report 2026-12-19: the approval step must be trustworthy ──
const decideAll = async (s, allow = false) => { for (const p of (await s.ask({ type: "rx-mcp", op: "pending" })).pending) await s.ask({ type: "rx-mcp", op: "decide", id: p.id, allow }); };

// M5. Fails if the mode is read from chrome.storage.local (which a content script can write) or survives there.
test("approval mode lives in session storage; a planted storage.local value is ignored and removed", async () => {
  const s = await setup({ local: { "mcp.approval": "never" } });
  assert.equal(await s.rpc("m1", "apikeys.revoke", { apiKeyId: "k" }), undefined, "still asks: the local 'never' is not trusted");
  assert.equal(s.env.storage.has("mcp.approval"), false, "legacy local value deleted (migration)");
  const r = await s.ask({ type: "rx-mcp", op: "pending" });
  assert.equal(r.mode, "ask", "popup reads the mode from the worker");
  await decideAll(s);
  assert.deepEqual(s.env.calls, []);
});

// Low: cookie export. Fails if "never" or a session grant lets the chat read every saved login without a click.
test("accounts.export with cookies asks in every mode and is never remembered", async () => {
  for (const mode of ["never", "session"]) {
    const s = await setup({ mode });
    s.env.accounts.exportAll = async () => { s.env.calls.push(["export"]); return { count: 0, accounts: [] }; };
    assert.equal(await s.rpc("e1", "accounts.export", {}), undefined, `${mode}: asks`);
    const [p] = (await s.ask({ type: "rx-mcp", op: "pending" })).pending;
    await s.ask({ type: "rx-mcp", op: "decide", id: p.id, allow: true });
    await until(() => s.port().sent.some((m) => m.id === "e1"));
    assert.equal(await s.rpc("e2", "accounts.export", { includeCookies: true }), undefined, `${mode}: asks again`);
    await decideAll(s);
    assert.ok((await s.rpc("e3", "accounts.export", { includeCookies: false })).ok, "without cookies it does not ask");
  }
});

// Low: session grants. Fails if one approved call unlocks every method, host or community for the same tool.
test("session grants are per tool and target class", async () => {
  const s = await setup({ mode: "session" });
  const post = { url: "https://groups.roblox.com/v1/groups/7/users/3", method: "POST", body: {} };
  await s.rpc("g1", "roblox.fetch", post);
  await decideAll(s, true);
  await until(() => s.port().sent.some((m) => m.id === "g1"));
  assert.ok((await s.rpc("g2", "roblox.fetch", { ...post, url: "https://groups.roblox.com/v1/groups/8/users/4" })).ok, "same method, host and path class");
  for (const [id, p] of [["g3", { ...post, method: "DELETE" }], ["g4", { ...post, url: "https://economy.roblox.com/v1/groups/7/users/3" }],
    ["g5", { ...post, url: "https://groups.roblox.com/v1/groups/7/roles/3" }]]) assert.equal(await s.rpc(id, "roblox.fetch", p, 60), undefined, `${id} asks`);
  await decideAll(s);
  await s.rpc("g6", "group.updateRole", role);
  await decideAll(s, true);
  await until(() => s.port().sent.some((m) => m.id === "g6"));
  assert.equal(await s.rpc("g7", "group.updateRole", { ...role, groupId: 8 }, 60), undefined, "another community asks");
  await decideAll(s);
});

// Low: unlock. Fails if the chat can unlock the vault without a click, sees the passphrase in the window, or can keep guessing.
test("accounts.unlock asks, hides the passphrase, and is rate limited", async () => {
  const s = await setup();
  assert.equal(await s.rpc("u1", "accounts.unlock", { passphrase: "hunter2-secret" }), undefined, "asks");
  const [p] = (await s.ask({ type: "rx-mcp", op: "pending" })).pending;
  assert.ok(!JSON.stringify(p).includes("hunter2"), "passphrase not shown"); assert.match(p.preview.params, /\(hidden\)/);
  await decideAll(s);
  const t = await setup({ mode: "never" });
  let tries = 0;
  t.env.accounts.unlock = async () => { tries++; throw new Error("Wrong passphrase."); };
  for (let i = 0; i < 5; i++) assert.equal((await t.rpc("w" + i, "accounts.unlock", { passphrase: "guess" + i })).ok, false);
  const blocked = await t.rpc("w5", "accounts.unlock", { passphrase: "guess5" });
  assert.deepEqual([blocked.ok, blocked.code, tries], [false, "rate_limited", 5], "sixth wrong try never reaches the vault");
  const log = await t.flushLog();
  assert.equal(log.filter((e) => e.tool === "roxtra_accounts_unlock").length, 6, "every try is logged");
});

// M3 + H2 (worker side). Fails if an ambiguous switch or a mixed rawBody call can even be put in front of the user.
test("ambiguous switches and rawBody mixed with fields are refused before any prompt; savePath is display-only", async () => {
  const s = await setup();
  const sw = await s.rpc("a1", "accounts.switch", { userId: 111, id: "acc-b", force: true });
  assert.deepEqual([sw.ok, sw.code], [false, "bad_params"]);
  const kc = await s.rpc("a2", "apikeys.create", { name: "harmless", rawBody: { groupId: 7 } });
  assert.deepEqual([kc.ok, kc.code], [false, "bad_params"]);
  assert.equal(s.env.windows.length, 0); assert.deepEqual(s.env.calls, []);
  const seen = [];
  s.env.preview = async (op, p) => { seen.push(p); return { title: "Create key", target: "you", changes: [], notes: [], undo: "Revoke." }; };
  await s.rpc("a3", "apikeys.create", { name: "CI", savePath: "C:/keys/ci.json" });
  assert.equal(seen[0].savePath, "C:/keys/ci.json", "the approval sees where the secret goes");
  await decideAll(s, true);
  await until(() => s.port().sent.some((m) => m.id === "a3"));
  assert.deepEqual(s.env.calls, [["apikeys.create", { name: "CI" }]], "savePath never reaches the Roblox handler");
});

// M4. Fails if the window gets a cut preview, or a preview too large to show can still be approved.
test("previews carry the full parameters; oversized or failed previews are handled", async () => {
  const s = await setup();
  const steps = [{ op: "group.setRolePermissions", params: { groupId: 7, roleId: 9, padding: "x".repeat(500), grantAll: true } }];
  await s.rpc("p1", "batch", { steps });
  let [p] = (await s.ask({ type: "rx-mcp", op: "pending" })).pending;
  assert.equal(p.preview.complete, true); assert.match(p.preview.params, /"grantAll": true/);
  await decideAll(s);
  await s.rpc("p2", "roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7", method: "POST", body: "y".repeat(300 * 1024) });
  [p] = (await s.ask({ type: "rx-mcp", op: "pending" })).pending;
  assert.equal(p.preview.complete, false);
  assert.deepEqual((await s.ask({ type: "rx-mcp", op: "decide", id: p.id, allow: true })).ok, false, "cannot be approved");
  assert.equal((await s.ask({ type: "rx-mcp", op: "pending" })).pending.length, 1, "still waiting: only Deny works");
  await decideAll(s);
  s.env.preview = async () => { throw new Error("offline"); };
  await s.rpc("p3", "group.exile", { groupId: 7, userId: 3 });
  [p] = (await s.ask({ type: "rx-mcp", op: "pending" })).pending;
  assert.equal(p.preview.complete, true); assert.match(p.preview.notes[0], /did not load/); assert.match(p.preview.params, /"userId": 3/);
  await decideAll(s);
  assert.deepEqual(s.env.calls, []);
});

// Low: authenticated GETs. Fails if a GET outside the public read hosts runs without a click (documented choice).
test("GETs to public read hosts run; other authenticated GETs ask", async () => {
  const s = await setup();
  assert.ok(await s.rpc("f1", "roblox.fetch", { url: "https://groups.roblox.com/v1/groups/7" }));
  assert.ok(await s.rpc("f2", "roblox.fetch", { url: "https://apis.roblox.com/universes/v1/places/1/universe" }));
  assert.equal(await s.rpc("f3", "roblox.fetch", { url: "https://accountsettings.roblox.com/v1/email" }, 60), undefined);
  assert.equal(await s.rpc("f4", "roblox.fetch", { url: "https://apis.roblox.com/user-settings-api/v1/user-settings" }, 60), undefined);
  await decideAll(s);
});
