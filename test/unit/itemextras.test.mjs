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

// ── moved from btrextras.test.mjs: catalog cards, File row, Updated / Sales ──
assert.deepEqual(m.cardItem("https://www.roblox.com/catalog/109855952672286/Heavy-Tactical-Vest"), { type: "Asset", id: 109855952672286 });
assert.deepEqual(m.cardItem("/bundles/192/Korblox"), { type: "Bundle", id: 192 });
assert.deepEqual(m.cardItem("/de/catalog/5/x"), { type: "Asset", id: 5 });
assert.equal(m.cardItem("/catalog?Category=11"), null);
assert.equal(m.cardItem("/games/5/x"), null);
assert.equal(m.cardItem(""), null);
assert.equal(m.itemKey({ type: "Bundle", id: 3 }), "Bundle:3");

// ── owned ───────────────────────────────────────────────────────────────────
assert.equal(m.ownedFromBatch({ data: [{ id: 1, itemType: "Asset", price: 5 }] }), null, "no flag at all -> ask per item");
assert.deepEqual([...m.ownedFromBatch({ data: [{ id: 1, itemType: "Asset", owned: true }, { id: 2, itemType: "Bundle", owned: false }, { id: "x", owned: true }] })], [["Asset:1", true], ["Bundle:2", false]]);
assert.equal(m.ownedFromBatch(null), null);
const raw = m.writeOwnedCache({ "Asset:1": true }, new Map([["Bundle:2", false]]), 10, 1000);
assert.deepEqual(m.readOwnedCache(raw, 10, 2000), { "Asset:1": true, "Bundle:2": false });
assert.deepEqual(m.readOwnedCache(raw, 11, 2000), {}, "another account never sees it");
assert.deepEqual(m.readOwnedCache(raw, 10, 1000 + 11 * 60_000), {}, "expired after 10 minutes");
assert.deepEqual(m.readOwnedCache("{bad", 10, 0), {});
assert.deepEqual(m.readOwnedCache(JSON.stringify({ uid: 10, at: 0, v: { "Asset:1": "yes", "<img>": true, "Asset:2": true } }), 10, 1), { "Asset:2": true });
const many = new Map(Array.from({ length: 30 }, (_, i) => [`Asset:${i + 1}`, true]));
assert.equal(Object.keys(JSON.parse(m.writeOwnedCache({}, many, 1, 0, 10)).v).length, 10, "capped");

// ── item page ───────────────────────────────────────────────────────────────
assert.equal(m.isModelType(8), true);
assert.equal(m.isModelType(12), true);
assert.equal(m.isModelType(1), false, "images are not models");
assert.equal(m.isModelType(3), false, "audio");
assert.equal(m.isModelType(0), false);
assert.equal(m.downloadUrl(5), "https://assetdelivery.roblox.com/v1/asset/?id=5");
assert.equal(m.downloadUrl(5, 3), "https://assetdelivery.roblox.com/v1/asset/?id=5&version=3");
assert.equal(m.fileName('Red: "Cap"/v2', 1, false), "Red Cap v2.rbxm");
assert.equal(m.fileName("", 9, true), "asset-9.rbxmx");
const facts = m.assetFacts({ Created: "2007-05-30T07:25:25.51Z", Updated: "2016-11-16T20:10:01.413Z", Sales: 0, AssetTypeId: 8 });
assert.deepEqual(facts, { updated: "2016-11-16T20:10:01.413Z", created: "2007-05-30T07:25:25.51Z", sales: null, typeId: 8 });
assert.equal(m.assetFacts({ Sales: 42 }).sales, 42);
assert.equal(m.assetFacts(null).typeId, null);
assert.equal(m.wasUpdated("2020-01-01T00:00:00Z", "2020-01-01T00:00:30Z"), false, "same minute");
assert.equal(m.wasUpdated("2020-01-01T00:00:00Z", "2021-01-01T00:00:00Z"), true);
assert.equal(m.wasUpdated("2020-01-01T00:00:00Z", null), false);
const v = m.parseVersions({ data: [{ assetVersionNumber: 1, created: "2020-01-01T00:00:00Z", isPublished: true }, { AssetVersionNumber: 3, Created: "x" }, { assetVersionNumber: 0 }], nextPageCursor: "c2" });
assert.deepEqual(v, { list: [{ n: 3, created: "", published: null }, { n: 1, created: "2020-01-01T00:00:00Z", published: true }], next: "c2" });
assert.deepEqual(m.parseVersions({}), { list: [], next: null });

// ── WP2: sale timer, owned price, stock, RAP tip, sold-in, friends ──
const NOW = Date.parse("2026-12-16T12:00:00Z");
assert.equal(m.remainingText(3 * 86400_000 + 4 * 3600_000 + 59_000), "3d 4h");
assert.equal(m.remainingText(5 * 3600_000 + 12 * 60_000), "5h 12m");
assert.equal(m.remainingText(9 * 60_000), "9m");
assert.equal(m.remainingText(30_000), "under a minute");
assert.equal(m.remainingText(-5), "under a minute");
assert.equal(m.saleTimer({ offSaleDeadline: "2026-12-19T16:00:00Z" }, NOW).text, "3d 4h");
assert.equal(m.saleTimer({ offSaleDeadline: "2026-12-01T00:00:00Z" }, NOW), null, "a deadline in the past is not a timer");
assert.equal(m.saleTimer({ offSaleDeadline: null }, NOW), null);
assert.equal(m.saleTimer({}, NOW), null);
assert.equal(m.saleTimer({ offSaleDeadline: "soon" }, NOW), null);

assert.equal(m.ownedPrice({ owned: true, price: 75 }), 75);
assert.equal(m.ownedPrice({ owned: true, price: 0 }), 0);
assert.equal(m.ownedPrice({ owned: false, price: 75 }), null, "only items you own hide their price");
assert.equal(m.ownedPrice({ owned: true, price: 75, priceStatus: "Off Sale" }), null);
assert.equal(m.ownedPrice({ owned: true, price: 75, isOffSale: true }), null);
assert.equal(m.ownedPrice({ owned: true }), null);

const lim = { itemRestrictions: ["Collectible"], unitsAvailableForConsumption: 12, totalQuantity: 500 };
assert.deepEqual(m.leftCount(lim), { left: 12, total: 500 });
assert.equal(m.leftCount({ ...lim, itemRestrictions: [] }), null, "not limited");
assert.equal(m.leftCount({ ...lim, unitsAvailableForConsumption: 900 }), null, "more left than made is nonsense");
assert.equal(m.leftCount({ ...lim, totalQuantity: null }), null);
assert.equal(m.leftText({ left: 12, total: 500 }), "12 left");
assert.equal(m.leftText({ left: 1234, total: 5000 }), "1,234 left");
assert.equal(m.leftText({ left: 0, total: 500 }), "Sold out");
const lb = m.leftFromBatch({ data: [{ id: 1, itemType: "Asset", ...lim }, { id: 2, itemType: "Bundle", itemRestrictions: [] }, { id: 3, itemType: "Bundle", ...lim }] });
assert.deepEqual([...lb.keys()], ["Asset:1", "Bundle:3"]);
assert.equal(m.leftFromBatch(null).size, 0);

assert.equal(m.rapAfter(1000, 500), 950, "RAP moves a tenth of the way to the price");
assert.equal(m.rapAfter(1000, 1500), 1050);
assert.equal(m.rapAfter(0, 500), null, "no RAP, no estimate");
assert.equal(m.rapAfter(1000, 0), null);

assert.deepEqual(m.soldInUniverses({ saleLocation: { universeIds: [5, 6, 5, "x", -1], enabledUniverseIds: [7, 6] } }), [7, 6, 5]);
assert.deepEqual(m.soldInUniverses({ saleLocation: { universeIds: Array.from({ length: 20 }, (_, i) => i + 1) } }).length, 8, "capped");
assert.deepEqual(m.soldInUniverses({}), []);
assert.deepEqual(m.soldInUniverses(null), []);
assert.deepEqual(m.parseGames({ data: [{ id: 6, name: "B", rootPlaceId: 60 }, { id: 5, name: "A", rootPlaceId: 50 }, { id: 9, name: "", rootPlaceId: 90 }] }, [5, 6, 9, 11]),
  [{ id: 5, name: "A", placeId: 50 }, { id: 6, name: "B", placeId: 60 }], "asked order; rows without a name or page are dropped");

assert.equal(m.friendsOwnText(0), "No friend owns this", "a finished check with no owners still answers");
assert.equal(m.friendsOwnText(1), "1 friend owns this");
assert.equal(m.friendsOwnText(1234), "1,234 friends own this");
assert.equal(m.friendsOwnSub({ owners: [{ id: 1, name: "A" }, { id: 2, name: "B" }], checked: 10, total: 10 }), "A, B.");
assert.equal(m.friendsOwnSub({ owners: [1, 2, 3, 4, 5].map((i) => ({ id: i, name: "n" + i })), checked: 100, total: 143 }), "n1, n2, n3 and 2 more. Checked 100 of 143 friends (private inventories cannot be seen).");
assert.equal(m.friendsOwnSub({ owners: [], checked: 40, total: 40 }), "", "no names, all checked: nothing to add");
assert.equal(m.friendsOwnSub({ owners: [{ id: 1, name: "A" }], checked: 8, total: 143, stopped: true }), "A. Checked 8 of 143 friends (private inventories cannot be seen). Roblox asked us to slow down, so the rest were not checked.");
assert.equal(m.pickFriends(Array.from({ length: 250 }, (_, i) => i)).length, 100);
const fo = { owners: [{ id: 1, name: "A" }], checked: 3, total: 4 };
const fraw = m.writeFriendsCache(null, 10, "Asset:1", fo, 1000);
assert.deepEqual(m.readFriendsCache(fraw, 10, "Asset:1", 2000), fo);
assert.equal(m.readFriendsCache(fraw, 11, "Asset:1", 2000), null, "another account never sees it");
assert.equal(m.readFriendsCache(fraw, 10, "Asset:2", 2000), null);
assert.equal(m.readFriendsCache(fraw, 10, "Asset:1", 1000 + 11 * 60_000), null, "expired after 10 minutes");
assert.equal(m.readFriendsCache("{bad", 10, "Asset:1", 0), null);
// each entry expires on its own clock: writing a new item must not make an old answer look fresh
const f2 = m.writeFriendsCache(fraw, 10, "Asset:2", fo, 1000 + 9 * 60_000);
assert.equal(m.readFriendsCache(f2, 10, "Asset:1", 1000 + 11 * 60_000), null);
assert.deepEqual(m.readFriendsCache(f2, 10, "Asset:2", 1000 + 11 * 60_000), fo);
let big = null; for (let i = 0; i < 60; i++) big = m.writeFriendsCache(big, 10, "Asset:" + i, fo, 5);
assert.equal(Object.keys(JSON.parse(big).v).length, 40, "capped, oldest dropped");

console.log("itemextras unit tests: PASS");
