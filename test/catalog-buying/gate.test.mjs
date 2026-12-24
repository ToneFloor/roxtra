// The payment gate with the real ledger, two tabs and MCP on one fake storage, and a fake Roblox. Each case names what breaks it.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, load } from "../kit.mjs";

const M = await load("", { code: `export * from "./features/catalog-buying/buy/record"; export { createGate, through } from "./features/catalog-buying/buy/gate";` });
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const asset = (id, price = 55, more = {}) => ({ AssetId: id, Name: `Hat ${id}`, PriceInRobux: price, IsForSale: true, ProductId: 9000 + id, Creator: { CreatorTargetId: 7, CreatorType: "User", Name: "Maker" }, CollectibleItemId: U(id), CollectibleProductId: U(500 + id), ...more });
const BOUGHT = { status: 200, body: { purchased: true, purchaseResult: "Purchase transaction success.", pending: false } };
let R, gate, tab2;
/** fake Roblox: what it says, and every purchase it got */
function roblox() {
  return { viewer: 10, owned: {}, balance: { robux: 1000 }, items: { 1: asset(1), 2: asset(2, 20), 3: asset(3, 30) }, answer: () => BOUGHT, sent: [], reads: [], resellers: { data: [] } };
}
const io = () => ({
  async read(url) {
    R.reads.push(url);
    const pick = (v) => { if (v instanceof Error) throw v; return structuredClone(v); };
    let m;
    if ((m = /assets\/(\d+)\/details/.exec(url))) return pick(R.items[m[1]] ?? new Error("404"));
    if ((m = /items\/(\w+)\/(\d+)\/is-owned/.exec(url))) return pick(R.owned[`${m[1]}:${m[2]}`] ?? false);
    if (url.endsWith("/currency")) return pick(R.balance);
    if (url.includes("/resellers")) return pick(R.resellers);
    throw new Error("unexpected " + url);
  },
  async send(r, as) { R.sent.push({ ...r, as }); const a = await R.answer(r); if (a instanceof Error) throw a; return a; },
  viewer: async () => R.viewer,
  ledger: M.ledger, payment: M.paymentOf,
});
const jobs = async () => Object.values((await chrome.storage.local.get("mcp.jobs"))["mcp.jobs"] ?? {});
beforeEach(() => { fakeChrome(); R = roblox(); gate = M.createGate(io()); tab2 = M.createGate(io()); });
const HAT = { kind: "Asset", id: 1 };
const buy = async (g = gate, o) => { const c = await g.check(HAT, o); assert.equal(c.ok, true, c.message); return g.pay(c.order, o); };

test("bought: one request, the price of the confirm, the record is closed", async () => {
  const c = await gate.check(HAT);
  assert.deepEqual([c.offer.name, c.order.price, c.balance], ["Hat 1", 55, 1000]);
  let saved; R.answer = async () => { saved = await jobs(); return BOUGHT; };
  assert.deepEqual(await gate.pay(c.order), { kind: "bought", pending: false });
  assert.equal(R.sent.length, 1);
  assert.equal(R.sent[0].body.expectedPrice, 55); assert.equal(R.sent[0].as, 10);
  // breaks if "started" is saved after the request, or with another key than the one sent
  assert.equal(saved.length, 1); assert.equal(saved[0].state, "sending"); assert.equal(saved[0].token, R.sent[0].body.idempotencyKey);
  assert.deepEqual([saved[0].kind, saved[0].creator, saved[0].ids.target, saved[0].quote], ["buy", "user:10", "Asset:1", 55]);
  assert.equal((await jobs())[0].state, "done");
});

for (const [name, answer] of Object.entries({
  "a timeout": () => ({ status: 0, body: null }), "a lost connection": () => new Error("net"), 408: () => ({ status: 408, body: null }), 409: () => ({ status: 409, body: {} }), 500: () => ({ status: 500, body: null }),
  "bad JSON": () => ({ status: 200, body: "<html>" }), "an empty answer": () => ({ status: 200, body: {} }), "pending without purchased": () => ({ status: 200, body: { purchased: false, pending: true } }),
})) test(`${name} is unknown and blocks a repeat: same tab, second tab, after a reload, MCP`, async () => {
  const c = await gate.check(HAT), other = await tab2.check(HAT); // tab 2 has its confirm open already
  R.answer = answer;
  assert.equal((await gate.pay(c.order)).kind, "unknown");
  assert.equal(R.sent.length, 1);
  R.answer = () => BOUGHT;
  assert.equal((await gate.pay(c.order)).kind, "open", "same tab, same confirm");
  assert.equal((await tab2.pay(other.order)).kind, "open", "second tab");
  const again = await gate.check(HAT);
  assert.deepEqual([again.ok, again.reason, again.payment.target, again.payment.price], [false, "open", "Asset:1", 55]);
  const fresh = await load("", { code: `export * from "./features/catalog-buying/buy/record"; export { createGate, through } from "./features/catalog-buying/buy/gate";` }); // a new worker and page: nothing in memory
  const later = fresh.createGate({ ...io(), ledger: fresh.ledger, payment: fresh.paymentOf });
  assert.equal((await later.check(HAT)).reason, "open", "after a reload");
  assert.equal((await fresh.ledger.reserve({ uid: 10, kind: "buy", target: "Asset:1" })).ok, false, "MCP");
  const raw = fresh.spendOf("POST", R.sent[0].url, R.sent[0].body);
  assert.equal((await fresh.ledger.reserve({ uid: 10, ...raw })).ok, false, "a raw request to the same address");
  assert.equal(R.sent.length, 1, "nothing was sent again");
});

test("a reload in the middle: 'sending' alone blocks", async () => {
  const c = await gate.check(HAT);
  R.answer = () => new Promise(() => {}); // the tab is gone before the answer
  void gate.pay(c.order); await new Promise((r) => setTimeout(r, 20));
  assert.equal((await jobs())[0].state, "sending");
  assert.equal((await tab2.check(HAT)).reason, "open");
  assert.equal((await tab2.pay(c.order)).kind, "open");
  assert.equal(R.sent.length, 1);
});

test("two tabs confirm at the same moment: one request", async () => { // breaks without the lock around look-and-save
  const [a, b] = [await gate.check(HAT), await tab2.check(HAT)];
  const out = await Promise.all([gate.pay(a.order), tab2.pay(b.order)]);
  assert.deepEqual(out.map((o) => o.kind).sort(), ["bought", "open"]);
  assert.equal(R.sent.length, 1);
});

test("owned, balance or price that can't be read: stop, nothing sent", async () => {
  for (const spoil of [() => { R.owned["Asset:1"] = new Error("500"); }, () => { R.owned["Asset:1"] = "false"; }, () => { R.owned["Asset:1"] = { errors: [] }; }, () => { R.balance = new Error("429"); }, () => { R.balance = {}; }, () => { R.balance = { robux: "1000" }; },
    () => { R.items[1] = new Error("500"); }, () => { R.items[1] = asset(1, null); }, () => { R.items[1] = asset(2); }]) {
    R = roblox(); spoil();
    const c = await gate.check(HAT);
    assert.equal(c.ok, false, String(spoil)); assert.match(c.message, /Nothing was bought/);
  }
  R = roblox(); R.owned["Asset:1"] = true;
  assert.equal((await gate.check(HAT)).reason, "owned");
});

test("the account changed, or Roblox doesn't say, after the confirm: nothing is sent or saved, and the reason is the right one", async () => { // breaks when a lost answer is called another account, or the other way round
  const c = await gate.check(HAT);
  const lost = Promise.reject(new Error("no answer")); lost.catch(() => {});
  for (const [v, code, reason, alone] of [[11, "Account", "account"], [null, "Account", "account", "loggedOut"], [undefined, "Unchecked", "unreadable", "unreadable"], [lost, "Unchecked", "unreadable", "unreadable"]]) {
    R.viewer = v; const said = await gate.pay(c.order), now = await gate.check(HAT, { viewer: 10 });
    assert.deepEqual([said.code, now.reason, alone && (await gate.check(HAT)).reason], [code, reason, alone]);
    for (const { message } of [said, now]) assert.match(message, code === "Account" ? /same Roblox account. Nothing/ : /^Couldn't check who is logged in. Nothing/);
  }
  assert.deepEqual([R.sent.length, (await jobs()).length], [0, 0]);
  // the other account may buy it: the open payment of the first one is not its business
  R.viewer = 10; R.answer = () => ({ status: 0, body: null }); await gate.pay(c.order);
  R.viewer = 11; R.answer = () => BOUGHT; assert.equal((await buy()).kind, "bought");
});

test("the record can't be saved or read: nothing is sent", async () => { // breaks if the save is not awaited, or a bad record is replaced by an empty one
  const c = await gate.check(HAT), { set } = chrome.storage.local;
  chrome.storage.local.set = async () => { throw new Error("disk full"); };
  assert.equal((await gate.pay(c.order)).code, "NotSent");
  chrome.storage.local.set = set;
  await set({ "mcp.jobs": "broken" });
  assert.equal((await gate.pay(c.order)).code, "NotSent"); assert.equal((await gate.check(HAT)).reason, "unreadable");
  assert.equal((await chrome.storage.local.get("mcp.jobs"))["mcp.jobs"], "broken");
  assert.equal(R.sent.length, 0);
});

test("the end can't be saved: it stays open", async () => {
  const c = await gate.check(HAT), { set } = chrome.storage.local;
  R.answer = () => { chrome.storage.local.set = async () => { throw new Error("full"); }; return BOUGHT; };
  assert.equal((await gate.pay(c.order)).kind, "bought");
  chrome.storage.local.set = set;
  assert.equal((await jobs())[0].state, "sending");
});

test("a clear refusal closes the record and the next try gets a new key", async () => {
  R.answer = () => ({ status: 200, body: { purchased: false, errorMessage: "PriceMismatch" } });
  assert.equal((await buy()).code, "PriceMismatch");
  R.answer = () => BOUGHT;
  assert.equal((await buy()).kind, "bought");
  assert.notEqual(R.sent[0].body.idempotencyKey, R.sent[1].body.idempotencyKey);
});

test("'It did not go through': the second try uses the first key, and a refusal leaves the first one open", async () => {
  R.answer = () => ({ status: 0, body: null }); await buy();
  const { payment } = await gate.check(HAT);
  assert.equal((await gate.check(HAT, { again: { ...payment, id: "another" } })).reason, "open", "only for the payment the user looked at");
  R.answer = () => ({ status: 200, body: { purchased: false, errorMessage: "InsufficientBalance" } });
  const c = await gate.check(HAT, { again: payment });
  assert.equal((await gate.pay(c.order, { again: payment })).kind, "refused");
  assert.equal((await gate.check(HAT)).reason, "open", "the first try is still unclear");
  R.answer = () => BOUGHT;
  assert.equal((await gate.pay(c.order, { again: payment })).kind, "bought");
  assert.equal(new Set(R.sent.map((s) => s.body.idempotencyKey)).size, 1);
  assert.equal((await gate.pay(c.order, { again: payment })).kind, "open", "settled meanwhile: look again, don't buy a second one");
  assert.equal(R.sent.length, 3);
});

test("a second try while the first one still waits for its answer is refused", async () => {
  R.answer = () => new Promise(() => {});
  const c = await gate.check(HAT); void gate.pay(c.order); await new Promise((r) => setTimeout(r, 20));
  const { payment } = await tab2.check(HAT);
  assert.equal((await tab2.pay(c.order, { again: payment })).kind, "open"); assert.equal(R.sent.length, 1);
});

test("a request that never left closes the record; any other throw leaves it open", async () => {
  R.answer = () => new M.NotSent("offline"); assert.equal((await buy()).code, "NotSent");
  assert.equal((await jobs())[0].state, "failed");
  R.answer = () => new M.NotSent("Another account", true); const late = await buy(); assert.deepEqual([late.code, late.message], ["Account", "You are no longer logged in to the same Roblox account. Nothing was bought."]); // the last look, right before it would leave
  await assert.rejects(M.through(M.ledger, { uid: 10, kind: "payout", target: "g" }, undefined, async () => { throw new Error("net"); }, () => "done"));
  assert.equal((await jobs()).find((j) => j.kind === "payout").state, "unknown");
});

test("a read proves an open payment: recheck and check close it", async () => {
  R.answer = () => ({ status: 504, body: null }); await buy();
  const { payment } = await gate.check(HAT);
  assert.equal(await gate.recheck(10, payment), "no");
  R.owned["Asset:1"] = new Error("500"); assert.equal(await gate.recheck(10, payment), "unreadable");
  R.owned["Asset:1"] = true; assert.equal(await gate.recheck(10, payment), "bought");
  assert.equal((await jobs())[0].state, "done");
});

// breaks if the payment goes out with the record's own target: "item:<uuid>" names no item that can be asked about
test("a raw request's payment, saved by its sale ids only, can be checked again", async () => {
  for (const path of [`apis.roblox.com/marketplace-sales/v1/item/${U(1)}/purchase-item`, "economy.roblox.com/v1/purchases/products/9001"]) {
    fakeChrome(); R = roblox();
    await M.through(M.ledger, { uid: 10, since: Date.now(), ...M.spendOf("POST", `https://${path}`, {}) }, undefined, async () => ({ kind: "unknown" }), () => "unknown");
    const { payment } = await gate.check(HAT);
    assert.equal(await gate.recheck(10, payment), "no"); assert.equal((await jobs())[0].state, "unknown", "not owned yet closes nothing");
    R.owned["Asset:1"] = new Error("500"); assert.equal(await gate.recheck(10, payment), "unreadable");
    R.owned["Asset:1"] = true; assert.equal(await gate.recheck(10, payment), "bought"); assert.equal((await jobs())[0].state, "done");
  }
});

test("bought but pending stays open until a read confirms it", async () => {
  R.answer = () => ({ status: 200, body: { purchased: true, pending: true } });
  assert.deepEqual(await buy(), { kind: "bought", pending: true });
  assert.equal((await gate.check(HAT)).reason, "open");
  R.owned["Asset:1"] = true; assert.equal((await gate.check(HAT)).reason, "owned"); assert.equal((await jobs())[0].state, "done");
});

test("an open payment written by 0.8.0's MCP blocks the page, and unrelated jobs stay as they were", async () => {
  const old = { id: "a", kind: "buy", at: Date.now() - 30 * 86_400_000, state: "unknown", creator: "user:10", token: U(77), quote: 55, ids: { target: "Asset:1" } };
  const upload = { id: "b", kind: "upload", at: Date.now(), state: "processing", creator: "user:10", fileHash: "f", ids: { target: "t" } };
  await chrome.storage.local.set({ "mcp.jobs": { a: old, b: upload } });
  assert.equal((await gate.check(HAT)).reason, "open");
  assert.equal((await gate.pay((await gate.check({ kind: "Asset", id: 2 })).order)).kind, "bought");
  const now = Object.fromEntries((await jobs()).map((j) => [j.id, j]));
  assert.deepEqual([now.a, now.b], [old, upload]);
});

test("the cap never drops an open payment", async () => {
  const many = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`d${i}`, { id: `d${i}`, kind: "upload", at: Date.now() - i, state: "done" }]));
  await chrome.storage.local.set({ "mcp.jobs": { ...many, old: { id: "old", kind: "buy", at: 1, state: "unknown", creator: "user:10", ids: { target: "Asset:9" } } } });
  await M.saveJob({ kind: "upload", state: "done" });
  const all = await jobs(); assert.equal(all.length, 200); assert.ok(all.some((j) => j.id === "old"));
});

test("ids that can't be used never reach a request", async () => {
  R.items[1] = asset(1, 55, { CollectibleItemId: "../../evil" });
  assert.equal((await gate.check(HAT)).ok, false);
  assert.throws(() => M.purchaseRequest({ ...M.offerFromAsset(asset(1)).offer, collectibleItemId: "x/../y" }, 10, U(1)));
});

// ── runs (copy outfit) ──
const plan = (...x) => x.map(([id, expected, resale = false]) => ({ key: `Asset:${id}`, kind: "Asset", id, name: `Hat ${id}`, expected, resale }));
const go = async (lines, o = {}) => { const states = []; const r = await gate.run(lines, { viewer: 10, signal: new AbortController().signal, progress: (k, s) => states.push(`${k} ${s}`), ...o }); return { ...r, states }; };

test("run: buys in order, skips owned, checks each item right before it", async () => {
  R.owned["Asset:2"] = true;
  const r = await go(plan([1, 55], [2, 20], [3, 30]));
  assert.deepEqual([r.bought, r.skipped, r.reason], [["Asset:1", "Asset:3"], ["Asset:2"], null]);
  assert.equal(R.sent.length, 2);
});
test("run: price change, unknown outcome, unreadable ownership: stop before the next one", async () => {
  R.items[2] = asset(2, 25);
  let r = await go(plan([1, 55], [2, 20], [3, 30]));
  assert.deepEqual([r.bought, r.failed, r.notSent], [["Asset:1"], "Asset:2", ["Asset:3"]]); assert.match(r.reason, /Hat 2.*R\$ 20\D+R\$ 25/);
  fakeChrome(); R = roblox(); R.answer = () => ({ status: 503, body: null });
  r = await go(plan([1, 55], [2, 20])); assert.deepEqual([r.unknown, r.notSent, R.sent.length], ["Asset:1", ["Asset:2"], 1]); assert.ok(r.reason.includes(M.readOutcome(503, null).message), r.reason);
  R.answer = () => BOUGHT;
  r = await go(plan([1, 55], [2, 20])); assert.deepEqual([r.unknown, R.sent.length], ["Asset:1", 1], "a second run does not send it again");
  fakeChrome(); R = roblox(); R.owned["Asset:1"] = new Error("500");
  r = await go(plan([1, 55])); assert.deepEqual([r.failed, R.sent.length], ["Asset:1", 0]);
});
test("run: closing the panel stops before the next purchase", async () => { // breaks if the signal is only looked at once
  const stop = new AbortController();
  R.answer = () => { stop.abort(); return BOUGHT; };
  const r = await go(plan([1, 55], [2, 20]), { signal: stop.signal });
  assert.deepEqual([r.bought, r.notSent, r.stoppedByUser, R.sent.length], [["Asset:1"], ["Asset:2"], true, 1]);
  assert.ok(!R.reads.some((u) => u.includes("/assets/2/")), "not even asked about");
});
test("run: one at a time per account, over all tabs", async () => {
  let free; R.answer = () => new Promise((r) => { free = () => r(BOUGHT); });
  const first = go(plan([1, 55])); await new Promise((r) => setTimeout(r, 20));
  const second = await tab2.run(plan([2, 20]), { viewer: 10, signal: new AbortController().signal, progress() {} });
  assert.match(second.reason, /Another tab/); assert.equal(R.sent.length, 1);
  free(); assert.deepEqual((await first).bought, ["Asset:1"]);
  R.answer = () => BOUGHT; assert.deepEqual((await tab2.run(plan([2, 20]), { viewer: 10, signal: new AbortController().signal, progress() {} })).bought, ["Asset:2"]);
});
test("run: a Limited only as the ticked resale, at the ticked price, and owning one does not clear an open resale", async () => {
  R.items[4] = asset(4, null, { IsForSale: false, IsLimited: true });
  R.resellers = { data: [{ price: 900, collectibleProductId: U(1), collectibleItemInstanceId: U(2), seller: { sellerId: 5, sellerType: "User" } }, { price: 100, collectibleProductId: U(3), collectibleItemInstanceId: U(4), seller: { sellerId: 6, sellerType: "User" } }] };
  assert.equal((await go(plan([4, 100]))).failed, "Asset:4"); assert.equal(R.sent.length, 0);
  assert.equal((await go(plan([1, 55, true]))).failed, "Asset:1", "not a Limited any more: not bought new either"); assert.equal(R.sent.length, 0);
  R.answer = () => ({ status: 0, body: null });
  assert.equal((await go(plan([4, 100, true]))).unknown, "Asset:4");
  assert.match(R.sent[0].url, /purchase-resale$/); assert.equal(R.sent[0].body.collectibleItemInstanceId, U(4));
  const c = await gate.check({ kind: "Asset", id: 4 }, { resale: true });
  assert.equal(c.reason, "open"); R.owned["Asset:4"] = true; assert.equal(await gate.recheck(10, c.payment), "unreadable");
});

test("Roblox answers about another Limited: nothing of it is read or bought", async () => { // breaks if only new copies are compared with the id that was asked for
  R.items[4] = asset(5, null, { IsForSale: false, IsLimited: true });
  R.resellers = { data: [{ price: 100, collectibleProductId: U(3), collectibleItemInstanceId: U(4), seller: { sellerId: 6, sellerType: "User" } }] };
  const c = await gate.check({ kind: "Asset", id: 4 }, { resale: true }); assert.deepEqual([c.ok, c.reason, c.name], [false, "unreadable", null]);
});

test("private servers: the status is the answer, and a proven renewal frees the next one", async () => {
  const read = () => ({ viewer: 10, kind: "ps_renew", target: "321", name: "My server", price: 100, answer: "status", since: Date.now(), request: () => ({ url: "https://games.roblox.com/v1/vip-servers/321/subscription", method: "PATCH", collectible: false, body: { active: true, price: 100 } }) }), order = read();
  R.answer = () => ({ status: 502, body: null }); assert.equal((await gate.pay(order)).kind, "unknown");
  R.answer = () => ({ status: 200, body: {} }); assert.equal((await gate.pay(order)).kind, "open"); assert.equal(R.sent.length, 1);
  await gate.proven(10, await gate.open(10, "ps_renew", "321"));
  await new Promise((r) => setTimeout(r, 2)); assert.equal((await gate.pay(read())).kind, "bought");
  assert.deepEqual(M.spendOf("patch", R.sent[0].url, { active: true }), { kind: "ps_renew", target: "321", ids: {} });
  assert.equal(M.spendOf("PATCH", R.sent[0].url, { active: false }), null, "turning it off costs nothing");
  assert.equal(M.spendOf("PATCH", R.sent[0].url, { active: true, Active: false }).kind, "ps_renew", "written twice: any yes counts");
  assert.equal(M.spendOf("POST", "https://games.roblox.com/v1/games/vip-servers/7", { Name: "Mine" }).target, "7:Mine", "a capital key is the same payment as the tool's");
  const server = "https://games.roblox.com/v1/vip-servers/321"; assert.deepEqual([M.spendOf("PATCH", server, { active: true })?.kind, M.spendOf("PATCH", server, { active: false }), M.spendOf("PATCH", server, { name: "New" })], ["ps_on", null, null], "turning a server on can cost Robux too");
});
test("spendOf: only Roblox's purchase addresses", () => {
  assert.equal(M.spendOf("GET", "https://economy.roblox.com/v1/purchases/products/5", null), null);
  assert.equal(M.spendOf("POST", "https://economy.roblox.com.evil.com/v1/purchases/products/5", null), null);
  assert.deepEqual(M.spendOf("POST", "https://economy.roblox.com/v1/purchases/products/5?x=1", null).ids, { product: 5 });
});

test("run: a lower price, a small balance or a changed list never buys; what `pay` finds paid is skipped", async () => { // breaks if only a higher price stops, the balance is not looked at, or the caller's list is read again
  R.items[1] = asset(1, 50); let r = await go(plan([1, 55])); assert.deepEqual([r.failed, R.sent.length], ["Asset:1", 0]); assert.match(r.reason, /R\$ 55\D+R\$ 50.*Nothing was bought/);
  R = roblox(); R.balance = { robux: 54 }; r = await go(plan([1, 55])); assert.deepEqual([r.failed, R.sent.length], ["Asset:1", 0]); assert.match(r.reason, /balance is too small\. Nothing was bought/); assert.doesNotMatch(r.reason, /54/, "streamer mode covers the balance");
  R = roblox(); const lines = plan([1, 55]); R.answer = () => { lines.push(...plan([2, 20])); return BOUGHT; };
  r = await go(lines); assert.deepEqual([r.bought, R.sent.length], [["Asset:1"], 1]);
  R = roblox(); R.answer = () => ({ status: 200, body: { purchased: false, reason: "AlreadyOwned" } });
  r = await go(plan([2, 20], [3, 30])); assert.deepEqual([r.skipped, r.failed, r.reason], [["Asset:2", "Asset:3"], null, null]);
});

// ── found in review: slow answers and old confirms ──
const REFUSED = { status: 200, body: { purchased: false, errorMessage: "InsufficientBalance" } }, DAY = Date.now;
const at = async (ms, run) => { Date.now = () => DAY() + ms; try { return await run(); } finally { Date.now = DAY; } };

test("a refusal that comes after a second try closes nothing", async () => { // breaks if the end is saved without looking at the other tries
  let late; R.answer = () => new Promise((r) => { late = () => r(REFUSED); });
  const slow = gate.pay((await gate.check(HAT)).order); await new Promise((r) => setTimeout(r, 20));
  const { payment } = await tab2.check(HAT); R.answer = () => ({ status: 0, body: null });
  await at(130_000, async () => { const c = await tab2.check(HAT, { again: payment }); assert.equal((await tab2.pay(c.order, { again: payment })).kind, "unknown"); });
  late(); assert.equal((await slow).kind, "refused");
  assert.equal((await gate.check(HAT)).reason, "open"); assert.equal(R.sent.length, 2); assert.equal(new Set(R.sent.map((s) => s.body.idempotencyKey)).size, 1);
});
test("a slow first try still blocks the second one after 60 s, also when one of two has ended", async () => { // breaks if the wait is shorter than a try can take, or one try ends the wait of another
  R.answer = () => new Promise(() => {}); const c = await gate.check(HAT); void gate.pay(c.order); await new Promise((r) => setTimeout(r, 20));
  const { payment } = await tab2.check(HAT);
  assert.equal((await at(70_000, async () => tab2.pay((await tab2.check(HAT, { again: payment })).order, { again: payment }))).kind, "open");
  await M.ledger.settle(10, payment.id, "unknown", U(9)); // another try's end
  assert.equal((await tab2.pay((await tab2.check(HAT, { again: payment })).order, { again: payment })).kind, "open"); assert.equal(R.sent.length, 1);
});
test("two confirms open: after one is paid, the other sends nothing", async () => { // breaks if the second press only looks for open payments
  const a = await gate.check(HAT), b = await tab2.check(HAT); await gate.pay(a.order);
  const r = await tab2.pay(b.order); assert.deepEqual([r.kind, r.code, r.owned, R.sent.length], ["refused", "Paid", true, 1]);
  const server = { viewer: 10, kind: "ps_renew", target: "91", name: "Base", price: 100, answer: "status", since: Date.now(), request: () => ({ url: "https://games.roblox.com/v1/vip-servers/91/subscription", body: {}, collectible: false }) };
  assert.equal((await gate.pay(server)).kind, "bought"); const s = await tab2.pay(server); assert.deepEqual([s.kind, s.owned, R.sent.length], ["refused", false, 2]);
  await new Promise((r) => setTimeout(r, 2)); assert.equal((await tab2.pay({ ...server, since: Date.now() })).kind, "bought", "read again: a wanted second one");
});
test("a confirm that was open for long reads the ownership again", async () => {
  const c = await gate.check(HAT), old = { ...c.order, since: c.order.since - 10_000 };
  R.owned["Asset:1"] = true; let r = await gate.pay(old); assert.deepEqual([r.kind, r.owned], ["refused", true]);
  R.owned["Asset:1"] = new Error("500"); r = await gate.pay(old); assert.deepEqual([r.kind, r.code], ["refused", "Unreadable"]);
  assert.deepEqual([R.sent.length, (await jobs()).length], [0, 0]);
  R.owned["Asset:1"] = false; assert.equal((await gate.pay(old)).kind, "bought");
});
test("run: a tab that slept past its turn buys nothing while another one runs", async () => { // breaks if the turn is only taken at the start
  const real = M.ledger.lease; let n = 0;
  const g = M.createGate({ ...io(), ledger: { ...M.ledger, lease: (uid, id, on) => on && ++n > 1 ? Promise.resolve(false) : real(uid, id, on) } });
  const r = await g.run(plan([1, 55], [2, 20]), { viewer: 10, signal: new AbortController().signal, progress() {} });
  assert.deepEqual([r.bought, r.failed, r.notSent, R.sent.length], [[], "Asset:1", ["Asset:2"], 0]); assert.match(r.reason, /Another tab/);
});
test("an answer that contradicts itself is unknown", async () => {
  for (const body of [{ purchased: true, statusCode: 500 }, { purchased: true, statusCode: 400, errorMessage: "PriceMismatch" }]) assert.equal(M.readOutcome(200, body).kind, "unknown");
  assert.equal(M.readOutcome(400, { purchased: true }).kind, "unknown");
});

// ── found by an outside review ──
const PAYOUT = (uid, more = {}) => ({ uid, kind: "payout", target: "77", quote: 100, since: Date.now(), ...more });
test("a payout without an answer blocks every manager of the group, not only the one who sent it", async () => { // breaks if the record is keyed by who asks
  const sent = [], pay = (uid, again) => M.through(M.ledger, PAYOUT(uid), again, async (token) => { sent.push(token); throw new Error("net"); }, () => "done");
  await assert.rejects(pay(10));
  assert.ok((await pay(11)).open, "another manager"); assert.ok(await M.ledger.open({ uid: 11, kind: "payout", target: "77" })); assert.equal(sent.length, 1);
  assert.equal(await M.ledger.open({ uid: 11, kind: "payout", target: "78" }), null, "another group");
  await assert.rejects(pay(11, true)); assert.equal(new Set(sent).size, 1, "a wanted second try has the first one's key");
  await M.ledger.settle(11, (await jobs())[0].id, "done", "proof"); assert.equal((await jobs())[0].state, "done", "any manager's read can close it");
  assert.equal((await M.ledger.reserve(PAYOUT(12, { since: 0 }))).open.state, "done", "paid since the last read, by another manager");
});
test("other spends of a group share a record by `payer`, and one saved without it still blocks its sender", async () => {
  const ad = (uid, payer) => ({ uid, kind: "ads.campaign_create", target: "group:5:9", since: Date.now(), ...(payer ? { payer } : {}) });
  assert.equal((await M.ledger.reserve(ad(10))).ok, true); assert.equal((await M.ledger.reserve(ad(10, "group:5"))).ok, false);
  fakeChrome(); await M.ledger.reserve(ad(10, "group:5")); assert.equal((await M.ledger.reserve(ad(11, "group:5"))).ok, false); assert.equal((await M.ledger.reserve(ad(11))).ok, true, "somebody else, with their own Robux");
});
test("an order that does not say when it was read is refused, and so is one from the future", async () => { // breaks if `since` is optional again: a payment in between is not seen
  const { since, ...order } = (await gate.check(HAT)).order;
  for (const bad of [order, { ...order, since: NaN }, { ...order, since: since + 60_000 }]) assert.deepEqual([(await gate.pay(bad)).code, R.sent.length], ["Unreadable", 0]);
});
test("a late refusal without a try id, as MCP sent it, does not close a payment that was tried again", async () => { // breaks if only refusals with a try id are looked at
  const s = { uid: 10, kind: "ps_renew", target: "91" }, first = await M.ledger.reserve({ ...s, since: Date.now() });
  await at(121_000, async () => {
    const again = await tab2.open(10, "ps_renew", "91"); R.answer = () => ({ status: 0, body: null });
    const r = await tab2.pay({ viewer: 10, kind: "ps_renew", target: "91", name: "Base", price: 100, answer: "status", since: Date.now(), request: () => ({ url: "https://games.roblox.com/v1/vip-servers/91/subscription", body: {}, collectible: false }) }, { again });
    assert.equal(r.kind, "unknown");
    await M.ledger.settle(10, first.job.id, "failed"); assert.equal((await jobs())[0].state, "unknown");
    assert.equal((await M.ledger.reserve({ ...s, since: Date.now() })).ok, false, "no third renewal");
    await M.ledger.settle(10, first.job.id, "failed", "proof"); assert.equal((await jobs())[0].state, "failed", "a read may close it");
  });
});
test("a read closes nothing as failed while a request is on its way", async () => {
  const { job } = await M.ledger.reserve({ uid: 10, kind: "ps_renew", target: "91", since: Date.now() }, { id: U(8) });
  await M.ledger.settle(10, job.id, "failed", "proof"); assert.equal((await jobs())[0].state, "unknown");
  await M.ledger.settle(10, job.id, "failed", U(8)); assert.equal((await jobs())[0].state, "failed", "its own refusal does");
});
for (const [when, on] of [["the last look at whose turn it is", "lease"], ["the record is saved", "reserve"]]) test(`run: closed while ${when}: nothing is sent`, async () => { // breaks if the signal is not looked at after that await
  const stop = new AbortController(), real = M.ledger[on]; let n = 0;
  const g = M.createGate({ ...io(), ledger: { ...M.ledger, [on]: async (...a) => { const r = await real(...a); if (++n === (on === "lease" ? 2 : 1)) stop.abort(); return r; } } });
  const r = await g.run(plan([1, 55], [2, 20]), { viewer: 10, signal: stop.signal, progress() {} });
  assert.deepEqual([r.bought, r.failed, r.notSent, r.stoppedByUser, R.sent.length], [[], null, ["Asset:1", "Asset:2"], true, 0]);
  assert.ok((await jobs()).every((j) => j.state === "failed"), "nothing left, so nothing stays open");
});
test("a tab that stood still between the saved payment and the request sends nothing, and the record closes", async () => { // breaks if the time since the reservation is not looked at: the user said "not sent" elsewhere and paid again
  for (const [ms, code, sent, state] of [[61_000, "NotSent", 0, "failed"], [30_000, undefined, 1, "done"]]) {
    fakeChrome(); R = roblox();
    const slept = M.createGate({ ...io(), ledger: { ...M.ledger, reserve: async (...a) => { const r = await M.ledger.reserve(...a); Date.now = () => DAY() + ms; return r; } } });
    try { const { order } = await slept.check(HAT); assert.equal((await slept.pay(order)).code, code); } finally { Date.now = DAY; }
    assert.deepEqual([R.sent.length, (await jobs())[0].state], [sent, state], String(ms));
  }
});
test("the request gets the latest time it may leave, counted from before the reservation", async () => { // breaks if the core can't look at the clock itself: its own wait comes after the gate's last look
  let until; const c = await gate.check(HAT), reserve = async (...a) => { const r = await M.ledger.reserve(...a); Date.now = () => DAY() + 30_000; return r; };
  const g = M.createGate({ ...io(), ledger: { ...M.ledger, reserve }, async send(r, as, signal, at) { until = at; return BOUGHT; } }), before = DAY();
  try { await g.pay(c.order); } finally { Date.now = DAY; }
  assert.ok(until >= before + 60_000 && until <= DAY() + 60_000, String(until - before));
});
test("one payment: a signal of its own, and the page's, stop it before it is sent", async () => {
  const stop = AbortSignal.abort(), c = await gate.check(HAT);
  assert.equal((await gate.pay(c.order, { signal: stop })).code, "Stopped"); assert.equal((await M.createGate({ ...io(), signal: stop }).pay(c.order)).code, "Stopped"); assert.equal(R.sent.length, 0);
});

// ── found by MCP, with its side of the same review ──
const renewal = (more = {}) => ({ viewer: 10, kind: "ps_renew", target: "91", name: "Base", price: 100, answer: "status", since: Date.now(), request: () => ({ url: "https://games.roblox.com/v1/vip-servers/91/subscription", method: "PATCH", body: { active: true, price: 100 }, collectible: false }), ...more });
for (const kind of ["ps_renew", "ps_create"]) test(`${kind}: a pending answer stays unresolved until a read proves it`, async () => { // breaks if every 2xx counts as done
  R.answer = () => ({ status: 200, body: { pending: true } });
  assert.equal((await gate.pay(renewal({ kind }))).kind, "unknown"); assert.equal((await jobs())[0].state, "unknown");
  R.answer = () => ({ status: 200, body: { pending: false } });
  assert.equal((await tab2.pay(renewal({ kind }))).kind, "open", "another tab"); assert.equal((await M.ledger.reserve({ uid: 10, kind, target: "91", since: Date.now() }, { id: U(1) })).ok, false, "MCP"); assert.equal(R.sent.length, 1);
  await gate.proven(10, await gate.open(10, kind, "91")); assert.equal((await jobs())[0].state, "done");
  await new Promise((r) => setTimeout(r, 2)); assert.equal((await gate.pay(renewal({ kind }))).kind, "bought", "the next one is free, and pending: false is done");
});
test("user id 0 (a community's record) with try ids: one record for all managers, and a refusal closes only its own try", async () => { // breaks if 0 counts as "no user", or the try id is not kept
  const s = (more = {}) => ({ uid: 0, kind: "publish", target: "Asset:5", quote: 10, since: Date.now(), ...more });
  const first = await M.ledger.reserve(s(), { id: U(1) }); assert.equal(first.ok, true); assert.equal((await jobs())[0].creator, "user:0");
  assert.equal((await M.ledger.reserve(s(), { id: U(2), again: true })).ok, false, "the first try is still on its way"); assert.equal((await M.ledger.open(s())).id, first.job.id);
  await M.ledger.settle(0, first.job.id, "failed", U(1)); assert.equal((await jobs())[0].state, "failed", "its own refusal closes it");

  const slow = await M.ledger.reserve(s(), { id: U(3) }); let again;
  const now = async () => (await jobs()).find((j) => j.id === slow.job.id).state;
  await at(121_000, async () => {
    again = await M.ledger.reserve(s(), { id: U(4), again: true }); assert.deepEqual([again.ok, again.again, again.job.id, again.job.token], [true, true, slow.job.id, slow.job.token]);
    await M.ledger.settle(0, slow.job.id, "failed", U(3)); assert.equal(await now(), "unknown", "the late refusal of the first try");
    assert.equal((await M.ledger.reserve(s(), { id: U(5), again: true })).ok, false, "the second try is still on its way");
    await M.ledger.settle(0, slow.job.id, "done", U(4)); assert.equal(await now(), "done");
    assert.equal((await M.ledger.reserve(s({ since: Date.now() - 5000 }), { id: U(6) })).open.state, "done", "paid since the last read");
  });
});
test("a renewal must say when it was read, and one paid after that read stops it", async () => { // breaks if the gate takes an order without `since`, or does not compare it
  const { since, ...without } = renewal();
  for (const bad of [without, { ...without, since: null }, { ...without, since: "1" }, { ...without, since: 0 }]) assert.deepEqual([(await gate.pay(bad)).code, R.sent.length, (await jobs()).length], ["Unreadable", 0, 0], String(bad.since));
  const mine = renewal({ since }); assert.equal((await tab2.pay(renewal())).kind, "bought");
  assert.deepEqual([(await gate.pay(mine)).code, R.sent.length], ["Paid", 1]);
});

// ── draft PR #36 of the old code: Roblox's "not owned" can be behind for minutes ──
const MIN = 60_000, PAID = "You paid for this a moment ago. Nothing was bought now.";
test("for 10 minutes after a finished purchase 'not owned' is not believed: check, an order, MCP, a raw request and a run", async () => { // breaks if only orders read before the purchase are stopped
  const c = await gate.check(HAT); assert.equal((await gate.pay(c.order)).kind, "bought");
  await at(9 * MIN, async () => {
    const now = await tab2.check(HAT); assert.deepEqual([now.ok, now.reason, now.message], [false, "owned", PAID]);
    const o = await tab2.pay({ ...c.order, since: Date.now() }); assert.deepEqual([o.kind, o.code, o.owned], ["refused", "Paid", true]);
    assert.equal(await tab2.paid(10, "buy", "Asset:1"), true); assert.equal(await tab2.paid(11, "buy", "Asset:1"), false, "another account");
    for (const s of [{ target: "Asset:1" }, M.spendOf("POST", R.sent[0].url, {})]) assert.equal((await M.ledger.reserve({ uid: 10, kind: "buy", since: Date.now(), ...s })).ok, false);
    const said = [], r = await tab2.run(plan([1, 55], [2, 20]), { viewer: 10, signal: new AbortController().signal, progress: (...x) => said.push(x) });
    assert.deepEqual([r.skipped, r.bought, R.sent.length], [["Asset:1"], ["Asset:2"], 2], "another item is not blocked"); assert.equal(said.find((x) => x[1] === "skipped")[2], PAID);
    R.viewer = 11; assert.equal((await tab2.check(HAT)).ok, true, "another account"); R.viewer = 10;
  });
  await at(11 * MIN, async () => assert.equal((await buy(tab2)).kind, "bought", "then it is believed")); assert.equal(R.sent.length, 3);
});
test("MCP's force goes past a purchase of a moment ago, but never past one made after its own read", async () => {
  const since = Date.now(); await buy(); const s = { uid: 10, kind: "buy", target: "Asset:1" };
  assert.equal((await M.ledger.reserve({ ...s, since }, { again: true })).ok, false);
  assert.equal((await M.ledger.reserve({ ...s, since: Date.now() + 5 }, { again: true })).ok, true);
});
test("Copy outfit doesn't buy a second copy of a Limited while Roblox's answer is behind", async () => { // breaks if only new copies are remembered
  R.items[4] = asset(4, null, { IsForSale: false, IsLimited: true });
  R.resellers = { data: [{ price: 100, collectibleProductId: U(3), collectibleItemInstanceId: U(4), seller: { sellerId: 6, sellerType: "User" } }] };
  assert.deepEqual((await go(plan([4, 100, true]))).bought, ["Asset:4"]);
  await at(9 * MIN, async () => assert.deepEqual((await go(plan([4, 100, true]))).skipped, ["Asset:4"])); assert.equal(R.sent.length, 1);
  await at(11 * MIN, async () => assert.deepEqual((await go(plan([4, 100, true]))).bought, ["Asset:4"]));
});
test("an item without a payment key: 'It did not go through' sends nothing for 10 minutes after the last try", async () => { // breaks if the user's word is enough: Roblox can't see that it is the same payment
  R.items[1] = asset(1, 55, { CollectibleItemId: null, CollectibleProductId: null }); R.answer = () => ({ status: 500, body: null });
  assert.equal((await buy()).kind, "unknown"); assert.equal("idempotencyKey" in R.sent[0].body, false);
  const { payment } = await gate.check(HAT), retry = async (ms) => at(ms, async () => gate.pay((await gate.check(HAT, { again: payment })).order, { again: payment }));
  let r = await retry(9 * MIN); assert.equal(r.kind, "open"); assert.match(r.message, /can still go through/); assert.equal(R.sent.length, 1);
  assert.equal((await retry(11 * MIN)).kind, "unknown"); assert.equal(R.sent.length, 2);
  r = await retry(20 * MIN); assert.equal(r.kind, "open", "counted from the last try"); assert.equal(R.sent.length, 2);
  await at(14 * MIN, async () => assert.equal((await M.ledger.reserve({ uid: 10, kind: "buy", target: "Asset:1", since: Date.now() }, { again: true })).ok, true, "MCP's force is the user's own risk"));
});
test("a purchase of a moment ago is not pushed out of a full record", async () => { // breaks if only open payments outlive the cap
  await buy(); const all = (await chrome.storage.local.get("mcp.jobs"))["mcp.jobs"];
  for (let i = 0; i < 205; i++) all[`u${i}`] = { id: `u${i}`, kind: "upload", state: "done", at: Date.now() + i };
  await chrome.storage.local.set({ "mcp.jobs": all }); await M.saveJob({ kind: "upload", state: "done" });
  assert.equal((await gate.check(HAT)).reason, "owned");
});
test("a plain 403 is a clear no: the record closes and the item can be bought later", async () => { // breaks if it counts as "no answer": then the item stays blocked
  R.answer = () => ({ status: 403, body: {} }); assert.equal((await buy()).kind, "refused"); assert.equal((await jobs())[0].state, "failed");
  R.answer = () => BOUGHT; assert.equal((await buy()).kind, "bought");
});
test("the same item in another spelling is the same payment", async () => {
  const up = "ABCDEF00-0000-4000-8000-000000000001"; R.items[1] = asset(1, 55, { CollectibleItemId: up }); R.answer = () => ({ status: 0, body: null });
  await buy(); assert.equal((await M.ledger.reserve({ uid: 10, since: Date.now(), ...M.spendOf("POST", `https://apis.roblox.com/marketplace-sales/v1/item/${up}/purchase-item`, {}) })).ok, false);
});

// ── second outside review ──
const CAPS = "ABCDEF00-0000-4000-8000-000000000001", old = (kind, ids, more = {}) => chrome.storage.local.set({ "mcp.jobs": { o: { id: "o", kind, creator: "user:10", state: "unknown", token: U(77), at: Date.now(), ids, ...more } } });
test("a payment stored with its ids in capitals still blocks the same item", async () => { // breaks if only the new ids are put in one spelling
  R.items[1] = asset(1, 55, { CollectibleItemId: CAPS });
  for (const ids of [{ target: `item:${CAPS}`, item: CAPS }, { target: `item:${CAPS}` }]) {
    await old("buy", ids);
    if (ids.item) assert.equal((await gate.check(HAT)).reason, "open");
    assert.equal((await M.ledger.reserve({ uid: 10, since: Date.now(), ...M.spendOf("POST", `https://apis.roblox.com/marketplace-sales/v1/item/${CAPS}/purchase-item`, {}), ...(ids.item ? {} : { ids: {} }) })).ok, false);
  }
  await old("buy_resale", { target: CAPS, instance: CAPS }); R.items[4] = asset(4, null, { CollectibleItemId: CAPS, IsForSale: false, IsLimited: true });
  assert.equal((await gate.check({ kind: "Asset", id: 4 }, { resale: true })).reason, "open"); assert.equal(R.sent.length, 0);
  await old("ps_create", { target: "9:Base" }); assert.equal((await M.ledger.reserve({ uid: 10, kind: "ps_create", target: "9:base", since: Date.now() })).ok, true, "names keep their capitals: another server");
});
test("a retry is free only when the first try and this one both carry the key", async () => { // breaks if only the retry is looked at
  const take = (ids, ms, again = true) => at(ms, async () => { const o = (await M.ledger.open({ uid: 10, kind: "buy", target: "Asset:1", ids })), r = await M.ledger.reserve({ uid: 10, kind: "buy", target: "Asset:1", ids, since: Date.now() }, { id: U(ms + 100), ...(again ? { again: o.id } : {}) }); if (r.ok) await M.ledger.settle(10, r.job.id, "unknown", U(ms + 100)); return r.ok; });
  const key = { item: U(1) }, none = { product: 9001 };
  assert.deepEqual([await take(none, 0, false), await take(key, 1 * MIN), await take(key, 9 * MIN), await take(key, 11 * MIN), await take(key, 12 * MIN)], [true, false, false, true, true], "first without, then with");
  fakeChrome();
  assert.deepEqual([await take(key, 0, false), await take(key, 1 * MIN), await take(none, 2 * MIN), await take(none, 12 * MIN), await take(key, 13 * MIN), await take(key, 23 * MIN)], [true, true, false, true, false, true], "with, then without, then with");
});
test("a raw request had a key of its own: a retry from the page waits too", async () => {
  await old("buy", { target: `item:${U(1)}`, item: U(1), raw: 1 });
  const { payment } = await gate.check(HAT), retry = async () => gate.pay((await gate.check(HAT, { again: payment })).order, { again: payment });
  assert.equal((await retry()).kind, "open"); assert.equal(R.sent.length, 0);
  assert.equal((await at(11 * MIN, retry)).kind, "bought");
});
test("leading zeros in an address are the same payment", () => { // breaks if the number is taken as it is written
  const pay = (m, u, b) => M.spendOf(m, u, b), z = "0".repeat(24), P = "https://apis.roblox.com/game-passes/v1/game-passes/";
  for (const n of ["7", "0007", z + "7"]) assert.deepEqual([pay("POST", `${P}${n}/purchase`)?.target, pay("POST", `https://economy.roblox.com/v1/purchases/products/${n}`)?.target, pay("PATCH", `https://games.roblox.com/v1/vip-servers/${n}/subscription`)?.target, pay("POST", `https://games.roblox.com/v1/games/vip-servers/${n}`, { name: "a" })?.target], ["GamePass:7", "product:7", "7", "7:a"], n);
  assert.equal(pay("POST", `${P}${"9".repeat(25)}/purchase`)?.target, `GamePass:${"9".repeat(25)}`, "a very long number is still a payment");
  assert.equal(pay("POST", `https://apis.roblox.com/marketplace-sales/v1/item/${U(1)}/purchase-item`).ids.item, U(1), "zeros at the start of an item id stay");
});
