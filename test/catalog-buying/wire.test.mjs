// The gate as pages really use it: pay.ts, the core's requests, messages through the real worker shell, and the record in storage.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load, startWorker } from "../kit.mjs";

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HAT = { kind: "Asset", id: 1 };
let R, asked, W, page, step = () => {}, buyAnswer = null;
const buys = () => asked.filter((q) => /purchase/.test(q.url));
const jobs = async () => Object.values((await chrome.storage.local.get("mcp.jobs"))["mcp.jobs"] ?? {});
async function tab(uid = 10) { // a page script with its own state, like a second tab or a reload
  const M = await load("", { code: `export { gateFor, answerOf } from "./features/catalog-buying/buy/pay"; export * as m from "./features/catalog-buying/buy/messages"; export { send } from "./core/messages";` });
  const ctx = { signal: new AbortController().signal };
  return { ...M, gate: M.gateFor(ctx), uid };
}
const world = async () => {
  fakeChrome(); page = fakePage("https://www.roblox.com/catalog");
  R = { uid: 10, owned: false, buy: () => ({ json: { purchased: true, purchaseResult: "Purchase transaction success.", pending: false } }) };
  const user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  asked = fakeRoblox((q) => {
    step(q.url);
    if (q.url.includes("/users/authenticated")) return R.uid ? { json: { id: R.uid } } : { status: 401 };
    if (q.url.includes("/is-owned")) return R.owned instanceof Object ? R.owned : { json: R.owned };
    if (q.url.endsWith("/currency")) return { json: { robux: 1000 } };
    if (/assets\/1\/details/.test(q.url)) return { json: { AssetId: 1, Name: "Hat 1", PriceInRobux: 55, IsForSale: true, ProductId: 9001, Creator: { CreatorTargetId: 7, CreatorType: "User", Name: "Maker" }, CollectibleItemId: U(1), CollectibleProductId: U(51) } };
    if (/vip-servers/.test(q.url)) return { text: "<html>" };
    if (/purchase/.test(q.url)) return (buyAnswer ?? R.buy)(q);
    return { status: 404 };
  });
  W = await startWorker('export { worker } from "./features/catalog-buying/worker";');
};
beforeEach(world);

test("bought through page, worker and storage: one request, and the record is closed", async () => {
  const { gate } = await tab(), c = await gate.check(HAT);
  assert.equal(c.ok, true, c.message);
  let during; R.buy = async () => { during = await jobs(); return { json: { purchased: true, pending: false } }; };
  assert.equal((await gate.pay(c.order)).kind, "bought");
  assert.equal(buys().length, 1); assert.equal(during[0].state, "sending"); // breaks if the worker's answer is not awaited before sending
  assert.equal(during[0].token, buys()[0].body.idempotencyKey);
  assert.equal((await jobs())[0].state, "done");
});

for (const [name, buy] of [["lost connection", () => "lost"], ["502", () => ({ status: 502 })], ["not JSON", () => ({ text: "<html>" })]])
  test(`${name}: unknown, never sent twice by the core, and blocked in a second tab`, async () => {
    const a = await tab(), b = await tab(), c = await a.gate.check(HAT), d = await b.gate.check(HAT);
    R.buy = buy;
    assert.equal((await a.gate.pay(c.order)).kind, "unknown"); assert.equal(buys().length, 1);
    assert.equal((await b.gate.pay(d.order)).kind, "open"); assert.equal((await (await tab()).gate.check(HAT)).reason, "open"); assert.equal(buys().length, 1);
  });

test("a renewal answered by a login page with status 200 is unknown, not renewed", async () => { // breaks if the status of an unreadable answer is handed on
  const { gate } = await tab(), r = await gate.pay({ viewer: 10, kind: "ps_renew", target: "9", name: "Base", price: 100, answer: "status", since: Date.now(), request: () => ({ url: "https://games.roblox.com/v1/vip-servers/9/subscription", method: "PATCH", body: { active: true, price: 100 }, collectible: false }) });
  assert.deepEqual([r.kind, (await jobs())[0].state], ["unknown", "unknown"]);
});

test("a tab that stood still while Roblox was asked who is logged in: the payment does not leave any more", async () => { // breaks if the core looks at timers only: the user may have paid again elsewhere since
  const { gate } = await tab(), c = await gate.check(HAT), real = Date.now;
  const post = chrome.runtime.sendMessage; let saved = false;
  chrome.runtime.sendMessage = (m) => { saved ||= m.type === "rx-pay-reserve"; return post(m); };
  step = (url) => { if (saved && /authenticated/.test(url)) Date.now = () => real() + 600_000; };
  try { assert.equal((await gate.pay(c.order)).code, "NotSent"); } finally { Date.now = real; step = () => {}; }
  assert.equal(buys().length, 0); assert.equal((await jobs())[0].state, "failed");
});
test("account switched between confirm and click: nothing sent, nothing recorded", async () => {
  const { gate } = await tab(), c = await gate.check(HAT);
  R.uid = 11; const r = await gate.pay(c.order);
  assert.deepEqual([r.kind, r.code, buys().length, (await jobs()).length], ["refused", "Account", 0, 0]);
});

test("ownership can't be read: stop", async () => {
  R.owned = { status: 500 }; const c = await (await tab()).gate.check(HAT);
  assert.equal(c.ok, false); assert.match(c.message, /Nothing was bought/); assert.equal(buys().length, 0);
});

test("no worker: nothing is sent", async () => { // breaks if a silent worker counts as "saved"
  const { gate } = await tab(), c = await gate.check(HAT); assert.equal(c.ok, true, c.message);
  for (const answer of [async () => undefined, async () => { throw new Error("Extension context invalidated."); }]) {
    chrome.runtime.sendMessage = answer; assert.equal((await gate.pay(c.order)).kind, "refused");
  }
  assert.equal(buys().length, 0);
});

test("answers of the core: rate limit and refusals are clear, an account change or unread account never left", async () => {
  const { answerOf } = await tab(), no = (why, status = 0) => ({ state: "refused", why, status, retryAfter: null, body: null });
  assert.equal(answerOf(no("rate", 429)).status, 429); assert.equal(answerOf(no("answer", 400)).status, 400);
  assert.equal(answerOf({ state: "unknown", status: 0, body: null }).status, 0);
  for (const why of ["account", "cancelled", "unchecked"]) assert.throws(() => answerOf(no(why)));
});

test("the worker takes only a page's payments: no payouts, bad ids or foreign senders", async () => {
  const spend = { uid: 10, kind: "buy", target: "Asset:1", quote: 55, since: Date.now(), ids: { name: "Hat", cookie: "x" } };
  for (const bad of [{ ...spend, kind: "payout" }, { ...spend, uid: "10" }, { ...spend, target: "" }, { ...spend, quote: -1 }, { ...spend, ids: [] }, { ...spend, since: undefined }]) await W.send("rx-pay-reserve", { spend: bad, id: U(5) });
  await W.send("rx-pay-reserve", { spend, id: "short" }); await W.send("rx-pay-reserve", { spend, id: U(5) }, { id: "roxtra-test", frameId: 0, url: "https://evil.example/", tab: { id: 1 } });
  assert.equal((await jobs()).length, 0);
  await W.send("rx-pay-reserve", { spend, id: U(5) });
  const [j] = await jobs(); assert.deepEqual([j.id, j.ids], [U(5), { name: "Hat", target: "Asset:1", sent: j.ids.sent, bare: j.ids.sent }]); assert.equal(typeof j.ids.sent, "number");
  await W.send("rx-pay-settle", { uid: 11, id: U(5), end: "done" }); assert.equal((await jobs())[0].state, "sending", "another account can't close it");
  await later();
});

test("onPurchase: another tab hears of a purchase once, not of a refused one, and not after it ended", async () => {
  const P = await load("features/catalog-buying/public.ts"), heard = [], undo = [];
  P.onPurchase({ undo: (f) => undo.push(f) }, (uid) => heard.push(uid));
  const { gate } = await tab(), c = await gate.check(HAT);
  assert.equal((await gate.pay(c.order)).kind, "bought"); await later(20);
  assert.deepEqual(heard, [10]);
  const other = async () => { const o = (await gate.check(HAT)); if (!o.ok) { const all = await jobs(); for (const j of all) if (j.ids.ended) j.ids.ended -= 11 * 60_000; await chrome.storage.local.set({ "mcp.jobs": Object.fromEntries(all.map((j) => [j.id, j])) }); } return gate.check(HAT); }; // later: a purchase of a moment ago stops the next one
  R.buy = () => ({ json: { purchased: false, reason: "InsufficientFunds" } });
  assert.equal((await gate.pay((await other()).order)).kind, "refused"); await later(20);
  assert.deepEqual(heard, [10], "a refusal is no purchase, and the first one is not told twice");
  undo.forEach((f) => f()); R.buy = () => ({ json: { purchased: true, pending: false } });
  await gate.pay((await other()).order); await later(20);
  assert.deepEqual(heard, [10]);
});
test("bought in one tab: a new tab hears it from the worker while Roblox still says not owned", async () => { // breaks if the page can't ask the worker
  const a = await tab(); await a.gate.pay((await a.gate.check(HAT)).order); await later(5);
  const c = await (await tab()).gate.check(HAT); assert.deepEqual([c.ok, c.reason, buys().length], [false, "owned", 1]);
});

// ── the signal is given to the gate only: the page itself stays open, so nothing else can stop the request ──
const line = { key: "Asset:1", kind: "Asset", id: 1, name: "Hat 1", expected: 55, resale: false };
/** Buys once. `at`: the signal ends with that request or message, counted from the first one of `run` or `pay`. */
async function stopAt(how, at) {
  await world();
  const { gate } = await tab(), stop = new AbortController(), steps = [], post = chrome.runtime.sendMessage;
  const c = how === "pay" ? await gate.check(HAT) : null;
  step = (what) => { if (steps.push(what) - 1 === at) stop.abort(); };
  chrome.runtime.sendMessage = (m) => { step(m.type); return post(m); };
  const end = c ? await gate.pay(c.order, { signal: stop.signal }) : await gate.run([line], { viewer: 10, signal: stop.signal, progress() {} });
  step = () => {};
  return { end, steps, aborted: stop.signal.aborted };
}
for (const how of ["run", "pay"]) test(`gate.${how}: stopped at any step before the request leaves, nothing is sent and nothing stays open`, async () => { // breaks if the signal does not reach the request itself, or a check after it is missing
  const { steps } = await stopAt(how, -1), leaves = steps.findIndex((u) => /purchase/.test(u));
  assert.ok(steps.slice(0, leaves).includes("rx-pay-reserve") && /authenticated/.test(steps[leaves - 1]), steps.join()); // the core's own look at the account is the last step
  for (let k = 0; k < leaves; k++) {
    const { end, aborted } = await stopAt(how, k), where = `step ${k}, ${steps[k]}`;
    assert.ok(aborted, where); assert.equal(buys().length, 0, where);
    if (how === "run") assert.deepEqual([end.bought, end.failed, end.unknown, end.notSent, end.stoppedByUser, end.reason], [[], null, null, ["Asset:1"], true, "Stopped."], where);
    else assert.deepEqual([end.kind, end.code], ["refused", "Stopped"], where);
    assert.ok((await jobs()).every((j) => j.state === "failed"), where);
  }
});
test("stopped after the request left: it keeps its real end, or stays unknown", async () => { // breaks if a stop is reported as "not sent" without looking
  const { steps } = await stopAt("run", -1), left = steps.findIndex((u) => /purchase/.test(u));
  let r = await stopAt("run", left); assert.ok(r.aborted); assert.deepEqual([r.end.bought, r.end.notSent, buys().length, (await jobs())[0].state], [["Asset:1"], [], 1, "done"]);
  buyAnswer = () => "lost";
  try { r = await stopAt("run", left); } finally { buyAnswer = null; }
  assert.ok(r.aborted); assert.deepEqual([r.end.unknown, r.end.notSent, buys().length, (await jobs())[0].state], ["Asset:1", [], 1, "unknown"]);
});
