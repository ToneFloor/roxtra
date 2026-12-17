// Bulk unblock logic (ported from RoGold c257:50-183, 291-347). Each block names what breaks if the logic is wrong.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/unblock.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

assert.equal(m.PAGE_SIZE, 50); assert.equal(m.MAX_PAGES, 20); assert.equal(m.DELAY_MS, 400);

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
console.log("unblock OK");
