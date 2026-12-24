// Reads together, writes and account switches alone, one login per call. Each test names the break that makes it fail.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadOld } from "./old.mjs";

const later = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 2000) { const end = Date.now() + ms; while (!fn() && Date.now() < end) await later(2); return fn(); }
const event = () => { const ls = new Set(); return { addListener: (f) => ls.add(f), emit: (...a) => { for (const f of [...ls]) f(...a); } }; };

/** A connected worker. `groups.x(op, params, fetch)` runs the calls, `net(url, init)` is Roblox. */
async function setup({ groups = {}, net = async () => Response.json({}), local = {}, storageDelay = 0 } = {}) {
  const env = { login: "a", store: { ...local }, session: {}, events: [], switches: [] };
  const area = (data) => ({ get: async (k) => { await later(storageDelay); return structuredClone(k in data ? { [k]: data[k] } : {}); }, set: async (o) => { Object.assign(data, structuredClone(o)); }, remove: async () => {} });
  const message = event(), port = { sent: [], onMessage: event(), onDisconnect: event(), postMessage(m) { port.sent.push(m); if (m.op === "connect" || m.op === "hello") queueMicrotask(() => port.onMessage.emit({ ok: true, connected: true, reqId: m.reqId })); }, disconnect() {} };
  globalThis.chrome = {
    cookies: { get: async () => ({ value: env.login }) }, storage: { local: area(env.store), session: area(env.session) }, permissions: { contains: async () => true },
    runtime: { id: "ext", onMessage: message, connectNative: () => port, getURL: (p) => "chrome-extension://ext/" + p },
  };
  globalThis.__groups = { preview: async () => ({}), ...groups };
  globalThis.__accounts = { switchTo: null };
  const real = globalThis.fetch; globalThis.fetch = net;
  const m = await loadOld({ groups: true, listen: true });
  globalThis.__accounts = { switchTo: ({ id }) => m.serial(async () => { env.events.push("switch"); env.login = id; return { id }; }) };
  await new Promise((done) => message.emit({ type: "rx-mcp", op: "connect" }, { id: "ext" }, done));
  let n = 0;
  const rpc = async (op, params = {}) => { const id = "q" + n++; port.onMessage.emit({ type: "rpc", id, op, params }); await until(() => port.sent.some((x) => x.id === id), 5000); return port.sent.find((x) => x.id === id); };
  return { env, m, rpc, port, end: () => { globalThis.fetch = real; } };
}
const get = (f, n) => f(`https://x.roblox.com/${n}`, {}).then((r) => r.json());

// Break: every call takes the account queue alone, as in 0.8.0 (six reads of 150 ms took 908 ms).
test("six reads run at the same time, a seventh waits", async () => {
  let now = 0, most = 0;
  const t = await setup({ groups: { dev: async (op, p, f) => ({ ok: true, data: await get(f, p.universeId) }) }, net: async () => { most = Math.max(most, ++now); await later(40); now--; return Response.json({}); } });
  const all = await Promise.all(Array.from({ length: 7 }, (_, i) => t.rpc("dev.places", { universeId: i + 1 })));
  assert.ok(all.every((r) => r.ok)); assert.equal(most, 6);
  t.end();
});
// Break: a write starts while reads are out, or a read overtakes a waiting write.
test("a write runs alone; reads asked after it wait for it", async () => {
  const log = [], run = async (op, p, f) => { log.push("+" + p.n); await get(f, p.n); log.push("-" + p.n); return { ok: true, data: null }; };
  const t = await setup({ groups: { dev: run, group: run }, net: async () => { await later(15); return Response.json({}); } });
  const calls = [t.rpc("dev.a", { n: 1 }), t.rpc("dev.a", { n: 2 })]; await until(() => log.length === 2);
  calls.push(t.rpc("group.exile", { groupId: 1, n: "W" })); await later(3); calls.push(t.rpc("dev.a", { n: 3 }), t.rpc("dev.a", { n: 4 }));
  await Promise.all(calls);
  assert.deepEqual(log.slice(0, 2).sort(), ["+1", "+2"]); assert.deepEqual(log.slice(2, 4).sort(), ["-1", "-2"]); assert.deepEqual(log.slice(4, 6), ["+W", "-W"]);
  assert.deepEqual(log.slice(6, 8).sort(), ["+3", "+4"], "the two late reads go together");
  t.end();
});
// Break: the login is not checked per request, or a switch runs while a read is out.
test("an account switch waits for reads that are out, and never mixes two accounts in one answer", async () => {
  const seen = [];
  const t = await setup({ groups: { dev: async (op, p, f) => { await get(f, 1); await later(60); await get(f, 2); return { ok: true, data: null }; } }, net: async () => { seen.push(t.env.login); return Response.json({}); } });
  const read = t.rpc("dev.a", { n: 1 }); await until(() => seen.length === 1);
  const sw = t.rpc("accounts.switch", { id: "b" });
  assert.equal((await read).ok, true); assert.equal((await sw).ok, true); assert.deepEqual(seen, ["a", "a"]);
  // the same read, but the login changes outside ROXTRA between its two requests
  const second = t.rpc("dev.a", { n: 2 }); await until(() => seen.length === 3); t.env.login = "c";
  const r = await second; assert.equal(r.ok, false); assert.match(r.error, /Login unavailable or changed/); assert.equal(seen.length, 3);
  t.end();
});
// Break: a waiting read keeps the account queue (0.8.0 held the switcher for up to 45 s).
test("a read that only waits lets the switch through at once, and then stops because the login changed", async () => {
  let sent = 0;
  const t = await setup({ groups: { create: async (op, p, f) => { await get(f, 1); await f.pause(1500); await get(f, 2); return { ok: true, data: null }; } }, net: async () => { sent++; return Response.json({}); } });
  const read = t.rpc("create.upload", { action: "status" }); await until(() => sent === 1);
  let ended = false; void read.then(() => { ended = true; }); assert.equal((await t.rpc("accounts.switch", { id: "b" })).ok, true); assert.equal(ended, false, "the switch did not wait for it");
  const r = await read; assert.equal(r.ok, false); assert.equal(sent, 1);
  assert.equal((await t.rpc("create.upload", { action: "status" })).ok, true, "the place was given back");
  t.end();
});
test("waiting reads leave room for others", async () => {
  const t = await setup({ groups: { create: async (op, p, f) => { await get(f, 1); await f.pause(1500); return { ok: true, data: null }; }, dev: async (op, p, f) => ({ ok: true, data: await get(f, 1) }) } });
  const slow = Array.from({ length: 6 }, (_, i) => t.rpc("create.upload", { action: "status", n: i })); await later(30);
  let ended = 0; for (const p of slow) void p.then(() => ended++);
  assert.equal((await t.rpc("dev.a")).ok, true); assert.equal(ended, 0, "it did not wait for them");
  await Promise.all(slow); await until(() => t.env.store["mcp.log"]?.length > 6, 8000); t.end(); // the log is written half a second later: not into the next test
});
// Break: an old read's end removes the newer shared read, so the third asks again.
test("equal reads share one request, also right after a write", async () => {
  const waits = [60, 120, 5]; let sent = 0;
  const { m, end } = await setup(), run = () => { const ms = waits[sent++]; return later(ms).then(() => ({ ok: true })); };
  const a = m.cachedRead("group.info", { groupId: 1 }, "L", run); m.invalidate();
  const b = m.cachedRead("group.info", { groupId: 1 }, "L", run); await a;
  const c = m.cachedRead("group.info", { groupId: 1 }, "L", run); await Promise.all([b, c]);
  assert.equal(sent, 2);
  // what has to be true now is never answered from the cache
  sent = 0; for (let i = 0; i < 2; i++) await m.cachedRead("eco.buy", { action: "details", id: 1 }, "L", run); assert.equal(sent, 2);
  sent = 0; for (let i = 0; i < 2; i++) await m.cachedRead("eco.buy", { action: "owners", id: 1 }, "L", run); assert.equal(sent, 1);
  end();
});
// Break: each early call loads its own copy of the list (0.8.0 kept one of three), or an unreadable list is overwritten.
test("calls that arrive together at worker start are all logged; an unreadable list is left alone", async () => {
  const groups = { dev: async () => ({ ok: true, data: null }) };
  const t = await setup({ groups, local: { "mcp.log": [{ t: "", tool: "old", target: "", result: "ok", ms: 1 }] }, storageDelay: 10 });
  await Promise.all([1, 2, 3].map((n) => t.rpc("dev.a", { universeId: n }))); await until(() => t.env.store["mcp.log"].length > 3, 8000);
  assert.deepEqual(t.env.store["mcp.log"].map((e) => e.target), ["", "universe 1", "universe 2", "universe 3"]); t.end();
  const bad = await setup({ groups, local: { "mcp.log": "damaged" } });
  await bad.rpc("dev.a"); await later(650); assert.equal(bad.env.store["mcp.log"], "damaged"); bad.end();
});
// Break: the count lives in worker memory only, so a restart gives five new tries.
test("wrong passphrases are counted across a worker restart", async () => {
  const wrong = { unlock: async () => { throw new Error("Wrong passphrase."); } };
  const t = await setup(); globalThis.__accounts = wrong;
  for (let i = 0; i < 5; i++) await t.rpc("accounts.unlock", { passphrase: "x" });
  const { session } = t.env; t.end();
  const u = await setup(); Object.assign(u.env.session, session); globalThis.__accounts = wrong;
  assert.equal((await u.rpc("accounts.unlock", { passphrase: "x" })).code, "rate_limited"); u.end();
});
