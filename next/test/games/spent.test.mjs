// "Total I spent": the reading. Breaks if: a finished history is read again, rows are doubled or merged, another currency counts, a failed page
// loses the ones before it, another account sees the total, or it reads more than 20 pages.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/games/logic/spent.ts");
const ctx = { universeId: 7, placeIds: [70] };
const tx = (amount, o = {}) => ({ transactionType: "Purchase", created: "2026-12-10T10:00:00Z", details: { name: "Pass", place: { universeId: 7, placeId: 70 } }, currency: { amount: -amount, type: "Robux" }, ...o });
/** `pages`: rows per page, or an Error to throw once. */
function world(pages) {
  const w = { reads: [], as: 1 };
  w.scan = m.spentScan({ ctx, account: 1, viewer: () => w.as, page: async (cursor) => {
    const i = cursor === null ? 0 : Number(cursor), p = pages[i];
    w.reads.push(i);
    if (p instanceof Error) { pages[i] = p.rows; throw p; }
    return { rows: p, next: i + 1 < pages.length ? String(i + 1) : null };
  } });
  return w;
}

test("a finished history is not read again, unless asked", async () => {
  const w = world([[tx(10, { idHash: "a" })], [tx(5, { idHash: "b" })]]);
  assert.equal(w.scan.state, "idle"); assert.equal(w.reads.length, 0, "nothing before the click");
  await w.scan.more();
  assert.deepEqual([w.scan.state, w.scan.totals().total], ["done", 15]);
  await w.scan.more();
  assert.deepEqual([w.reads.length, w.scan.state], [2, "done"], "one more click changes nothing");
  await w.scan.again();
  assert.deepEqual([w.reads.length, w.scan.totals().total], [4, 15], "read again starts from zero");
});

test("rows without an id are neither doubled by the next click nor merged", async () => {
  const w = world([[tx(10), tx(10)], ...Array.from({ length: 5 }, () => []), [tx(10, { id: 0 }), tx(10, { id: 0 })]]);
  await w.scan.more();
  assert.deepEqual([w.scan.state, w.scan.totals().total], ["partial", 20]);
  await w.scan.more();
  assert.deepEqual([w.scan.state, w.scan.totals().total], ["done", 40], "two id 0 rows are two purchases");
});

test("the same purchase on two pages counts once", async () => {
  const w = world([[tx(10, { idHash: "a" })], [tx(10, { idHash: "a" }), tx(3, { id: 9 })], [tx(3, { id: 9 })]]);
  await w.scan.more();
  assert.equal(w.scan.totals().total, 13);
});

test("only Robux counts", () => {
  assert.equal(m.spentInGame([tx(10, { idHash: "a" }), tx(99, { idHash: "b", currency: { amount: -99, type: "USD" } }), tx(4, { idHash: "c", currency: { amount: -4 } })], ctx).total, 14);
});

test("an error on page 3 keeps pages 1 and 2, and the next click goes on there", async () => {
  const w = world([[tx(1, { idHash: "a" })], [tx(2, { idHash: "b" })], Object.assign(new Error("429"), { rows: [tx(4, { idHash: "c" })] })]);
  await w.scan.more();
  assert.deepEqual([w.scan.state, w.scan.totals().total], ["failed", 3]);
  await w.scan.more();
  assert.deepEqual([w.scan.state, w.scan.totals().total, w.reads], ["done", 7, [0, 1, 2, 2]]);
});

test("another account: everything is thrown away, also in the middle of a read", async () => {
  const w = world([[tx(1, { idHash: "a" })], [tx(2, { idHash: "b" })]]);
  const run = w.scan.more(); w.as = 2; await run;
  assert.deepEqual([w.scan.state, w.scan.totals().total], ["idle", 0]);
  await w.scan.more();
  assert.equal(w.reads.length, 1, "nothing is read for the other account");
});

test("5 pages a click, 20 at most, and it says what is missing", async () => {
  const w = world(Array.from({ length: 40 }, (_, i) => [tx(1, { idHash: "h" + i })]));
  await w.scan.more(); assert.deepEqual([w.reads.length, w.scan.state], [5, "partial"]);
  for (let i = 0; i < 9; i++) await w.scan.more();
  assert.deepEqual([w.reads.length, w.scan.state, w.scan.totals().total], [20, "capped", 20]);
  assert.match(m.coverage("capped", w.scan.totals(), () => "May 2026"), /last 20 purchases, back to May 2026\. Older purchases are not/);
  assert.match(m.coverage("done", w.scan.totals(), () => "May 2026"), /^Read 20 purchases, back to May 2026\. That is your whole history\.$/);
  assert.match(m.coverage("partial", w.scan.totals(), () => "May 2026"), /Older purchases are not included yet\.$/);
  assert.equal(m.coverage("failed", m.spentInGame([], ctx), () => ""), "Roblox didn't answer.");
});

test("two clicks at once are one read", async () => {
  const w = world([[tx(1, { idHash: "a" })]]);
  await Promise.all([w.scan.more(), w.scan.more()]);
  assert.equal(w.reads.length, 1);
});

test("a cursor that repeats is never the whole history", async () => {
  for (const next of [["x", "x"], ["x", "y", "x"]]) {
    let n = 0;
    const scan = m.spentScan({ ctx, account: 1, viewer: () => 1, page: async () => ({ rows: [], next: next[n++] }) });
    await scan.more();
    assert.deepEqual([scan.state, n], ["capped", next.length]);
    assert.match(m.coverage(scan.state, scan.totals(), () => ""), /not in this total/);
  }
});

test("a row without an id that comes again on the next page counts once", async () => {
  const w = world([[tx(10), tx(5, { created: "2026-12-09T10:00:00Z" })], [tx(5, { created: "2026-12-09T10:00:00Z" }), tx(5, { created: "2026-12-08T10:00:00Z" })]]);
  await w.scan.more();
  assert.equal(w.scan.totals().total, 20);
});
