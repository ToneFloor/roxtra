// Sending Robux with the real payment gate and its real record, on one fake storage that all tabs share. Each case names the break it catches.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, load } from "../kit.mjs";

const M = await load("", { code: `export * from "./features/trades-money/transfer/flow"; export * from "./features/trades-money/transfer/limits"; export * from "./features/catalog-buying/buy/record"; export { createGate } from "./features/catalog-buying/buy/gate";` });
const BOB = { id: 42, name: "bob", displayName: "Bob" }, OK = { status: 200, body: {} }, LOST = { status: 0, body: null };
let R;
/** One tab. A new one is also what a reload gives: nothing but the storage survives. */
function tab(over = {}) {
  const gate = M.createGate({ read: async () => { throw new Error("no read"); }, async send(r, as) { R.sent.push({ url: r.url, body: r.body, as }); return R.answer(); }, viewer: async () => R.viewer, ledger: M.ledger, payment: M.paymentOf });
  return { viewer: async () => R.viewer, balance: async () => { if (R.cash === null) throw new Error("500"); return R.cash; }, limits: async () => ({ daily: 500, monthly: 2000, once: 300 }),
    sent: async (_, since) => { if (!R.history) throw new Error("500"); return R.history.filter((s) => s.at >= since); }, confirm: async (n, to) => { R.asked.push([n, to.id]); return R.confirm(); }, confirmLost: async () => true,
    begin: async (to, as) => { R.begun.push([to, as]); return R.begin(); }, gate: async () => gate, url: (id) => `https://x/${id}`, ...over };
}
const send = (io, typed = () => "25") => M.transfer(io, 10, BOB, typed);
const jobs = async () => Object.values((await chrome.storage.local.get("mcp.jobs"))["mcp.jobs"] ?? {});
/** Time passes: also for the record of what is on its way. */
const later = async (ms) => { const real = Date.now; const at = real() + ms; Date.now = () => at; return () => { Date.now = real; }; };
beforeEach(() => { fakeChrome(); R = { viewer: 10, cash: 1000, history: [], sent: [], asked: [], begun: [], confirm: () => true, answer: () => OK, begin: () => ({ state: "done", value: "req-1" }) }; });

test("sent: one request, with the confirmed amount, as the account that confirmed", async () => {
  assert.deepEqual(await send(tab()), { state: "done", text: "Sent R$ 25 to @bob.", about: "R$ 25 to @bob" });
  assert.deepEqual(R.sent, [{ url: "https://x/req-1", body: { robuxAmount: 25 }, as: 10 }]);
  assert.deepEqual([R.asked, R.begun], [[[25, 42]], [[42, 10]]]);
  assert.deepEqual((await jobs()).map((j) => [j.kind, j.state, j.quote]), [["transfer", "done", 25]]);
});
test("Cancel sends nothing, and starts nothing", async () => { R.confirm = () => false; assert.equal((await send(tab())).state, "cancelled"); assert.deepEqual([R.begun, R.sent], [[], []]); });

test("only whole typed amounts", async () => { // breaks if "1.5", "1e3" or "25 000" becomes a number
  for (const t of ["", "0", "-5", "1.5", "1,000", "1e3", "25 000", "0x10", "abc", "9999999999"]) assert.equal((await send(tab(), () => t)).state, "refused", t);
  assert.deepEqual([R.asked, R.sent], [[], []]);
  for (const t of ["１２", "1٢", "2\u200b5", "2\u00a05", "+25"]) assert.equal(M.amountOf(t), null, t);
  assert.equal(M.amountOf(" 25 "), 25);
});
test("too little Robux, over Roblox's limit, or a balance that can't be read: no question", async () => {
  R.cash = 24; assert.match((await send(tab())).text, /don't have R\$ 25/);
  R.cash = 1000; assert.match((await send(tab(), () => "301")).text, /R\$ 300 at a time/);
  R.cash = null; assert.match((await send(tab())).text, /Couldn't read your Robux/);
  assert.deepEqual([R.asked, R.sent], [[], []]);
});
test("spent while the question was open: looked at again, nothing sent", async () => { R.confirm = () => { R.cash = 5; return true; }; assert.equal((await send(tab())).state, "refused"); assert.deepEqual(R.sent, []); });

test("double click: two runs at once send once", async () => {
  const io = tab(), all = await Promise.all([send(io), send(io)]);
  assert.equal(R.sent.length, 1);
  assert.deepEqual(all.map((r) => r.state).sort().filter((s) => s === "done").length, 1);
});
test("two tabs with the question open: only the first press sends", async () => {
  let go; const wait = new Promise((r) => { go = r; }), b = send(tab({ confirm: () => wait }));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await send(tab())).state, "done");
  await new Promise((r) => setTimeout(r, 30)); // as with a person: the other tab was done before this press
  go(true);
  const second = await b;
  assert.equal(second.state, "refused"); assert.match(second.text, /Another tab/); assert.equal(R.sent.length, 1);
});
test("account switched while the question was open: nothing is sent", async () => {
  R.confirm = () => { R.viewer = 11; return true; };
  assert.match((await send(tab())).text, /same Roblox account/); assert.deepEqual([R.begun, R.sent], [[], []]);
});
test("account switched at the last moment: the gate stops it", async () => {
  R.begin = () => { R.viewer = 11; return { state: "done", value: "req-1" }; };
  assert.match((await send(tab())).text, /same Roblox account/); assert.deepEqual(R.sent, []);
});
test("a lost answer is not another account: it says that Roblox couldn't say, and sends nothing", async () => { // breaks if it counts as a switch, or if the gate's "Nothing was bought" gets through
  const unsaid = "Couldn't check who is logged in. Nothing was sent.";
  for (const viewer of [async () => undefined, async () => { throw new Error("500"); }]) assert.equal((await send(tab({ viewer }))).text, unsaid);
  R.viewer = null; assert.match((await send(tab())).text, /same Roblox account/, "nobody is logged in any more");
  assert.deepEqual(R.asked, []);
  R.viewer = 10; R.begin = () => { R.viewer = undefined; return { state: "done", value: "req-1" }; };
  assert.equal((await send(tab())).text, unsaid); assert.deepEqual(R.sent, []);
});
test("amount edited after the question opened: nothing is sent", async () => {
  let t = "25"; R.confirm = () => { t = "250"; return true; };
  assert.match((await send(tab(), () => t)).text, /amount changed/); assert.deepEqual([R.begun, R.sent], [[], []]);
});

test("lost connection: unknown, and nothing more can be sent, to anybody, also after a reload", async () => {
  R.answer = () => LOST;
  const io = tab(); assert.equal((await send(io)).state, "unknown");
  R.answer = () => OK;
  for (const t of [io, tab()]) { const r = await M.transfer(t, 10, { id: 43, name: "amy", displayName: "Amy" }, () => "10"); assert.equal(r.state, "blocked"); assert.match(r.text, /R\$ 25 to @bob/); }
  assert.equal(R.sent.length, 1);
  R.history = null; assert.match((await send(tab())).text, /couldn't be read/); // breaks if a failed read counts as "not there"
  assert.equal(R.sent.length, 1);
});
test("lost connection, and Roblox's history shows it: done, not sent again", async () => {
  R.answer = () => { R.history = [{ at: Date.now(), amount: 25, id: "req-1" }]; return LOST; };
  assert.equal((await send(tab())).state, "done"); assert.equal(R.sent.length, 1);
  assert.equal((await jobs())[0].state, "done");
});
test("a second lost one waits its own time", async () => { // breaks if the new try keeps the time of the old one, or time alone frees it
  R.answer = () => LOST; await send(tab());
  const back = await later(M.LAG + 60_000);
  try { assert.equal((await send(tab())).state, "blocked"); assert.equal(R.sent.length, 1); assert.equal(await M.unsent(tab(), 10), null); assert.equal((await send(tab())).state, "unknown"); assert.equal((await M.unsent(tab(), 10)).lost, undefined); assert.equal(R.sent.length, 2); } finally { back(); }
});

test("Roblox's first step fails: nothing was sent and nothing is blocked", async () => {
  R.begin = () => ({ state: "refused", why: "challenge", status: 403, retryAfter: null }); assert.match((await send(tab())).text, /security check.*Nothing was sent/);
  R.begin = () => ({ state: "unknown", status: 0 }); assert.equal((await send(tab())).state, "refused");
  assert.deepEqual([R.sent, await jobs()], [[], []]);
});
test("Roblox's answers", () => {
  const kind = (s, b) => M.readAnswer(s, b).kind;
  assert.equal(kind(200, {}), "bought");
  for (const [s, b] of [[0, null], [408, null], [409, {}], [500, {}], [302, null], [200, null], [200, "<html>"], [200, { pending: true }], [200, { failureReason: "InternalError" }]]) assert.equal(kind(s, b), "unknown", `${s} ${JSON.stringify(b)}`);
  assert.equal(kind(200, { failureReason: "InsufficientFunds" }), "refused");
  assert.match(M.readAnswer(200, { ampRecourseActions: ["ParentConsentRecourse"] }).message, /parent/);
  assert.equal(M.readAnswer(403, { errors: [{ message: "Challenge is required to authorize the request" }] }).code, "Challenge");
  assert.equal(M.readAnswer(403, null).code, "Challenge");
});

const row = (hours, amount, role, id) => ({ created: new Date(Date.UTC(2026, 11, 21) - hours * 3_600_000).toISOString(), currency: { amount }, details: { transferRole: role, transferRequestId: id } }), NOW = Date.UTC(2026, 11, 21);
test("what is left: refunds count back, received Robux don't count, old ones leave the window", () => {
  const sent = M.parseSent([row(1, -100, "Sender", "a"), row(2, 500, "Receiver", "x"), row(30, -200, "Sender", "b"), row(29, 200, "SenderRefund", "b"), row(48, -50, "Sender", "c"), row(24 * 31, -900, "Sender", "d")]);
  assert.deepEqual(M.room(sent, 500, M.DAY, NOW), { limit: 500, used: 100, left: 400, next: { at: NOW + 23 * 3_600_000, amount: 100 } });
  assert.deepEqual([M.room(sent, 2000, M.MONTH, NOW).left, M.room(sent, 120, M.MONTH, NOW).left], [1850, 0]);
});
test("Robux that left in a way we can't read are an error, never 0", () => {
  assert.throws(() => M.parseSent([row(1, -100, "Gift", "a")])); assert.throws(() => M.parseSent([{ currency: { amount: -5 } }]));
  assert.throws(() => M.parseLimits({})); assert.throws(() => M.parseLimits({ dailyLimit: "500", monthlyLimit: 1 }));
});
test("rows of one transfer: part came back, a refund alone, a number as its id (breaks if more seems to be left than Roblox allows, or a wrong id proves a transfer)", () => {
  const part = M.parseSent([row(1, 40, "SenderRefund", "a"), row(2, -100, "Sender", "a")]); assert.deepEqual(part.map((s) => [s.amount, s.id, s.at]), [[60, "a", NOW - 2 * 3_600_000]]);
  assert.deepEqual(M.parseSent([row(1, 100, "SenderRefund", "old")]).map((s) => s.amount), [0], "never less than nothing");
  assert.deepEqual(M.parseSent([row(1, -5, "Sender", 77), row(2, -5, "Sender", 2 ** 60), row(3, -5, "Sender"), row(4, -5, "Sender")]).map((s) => s.id), ["77", null, null, null], "without an id nothing is added up");
});
test("one bad row spoils the whole list (breaks if it is skipped: then too much seems to be left)", () => {
  for (const bad of [null, {}, row(1, 100, "Sender", "a"), row(1, 1.5, "Sender", "a"), row(1, "-5", "Sender", "a"), { ...row(1, -5, "Sender", "a"), created: "x" }, { ...row(1, -5, "Sender", "a"), created: 5 }]) assert.throws(() => M.parseSent([row(2, -5, "Sender", "b"), bad]), undefined, JSON.stringify(bad));
});
test("limits: 0 is a limit, no limit per transfer is null, anything else an error (breaks if an unread limit means none)", () => {
  assert.deepEqual(M.parseLimits({ dailyLimit: 0, monthlyLimit: 5, perTransferLimit: 0 }), { daily: 0, monthly: 5, once: null }); assert.equal(M.parseLimits({ dailyLimit: 1, monthlyLimit: 5, perTransferLimit: 3 }).once, 3);
  for (const none of [{}, { perTransferLimit: null }]) assert.equal(M.parseLimits({ dailyLimit: 1, monthlyLimit: 5, ...none }).once, null);
  for (const bad of [null, { dailyLimit: -1, monthlyLimit: 5 }, { dailyLimit: 1.5, monthlyLimit: 5 }, { dailyLimit: 1 }, ...["300", "", 1.5, -1, true, {}].map((perTransferLimit) => ({ dailyLimit: 1, monthlyLimit: 5, perTransferLimit }))]) assert.throws(() => M.parseLimits(bad), undefined, JSON.stringify(bad));
});
test("the very edge of 24 hours (breaks if a transfer counts a day and a moment, or leaves early)", () => {
  const at = (ms) => M.room([{ at: NOW - ms, amount: 10, id: null }], 50, M.DAY, NOW); assert.equal(at(M.DAY).used, 0); assert.equal(at(M.DAY - 1).used, 10); assert.equal(M.room([{ at: NOW, amount: 0, id: null }], 50, M.DAY, NOW).next, null);
});
