// The only code that declines, cancels or blocks. Each check names what would break: a wrong trade, a wrong account, a double, a missing record.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
import { v2 } from "./v2.mjs";

const { declineAll, blockTrader, sameTrade, roblox } = await load("features/trades-money/trades/act.ts");
const { backoffMs, DECLINE_MAX_RETRIES: RETRIES, DECLINE_PACE_MS } = await load("features/trades-money/trades/rules.ts");
const ME = 10;
const trade = (id, o = {}) => ({ id, status: o.status ?? "Open", offers: [{ user: { id: ME, name: "me" }, bundles: [], robux: 0, userAssets: [{ id: `${900 + id}`, assetId: 1, name: "A" }] }, { user: { id: 20 + id, name: `p${id}` }, bundles: [], robux: o.robux ?? 0, userAssets: [{ id: `${800 + id}`, assetId: 2, name: "B" }] }] });
const decision = (id) => ({ tradeId: id, userId: 20 + id, userName: `p${id}`, decline: true, reasons: ["Loss"], notes: [], direction: "inbound", giveValue: 1, receiveValue: 1, delta: 0, percent: 0 });
const agreed = (...ids) => ids.map((id) => ({ decision: decision(id), seen: trade(id) }));
function world(o = {}) {
  const w = { sent: [], blocked: [], log: [], waits: [], order: [], steps: [] };
  w.io = {
    viewer: async () => o.viewer?.(w) ?? ME, trade: async (id) => { w.order.push(`read ${id}`); return o.trade?.(id, w) ?? trade(id); },
    decline: async (id, as) => { w.order.push(`decline ${id}`); w.sent.push([id, as]); return o.decline?.(id, w) ?? { kind: "done" }; },
    block: async (id, as) => { w.blocked.push([id, as]); return o.block?.(w) ?? { kind: "done" }; },
    log: async (e) => { await null; if (o.log) o.log(w); w.order.push(`log ${e.tradeId}`); w.log.push(e); }, sleep: async (ms) => { w.waits.push(ms); }, stopped: () => o.stopped?.(w) ?? false,
  };
  w.go = (...ids) => declineAll(agreed(...ids), o.direction ?? "inbound", ME, w.io, (s) => w.steps.push(s));
  return w;
}

test("each trade is read again, declined once and logged before the next one", async () => {
  const w = world(), r = await w.go(1, 2);
  assert.deepEqual(w.order, ["read 1", "decline 1", "log 1", "read 2", "decline 2", "log 2"]);
  assert.deepEqual(w.sent, [[1, ME], [2, ME]]);
  assert.deepEqual(r, { done: 2, skipped: 0, unread: 0, failed: 0, left: 0, why: "" });
  assert.deepEqual(w.waits, [DECLINE_PACE_MS]); assert.ok(w.log.every((e) => e.outcome === "declined" && e.mode === "live"));
});
test("an outgoing trade is logged as cancelled", async () => { const w = world({ direction: "outbound" }); await w.go(1); assert.equal(w.log[0].outcome, "cancelled"); });
test("closed, changed or unread since the question: left alone, each under its own name", async () => {
  const w = world({ trade: (id) => id === 1 ? trade(1, { status: "Declined" }) : id === 2 ? trade(2, { robux: 500 }) : id === 3 ? null : undefined });
  const io = w.io.trade; w.io.trade = async (id) => { const t = await io(id); if (id === 3) throw new Error("offline"); return t; };
  const r = await w.go(1, 2, 3, 4);
  assert.deepEqual(w.sent, [[4, ME]]); assert.deepEqual(w.steps.map((s) => s.what), ["closed", "changed", "unread", "done"]); assert.deepEqual([r.done, r.skipped, r.unread], [1, 2, 1]);
  assert.match(w.log[1].error, /not the trade you looked at/);
});
test("another account signed in: nothing more is sent", async () => {
  const w = world({ viewer: (x) => (x.sent.length ? 11 : ME) }), r = await w.go(1, 2, 3);
  assert.equal(w.sent.length, 1); assert.deepEqual([r.why, r.left], ["account", 2]);
  const out = world({ viewer: () => { throw new Error("offline"); } }); assert.equal((await out.go(1)).why, "account"); assert.equal(out.sent.length, 0, "not known who it is: nothing");
});
test("the last check of the write itself: another account, or the view closed. Nothing was sent, the rest stays", async () => {
  for (const kind of ["account", "stopped"]) { const w = world({ decline: () => ({ kind }) }), r = await w.go(1, 2); assert.deepEqual([r.why, r.left, r.failed, w.log.length, w.sent.length], [kind, 2, 0, 0, 1]); }
});
test("Stop is asked right before every request that changes something", async () => {
  const w = world({ stopped: (x) => x.order.includes("read 2") }), r = await w.go(1, 2, 3);
  assert.deepEqual(w.sent, [[1, ME]]); assert.deepEqual([r.why, r.left], ["stopped", 2]);
  const during = world({ decline: () => ({ kind: "limited" }), stopped: (x) => x.waits.length > 0 }); await during.go(1); assert.equal(during.sent.length, 1, "Stop during a wait ends it");
});
test("a rate limit is waited out a few times, then the rest stays", async () => {
  const w = world({ decline: () => ({ kind: "limited" }) }), r = await w.go(1, 2);
  assert.deepEqual(w.waits, Array.from({ length: RETRIES }, (_, i) => backoffMs(i + 1))); assert.equal(w.sent.length, RETRIES + 1); assert.deepEqual([r.why, r.failed, r.left], ["limited", 1, 1]);
  const asked = world({ decline: (_, x) => (x.sent.length < 2 ? { kind: "limited", waitMs: 5000 } : { kind: "done" }) }); await asked.go(1); assert.deepEqual(asked.waits, [backoffMs(1, 5)], "Roblox's own wait wins");
});
test("no answer: never sent again, the run ends and says it may have worked", async () => {
  for (const decline of [() => ({ kind: "unknown" }), () => { throw new Error("timeout"); }]) {
    const w = world({ decline }), r = await w.go(1, 2);
    assert.equal(w.sent.length, 1); assert.deepEqual([r.why, r.left], ["unknown", 1]); assert.match(w.log[0].error, /may have worked/); assert.equal(w.log[0].outcome, "unknown", "not \"failed\": nobody knows");
    const bare = world({ decline, log: () => { throw new Error("disk full"); } }), end = await bare.go(1, 2); assert.deepEqual([bare.sent.length, end.why], [1, "unknown, log"], "said also when the log can't be saved");
  }
});
test("no record, no next decline", async () => { const w = world({ log: () => { throw new Error("disk full"); } }), r = await w.go(1, 2); assert.equal(w.sent.length, 1); assert.equal(r.why, "log"); });
test("block: the person comes from the trade; the decline only after a block that worked", async () => {
  const o = (alsoDecline) => ({ seen: trade(1), decision: decision(1), alsoDecline });
  const w = world(); assert.deepEqual(await blockTrader(o(true), ME, w.io), { blocked: "done", declined: "done" }); assert.deepEqual(w.blocked, [[21, ME]]); assert.deepEqual(w.log.map((e) => e.outcome), ["blocked", "declined"]);
  const no = world(); await blockTrader(o(false), ME, no.io); assert.equal(no.sent.length, 0, "box not ticked");
  const bad = world({ block: () => ({ kind: "unknown" }) }); assert.deepEqual(await blockTrader(o(true), ME, bad.io), { blocked: "unknown", declined: "" }); assert.equal(bad.sent.length, 0); assert.deepEqual(bad.log.map((e) => [e.outcome, /may have worked/.test(e.error)]), [["unknown", true]], "a block that may have worked leaves a trace, and not as a failure");
  const other = world({ viewer: () => 99 }); assert.equal((await blockTrader(o(true), ME, other.io)).blocked, "account"); assert.equal(other.blocked.length, 0);
  let n = 0; const left = world({ viewer: () => (n++ ? 99 : ME) }); assert.deepEqual(await blockTrader(o(true), ME, left.io), { blocked: "done", declined: "account" }, "it says why the decline stopped"); assert.equal(left.sent.length, 0);
});
test("sameTrade: a copy, another item or not my trade", () => { assert.ok(sameTrade(trade(1), trade(1), ME)); assert.ok(!sameTrade(trade(1), trade(2), ME)); assert.ok(!sameTrade(trade(1), trade(1), 999)); });
test("the real requests: one POST per decline to that trade's own address, never a second one when the answer got lost", async () => {
  fakeChrome(); fakePage();
  const meta = document.createElement("meta"); meta.setAttribute("name", "user-data"); meta.dataset = { userid: String(ME) }; document.head.append(meta);
  const run = async (decline, who = ME) => {
    const asked = fakeRoblox((q) => q.url.endsWith("/authenticated") ? { json: { id: who } } : q.method === "GET" ? { json: v2(trade(Number(/v2\/trades\/(\d+)$/.exec(q.url)[1]))) } : decline(q)), log = [];
    const r = await declineAll(agreed(1), "inbound", ME, roblox({ signal: new AbortController().signal }, async (l) => { log.push(...l); }), () => {});
    return { r, log, posts: asked.filter((q) => q.method === "POST").map((q) => q.url) };
  };
  const URL1 = "https://trades.roblox.com/v1/trades/1/decline";
  const ok = await run(() => ({ json: {} })); assert.deepEqual([ok.posts, ok.r.done], [[URL1], 1]);
  for (const lost of ["lost", { status: 500 }]) { const x = await run(() => lost); assert.deepEqual([x.posts, x.r.why], [[URL1], "unknown"]); assert.match(x.log[0].error, /may have worked/); }
  const no = await run(() => ({ status: 400 })); assert.deepEqual([no.posts.length, no.r.failed, no.log[0].outcome], [1, 1, "failed"]);
  const other = await run(() => ({ json: {} }), 11); assert.deepEqual([other.posts, other.r.why, other.r.left], [[], "account", 1], "Roblox says somebody else is signed in");
  delete globalThis.document;
});
test("no code of this area can accept, send or counter a trade", () => {
  const dir = path.resolve("src/features/trades-money"), files = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".ts"));
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), "utf8"), /\/accept\b|trades\/send|\/counter\b/, f);
});

test("rules: two tabs keep each other's work, an unreadable copy is never replaced", async () => {
  let line = Promise.resolve(); // one lock over all "tabs", like the browser's
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request(_key, run) { const p = line.then(run); line = p.catch(() => {}); return p; } } } });
  const old = { rules: { maxLossPct: 3 }, evaluated: [1], audit: [] }, c = fakeChrome({ local: { "roxtra.tradeRules": old } }), key = "roxtra.tradeRules@10", data = c.storage.local.data;
  const tab = async (me = ME) => { const m = await load("features/trades-money/trades/automation.shared.ts"); await m.loadAutomation({ signal: new AbortController().signal }, me, () => {}); return m; };
  const a = await tab(), b = await tab();
  assert.equal(a.automation.now.rules.maxLossPct, 3, "rules from before accounts existed came along"); assert.equal(data["roxtra.tradeRules"], undefined);
  await a.saveRules({ maxLossPct: "7" });
  await b.addLog([{ at: "x", tradeId: 5, userId: 1, userName: "p", mode: "live", outcome: "declined", reasons: [] }]);
  assert.equal(data[key].rules.maxLossPct, 7, "the other tab's rules are still there"); assert.equal(data[key].audit.length, 1);
  assert.equal(a.automation.now.audit.length, 1, "and the first tab hears of the log");
  const rules = a.automation.now.rules, d = { ...decision(3), waiting: false };
  await Promise.all([a.logJudged([d], rules), b.logJudged([d], rules)]); assert.equal(data[key].audit.length, 2, "judged once, not once per tab");
  await a.logJudged([decision(4)], { ...rules, maxLossPct: 1 }); assert.ok(!data[key].evaluated.includes(4), "judged by rules that are no longer the saved ones");
  await a.logJudged([{ ...decision(6), waiting: true }], rules); assert.ok(!data[key].evaluated.includes(6), "values were missing: judged again later");
  const nobody = await tab(null); await assert.rejects(nobody.saveRules({}), /logged in/);
  const get = c.storage.local.get, set = []; c.storage.local.set = async (o) => { set.push(o); };
  data[key] = ["broken"]; await assert.rejects(a.saveRules({})); assert.equal((await tab()).automation.now, null, "shown as unreadable, not as empty");
  c.storage.local.get = async () => { throw new Error("read failed"); };
  await assert.rejects(a.saveRules({})); await assert.rejects(a.clearLog()); assert.equal(set.length, 0, "a failed read never leads to a write");
  c.storage.local.get = get;
});
