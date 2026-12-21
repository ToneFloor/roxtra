// Payments: nothing is paid twice, whatever happens to the answer. Each test names the break that makes it fail.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { area, loadOld } from "./old.mjs";

let store;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
beforeEach(() => {
  store = {};
  globalThis.chrome = { cookies: { get: async () => ({ value: "login-a" }) }, storage: { session: area(), local: { // slow on purpose, like the real one
    get: async (k) => { await new Promise((r) => setTimeout(r, 3)); return structuredClone(k in store ? { [k]: store[k] } : {}); },
    set: async (o) => { await new Promise((r) => setTimeout(r, 3)); Object.assign(store, structuredClone(o)); },
  } } };
});
const jobs = () => Object.values(store["mcp.jobs"] ?? {});
const age = (ms) => { for (const j of jobs()) j.at -= ms; };
const R = await loadOld();
/** Answers by "METHOD path"; every request is noted. */
const roblox = (answers) => {
  const seen = [], f = async (url, init) => {
    const key = `${init.method} ${new URL(url).pathname}`; seen.push(key);
    const a = answers[key] ?? answers[key.split(" ")[0]]; if (!a) throw new Error("unexpected " + key);
    return typeof a === "function" ? a(init) : a.clone();
  };
  return { f, seen, writes: () => seen.filter((s) => !s.startsWith("GET")) };
};
const role = { groupId: 9, name: "Editor", rank: 20 }, POST = "POST /v1/groups/9/rolesets/create", LIST = "GET /v1/groups/9/roles", META = "GET /v1/groups/configuration/metadata";

// Break: send without a job, or look at the job after sending.
test("creating a role twice after a lost answer sends one POST; the role list settles it", async () => {
  let roles = [];
  const r = roblox({ [POST]: json({}, 504), [LIST]: () => json({ roles }) });
  const first = await R.handleRobloxRpc("group.createRole", role, r.f);
  assert.equal(first.code, "unknown_outcome"); assert.doesNotMatch(first.error, /force/, "this tool has no force argument");
  assert.equal((await R.handleRobloxRpc("group.createRole", role, r.f)).code, "unknown_outcome", "just now: Roblox may still be busy with it");
  assert.equal(r.writes().length, 1);
  roles = [{ id: 5, name: "Editor", rank: 20 }];
  const found = await R.handleRobloxRpc("group.createRole", role, r.f);
  assert.deepEqual([found.data.reconciled, found.data.role.id, r.writes().length], [true, 5, 1]);
});
// Break: never unblock, or unblock when the list cannot be read.
test("a role that never came can be created again after half a minute, but only when the list was read", async () => {
  let list = json({}, 500);
  const r = roblox({ [POST]: json({}, 504), [LIST]: () => list.clone() });
  await R.handleRobloxRpc("group.createRole", role, r.f); age(40_000);
  assert.equal((await R.handleRobloxRpc("group.createRole", role, r.f)).code, "unknown_outcome", "an unreadable list proves nothing");
  list = json({ roles: "?" });
  assert.equal((await R.handleRobloxRpc("group.createRole", role, r.f)).code, "unknown_outcome");
  assert.equal(r.writes().length, 1);
  list = json({ roles: [{ id: 1, name: "Guest", rank: 1 }] });
  await R.handleRobloxRpc("group.createRole", role, r.f);
  assert.equal(r.writes().length, 2);
});
test("expectedPrice on role creation: any difference or an unreadable price sends nothing", async () => {
  const cost = (c) => ({ [POST]: json({ id: 5 }), [META]: json({ roleConfiguration: c === undefined ? {} : { cost: c } }) });
  for (const [live, code] of [[30, "price_changed"], [20, "price_changed"], [undefined, "price_unknown"]]) {
    const r = roblox(cost(live));
    assert.equal((await R.handleRobloxRpc("group.createRole", { ...role, expectedPrice: 25 }, r.f)).code, code); assert.deepEqual(r.writes(), []);
  }
  const r = roblox(cost(25));
  assert.equal((await R.handleRobloxRpc("group.createRole", { ...role, expectedPrice: 25 }, r.f)).data.role.id, 5);
});

// Break: look for an open job and save the new one as two steps.
test("the same payment started twice at the same moment is sent once", async () => {
  let sent = 0;
  const s = { uid: 1, kind: "buy", target: "Asset:1", check: "x" }, post = async () => { sent++; await new Promise((r) => setTimeout(r, 20)); return R.rbxRequest("https://economy.roblox.com/v1/x", { method: "POST" }, async () => json({})); };
  const two = await Promise.all([R.spend(s, {}, post), R.spend(s, {}, post)]);
  assert.equal(sent, 1); assert.deepEqual(two.map((r) => r.ok).sort(), [false, true]);
  assert.equal((await R.spend(s, {}, post)).ok, true, "a payment that is done does not block the next one");
});
// Break: replace a record that cannot be read by an empty one, or pay when it cannot be saved.
test("no payment when the record cannot be read or saved", async () => {
  let sent = 0;
  const s = { uid: 1, kind: "buy", target: "Asset:1", check: "x" }, post = async () => { sent++; };
  store["mcp.jobs"] = "damaged";
  await assert.rejects(R.spend(s, {}, post)); assert.equal(store["mcp.jobs"], "damaged");
  store = {}; chrome.storage.local.set = async () => { throw new Error("disk full"); };
  await assert.rejects(R.spend(s, {}, post)); assert.equal(sent, 0);
});
// Break: a job of another writer lost by a read-change-write that is not one step.
test("twenty jobs saved at once are all kept, and 250 open ones too", async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) => R.saveJob({ kind: "k" + i, state: "done" })));
  assert.equal(jobs().length, 20);
  store["mcp.jobs"] = Object.fromEntries(Array.from({ length: 250 }, (_, i) => ["o" + i, { id: "o" + i, kind: "buy", at: 1, state: "unknown" }]));
  await R.saveJob({ kind: "new", state: "sending" });
  assert.equal(jobs().length, 251, "an open payment is never dropped");
});
test("a payment left open by 0.8.0 still blocks", async () => {
  store["mcp.jobs"] = { a: { id: "a", kind: "buy", at: Date.now() - 20 * 86_400_000, state: "sending", creator: "user:1", token: "t", ids: { target: "Asset:1" } } };
  let sent = 0;
  assert.equal((await R.spend({ uid: 1, kind: "buy", target: "Asset:1", check: "x" }, {}, async () => { sent++; })).code, "unknown_outcome"); assert.equal(sent, 0);
});

// Break: raw requests skip the record.
test("a raw purchase leaves the same record: the repeat is refused, the history settles it", async () => {
  const url = "https://economy.roblox.com/v1/purchases/products/77", BUY = "POST /v1/purchases/products/77", HISTORY = "GET /transaction-records/v1/users/1/transactions";
  let rows = [];
  const r = roblox({ "GET /v1/users/authenticated": json({ id: 1 }), [BUY]: json({}, 502), [HISTORY]: () => json({ data: rows, nextPageCursor: null }) });
  const buy = () => R.handleRobloxRpc("roblox.fetch", { url, method: "POST", body: { expectedPrice: 5 } }, r.f);
  assert.equal((await buy()).code, "unknown_outcome"); assert.equal((await buy()).code, "unknown_outcome"); assert.equal(r.writes().length, 1);
  age(240_000);
  rows = [{ created: "nonsense" }]; assert.equal((await buy()).code, "unknown_outcome", "an unreadable history proves nothing");
  rows = [{ created: new Date(jobs()[0].at + 2000).toISOString(), id: 3 }];
  const hit = await buy(); assert.equal(hit.data.reconciled, true); assert.equal(hit.data.purchasesThen[0].id, 3); assert.equal(r.writes().length, 1);
});
test("a raw request that shares a tool's payment is blocked by it; free writes are not recorded", async () => {
  store["mcp.jobs"] = { a: { id: "a", kind: "payout", at: Date.now(), state: "unknown", creator: "user:1", ids: { target: "9" } } };
  const r = roblox({ "GET /v1/users/authenticated": json({ id: 1 }), "POST /v1/groups/9/payouts": json({}), "PATCH /v1/groups/9/status": json({ body: "hi" }), [POST]: json({}, 504) });
  assert.equal((await R.handleRobloxRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/9/payouts", method: "POST", body: {} }, r.f)).code, "unknown_outcome");
  assert.equal((await R.handleRobloxRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/9/status", method: "PATCH", body: {} }, r.f)).data.status, 200);
  assert.deepEqual(r.writes(), ["PATCH /v1/groups/9/status"]); assert.equal(jobs().length, 1);
  await R.handleRobloxRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/9/rolesets/create", method: "POST", body: { name: "Editor", rank: 20 } }, r.f);
  const again = await R.handleRobloxRpc("group.createRole", role, roblox({ [LIST]: json({ roles: [] }) }).f);
  assert.equal(again.code, "unknown_outcome", "the tool sees the raw try");
});
// Break: compare the target only. roxtra_buy and the page know "Asset:1", a raw request only Roblox's sale id.
test("a raw purchase of an item with an open payment from the page or roxtra_buy is refused", async () => {
  store["mcp.jobs"] = { a: { id: "a", kind: "buy", at: Date.now(), state: "sending", creator: "user:1", ids: { target: "Asset:1", product: 77 } } };
  const r = roblox({ "GET /v1/users/authenticated": json({ id: 1 }) });
  assert.equal((await R.handleRobloxRpc("roblox.fetch", { url: "https://economy.roblox.com/v1/purchases/products/77", method: "POST", body: {} }, r.f)).code, "unknown_outcome");
  assert.deepEqual(r.writes(), []);
});
// Break: count a dropped connection or a timeout as "not sent". The request may have arrived.
test("a connection that drops, or a timeout, leaves the payment open", async () => {
  for (const [i, e] of [new TypeError("Failed to fetch"), new DOMException("late", "TimeoutError"), new DOMException("gone", "AbortError")].entries()) {
    let sent = 0; const s = { uid: 1, kind: "buy", target: "Asset:9" + i, check: "x" }, post = async () => { sent++; throw e; };
    assert.equal((await R.spend(s, {}, post)).code, "unknown_outcome", e.name); assert.equal((await R.spend(s, {}, post)).code, "unknown_outcome"); assert.equal(sent, 1);
  }
});
