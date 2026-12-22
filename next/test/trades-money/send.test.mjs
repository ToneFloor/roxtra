// Sending Robux the whole way: our requests, the worker's messages and the saved record, on one fake Roblox. transfer.test.mjs has the flow's smaller rules.
// Each case was a way to pay twice, or to hear "nothing was sent" about a payment that went out (outside review, 2026-12-21).
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load, startWorker } from "../kit.mjs";

fakePage("https://www.roblox.com/users/42/profile"); fakeChrome();
const M = await load("", { code: `export * from "./features/trades-money/transfer/flow"; export * from "./features/trades-money/transfer/api"; export { gateFor } from "./features/catalog-buying/buy/pay";
  export { freshViewer } from "./core/net"; export { balance } from "./features/trades-money/transactions/api";` });
const worker = () => startWorker('export { worker } from "./features/catalog-buying/worker";'), life = { signal: new AbortController().signal }, bob = { id: 42, name: "bob", displayName: "Bob" }, clock = Date.now, OK = () => ({ json: {} });
let now, history, limit, result, requests, me, seq, io;
const row = (id, ago = 0, n = 25) => ({ created: new Date(now - ago).toISOString(), isPending: false, currency: { amount: -n }, details: { transferRequestId: id, transferRole: "Sender" } });
const tab = (over = {}) => ({ viewer: () => M.freshViewer(life), balance: (u) => M.balance(life, u, 0), limits: () => M.limits(life, true), sent: (u, s) => M.sentSince(life, u, s, true), begin: (to, as) => M.begin(life, to, as),
  gate: async () => M.gateFor(life), url: (id) => `${M.TRANSFER}/process-transfer/${id}`, confirm: async () => true, confirmLost: async () => { throw new Error("nobody pressed it"); }, ...over });
const send = (n = "25") => M.transfer(io, me, bob, () => n), jobs = () => Object.values(chrome.storage.local.data["mcp.jobs"] ?? {}), states = () => jobs().map((j) => j.state);
const paid = () => requests.filter((r) => r.url.includes("process-transfer")).length;
await worker();
beforeEach(async () => {
  now = clock(); Date.now = () => now; me = 10; seq = 0; history = []; limit = { dailyLimit: 500, monthlyLimit: 2000, perTransferLimit: 300 }; result = () => "lost"; io = tab();
  for (const area of [chrome.storage.local, chrome.storage.session]) await area.remove(await area.getKeys());
  requests = fakeRoblox((q) => {
    if (q.url.endsWith("/authenticated")) return { json: { id: me } };
    if (q.url.endsWith("/currency")) return { json: { robux: 1000 } };
    if (q.url.endsWith("/user-transfer-limit")) return { json: limit };
    if (q.url.endsWith("/initiate-transfer")) return { json: { transferRequestId: `req-${++seq}` } };
    if (q.url.includes("/process-transfer/")) return result(q);
    if (q.url.includes("/transactions?")) return { json: { data: history, nextPageCursor: null } };
    throw new Error(q.url);
  });
});

test("a clear yes: sent once, and the record keeps Roblox's id", async () => {
  result = OK; assert.equal((await send()).state, "done");
  assert.deepEqual([paid(), states(), jobs()[0].ids.transfer], [1, ["done"], "req-1"]);
});
test("another transfer of the same amount settles nothing", async () => {
  history = [row("other", 60_000)]; const r = await send();
  assert.deepEqual([r.state, paid(), states()], ["unknown", 1, ["unknown"]]);
});
test("its own id in the history settles it, also when all of it came back", async () => {
  await send(); history = [row("req-1")]; assert.equal((await M.settle(io, me)).state, "done"); assert.deepEqual(states(), ["done"]);
  now += 1000; await send(); history = [{ ...row("req-2"), currency: { amount: 25 }, details: { transferRequestId: "req-2", transferRole: "SenderRefund" } }, row("req-2")]; assert.equal((await M.settle(io, me)).state, "done");
});
test("however old: a transfer the history doesn't show stays in the way", async () => {
  const t = now; await send(); assert.equal((await M.settle(io, me)).lost, undefined, "too early to say that it never went");
  for (const wait of [M.LAG + 1000, 30 * 86_400_000]) { now = t + wait; const r = await send(); assert.equal(r.state, "blocked"); assert.equal(r.lost.transfer, "req-1"); }
  assert.deepEqual([paid(), states()], [1, ["unknown"]]);
  history = [row("req-1", now - t)]; assert.equal((await send()).state, "done", "a very late row still settles it"); assert.equal(paid(), 1);
});
test("a clock hours ahead: the row is still found", async () => { await send(); history = [row("req-1", 5 * 3_600_000)]; assert.equal((await M.settle(io, me)).state, "done"); });
test("a read from before the 15 minutes were over doesn't count as one from after", async () => {
  await send(); const t = now, read = io.sent; now = t + M.LAG - 1000;
  io.sent = async (...a) => { const l = await read(...a); now += 2000; return l; };
  const r = await M.settle(io, me); assert.deepEqual([r.state, r.lost], ["blocked", undefined]);
});

test("\"It was not sent\": only the user's yes frees it, and it sends nothing", async () => {
  await send(); now += M.LAG + 1000; const asked = [];
  assert.equal((await M.unsent(tab({ confirmLost: async (p) => { asked.push([p.name, p.price]); return false; } }), me)).state, "blocked"); assert.deepEqual(states(), ["unknown"]);
  assert.equal(await M.unsent(tab({ confirmLost: async () => true }), me), null);
  assert.deepEqual([asked, states(), paid()], [[["@bob", 25]], ["failed"], 1]);
  result = OK; assert.equal((await send()).state, "done"); assert.equal(paid(), 2);
});
test("\"It was not sent\" is not offered too early or on a history that can't be read", async () => {
  await send(); const yes = { confirmLost: async () => true };
  assert.equal((await M.unsent(tab(yes), me)).state, "blocked"); now += M.LAG + 1000;
  const r = await M.unsent(tab({ ...yes, sent: async () => { throw new Error("500"); } }), me); assert.match(r.text, /could not be read/); assert.deepEqual(states(), ["unknown"]);
});
test("it shows up while the question is open: sent, whatever the user says", async () => {
  await send(); const t = now; now += M.LAG + 1000;
  const r = await M.unsent(tab({ confirmLost: async () => { history = [row("req-1", now - t)]; return true; } }), me);
  assert.deepEqual([r.state, states()], ["done", ["done"]]);
});
test("an older record without an id: never settled by itself, only by the user", async () => {
  await send(); const all = chrome.storage.local.data["mcp.jobs"]; for (const j of Object.values(all)) delete j.ids.transfer; await chrome.storage.local.set({ "mcp.jobs": all });
  now += M.LAG + 1000; history = [row(undefined, M.LAG)]; const r = await M.settle(io, me); assert.equal(r.state, "blocked"); assert.ok(r.lost);
  assert.equal(await M.unsent(tab({ confirmLost: async () => true }), me), null);
});

test("another tab settles it as paid before the first answer is lost: done, never \"Nothing was sent\"", async () => {
  const started = Promise.withResolvers(), end = Promise.withResolvers(); result = () => { started.resolve(); return end.promise; };
  const first = send(); await started.promise; history = [row("req-1")];
  assert.equal((await M.settle(tab(), me)).state, "done"); end.resolve("lost");
  assert.deepEqual([(await first).state, paid()], ["done", 1]);
});
test("settled elsewhere and the history can't be read now: unknown, never \"Nothing was sent\"", async () => {
  const started = Promise.withResolvers(), end = Promise.withResolvers(); result = () => { started.resolve(); return end.promise; };
  const first = send(); await started.promise; history = [row("req-1")]; await M.settle(tab(), me);
  io.sent = async () => { throw new Error("500"); }; end.resolve("lost");
  const r = await first; assert.equal(r.state, "unknown"); assert.doesNotMatch(r.text, /Nothing was sent/);
});

for (const [key, words] of [["dailyLimit", /R\$ 20 in 24 hours/], ["monthlyLimit", /R\$ 20 in 30 days/], ["perTransferLimit", /R\$ 20 at a time/]]) test(`over ${key}: refused before the question`, async () => {
  limit[key] = 20; let asked = 0; io.confirm = async () => { asked++; return true; };
  const r = await send(); assert.equal(r.state, "refused"); assert.match(r.text, words); assert.deepEqual([asked, seq, paid()], [0, 0, 0]);
});
for (const [what, json] of [["success: false", { success: false }], ["a list of errors", { errors: [{ message: "Cannot process" }] }]]) test(`a 200 with ${what} is unclear, not sent`, async () => {
  result = () => ({ json }); assert.equal((await send()).state, "unknown"); assert.deepEqual(states(), ["unknown"]);
});
for (const json of [{ success: false, failureReason: "InsufficientFunds" }, { errors: [{ message: "x" }], failureReason: "InsufficientFunds" }]) test(`a 200 with ${Object.keys(json)[0]} and a named reason is a clear no: nothing stays in the way`, async () => {
  result = () => ({ json }); const r = await send(); assert.equal(r.state, "refused"); assert.match(r.text, /Nothing was sent/); assert.deepEqual(states(), ["failed"]);
});
test("success: false with a reason that is itself unclear stays unclear", async () => {
  for (const failureReason of ["None", "InternalError", "Pending", "InProgress", "Unknown", "Timeout"]) assert.equal(M.readAnswer(200, { success: false, failureReason }).kind, "unknown", failureReason);
});
test("a clear no, and a security check at the last step: refused, and nothing stays in the way", async () => {
  result = () => ({ json: { failureReason: "InsufficientFunds" } }); assert.equal((await send()).state, "refused");
  result = () => ({ status: 403, headers: { "rblx-challenge-id": "x" }, json: { errors: [{ message: "Challenge is required" }] } }); assert.match((await send()).text, /security check/);
  assert.deepEqual([paid(), states()], [2, ["failed", "failed"]]);
});
test("after a browser restart it still blocks this account, and no other one", async () => {
  await send(); const { local, session } = chrome.storage; fakeChrome({ local: local.data, session: session.data }); await worker(); io = tab();
  assert.equal((await send()).state, "blocked"); me = 11; result = OK; assert.equal((await send()).state, "done"); me = 10; assert.equal((await send()).state, "blocked"); assert.equal(paid(), 2);
});
test("the page goes away right after the confirm: nothing is started", async () => {
  const gone = new AbortController(); io.confirm = async () => { gone.abort(); return true; }; io.begin = (to, as) => M.begin(gone, to, as);
  assert.equal((await send()).state, "refused"); assert.deepEqual([seq, paid()], [0, 0]);
});
