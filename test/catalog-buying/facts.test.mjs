// The facts behind the Marketplace cards: one request for ticks, stock and makers, and what happens when it fails.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/catalog-buying/catalog/facts.ts");
const LIM = { itemRestrictions: ["Collectible"], unitsAvailableForConsumption: 12, totalQuantity: 500 };

test("reading Roblox's list", () => {
  const got = m.readFacts({ data: [{ id: 1, itemType: "Asset", owned: true, creatorTargetId: 7, creatorType: "Group", creatorName: "Hats" }, { id: 2, itemType: "Bundle", ...LIM }, { id: "x", owned: true }, null] });
  assert.deepEqual([...got], [["Asset:1", { left: null, was: null, owned: true, maker: { id: 7, type: "Group", name: "Hats" } }], ["Bundle:2", { left: { left: 12, total: 500 }, was: null, maker: null }]]);
  assert.deepEqual([...m.readFacts({ data: [{ id: 3, isOffSale: true, price: 75 }, { id: 4, price: 75 }, { id: 5, isOffSale: true, price: 1 }] }).values()].map((f) => f.was), [75, null, null], "only an off-sale item has a price from before");
  assert.throws(() => m.readFacts(null)); assert.throws(() => m.readFacts({ errors: [] }));
  // same assertions as test/unit/itemextras.test.mjs
  assert.deepEqual(m.leftOf(LIM), { left: 12, total: 500 });
  assert.equal(m.leftOf({ ...LIM, itemRestrictions: [] }), null, "not limited");
  assert.equal(m.leftOf({ ...LIM, unitsAvailableForConsumption: 900 }), null, "more left than made is nonsense");
  assert.equal(m.leftOf({ ...LIM, totalQuantity: null }), null);
  assert.deepEqual([m.leftText({ left: 0, total: 5 }), m.leftText({ left: 1200, total: 5000 })], ["Sold out", "1,200 left"]);
});
test("the tab's memory: 0.8.0's shape, per account, only what is owned, ten minutes from the oldest entry", () => {
  const raw = m.writeOwned(new Map([["Asset:1", { owned: true, at: 1000 }], ["Asset:9", { owned: false, at: 400 }], ["Bundle:2", { owned: true, at: 400_000 }]]), 10, 500_000);
  assert.deepEqual(JSON.parse(raw), { uid: 10, at: 1000, v: { "Bundle:2": true, "Asset:1": true } });
  assert.deepEqual([...m.readOwned(raw, 10, 2000).keys()].sort(), ["Asset:1", "Bundle:2"]);
  assert.equal(m.readOwned(raw, 11, 2000).size, 0, "another account never sees it");
  assert.equal(m.readOwned(raw, 10, 1000 + 11 * 60_000).size, 0, "expired after 10 minutes");
  assert.equal(m.readOwned("{bad", 10, 0).size, 0);
  assert.deepEqual([...m.readOwned(JSON.stringify({ uid: 10, at: 0, v: { "Asset:1": "yes", "<img>": true, "Asset:2": true } }), 10, 1).keys()], ["Asset:2"]);
  assert.equal(Object.keys(JSON.parse(m.writeOwned(new Map(Array.from({ length: 3000 }, (_, i) => [`Asset:${i + 1}`, { owned: true, at: 5 }])), 1, 5)).v).length, 2000, "capped");
});

let t, timers, asks, answer, changed, f, singles, store, past;
const tick = async () => { for (let i = 0; i < 12; i++) await null; };
const run = async (ms) => { t += ms; for (const x of [...timers]) if (x.at <= t) { timers.splice(timers.indexOf(x), 1); x.run(); } await tick(); };
const make = (uid = 10) => { const x = m.createFacts({ ask: async (items, again) => { asks.push(items); past = again; return answer(items); }, owns: async (_, k) => { singles.push(k); return true; }, now: () => t, after: (ms, r) => timers.push({ at: t + ms, run: r }), store: { get: () => store, set: (v) => { store = v; } } }, (k) => changed.push(...k)); x.user(uid); return x; };
const rows = (more = {}) => (items) => new Map(items.map((i) => [`${i.itemType}:${i.id}`, { left: null, maker: { id: 7, type: "User", name: "M" }, owned: i.id % 2 === 0, ...more }]));
beforeEach(() => { t = 1_000_000; timers = []; asks = []; changed = []; singles = []; store = null; answer = rows(); f = make(); });

test("one request serves the three features", async () => {
  for (const k of ["Asset:1", "Asset:2"]) for (const n of ["owned", "left", "maker"]) f.want(k, n);
  await run(100);
  assert.equal(asks.length, 1); assert.equal(asks[0].length, 2);
  assert.deepEqual([f.get("Asset:1").owned, f.get("Asset:2").owned, f.get("Asset:2").maker.id], [false, true, 7]);
  f.want("Asset:2", "maker"); await run(100); assert.equal(asks.length, 1, "known: not asked again");
});
test("a failed list is asked again after the wait: three quick tries, then after 15 s and a minute", async () => { // breaks if cards count as asked before the answer
  answer = () => { throw Object.assign(new Error("429"), { retryAfter: 30 }); };
  f.want("Asset:2", "owned"); await run(100); assert.equal(asks.length, 1);
  await run(5000); assert.equal(asks.length, 1, "Roblox said 30 s");
  answer = rows(); await run(30_000); assert.equal(asks.length, 2); assert.equal(f.get("Asset:2").owned, true);
  answer = () => { throw new Error("500"); }; f.want("Asset:4", "left");
  await run(100); await run(2000); await run(4000); assert.equal(asks.length, 5, "three quick tries");
  await run(14_000); assert.equal(asks.length, 5); await run(1100); await run(100); assert.equal(asks.length, 6, "15 s later");
  answer = rows(); await run(61_000); await run(100); assert.equal(asks.length, 7); assert.ok("left" in f.get("Asset:4"), "nobody had to reload");
  answer = () => { throw new Error("500"); }; f.want("Asset:6", "left");
  for (let i = 0; i < 20; i++) await run(61_000);
  assert.equal(asks.length, 12, "five times at most");
  answer = () => { throw Object.assign(new Error("403"), { status: 403 }); }; f.want("Asset:8", "left");
  for (let i = 0; i < 20; i++) await run(61_000);
  assert.equal(asks.length, 15, "a clear no is not asked for minutes");
});
test("\"12 left\" is asked again after ten minutes, and stays on the card until the new answer is there", async () => {
  answer = rows({ left: { left: 12, total: 500 } }); f.want("Asset:1", "left"); await run(100);
  await run(9 * 60_000); f.want("Asset:1", "left"); await run(100); assert.equal(asks.length, 1);
  answer = rows({ left: { left: 3, total: 500 } }); await run(2 * 60_000); f.want("Asset:1", "left");
  assert.equal(f.get("Asset:1").left.left, 12); await run(100); assert.deepEqual([asks.length, f.get("Asset:1").left.left], [2, 3]);
});
test("an item without a maker is asked once", async () => {
  answer = () => new Map(); f = make(null);
  f.want("Asset:9", "maker"); await run(100); f.want("Asset:9", "maker"); await run(100);
  assert.equal(asks.length, 1); assert.equal(f.get("Asset:9").maker, null);
});
test("'not owned' is gone after ten minutes of browsing, also when newer cards were saved", async () => {
  f.want("Asset:1", "owned"); await run(100);
  await run(9 * 60_000); f.want("Asset:3", "owned"); await run(100);
  await run(2 * 60_000);
  assert.deepEqual([f.get("Asset:1").owned, f.get("Asset:3").owned], [undefined, false]);
  assert.equal(m.readOwned(store, 10, t).size, 0, "a reload does not bring the old answer back");
  f.want("Asset:1", "owned"); await run(100); assert.equal(asks.length, 3);
});
test("a purchase shows at once and is remembered; a reload asks nothing", async () => {
  f.want("Asset:1", "owned"); await run(100); f.bought("Asset:1");
  assert.equal(f.get("Asset:1").owned, true); assert.equal(changed.at(-1), "Asset:1");
  const again = make(); again.want("Asset:1", "owned"); await run(100);
  assert.deepEqual([again.get("Asset:1").owned, asks.length], [true, 1]);
});
test("a \"no\" can be bought with Roblox's own button: asked again on the next page, and after a minute when you come back to the card; a yes is not", async () => { // breaks if a no counts for its ten minutes
  f.want("Asset:1", "owned"); f.want("Asset:2", "owned"); await run(100); assert.equal(past, false);
  const next = make(); next.want("Asset:1", "owned"); next.want("Asset:2", "owned"); await run(100);
  assert.deepEqual(asks.slice(1).map((l) => l.map((i) => i.id)), [[1]], "the next page"); answer = rows({ owned: true });
  await run(59_000); f.want("Asset:1", "owned", true); await run(100); assert.equal(asks.length, 2, "not a minute old");
  await run(1000); f.want("Asset:1", "owned"); f.want("Asset:2", "owned", true); await run(100); assert.equal(asks.length, 2, "nobody looks at 1, and 2 is owned");
  f.want("Asset:1", "owned", true); await run(100);
  assert.deepEqual([asks.length, past, f.get("Asset:1").owned], [3, true, true], "past the shared answer, which is kept for two minutes");
});
test("an answer from before a purchase doesn't take its tick away", async () => {
  let late; answer = () => new Promise((ok) => { late = ok; });
  f.want("Asset:1", "owned"); await run(100); t += 10; f.bought("Asset:1"); late(rows()([{ itemType: "Asset", id: 1 }])); await tick();
  assert.equal(f.get("Asset:1").owned, true);
});
test("Roblox leaves `owned` out for some of the items: only those are asked one by one", async () => { // breaks if one answered item counts for all: "Hide owned" then shows what you own
  answer = (items) => { const got = rows()(items); delete got.get("Asset:3").owned; return got; };
  for (const id of [1, 2, 3]) f.want(`Asset:${id}`, "owned");
  await run(100);
  assert.deepEqual([singles, f.get("Asset:1").owned, f.get("Asset:3").owned], [["Asset:3"], false, true]);
});
// Asset:1 is answered in the list, the others are left out of it
const mixed = (owns) => { answer = (items) => { const got = rows({ owned: true })(items); for (const [k, v] of got) if (k !== "Asset:1") delete v.owned; return got; }; const x = m.createFacts({ ask: async (items) => { asks.push(items); return answer(items); }, owns: (_, k) => { singles.push(k); return owns(k); }, now: () => t, after: (ms, r) => timers.push({ at: t + ms, run: r }), store: { get: () => store, set: (v) => { store = v; } } }, () => {}); x.user(10); return x; };
const lost = (status = 0) => Promise.reject(Object.assign(new Error("lost"), { status }));
test("a single answer that got lost: asked again by itself, and at the next look when that was in vain", async () => {
  let down = true; f = mixed(() => down ? lost() : Promise.resolve(true));
  for (const id of [1, 2, 3, 4]) f.want(`Asset:${id}`, "owned");
  await run(100); assert.equal(singles.length, 1); down = false; await run(15_100);
  assert.deepEqual([2, 3, 4].map((id) => f.get(`Asset:${id}`).owned), [true, true, true]); assert.equal(singles.length, 4);
  down = true; f.want("Asset:5", "owned"); f.want("Asset:6", "owned"); await run(100); for (let i = 0; i < 20; i++) await run(61_000);
  assert.equal(singles.length, 7, "three times at most"); down = false;
  f.want("Asset:5", "owned", true); f.want("Asset:6", "owned", true); await run(100); assert.deepEqual([f.get("Asset:5").owned, f.get("Asset:6").owned], [true, true]);
  down = true; for (let i = 0; i < 200; i++) { f.want("Asset:7", "owned", true); await run(61_000); }
  assert.equal(singles.length, 60, "still 60 at most"); const n = asks.length; f.want("Asset:7", "owned", true); await run(100); assert.equal(asks.length, n, "and then no list for it either");
});
test("one by one refused: the rest is not asked, and not again", async () => {
  f = mixed(() => lost(403)); for (const id of [1, 2, 3]) f.want(`Asset:${id}`, "owned");
  await run(100); for (let i = 0; i < 5; i++) { f.want("Asset:3", "owned", true); await run(61_000); }
  assert.deepEqual([singles, asks.length], [["Asset:2"], 1]);
});
test("a \"no\" from the single request is renewed after a minute too", async () => {
  let yes = false; f = mixed(() => Promise.resolve(yes)); f.want("Asset:1", "owned"); f.want("Asset:2", "owned"); await run(100); assert.equal(f.get("Asset:2").owned, false);
  yes = true; await run(61_000); f.want("Asset:2", "owned", true); await run(100); assert.deepEqual([f.get("Asset:2").owned, singles.length], [true, 2]);
});
test("a silent single request does not hold up the next cards, and only one runs at a time", async () => {
  f = mixed(() => new Promise(() => {})); f.want("Asset:1", "owned"); f.want("Asset:2", "owned"); await run(100);
  f.want("Asset:9", "left"); f.want("Asset:3", "owned"); await run(5000);
  assert.deepEqual([asks.length, "left" in f.get("Asset:9"), singles], [2, true, ["Asset:2"]]);
});
test("an answer that comes after another account signed in is not that account's", async () => {
  let answer; const x = m.createFacts({ ask: async (items) => rows({ owned: undefined })(items), owns: () => new Promise((ok) => { answer = ok; }), now: () => t, after: (ms, r) => timers.push({ at: t + ms, run: r }), store: { get: () => store, set: (v) => { store = v; } } }, () => {});
  x.user(10); x.want("Asset:1", "owned"); await run(100); x.user(11); answer(true); await run(100);
  assert.equal(x.get("Asset:1").owned, undefined); x.user(10); assert.equal(x.get("Asset:1").owned, undefined);
});
test("left in the middle of asking one by one: a reload asks only for the rest", async () => {
  let release; const asked = [], owns = (_, k) => { asked.push(k); return k === "Asset:3" ? new Promise((ok) => { release = ok; }) : Promise.resolve(true); };
  const fresh = () => { const x = m.createFacts({ ask: async (items) => rows({ owned: undefined })(items), owns, now: () => t, after: (ms, r) => timers.push({ at: t + ms, run: r }), store: { get: () => store, set: (v) => { store = v; } } }, () => {}); x.user(10); return x; };
  const before = fresh(); for (const i of [1, 2, 3]) before.want(`Asset:${i}`, "owned"); await run(100); assert.deepEqual(asked, ["Asset:1", "Asset:2", "Asset:3"]);
  const after = fresh(); for (const i of [1, 2, 4]) after.want(`Asset:${i}`, "owned"); await run(100);
  assert.deepEqual(asked.slice(3), ["Asset:4"], "1 and 2 were answered before the page was left"); release(true);
});
test("no `owned` in the list: one by one, 60 at most, and no endless asking", async () => {
  answer = rows({ owned: undefined });
  for (let i = 1; i <= 100; i++) f.want(`Asset:${i}`, "owned");
  await run(100); for (let i = 0; i < 80; i++) await tick();
  assert.equal(singles.length, 60);
  for (let i = 1; i <= 100; i++) f.want(`Asset:${i}`, "owned");
  await run(100); assert.equal(asks.length, 1);
});
test("only stock wanted: no request per item for ownership; once a tick wants it, only for that one", async () => {
  answer = rows({ owned: undefined });
  for (let i = 1; i <= 5; i++) f.want(`Asset:${i}`, "left");
  await run(100); assert.deepEqual([asks.length, singles], [1, []]);
  f.want("Asset:3", "owned"); await run(100); assert.deepEqual([singles, f.get("Asset:3").owned], [["Asset:3"], true]);
  f.want("Asset:9", "left"); f.want("Asset:9", "owned"); await run(100); assert.deepEqual(singles, ["Asset:3", "Asset:9"], "both features on one card");
});
test("logged out: nothing about ownership is kept", async () => {
  f = make(null); f.want("Asset:2", "owned"); f.want("Asset:2", "left"); await run(100);
  assert.deepEqual([f.get("Asset:2").owned, store], [undefined, null]);
});
