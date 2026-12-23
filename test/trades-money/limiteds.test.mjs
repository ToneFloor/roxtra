// How many Limiteds someone has: half a list must never pass as the whole one, and a failed read must never pass as "none" or "private".
// And what they are worth: a price nobody knows is never R$ 0, and a missing answer of Rolimons is asked for again.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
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

const T = globalThis.T = { answers: [], tries: [] }, El = globalThis.Node = document.body.constructor;
El.prototype.replaceChildren = function (...kids) { this.textContent = ""; this.append(...kids); };
const EL = `const el = (t = "") => { const e = document.createElement("div"); e.textContent = t; return e; };`, stub = {
  "ui": `${EL} export const icon = () => el(), mask = (e) => e, button = (o) => ({ el: el(o.label) }), mount = (host) => { const box = el(); host.append(box); return { box }; };`,
  "ui/flow.shared": `${EL} export const badge = el, collapse = () => {}, shelf = () => ({ el: el() }), rollingNumber = (v, f = String) => { const e = el(f(v)); return { el: e, set(o) { if (o.value !== v) e.textContent = f(v = o.value); } }; };`,
  "ui/float.shared": "export const tooltip = () => {};", "features/catalog-buying/public": "export const previewIn = async () => {};",
  "features/trades-money/rolimons/client": "export const rolimonsValues = async () => T.answers.shift() ?? null;" };
const ROL = { items: new Map([[1, { assetId: 1, value: 1500, defaultValue: 1500, rap: 900, flags: [] }]]), at: Date.now(), stale: false };
test("a price nobody knows is ?, and a RAP total that misses a copy says so (breaks if it counts as R$ 0)", async () => {
  const { valuesView } = await load("features/trades-money/inventory/valuesView.ts", { stub });
  const says = (...rows) => { const v = valuesView(life(), { best: 0, mine: false, usd: "off" }); v.set({ rows: rows.map(([assetId, rap]) => ({ assetId, rap })), complete: true }, ROL); return v.el.textContent; };
  assert.match(says([9, null]), /^ValueR\$ \?RAPR\$ \?.*1 without a price, not counted/);
  assert.match(says([1, null], [2, 900]), /^ValueR\$ 2,400At least · RAPR\$ 900/);
  assert.match(says([1, 800], [9, null]), /^ValueR\$ 1,500RAPR\$ 800.*1 without a price/);
});
test("the card on a profile asks Rolimons again by itself (breaks if \"can't be reached\" stays for the visit)", async () => {
  const { limitedsCard } = await load("features/trades-money/inventory/profileCard.ts", { stub }), host = document.createElement("div"), says = () => host.textContent;
  const again = (go) => go().catch(() => { T.tries.push(() => again(go)); }), next = async () => { T.tries.shift()(); await later(5); }; // the core's, without the waiting
  fakeRoblox((q) => ({ json: /can-view/.test(q.url) ? { canView: true } : { data: [row(1)], nextPageCursor: null } }));
  assert.equal(await limitedsCard({ ...life(), get: () => "off", again }, host, 30), true); await later(5);
  assert.match(says(), /Value \(RAP only\)R\$ 100.*can't be reached/); await next(); assert.match(says(), /can't be reached/);
  T.answers = [ROL]; await next(); assert.match(says(), /ValueR\$ 1,500RAPR\$ 100.*Values from Rolimons/); assert.doesNotMatch(says(), /can't be reached/); assert.equal(T.tries.length, 0);
});
