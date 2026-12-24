// Small rules of the item pages.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";

test("the parts of a bundle: once each, items before outfits, only real ids", async () => {
  const m = await load("features/items/bundleIds.ts");
  const parts = m.bundleParts([
    { id: 5, type: "UserOutfit", name: "Look" }, { id: 1, type: "Asset", name: " Arm " }, { id: 1, type: "Asset", name: "dup" },
    { id: 0, type: "Asset" }, { id: 2.5, type: "Asset" }, null, { id: 3, type: "Asset" },
  ]);
  assert.deepEqual(parts.map((p) => [p.id, p.type]), [[1, "Asset"], [3, "Asset"], [5, "UserOutfit"]]);
  assert.deepEqual([parts[0].name, parts[2].name], ["Arm", "Look"]); assert.match(parts[1].name, /\b3\b/, "no name: its id stands in");
  assert.deepEqual(m.allIdsText(parts).match(/\d+/g), ["1", "3"], "assets only");
  assert.deepEqual(m.bundleParts(undefined), []);
});

const s = await load("features/items/stages.ts");
/** Which pictures exist, and which one is seen. */
const world = () => { const log = [], all = s.stages(); return { log, all, stage: (name) => ({ end: (gently) => log.push(`${name} ${gently ? "fades" : "gone"}`) }) }; };
test("3D: however fast someone switches, the shown picture stays until the newest is ready", () => { // breaks on 0.8.0: a second switch blanked the view
  const { log, all, stage } = world(), a = stage("a"), b = stage("b"), c = stage("c");
  all.build(a); assert.equal(all.ready(a), true);
  all.build(b); all.build(c);
  assert.deepEqual(log, ["b gone"], "a is still there");
  assert.equal(all.ready(b), false, "b comes too late"); assert.deepEqual(log, ["b gone"]);
  assert.equal(all.ready(c), true); assert.deepEqual(log, ["b gone", "a fades"]);
  all.close(false); assert.deepEqual(log, ["b gone", "a fades", "c gone"]); assert.equal(all.shown(), false);
});
test("3D: closing ends what is still being built", () => { // breaks when a countdown or poll goes on behind the picture
  const { log, all, stage } = world(), a = stage("a"), b = stage("b");
  all.build(a); all.ready(a); all.build(b); all.stopBuilding();
  assert.deepEqual(log, ["b gone"]); assert.equal(all.ready(b), false);
});
test("3D: settings and answers", () => {
  assert.deepEqual(["me", "item", "mannequin", "click", ""].map(s.modeOf), ["me", "item", "item", "me", "me"], "0.8.0 stored mannequin for item");
  assert.equal(s.parseModelState({ state: "Pending" }), "wait"); assert.equal(s.parseModelState({ state: "Completed", imageUrl: "u" }), "u");
  for (const none of [null, {}, { state: "Completed" }, { state: "Blocked", imageUrl: "u" }]) assert.equal(s.parseModelState(none), null);
  assert.equal(s.outfitIn({ items: [{ type: "Asset", id: 1 }, null, { type: "UserOutfit", id: 9 }] }), 9); assert.equal(s.outfitIn({ items: [] }), null);
  assert.throws(() => s.outfitIn({}), "an answer we can't read is an error");
});

const { priceWords } = await load("features/items/recentList.ts"), on = (n, more = {}) => ({ price: n, ...more });
test("the history says how a price changed", () => { // breaks when "never looked up" or "no answer" reads as off sale, free or today's price
  const cases = [[70, on(60), "R$ 60 · down R$ 10"], [70, on(80), "R$ 80 · up R$ 10"], [70, on(70), "R$ 70"], [undefined, on(70), "R$ 70"], [null, on(70), "R$ 70 · back on sale"], [70, undefined, "was R$ 70"], [0, undefined, "was free"], [null, undefined, ""], [undefined, undefined, ""]];
  for (const [saved, now, words] of cases) assert.equal(priceWords({ price: saved }, now), words, `${saved} -> ${now?.price}`);
  assert.equal(priceWords({ price: 5 }, on(5, { isOffSale: true }), false), "Off sale", "changes switched off: today's state is still said"); assert.equal(priceWords({ price: 70 }, on(60), false), "R$ 60");
});

const d = await load("features/items/data.ts");
test("a sales history: sorted, and only points that are numbers with a date", () => {
  const r = d.parseResale({ recentAveragePrice: 0, priceDataPoints: [{ value: 5, date: "2026-02-02" }, { value: 4, date: "2026-02-01" }, { value: "9", date: "2026-02-03" }, { value: 1, date: "x" }, null, { value: -1, date: "2026-02-04" }], volumeDataPoints: "none" });
  assert.deepEqual(r, { rap: null, prices: [{ value: 4, date: "2026-02-01" }, { value: 5, date: "2026-02-02" }], volumes: [] }, "a RAP of 0 is unknown");
  assert.throws(() => d.parseResale(null));
});
test("details of another item are refused", async () => { // breaks when a wrong answer is shown as this item's price
  const ask = async (_, o) => o.parse({ id: 6, itemType: "Asset", name: "x", price: 5 });
  await assert.rejects(d.detailsOf(ask, { type: "Asset", id: 5 }), /another item/); assert.equal((await d.detailsOf(ask, { type: "Asset", id: 6 })).price, 5);
});

const { openRows } = await load("features/items/files/tree.ts");
test("the tree: reading order, only what is open, any depth", () => { // breaks when it calls itself: a file can be 20,000 deep
  const n = (name, ...children) => ({ name, children }), kid = n("b", n("c")), root = n("a", kid, n("d"));
  assert.deepEqual(openRows([root, n("e")], new Set([root])).map((r) => r.node.name + r.depth), ["a0", "b1", "d1", "e0"]);
  let deep = n("leaf"); const open = new Set(); for (let i = 0; i < 20000; i++) { deep = n("x", deep); open.add(deep); }
  assert.equal(openRows([deep], open).at(-1).depth, 20000);
});

const { assetOnPage } = await load("features/items/files/createStore.feature.ts");
test("Creator Store addresses", () => {
  assert.equal(assetOnPage("/store/asset/123/Name"), 123); assert.equal(assetOnPage("/dashboard/creations/store/5/configure"), 5); assert.equal(assetOnPage("/dashboard/creations/marketplace/7"), 7);
  for (const no of ["/store/asset/0", "/store/asset/12x", "/dashboard/creations/experiences/5", "/store/models"]) assert.equal(assetOnPage(no), null, no);
});
