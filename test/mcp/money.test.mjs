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
// Break: take any purchase of that time for this one.
test("a raw purchase leaves the same record: the repeat is refused, and another purchase in the history does not settle it", async () => {
  const url = "https://economy.roblox.com/v1/purchases/products/77", BUY = "POST /v1/purchases/products/77", HISTORY = "GET /transaction-records/v1/users/1/transactions";
  let rows = [];
  const r = roblox({ "GET /v1/users/authenticated": json({ id: 1 }), [BUY]: json({}, 502), [HISTORY]: () => json({ data: rows, nextPageCursor: null }) });
  const buy = () => R.handleRobloxRpc("roblox.fetch", { url, method: "POST", body: { expectedPrice: 5 } }, r.f);
  assert.equal((await buy()).code, "unknown_outcome"); assert.equal((await buy()).code, "unknown_outcome"); assert.equal(r.writes().length, 1);
  age(240_000);
  rows = [{ created: "nonsense" }]; assert.equal((await buy()).code, "unknown_outcome", "an unreadable history proves nothing");
  rows = [{ created: new Date(jobs()[0].at + 2000).toISOString(), id: 3 }];
  assert.equal((await buy()).code, "unknown_outcome", "a purchase from that time may be something else"); assert.equal((await buy()).code, "unknown_outcome"); assert.equal(r.writes().length, 1);
  rows = [{ created: new Date(jobs()[0].at - 3_600_000).toISOString() }];
  assert.equal((await buy()).code, "unknown_outcome"); assert.equal(r.writes().length, 2, "no purchase at all from that time: it was not bought, so it is sent");
});
const raw = (r, url, body = {}, method = "POST") => R.handleRobloxRpc("roblox.fetch", { url, method, body }, r.f);
const WHO = "GET /v1/users/authenticated", PAST = "GET /transaction-records/v1/users/1/transactions", ITEM = "11111111-2222-3333-4444-555555555555";
// Break: settle a private server from the purchase history.
test("a lost private server purchase stays open when the history shows a hat from that time", async () => {
  const url = "https://games.roblox.com/v1/games/vip-servers/5", body = { name: "Mine", expectedPrice: 10 };
  const r = roblox({ [WHO]: json({ id: 1 }), "POST /v1/games/vip-servers/5": json({}, 504), [PAST]: () => json({ data: [{ created: new Date(jobs()[0].at + 2000).toISOString(), details: { type: "Asset", name: "Hat" } }], nextPageCursor: null }) });
  assert.equal((await raw(r, url, body)).code, "unknown_outcome"); age(180_001);
  for (let i = 0; i < 3; i++) assert.equal((await raw(r, url, body)).code, "unknown_outcome");
  assert.equal(r.writes().length, 1); assert.equal(jobs()[0].state, "unknown");
});
// Break: take HTTP 200 for the end, or close a pending one because the history does not show it.
test("a raw purchase that Roblox calls pending stays open, also when the history is empty later", async () => {
  const url = `https://apis.roblox.com/marketplace-sales/v1/item/${ITEM}/purchase-resale`, sent = `POST /marketplace-sales/v1/item/${ITEM}/purchase-resale`;
  const r = roblox({ [WHO]: json({ id: 1 }), [sent]: json({ purchased: true, pending: true }), [PAST]: json({ data: [], nextPageCursor: null }) });
  assert.equal((await raw(r, url, { idempotencyKey: "a" })).data.data.pending, true);
  assert.equal((await raw(r, url, { idempotencyKey: "b" })).code, "unknown_outcome"); age(3_600_000);
  assert.equal((await raw(r, url, { idempotencyKey: "c" })).code, "unknown_outcome"); assert.equal(r.writes().length, 1);
  const no = roblox({ [WHO]: json({ id: 2 }), [sent]: json({ purchased: false, reason: "InsufficientFunds" }) });
  globalThis.chrome.cookies.get = async () => ({ value: "login-b" });
  assert.equal((await raw(no, url)).data.data.purchased, false, "a refusal inside a 200 is still shown as Roblox said it"); await raw(no, url);
  assert.equal(no.writes().length, 2, "and it leaves nothing open");
});
test("any other write that Roblox calls pending stays open too", async () => {
  const s = { uid: 1, kind: "ps_renew", target: "5", check: "x" }; let sent = 0;
  const post = async () => { sent++; return R.rbxRequest("https://games.roblox.com/v1/x", { method: "PATCH" }, async () => json({ pending: true })); };
  assert.equal((await R.spend(s, {}, post)).code, "unknown_outcome"); assert.equal((await R.spend(s, {}, post)).code, "unknown_outcome"); assert.equal(sent, 1);
});
// Break: send a paid address without a record, or let another spelling of it through.
test("raw requests that only a tool can pay for safely are refused with its name; a paid address in another spelling is recorded", async () => {
  const none = roblox({});
  for (const [url, tool, method] of [[`https://itemconfiguration.roblox.com/v1/collectibles/${ITEM}/restock`, /roxtra_listing restock/], [`https://itemconfiguration.roblox.com/v1//collectibles/${ITEM}/%72estock/`, /roxtra_listing restock/],
    ["https://itemconfiguration.roblox.com/v1/collectibles", /roxtra_listing publish/], ["https://itemconfiguration.roblox.com/v1/collectibles/%252e", /roxtra_listing publish/], ["https://itemconfiguration.roblox.com/v1/%0a/collectibles/x/%252e%252e", /roxtra_listing publish/], ["https://itemconfiguration.roblox.com/v1/bundles", /roxtra_creations/], ["https://apis.roblox.com/transfer/v1/robux-transfer/process-transfer/abc", /Send Robux/], ["https://apis.roblox.com/transfer/v1/robux%252Dtransfer/process-transfer/100%", /Send Robux/], ["https://apis.roblox.com/%5C%5Ctransfer/V1/Robux-transfer/initiate-transfer/abc", /Send Robux/], ["https://apis.roblox.com/assets/user-auth/v1/assets", /roxtra_upload/],
    ["https://badges.roblox.com/v1/universes/5/badges", /roxtra_badge/], ["https://billing.roblox.com/v1/developer-exchange-request", /roxtra_wallet/], ["https://trades.roblox.com/v1/trades/7/accept", /roxtra_trades/], ["https://trades.roblox.com/v2/trades/send", /roxtra_trades/],
    ["https://apis.roblox.com/ads-management/v1/campaigns/9", /roxtra_ads/, "PATCH"], ["https://adconfiguration.roblox.com/v2/sponsored-campaigns/create", /roxtra_ads/]]) {
    const x = await raw(none, url, { newTotalQuantity: 9 }, method); assert.equal(x.code, "use_tool", url); assert.match(x.error, tool);
  }
  assert.deepEqual(none.seen, []);
  const r = roblox({ [WHO]: json({ id: 1 }), POST: json({}, 504) });
  for (const url of ["https://economy.roblox.com/v1/%70urchases/products/77", "https://ECONOMY.roblox.com/v1//Purchases/products/77/", "https://auth.roblox.com/v2/username", "https://apis.roblox.com/look-api/v1/looks/purchase"]) assert.equal((await raw(r, url)).code, "unknown_outcome", url);
  assert.equal(r.writes().length, 3, "the second is the first one again"); assert.equal(jobs().length, 3);
});
// Break: keep a community's payout under the manager who sent it.
test("a payout without an answer blocks every manager of that community, by tool and raw, also one that an older version saved", async () => {
  const url = "https://groups.roblox.com/v1/groups/9/payouts", as = (id) => { globalThis.chrome.cookies.get = async () => ({ value: `login-${id}` }); return roblox({ [WHO]: json({ id }), "POST /v1/groups/9/payouts": json({}, 504), "POST /v1/groups/8/payouts": json({}) }); };
  const a = as(1), b = as(2);
  as(1); assert.equal((await raw(a, url)).code, "unknown_outcome"); as(2); assert.equal((await raw(b, url)).code, "unknown_outcome");
  assert.deepEqual([a.writes().length, b.writes().length], [1, 0]);
  assert.equal((await raw(b, url.replace("/9/", "/8/"))).data.status, 200, "another community is not blocked");
  store["mcp.jobs"] = { old: { id: "old", kind: "payout", at: Date.now(), state: "unknown", creator: "user:1", ids: { target: "9" } } };
  assert.equal((await raw(b, url)).code, "unknown_outcome"); assert.equal(b.writes().length, 1);
});
// Break: settle without the id of the try.
test("a late refusal of the first try leaves a payment open that was sent again meanwhile", async () => {
  const s = { uid: 1, kind: "ps_renew", target: "5", check: "x" }, real = Date.now; let sent = 0;
  const answer = (status) => R.rbxRequest("https://games.roblox.com/v1/x", { method: "PATCH" }, async () => json({}, status));
  try {
    const first = await R.spend(s, {}, async () => {
      sent++; const later = real() + 121_000; Date.now = () => later;
      const page = await R.paymentLedger.reserve({ uid: 1, kind: "ps_renew", target: "5", since: later }, { again: true, id: "page-try" }); sent++;
      await R.paymentLedger.settle(1, page.job.id, "unknown", "page-try");
      return answer(400);
    });
    assert.equal(first.ok, false);
    assert.equal((await R.spend(s, {}, async () => { sent++; return answer(200); })).code, "unknown_outcome"); assert.equal(sent, 2);
  } finally { Date.now = real; }
});
// Break: leave out the time of the price read, or take it after the read.
test("the same thing paid for while the price is being read is not paid for again", async () => {
  const meanwhile = async () => {
    await new Promise((r) => setTimeout(r, 3));
    const other = await R.paymentLedger.reserve({ uid: 0, kind: "role_create", target: "9 Editor rank 20", since: Date.now() }, { id: "other" });
    await R.paymentLedger.settle(0, other.job.id, "done", "other");
    return json({ roleConfiguration: { cost: 25 } });
  };
  let price = meanwhile;
  const r = roblox({ [POST]: json({ id: 5 }), [META]: () => price() }), go = () => R.handleRobloxRpc("group.createRole", { ...role, expectedPrice: 25 }, r.f);
  const x = await go(); assert.equal(x.code, "paid_meanwhile"); assert.deepEqual(r.writes(), []);
  await new Promise((done) => setTimeout(done, 3)); price = () => json({ roleConfiguration: { cost: 25 } });
  assert.equal((await go()).ok, true, "asked again: a wanted second one");
});
// Break: settle after a read without "proof".
test("a payment that was tried twice is closed when a read of Roblox shows that it did not go through", async () => {
  const s = { uid: 1, kind: "trade_send", target: "5", check: "x", since: Date.now() }; let sent = 0;
  store["mcp.jobs"] = { a: { id: "a", kind: s.kind, at: Date.now() - 300_000, state: "unknown", creator: "user:1", token: "t", ids: { target: "5", again: 1 } } };
  assert.equal((await R.priorSpend(s, {}, async () => null)).code, "unknown_outcome", "a read that shows nothing closes nothing");
  assert.equal(await R.priorSpend(s, {}, async () => false), null); assert.equal(jobs()[0].state, "failed");
  assert.equal((await R.spend(s, {}, async () => { sent++; return R.rbxRequest("https://trades.roblox.com/v1/x", { method: "POST" }, async () => json({})); })).ok, true); assert.equal(sent, 1);
});
test("a raw request that shares a tool's payment is blocked by it; free writes are not recorded", async () => {
  store["mcp.jobs"] = { a: { id: "a", kind: "payout", at: Date.now(), state: "unknown", creator: "user:1", ids: { target: "9" } } };
  const r = roblox({ "GET /v1/users/authenticated": json({ id: 1 }), "POST /v1/groups/9/payouts": json({}), "PATCH /v1/groups/9/status": json({ body: "hi" }), [POST]: json({}, 504) });
  assert.equal((await R.handleRobloxRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/9/payouts", method: "POST", body: {} }, r.f)).code, "unknown_outcome");
  assert.equal((await R.handleRobloxRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/9/status", method: "PATCH", body: {} }, r.f)).data.status, 200);
  assert.deepEqual(r.writes(), ["PATCH /v1/groups/9/status"]); assert.equal(jobs().length, 1);
  assert.equal((await R.handleRobloxRpc("roblox.fetch", { url: "https://groups.roblox.com/v1/groups/9/rolesets/create", method: "POST", body: { Name: "Editor", Rank: 20 } }, r.f)).code, "use_tool", "a paid role goes through its own tool");
  assert.deepEqual(r.writes(), ["PATCH /v1/groups/9/status"]);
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

// Break: take the number in a raw address as it is written.
test("a raw payment with leading zeros, a plus or a space in its address is the same payment", async () => {
  const open = (kind, target) => { store["mcp.jobs"] = { a: { id: "a", kind, at: Date.now(), state: "unknown", creator: "user:1", ids: { target } } }; };
  const zeros = "0".repeat(24), r = roblox({ GET: json({ id: 1 }), POST: json({ purchased: true }) }), raw = (url) => R.handleRobloxRpc("roblox.fetch", { url, method: "POST", body: {} }, r.f);
  for (const n of ["0007", zeros + "7", "+7", "%2B07", " 7", "%207%20"]) { open("buy", "GamePass:7"); assert.equal((await raw(`https://apis.roblox.com/game-passes/v1/game-passes/${n}/purchase`)).code, "unknown_outcome", n); }
  for (const n of ["0007", "+7", "%2b7"]) { open("payout", "7"); assert.equal((await raw(`https://groups.roblox.com/v1/groups/${n}/payouts`)).code, "unknown_outcome", n); }
  assert.equal((await raw("https://trades.roblox.com/v1/trades/+7/accept")).code, "use_tool");
  assert.deepEqual(r.writes(), []);
});
