import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/itemextras.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// path parsing
assert.deepEqual(m.parseItemPath("/catalog/1028606/Red-Baseball-Cap"), { id: 1028606, type: "Asset" });
assert.deepEqual(m.parseItemPath("/bundles/192/x"), { id: 192, type: "Bundle" });
assert.deepEqual(m.parseItemPath("/de/catalog/5/x"), { id: 5, type: "Asset" });
assert.equal(m.parseItemPath("/catalog"), null);
assert.equal(m.parseItemPath("/catalog/abc"), null);

// fee: floor of 70%, fee is the remainder (a price of 1 keeps 0, rounding would give 1)
assert.deepEqual(m.afterFee(1584), { receive: 1108, fee: 476 });
assert.deepEqual(m.afterFee(1), { receive: 0, fee: 1 });
assert.deepEqual(m.afterFee(7), { receive: 4, fee: 3 });
assert.deepEqual(m.afterFee(0), { receive: 0, fee: 0 });
assert.deepEqual(m.afterFee(-5), { receive: 0, fee: 0 });
for (const p of [10, 99, 100, 12345]) { const r = m.afterFee(p); assert.equal(r.receive + r.fee, p); }
assert.equal(m.parsePrice("1,584"), 1584);
assert.equal(m.parsePrice(" 50 "), 50);
assert.equal(m.parsePrice("-3"), null);
assert.equal(m.parsePrice("1.5"), null);
assert.equal(m.parsePrice(""), null);

// price floor status
assert.deepEqual(m.floorStatus(75, 75), { status: "at", diff: 0 });
assert.deepEqual(m.floorStatus(100, 75), { status: "above", diff: 25 });
assert.deepEqual(m.floorStatus(50, 75), { status: "below", diff: 25 });

// price floor query (matches the production-tested shape)
assert.equal(m.priceFloorQuery({ assetType: 8 }, false), "collectibleItemType=2&creationType=1&isPbr=false&isBodysuit=false&assetType=8");
assert.equal(m.priceFloorQuery({ bundleType: 1, itemRestrictions: ["Collectible"], isPBR: true }, true), "collectibleItemType=1&creationType=1&isPbr=true&isBodysuit=false&bundleType=1");
assert.match(m.priceFloorQuery({ assetType: 8, taxonomy: [{ taxonomyName: "Heads" }] }, false), /assetType=2$/);
assert.match(m.priceFloorQuery({ taxonomy: [{ taxonomyName: "Full Masks" }] }, false), /categoryId=full_mask/);
assert.match(m.priceFloorQuery({ assetType: 8, taxonomy: [{ taxonomyName: "Bodysuit" }] }, false), /isBodysuit=true/);
assert.equal(m.priceFloorQuery({}, false), null);

// listed price
assert.equal(m.listedPrice({ lowestPrice: 1584, price: 7 }), 1584);
assert.equal(m.listedPrice({ price: 7 }), 7);
assert.equal(m.listedPrice({}), null);
assert.equal(m.currentPrice({ price: 7, priceStatus: "Off Sale" }), null);

// inventory lookup + merge (second scan fills the field the first lacked)
const inv = [{ itemId: 1, acquisitionTime: "2020-01-01T00:00:00Z" }, { itemId: 2, lastEquipTime: "2021-02-02T00:00:00Z" }];
assert.equal(m.findInInventory(inv, 3), null);
assert.deepEqual(m.mergeOwned(m.findInInventory(inv, 1), { itemId: 1, lastEquipTime: "2022-03-03T00:00:00Z" }), { acquired: "2020-01-01T00:00:00Z", lastEquipped: "2022-03-03T00:00:00Z" });
assert.deepEqual(m.mergeOwned(null, null), {});

// relative time
const now = Date.parse("2026-12-15T12:00:00Z");
assert.equal(m.agoText("2026-12-15T11:59:30Z", now), "just now");
assert.equal(m.agoText("2026-12-15T10:00:00Z", now), "2 hours ago");
assert.equal(m.agoText("2026-12-14T11:00:00Z", now), "1 day ago");
assert.equal(m.agoText("2024-12-15T12:00:00Z", now), "2 years ago");
assert.equal(m.agoText("garbage", now), "unknown");

// bundles
const b = m.normalizeBundles({ data: [{ id: 192, name: "Korblox", items: [1, 2, 3], product: { priceInRobux: 17000, isForSale: true } }, { id: 5, name: "Gone", items: [], product: { priceInRobux: 10, isForSale: false } }, { id: 6, name: "NoProduct" }, { bad: 1 }] });
assert.deepEqual(b, [{ id: 192, name: "Korblox", count: 3, price: 17000 }, { id: 5, name: "Gone", count: 0, price: null }, { id: 6, name: "NoProduct", count: 0, price: null }]);
assert.deepEqual(m.normalizeBundles(null), []);

// recently viewed: newest first, dedupe moves to front, cap 30, asset 5 and bundle 5 are different items
let list = [];
for (let i = 1; i <= 35; i++) list = m.pushRecent(list, { id: i, type: "Asset", name: "n" + i, price: i, at: i });
assert.equal(list.length, 30);
assert.equal(list[0].id, 35); assert.equal(list[29].id, 6);
list = m.pushRecent(list, { id: 10, type: "Asset", name: "n10", price: 99, at: 100 });
assert.equal(list.length, 30); assert.equal(list[0].id, 10); assert.equal(list[0].price, 99);
assert.equal(list.filter((e) => e.id === 10).length, 1);
list = m.pushRecent(list, { id: 10, type: "Bundle", name: "b10", price: null, at: 101 });
assert.equal(list.filter((e) => e.id === 10).length, 2);
assert.equal(m.removeRecent(list, 10, "Bundle").length, 29);
assert.equal(m.removeRecent(list, 10, "Bundle").some((e) => e.type === "Bundle"), false);
assert.equal(m.sanitizeRecent("x").length, 0);
assert.equal(m.sanitizeRecent([{ id: 1, type: "Asset", name: "a", price: "x", at: 1 }, { id: "z" }, null])[0].price, undefined);
assert.equal(m.sanitizeRecent([{ id: 1, type: "Asset", name: "a", price: null, at: 1 }])[0].price, null);
assert.equal(m.sanitizeRecent([{ id: 1, type: "Asset", name: "a", price: 3, at: 1 }, { id: "z" }, null]).length, 1);

// price change
assert.deepEqual(m.priceChange(100, 80), { kind: "cheaper", diff: 20 });
assert.deepEqual(m.priceChange(80, 100), { kind: "pricier", diff: 20 });
assert.equal(m.priceChange(80, 80).kind, "same");
assert.equal(m.priceChange(80, null).kind, "offSale");
assert.equal(m.priceChange(null, 80).kind, "backOnSale");
assert.equal(m.priceChange(null, null).kind, "same");

console.log("itemextras unit tests: PASS");
