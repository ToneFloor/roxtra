// How many Limiteds someone has: half a list must never pass as the whole one, and a failed read must never pass as "none" or "private".
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
fakeChrome(); fakePage();
const box = new Map(), session = new Proxy({}, { get: (_, k) => ({ getItem: (x) => box.get(x) ?? null, setItem: (x, v) => void box.set(x, v), removeItem: (x) => void box.delete(x) })[k], ownKeys: () => [...box.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
Object.defineProperty(globalThis, "sessionStorage", { value: session, configurable: true });
const L = await load("features/trades-money/inventory/limiteds.ts"), life = () => ({ signal: new AbortController().signal });
const row = (n) => ({ userAssetId: 1000 + n, assetId: n, name: `L${n}`, serialNumber: null, recentAveragePrice: 100, assetStock: null });
const page = (from, next) => ({ json: { data: Array.from({ length: 100 }, (_, i) => row(from + i)), nextPageCursor: next } });

test("two pages: complete, kept for this tab", async () => {
  const asked = fakeRoblox((q) => (/cursor=b/.test(q.url) ? { json: { data: [row(900)], nextPageCursor: null } } : page(1, "b"))), seen = [];
  const l = await L.limiteds(life(), 11, { onPage: (n) => seen.push(n) });
  assert.deepEqual([l.rows.length, l.complete, l.private, seen.join()], [101, true, false, "100,101"]);
  assert.equal((await L.limiteds(life(), 11)).rows.length, 101); assert.equal(asked.length, 2, "the second time comes from the copy");
});
test("the second page fails: said to be incomplete, and not kept", async () => {
  fakeRoblox((q) => (/cursor=b/.test(q.url) ? { status: 400 } : page(1, "b")));
  const l = await L.limiteds(life(), 12); assert.deepEqual([l.rows.length, l.complete], [100, false]); assert.ok(!box.has("rx.lim.12"));
});
test("1,000 is the end: not complete", async () => { let n = 0; fakeRoblox(() => page(1 + 100 * n, `c${n++}`)); const l = await L.limiteds(life(), 13); assert.deepEqual([l.rows.length, l.complete], [1000, false]); });
test("a repeated page is not the end of the list", async () => { fakeRoblox(() => page(1, "same")); assert.equal((await L.limiteds(life(), 14)).complete, false); });
test("no answer or another shape rejects, 403 is private", async () => {
  fakeRoblox(() => ({ status: 400 })); await assert.rejects(L.limiteds(life(), 15));
  fakeRoblox(() => ({ json: { ok: 1 } })); await assert.rejects(L.limiteds(life(), 16)); assert.ok(!box.has("rx.lim.16"));
  fakeRoblox(() => ({ status: 403 })); assert.equal((await L.limiteds(life(), 17)).private, true);
});
test("private stops there; when Roblox does not say, the list is read", async () => {
  const asked = fakeRoblox((q) => (/can-view/.test(q.url) ? { json: { canView: false } } : page(1, null))); assert.equal((await L.limiteds(life(), 19, { ask: true })).private, true); assert.equal(asked.length, 1);
  fakeRoblox((q) => (/can-view/.test(q.url) ? { status: 429 } : { json: { data: [row(1)], nextPageCursor: null } })); assert.equal((await L.limiteds(life(), 18, { ask: true })).rows.length, 1);
});
test("a copy that Roblox's scripts edited is thrown away; five people are kept", async () => {
  box.clear(); box.set("rx.lim.20", JSON.stringify({ at: Date.now(), complete: true, private: false, rows: [["<b>", 1, 1, 1, "x", null, 0]] }));
  fakeRoblox(() => ({ json: { data: [row(7)], nextPageCursor: null } })); assert.equal((await L.limiteds(life(), 20)).rows[0].assetId, 7);
  for (let u = 21; u < 28; u++) await L.limiteds(life(), u); assert.equal(box.size, 5); assert.ok(box.has("rx.lim.27"));
});
