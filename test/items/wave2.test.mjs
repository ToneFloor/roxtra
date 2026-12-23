// Five newer features: friends' dates, price marks, previous price, attributes. The banners' half is in catalog-buying/heroes.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const s = await load("features/items/friendsSince.ts"), p = await load("features/items/parse.shared.ts"), a = await load("features/items/attributes.ts");

test("when a friend got it: the item itself or a bundle's first item, never a guess", async () => { // breaks when another item's date, or the wrong list, is shown
  assert.deepEqual(s.datedAs({ type: "Asset", id: 5 }, { assetType: 8 }), { id: 5, type: 8 });
  assert.deepEqual(s.datedAs({ type: "Bundle", id: 7 }, { bundledItems: [{ id: 9, type: "UserOutfit" }, { id: 1, type: "Asset", assetType: 28 }] }), { id: 1, type: 28 });
  assert.equal(s.datedAs({ type: "Asset", id: 5 }, {}), null, "no type: nothing to ask");
  assert.deepEqual(s.copiesIn({ data: [{ assetId: 5, created: "2025-05-01T00:00:00Z" }, { assetId: 5, created: "2024-05-01T00:00:00Z" }, { assetId: 6, created: "2000-01-01T00:00:00Z" }, { assetId: 5, created: "x" }, null], nextPageCursor: "n" }, 5),
    { times: ["2024-05-01T00:00:00Z", "2025-05-01T00:00:00Z"].map(Date.parse), next: "n" });
  assert.deepEqual(s.copiesIn({ data: [{ assetId: 5, created: "2015-01-01T00:00:00Z", updated: "2026-02-03T00:00:00Z" }] }, 5).times, [Date.parse("2026-02-03T00:00:00Z")], "breaks if a traded Limited shows the day it was made");
  assert.throws(() => s.copiesIn({}, 5), "an answer we can't read is not an empty inventory");
});
test("at most five pages, and it stops where Roblox's list ends", async () => { // breaks when one press reads somebody's whole inventory
  const asked = [], ask = (pages) => async (url, o) => { asked.push(url); return o.parse(pages(asked.length)); };
  assert.equal(await s.gotAt(ask((n) => ({ data: [], nextPageCursor: `c${n}` })), 1, { id: 5, type: 8 }), null);
  assert.equal(asked.length, 5); assert.match(asked[1], /\/users\/1\/inventory\/8\?limit=100&sortOrder=Desc&cursor=c1$/);
  asked.length = 0; assert.equal(await s.gotAt(ask(() => ({ data: [], nextPageCursor: null })), 1, { id: 5, type: 8 }), null); assert.equal(asked.length, 1);
  asked.length = 0; assert.equal(await s.gotAt(ask(() => ({ data: [], nextPageCursor: "same" })), 1, { id: 5, type: 8 }), null); assert.equal(asked.length, 2, "a list that turns in circles");
});
test("the previous price: off sale only, never the 0 and 1 that stand on retired items", () => { // breaks when an item on sale, or a placeholder, gets a price that was never asked
  assert.equal(p.wasPrice({ isOffSale: true, price: 75 }), 75); assert.equal(p.wasPrice({ priceStatus: "Off Sale", price: 75 }), 75);
  for (const d of [{ price: 75 }, { isOffSale: true, price: 1 }, { isOffSale: true, price: 0 }, { isOffSale: true }, { isOffSale: true, price: null }]) assert.equal(p.wasPrice(d), null, JSON.stringify(d));
  const now = Date.parse("2026-12-21T00:00:00Z"), on = (offSaleDeadline) => p.lastOnSale({ offSaleDeadline }, now);
  assert.equal(on("2026-01-02T00:00:00Z"), Date.parse("2026-01-02T00:00:00Z"));
  for (const v of ["2027-01-01T00:00:00Z", "0001-01-01T00:00:00Z", "x", null, undefined]) assert.equal(on(v), null, String(v));
});
test("every kind of attribute has one word of its own", () => { // breaks when a kind is dropped, or one kind of light or script gets another word
  const word = (className) => { const w = a.attributesIn([{ className, children: [] }]); assert.equal(w.length, 1, className); return w[0]; };
  const kinds = [["Beam"], ["Fire"], ["ParticleEmitter"], ["PointLight", "SpotLight", "SurfaceLight"], ["LocalScript", "ModuleScript", "Script"], ["Smoke"], ["Sound"], ["Sparkles"], ["Trail"]].map((names) => new Set(names.map(word)));
  for (const k of kinds) assert.equal(k.size, 1, [...k].join());
  assert.equal(new Set(kinds.flatMap((k) => [...k])).size, 9);
});
test("attributes from the names in the file, at any depth", () => { // breaks when it calls itself (a file can be 20,000 deep) or takes "ManuScript" for a script
  const n = (className, ...children) => ({ className, children });
  assert.equal(a.attributesIn([n("Accessory", n("Part", n("SpotLight"), n("ParticleEmitter"), n("ModuleScript")))]).length, 3, "three kinds");
  assert.equal(new Set(a.attributesIn([n("Part", n("SpotLight"), n("SpotLight"), n("Sound"))])).size, 2, "each once"); assert.deepEqual(a.attributesIn([n("Accessory", n("Part"), n("ManuScript"))]), []);
  let deep = n("Sound"); for (let i = 0; i < 20_000; i++) deep = n("Folder", deep);
  assert.equal(a.attributesIn([deep]).length, 1); assert.deepEqual(a.attributesIn([]), []);
  assert.equal(a.shopOnly({ saleLocationType: "ShopOnly" }), true); assert.equal(a.shopOnly({ saleLocation: { saleLocationType: "ShopOnly" } }), true); assert.equal(a.shopOnly({ saleLocation: null }), false);
});
