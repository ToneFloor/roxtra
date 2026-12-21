// Bulk unblock. The checks of 0.8.0's test/unit/unblock.test.mjs, then what 0.8.0 got wrong.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/profile/unblock/run.ts");

test("0.8.0's checks", async () => {
assert.equal(m.PAGE_SIZE, 50); assert.equal(m.MAX_PAGES, 200); /* was 20: people with more than 1,000 blocked never saw a result */ assert.equal(m.DELAY_MS, 400);

// ── tolerant parsing ──
assert.deepEqual(m.parseIds([1, "2", { userId: 3 }, { id: 4 }, 0, -5, "x", 1.5, null, { name: "n" }]), [1, 2, 3, 4], "only positive safe integers, from ids or objects");
assert.equal(m.parseIds("nope"), null);
assert.deepEqual(m.parseBlockedPage({ blockedUserIds: [5, 6], cursor: "c" }), { ids: [5, 6], cursor: "c" });
assert.deepEqual(m.parseBlockedPage({ blockedUsers: [{ userId: 5 }], nextPageCursor: "n" }), { ids: [5], cursor: "n" });
assert.deepEqual(m.parseBlockedPage({ data: { blockedUserIds: [7], nextCursor: "z" } }), { ids: [7], cursor: "z" }, "nested under data");
assert.deepEqual(m.parseBlockedPage({ data: [8, 9] }), { ids: [8, 9], cursor: null }, "data itself an array");
assert.deepEqual(m.parseBlockedPage({ blockedUserIds: [1], cursor: "" }), { ids: [1], cursor: null }, "empty cursor = last page");
assert.equal(m.parseBlockedPage({ foo: 1 }), null); assert.equal(m.parseBlockedPage(null), null); assert.equal(m.parseBlockedPage("x"), null);
assert.deepEqual(m.parseBlockedPage({ blockedUserIds: [] }), { ids: [], cursor: null }, "an empty list is a valid page");

// ── paging ──
{
  const calls = [];
  const pages = { "": { blockedUserIds: [1, 2], cursor: "a" }, a: { blockedUserIds: [2, 3], cursor: "b" }, b: { blockedUserIds: [4], cursor: "" } };
  const r = await m.readBlockedList(async (c) => { calls.push(c); return pages[c]; });
  assert.deepEqual(r, { ids: [1, 2, 3, 4], complete: true }); assert.deepEqual(calls, ["", "a", "b"], "follows cursors, de-duplicates ids");
  assert.equal(await m.readBlockedList(async () => ({ nope: true })), null, "unreadable first page = null, never an empty list");
  assert.equal(await m.readBlockedList(async () => { throw new Error("x"); }), null);
  const mid = await m.readBlockedList(async (c) => { if (c === "a") throw new Error("x"); return pages[c]; });
  assert.deepEqual(mid, { ids: [1, 2], complete: false }, "later failure: partial and flagged incomplete");
  const loop = await m.readBlockedList(async () => ({ blockedUserIds: [1], cursor: "same" }));
  const invalid = await m.readBlockedList(async () => ({ blockedUserIds: [true, [5], {}] }));
  const paged = await m.readBlockedList(async c => c ? { data: [2] } : { data: [1], nextPageCursor: "a" });
  assert.deepEqual([m.diffAfter([2], loop), invalid, paged?.ids], [null, null, [1, 2]], "A repeated cursor or broken list cannot verify an unblock");
  let n = 0;
  const capped = await m.readBlockedList(async () => ({ blockedUserIds: [++n], cursor: "c" + n }), 3);
  assert.deepEqual(capped, { ids: [1, 2, 3], complete: false }, "page cap: incomplete");
}

// ── the re-read decides what is really unblocked ──
assert.deepEqual(m.diffAfter([1, 2, 3], { ids: [2, 9], complete: true }), { unblocked: [1, 3], stillBlocked: [2] });
assert.equal(m.diffAfter([1], { ids: [], complete: false }), null, "incomplete re-read: nothing may be claimed (an empty incomplete list would otherwise say all unblocked)");
assert.equal(m.diffAfter([1], null), null);

// ── selection = exactly who is on the list, in list order ──
assert.deepEqual(m.resolveSelection([{ id: 3 }, { id: 1 }, { id: 2 }], [2, 3, 99]).map((p) => p.id), [3, 2], "unknown ids are dropped, order follows the list");

// ── run: one at a time, pause between, 429 backoff, abort on 401 ──
const err = (status, retryAfter) => Object.assign(new Error("e" + status), { status, retryAfter });
{
  const order = [], waits = [], st = [];
  const r = await m.runBulkUnblock([1, 2, 2, 3], async (id) => { order.push(id); if (id === 2 && order.filter((x) => x === 2).length === 1) throw err(429, 0); },
    { sleep: async (ms) => { waits.push(ms); }, onStatus: (id, s) => st.push(`${id}:${s}`) });
  assert.deepEqual(order, [1, 2, 2, 3], "duplicates removed; 2 retried once after its 429");
  assert.deepEqual(r, { done: [1, 2, 3], failed: [], skipped: [] });
  assert.deepEqual(waits, [400, 2000, 400], "400 ms between people, 2 s backoff after the 429");
  assert.deepEqual(st.slice(0, 3), ["1:waiting", "2:waiting", "3:waiting"], "everybody starts as waiting");
  assert.ok(st.indexOf("1:done") < st.indexOf("2:working"), "strictly sequential: 1 is done before 2 starts");
}
{
  const waits = [];
  await m.runBulkUnblock([1], async () => { throw err(429, 7); }, { maxRetries: 2, sleep: async (ms) => { waits.push(ms); } });
  assert.deepEqual(waits, [7000, 7000], "Retry-After wins; gives up after maxRetries");
  const r = await m.runBulkUnblock([1], async () => { throw err(429, 1); }, { maxRetries: 1, sleep: async () => {} });
  assert.deepEqual(r.failed, [{ id: 1, status: 429 }]);
}
{
  const hit = [];
  const r = await m.runBulkUnblock([1, 2, 3], async (id) => { hit.push(id); if (id === 2) throw err(401); }, { sleep: async () => {} });
  assert.deepEqual(hit, [1, 2], "401 stops the run: 3 is never attempted");
  assert.deepEqual(r, { done: [1], failed: [{ id: 2, status: 401 }], skipped: [3] });
  const r2 = await m.runBulkUnblock([1, 2], async (id) => { if (id === 1) throw err(500); }, { sleep: async () => {} });
  assert.deepEqual(r2, { done: [2], failed: [{ id: 1, status: 500 }], skipped: [] }, "a 500 fails that person only");
  const r3 = await m.runBulkUnblock([], async () => { throw new Error("never"); });
  assert.deepEqual(r3, { done: [], failed: [], skipped: [] }, "empty selection acts on nobody");
}
});

const err = (status) => Object.assign(new Error("e" + status), { status });
test("more than 1,000 blocked: the whole list is read, so the result can be told", async () => {
  const r = await m.readBlockedList(async (c) => { const n = Number(c || 0); return { blockedUserIds: Array.from({ length: 50 }, (_, i) => n * 50 + i + 1), cursor: n < 29 ? String(n + 1) : "" }; });
  assert.equal(r.ids.length, 1500); assert.equal(r.complete, true);
  assert.deepEqual(m.diffAfter([1500, 9999], r), { unblocked: [9999], stillBlocked: [1500] });
});
test("Roblox says no in the middle: the earlier ones keep their result, and the reason is the true one", async () => {
  const seen = {};
  const r = await m.runBulkUnblock([1, 2, 3], async (id) => { if (id === 2) throw err(403); }, { sleep: async () => {}, onStatus: (id, s) => { seen[id] = s; } });
  assert.deepEqual(seen, { 1: "done", 2: "failed", 3: "skipped" });
  assert.equal(m.stopReason(r, null), "Roblox did not allow it, so ROXTRA stopped."); // 0.8.0 said the account could not be checked
  assert.match(m.stopReason({ ...r, failed: [{ id: 2, status: 401 }] }, null), /logged out/);
  assert.equal(m.stopReason({ done: [1], failed: [{ id: 2, status: 500 }], skipped: [] }, null), null);
});
test("Stop, or another account: nothing more is sent, not even after a wait", async () => {
  const sent = []; let on = true;
  const r = await m.runBulkUnblock([1, 2, 3], async (id) => { sent.push(id); if (id === 2) { on = false; throw err(429); } }, { sleep: async () => {}, canContinue: async () => on });
  assert.deepEqual(sent, [1, 2]); assert.deepEqual(r, { done: [1], failed: [], skipped: [2, 3] });
});
