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
// Breaks if a Limited that was just sold still stands there after F5, or if F5 makes every later look on that page ask again.
test("F5: the copy from before it doesn't count, the one from after it does; the same for community funds", async (t) => {
  const had = performance.getEntriesByType; performance.getEntriesByType = () => [{ type: "reload" }]; t.after(() => { performance.getEntriesByType = had; });
  const M = await load("", { code: 'export { limiteds } from "./features/trades-money/inventory/limiteds"; export { kept } from "./features/trades-money/page/fundsRead";' });
  const old = performance.timeOrigin - 1000, copy = (at) => box.set("rx.lim.99", JSON.stringify({ by: null, at, complete: true, private: false, rows: [] })), funds = (at) => { box.set("rx.funds.1", JSON.stringify({ at, ids: "", list: [] })); return M.kept(1, ""); };
  copy(old); const asked = fakeRoblox(() => ({ json: { data: [row(7)], nextPageCursor: null } }));
  assert.equal((await M.limiteds(life(), 99)).rows.length, 1); await M.limiteds(life(), 99); assert.equal(asked.length, 1);
  assert.deepEqual([funds(old), funds(Date.now())], [null, []]);
});

const T = globalThis.T = { answers: [], tries: [], asked: 0 }, El = globalThis.Node = document.body.constructor;
El.prototype.replaceChildren = function (...kids) { this.textContent = ""; this.append(...kids); };
const EL = `const el = (t = "") => { const e = document.createElement("div"); e.textContent = t; return e; };`, stub = {
  "ui": `${EL} export const icon = () => el(), mask = (e) => e, button = (o) => ({ el: el(o.label) }), mount = (host) => { const box = el(); host.append(box); return { box }; };`,
  "ui/flow.shared": `${EL} export const badge = el, collapse = () => {}, shelf = () => ({ el: el() }), rollingNumber = (v, f = String) => { const e = el(f(v)); return { el: e, set(o) { if (o.value !== v) e.textContent = f(v = o.value); } }; };`,
  "ui/float.shared": "export const tooltip = () => {};", "features/catalog-buying/public": "export const previewIn = async () => {};",
  "features/trades-money/rolimons/client": "export const rolimonsValues = async () => { T.asked++; return T.answers.shift() ?? null; };" };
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
  assert.equal(T.asked, 1, "not twice at once"); assert.match(says(), /Value \(RAP only\)R\$ 100.*can't be reached/); await next(); assert.match(says(), /can't be reached/);
  T.answers = [ROL]; await next(); assert.match(says(), /ValueR\$ 1,500RAPR\$ 100.*Values from Rolimons/); assert.doesNotMatch(says(), /can't be reached/); assert.equal(T.tries.length, 0);
});
const windowStub = () => {
  const set = "set() {}"; return { ...stub, "ui": `${EL} const it = (o) => { T[o.label] = o.onPress; return { el: el(o.label), ${set} }; }; export const button = it, iconButton = it, mask = (e) => e, icon = () => el(), mount = (host) => ({ box: host });`,
    "ui/flow.shared": `${stub["ui/flow.shared"]} const o = () => el(); export const emptyState = o, failed = o, noMatch = o, skeleton = o, swap = () => {};`, "ui/float.shared": `${EL} export const tooltip = () => {}, select = (o) => { T[o.label] = o.onChange; return { el: el(), ${set} }; };`,
    "ui/forms.shared": `${EL} const o = () => ({ el: el(), ${set} }); export const checkbox = o, searchField = o;`, "ui/list.shared": `${EL} export const list = () => ({ el: el(), items(x) { T.rows = x; }, refresh() {} });`, "ui/toast.shared": "export const undoable = () => {};",
    "ui/window.shared": `${EL} export const confirm = 0, openDialog = (o) => { T.body = o.body; return { body: el(), close: () => o.onClose() }; };` };
};
// Breaks if the same is asked twice at once, if only the first outage is waited out, or if it goes on for a window that is closed.
test("the inventory window asks Rolimons once, and again after every outage", async (t) => {
  const { openInventory } = await load("features/trades-money/inventory/panel.ts", { stub: windowStub() }), says = () => T.body.textContent; t.mock.timers.enable({ apis: ["setTimeout"] });
  const pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); } }, asks = async (ms) => { T.asked = 0; await pass(ms); return [T.asked, /can't be reached/.test(says())]; };
  fakeRoblox((q) => { const n = Number(/cursor=(\d)/.exec(q.url)?.[1] ?? 1); return { json: /can-view/.test(q.url) ? { canView: true } : { data: [row(n)], nextPageCursor: n < 3 ? String(n + 1) : null } }; });
  T.answers = []; const w = openInventory({ ...life(), get: (id) => id === "inventory.values", undo() {}, again() {} }, { uid: 30, mode: "inventory", title: "x" });
  assert.deepEqual(await asks(5000), [1, true]); T.answers = [ROL]; assert.deepEqual(await asks(15_000), [1, false]);
  T["Load more"](); assert.deepEqual(await asks(5000), [1, false]); T.answers = [ROL]; assert.deepEqual(await asks(15_000), [1, false], "the second outage");
  T["Load more"](); await pass(5000); w.close(); assert.equal((await asks(80_000))[0], 0);
});
// Breaks if a new list of the same panel forgets the values it had: the total would fall to RAP while Rolimons is slow or down.
test("another order or category keeps the last values, also when Rolimons is lost then", async () => {
  const { openInventory } = await load("features/trades-money/inventory/panel.ts", { stub: windowStub() }), says = () => T.body.textContent, keeps = (m) => { assert.match(says(), /ValueR\$ 1,500/, m); assert.doesNotMatch(says(), /RAP only|can't be reached|Asking|no value yet/, m); };
  let n = 1; fakeRoblox((q) => ({ json: /can-view/.test(q.url) ? { canView: true } : { data: /collectibles/.test(q.url) ? [row(n)] : [], nextPageCursor: null } }));
  T.answers = [ROL]; const w = openInventory({ ...life(), get: (id) => id === "inventory.values", undo() {}, again() {} }, { uid: 32, mode: "inventory", title: "x" });
  await later(50); keeps("the first answer");
  T.asked = 0; T.Sort("oldest"); await later(50); keeps("the other order"); assert.equal(T.asked, 1, "still asked again"); assert.equal(T.rows[0].value, 1500);
  T.Category("8"); await later(50); T.Category("0"); await later(50); keeps("back in Limiteds");
  n = 7; T.Sort("newest"); await later(1); T.Sort("oldest"); T.Sort("newest"); await later(50); assert.match(says(), /ValueR\$ 100.*Some have no value yet/, "an item the answer wasn't about"); w.close();
});
// Breaks if a count that adds nothing ends without a word.
test("Count all: said when Roblox stopped it early, and when more than it reads is loaded", async () => {
  const { openInventory } = await load("features/trades-money/inventory/panel.ts", { stub: windowStub() }), says = () => T.body.textContent; let down = false;
  const asked = fakeRoblox((q) => { const n = Number(/cursor=(\d+)/.exec(q.url)?.[1] ?? 0); return /can-view/.test(q.url) ? { json: { canView: true } } : down && n ? { status: 400 } : page(1 + 100 * n, String(n + 1)); });
  const w = openInventory({ ...life(), get: (id) => id === "inventory.values", undo() {}, again() {} }, { uid: 33, mode: "inventory", title: "x" });
  const more = async (n) => { T["Load more"](); for (let i = 0; i < 200 && T.rows.length < n; i++) await later(5); await later(5); assert.equal(T.rows.length, n); };
  await later(50); await more(200); await more(300); assert.doesNotMatch(says(), /[Cc]ount(ing)? (ends|after)/);
  const now = Date.now; Date.now = () => now() + 90_000; down = true; asked.length = 0; // the pages the grid read are too old for the count
  try { await T["Count all"](); } finally { Date.now = now; }
  assert.ok(asked.length > 1); assert.match(says(), /covers the 300 loaded so far\. Roblox stopped the count after 100/); assert.equal(T.rows.length, 300);
  down = false; for (let n = 400; n <= 1100; n += 100) await more(n);
  assert.match(says(), /covers the 1,100 loaded so far\. Counting ends at 1,000/); w.close();
});
// Breaks if an answer that names no price reads as "Off sale", or if its creator and Limited mark are lost with the price.
test("a catalog answer without a price: the price stays unknown, the rest of it counts", async () => {
  const { openInventory } = await load("features/trades-money/inventory/panel.ts", { stub: windowStub() });
  fakeRoblox((q) => ({ json: /can-view/.test(q.url) ? { canView: true } : /items\/details/.test(q.url) ? { data: [{ id: 5, itemType: "Asset", creatorName: "Maker", itemRestrictions: ["Limited"] }, { id: 6, itemType: "Asset", creatorName: "Other", isOffSale: true, price: 0 }] }
    : { data: /collectibles/.test(q.url) ? [] : [5, 6].map((n) => ({ userAssetId: n, assetId: n, assetName: `H${n}`, created: "2026-01-01T00:00:00Z" })), nextPageCursor: null } }));
  const w = openInventory({ ...life(), get: () => false, undo() {}, again() {} }, { uid: 31, mode: "inventory", title: "x" });
  await later(20); T.Category("8"); await later(300);
  const facts = T.rows.map((r) => [r.assetId, r.price, r.offSale, r.creator, r.limited]).sort();
  assert.deepEqual(facts, [[5, null, false, "Maker", true], [6, null, true, "Other", false]]);
  assert.match(T.body.textContent, /The price of 1 item didn't come/); w.close();
});
