// The rules of the item pages. The first part is test/unit/itemextras.test.mjs from 0.8.0 with its assertions unchanged (stock and owned cards went to
// catalog-buying, the friends part is in friends.test.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = { ...await load("features/items/parse.shared.ts"), ...await load("features/items/recent.ts"), ...await load("features/items/files/kind.ts") };

test("path parsing", () => {
  assert.deepEqual(m.parseItemPath("/catalog/1028606/Red-Baseball-Cap"), { id: 1028606, type: "Asset" });
  assert.deepEqual(m.parseItemPath("/bundles/192/x"), { id: 192, type: "Bundle" });
  assert.deepEqual(m.parseItemPath("/de/catalog/5/x"), { id: 5, type: "Asset" });
  assert.equal(m.parseItemPath("/catalog"), null);
  assert.equal(m.parseItemPath("/catalog/abc"), null);
});
test("fee: floor of 70%, the fee is the rest", () => { // a price of 1 keeps 0, rounding would give 1
  assert.deepEqual(m.afterFee(1584, 70), { receive: 1108, fee: 476 });
  assert.deepEqual(m.afterFee(1, 70), { receive: 0, fee: 1 });
  assert.deepEqual(m.afterFee(7, 70), { receive: 4, fee: 3 });
  assert.deepEqual(m.afterFee(0, 70), { receive: 0, fee: 0 });
  assert.deepEqual(m.afterFee(-5, 70), { receive: 0, fee: 0 });
  for (const p of [10, 99, 100, 12345]) { const r = m.afterFee(p, 70); assert.equal(r.receive + r.fee, p); }
  assert.equal(m.parsePrice("1,584"), 1584);
  assert.equal(m.parsePrice(" 50 "), 50);
  assert.equal(m.parsePrice("-3"), null);
  assert.equal(m.parsePrice("1.5"), null);
  assert.equal(m.parsePrice(""), null);
});
test("price floor status", () => {
  assert.deepEqual(m.floorStatus(75, 75), { status: "at", diff: 0 });
  assert.deepEqual(m.floorStatus(100, 75), { status: "above", diff: 25 });
  assert.deepEqual(m.floorStatus(50, 75), { status: "below", diff: 25 });
});
test("price floor query", () => { // matches the production-tested shape
  assert.equal(m.priceFloorQuery({ assetType: 8 }, false), "collectibleItemType=2&creationType=1&isPbr=false&isBodysuit=false&assetType=8");
  assert.equal(m.priceFloorQuery({ bundleType: 1, itemRestrictions: ["Collectible"], isPBR: true }, true), "collectibleItemType=1&creationType=1&isPbr=true&isBodysuit=false&bundleType=1");
  assert.match(m.priceFloorQuery({ assetType: 8, taxonomy: [{ taxonomyName: "Heads" }] }, false), /assetType=2$/);
  assert.match(m.priceFloorQuery({ taxonomy: [{ taxonomyName: "Full Masks" }] }, false), /categoryId=full_mask/);
  assert.match(m.priceFloorQuery({ assetType: 8, taxonomy: [{ taxonomyName: "Bodysuit" }] }, false), /isBodysuit=true/);
  assert.equal(m.priceFloorQuery({}, false), null);
});
test("listed price", () => {
  assert.equal(m.listedPrice({ lowestPrice: 1584, price: 7 }), 1584);
  assert.equal(m.listedPrice({ price: 7 }), 7);
  assert.equal(m.listedPrice({}), null);
  assert.equal(m.currentPrice({ price: 7, priceStatus: "Off Sale" }), null);
  assert.equal(m.currentPrice({ price: 50, isOffSale: true }), null, "off sale, said the other way: the history must not keep a price");
  // two rows as Roblox sent them on 2026-12-22
  assert.equal(m.currentPrice({ price: 0, lowestResalePrice: 0, priceStatus: "No Resellers" }), null, "a sold-out Limited nobody sells is not free");
  assert.equal(m.currentPrice({ price: 7, lowestPrice: 1550, lowestResalePrice: 1550, isOffSale: true }), 1550, "a sold-out Limited people sell has a price");
  assert.equal(m.resalePrice({ lowestResalePrice: 0 }), null, "0 means nobody sells, not free");
});
test("inventory lookup + merge: the second scan fills the field the first lacked", () => {
  const inv = [{ itemId: 1, acquisitionTime: "2020-01-01T00:00:00Z" }, { itemId: 2, lastEquipTime: "2021-02-02T00:00:00Z" }];
  assert.equal(m.findInInventory(inv, 3), null);
  assert.deepEqual(m.mergeOwned(m.findInInventory(inv, 1), { itemId: 1, lastEquipTime: "2022-03-03T00:00:00Z" }), { acquired: "2020-01-01T00:00:00Z", lastEquipped: "2022-03-03T00:00:00Z" });
  assert.deepEqual(m.mergeOwned(null, null), {});
});
test("bundles", () => {
  const b = m.normalizeBundles({ data: [{ id: 192, name: "Korblox", items: [1, 2, 3], product: { priceInRobux: 17000, isForSale: true } }, { id: 5, name: "Gone", items: [], product: { priceInRobux: 10, isForSale: false } }, { id: 6, name: "NoProduct" }, { bad: 1 }] });
  assert.deepEqual(b, [{ id: 192, name: "Korblox", count: 3, price: 17000 }, { id: 5, name: "Gone", count: 0, price: null }, { id: 6, name: "NoProduct", count: 0, price: null }]);
  assert.deepEqual(m.normalizeBundles(null), []);
});
test("recently viewed: newest first, a repeat moves to the front, 30 at most, asset 5 and bundle 5 are different items", () => {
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
});
test("price change", () => {
  assert.deepEqual(m.priceChange(100, 80), { kind: "cheaper", diff: 20 });
  assert.deepEqual(m.priceChange(80, 100), { kind: "pricier", diff: 20 });
  assert.equal(m.priceChange(80, 80).kind, "same");
  assert.equal(m.priceChange(80, null).kind, "offSale");
  assert.equal(m.priceChange(null, 80).kind, "backOnSale");
  assert.equal(m.priceChange(null, null).kind, "same");
});
test("the item in a card's link", () => {
  assert.deepEqual(m.cardItem("https://www.roblox.com/catalog/109855952672286/Heavy-Tactical-Vest"), { type: "Asset", id: 109855952672286 });
  assert.deepEqual(m.cardItem("/bundles/192/Korblox"), { type: "Bundle", id: 192 });
  assert.deepEqual(m.cardItem("/de/catalog/5/x"), { type: "Asset", id: 5 }); assert.deepEqual(m.cardItem("//www.roblox.com/catalog/5/x"), { type: "Asset", id: 5 });
  assert.equal(m.cardItem("/catalog?Category=11"), null);
  assert.equal(m.cardItem("/games/5/x"), null);
  assert.equal(m.cardItem(""), null);
  assert.equal(m.itemKey({ type: "Bundle", id: 3 }), "Bundle:3");
});
test("what has a model file, and its name", () => {
  assert.equal(m.isModelType(8), true);
  assert.equal(m.isModelType(12), true);
  assert.equal(m.isModelType(1), false, "images are not models");
  assert.equal(m.isModelType(3), false, "audio");
  assert.equal(m.isModelType(0), false);
  assert.equal(m.fileName('Red: "Cap"/v2', 1, false), "Red Cap v2.rbxm");
  assert.equal(m.fileName("", 9, true), "asset-9.rbxmx");
});
test("facts of an asset: updated, created, sales", () => {
  const facts = m.assetFacts({ Created: "2007-05-30T07:25:25.51Z", Updated: "2016-11-16T20:10:01.413Z", Sales: 0, AssetTypeId: 8 });
  assert.deepEqual(facts, { updated: "2016-11-16T20:10:01.413Z", created: "2007-05-30T07:25:25.51Z", sales: null, typeId: 8 });
  assert.equal(m.assetFacts({ Sales: 42 }).sales, 42);
  assert.equal(m.assetFacts(null).typeId, null);
  assert.equal(m.wasUpdated("2020-01-01T00:00:00Z", "2020-01-01T00:00:30Z"), false, "same minute");
  assert.equal(m.wasUpdated("2020-01-01T00:00:00Z", "2021-01-01T00:00:00Z"), true);
  assert.equal(m.wasUpdated("2020-01-01T00:00:00Z", null), false);
});
test("versions of an asset", () => {
  const v = m.parseVersions({ data: [{ assetVersionNumber: 1, created: "2020-01-01T00:00:00Z", isPublished: true }, { AssetVersionNumber: 3, Created: "x" }, { assetVersionNumber: 0 }], nextPageCursor: "c2" });
  assert.deepEqual(v, { list: [{ n: 3, created: "", published: null }, { n: 1, created: "2020-01-01T00:00:00Z", published: true }], next: "c2" });
  assert.deepEqual(m.parseVersions({}), { list: [], next: null });
});
test("sale timer", () => {
  const NOW = Date.parse("2026-12-16T12:00:00Z");
  assert.equal(m.remainingText(3 * 86400_000 + 4 * 3600_000 + 59_000), "3 days");
  assert.equal(m.remainingText(47 * 3600_000), "47 hours");
  assert.equal(m.remainingText(3600_000 + 12 * 60_000), "1 hour");
  assert.equal(m.remainingText(9 * 60_000), "9 minutes");
  assert.equal(m.remainingText(30_000), "under a minute");
  assert.equal(m.remainingText(-5), "under a minute");
  assert.equal(m.saleTimer({ offSaleDeadline: "2026-12-19T16:00:00Z" }, NOW).text, "3 days");
  assert.equal(m.saleTimer({ offSaleDeadline: "2026-12-01T00:00:00Z" }, NOW), null, "a deadline in the past is not a timer");
  assert.equal(m.saleTimer({ offSaleDeadline: null }, NOW), null);
  assert.equal(m.saleTimer({}, NOW), null);
  assert.equal(m.saleTimer({ offSaleDeadline: "soon" }, NOW), null);
});
test("the price of an item you own", () => {
  assert.equal(m.ownedPrice({ owned: true, price: 75 }), 75);
  assert.equal(m.ownedPrice({ owned: true, price: 0 }), 0);
  assert.equal(m.ownedPrice({ owned: false, price: 75 }), null, "only items you own hide their price");
  assert.equal(m.ownedPrice({ owned: true, price: 75, priceStatus: "Off Sale" }), null);
  assert.equal(m.ownedPrice({ owned: true, price: 75, isOffSale: true }), null);
  assert.equal(m.ownedPrice({ owned: true }), null);
});
test("RAP after a sale", () => {
  assert.equal(m.rapAfter(1000, 500), 950, "RAP moves a tenth of the way to the price");
  assert.equal(m.rapAfter(1000, 1500), 1050);
  assert.equal(m.rapAfter(0, 500), null, "no RAP, no estimate");
  assert.equal(m.rapAfter(1000, 0), null);
});
test("sold in: the games", () => {
  assert.deepEqual(m.soldInUniverses({ saleLocation: { universeIds: [5, 6, 5, "x", -1], enabledUniverseIds: [7, 6] } }), [7, 6, 5]);
  assert.deepEqual(m.soldInUniverses({ saleLocation: { universeIds: Array.from({ length: 20 }, (_, i) => i + 1) } }).length, 8, "capped");
  assert.deepEqual(m.soldInUniverses({}), []);
  assert.deepEqual(m.soldInUniverses(null), []);
  assert.deepEqual(m.parseGames({ data: [{ id: 6, name: "B", rootPlaceId: 60 }, { id: 5, name: "A", rootPlaceId: 50 }, { id: 9, name: "", rootPlaceId: 90 }] }, [5, 6, 9, 11]),
    [{ id: 5, name: "A", placeId: 50 }, { id: 6, name: "B", placeId: 60 }], "asked order; rows without a name or page are dropped");
});

// ── new ──
test("a seller never sees 1 Robux too little or too much", () => { // breaks with price * 0.7 (143 prices, 90 is the first) and with rounding (101 at 50%)
  assert.deepEqual([m.afterFee(90, 70), m.afterFee(101, 50)], [{ receive: 63, fee: 27 }, { receive: 50, fee: 51 }]);
  for (const share of [50, 70]) for (let p = 0; p <= 10_000; p++) assert.equal(m.afterFee(p, share).receive, Number((BigInt(p) * BigInt(share)) / 100n), `price ${p} at ${share}%`);
});
test("a resold Limited pays 70% when Roblox made it, 50% when the community did", () => { // breaks when the maker or the kind of Limited is not looked at
  const share = (kind, creatorType, creatorTargetId) => m.resaleShare(m.parseDetails({ id: 5, itemRestrictions: [kind], creatorType, creatorTargetId }));
  assert.deepEqual([share("Collectible", "User", 7), share("Collectible", "Group", 7), share("Collectible", "User", 1)], [50, 50, 70]);
  assert.equal(share("Collectible", "Group", 1), 50, "community number 1 is not Roblox"); assert.equal(share("Collectible"), 50, "maker unknown: never promise too much");
  assert.deepEqual([share("Limited", "User", 1), share("LimitedUnique", "User", 1)], [70, 70]);
});
test("an answer with a price we can't read is refused", () => { // breaks when a wrong shape becomes "free" or "off sale"
  assert.equal(m.parseDetails({ id: 5, price: "100" }), null);
  assert.equal(m.parseDetails({ id: 5, lowestResalePrice: -1 }), null);
  assert.equal(m.parseDetails({ price: 5 }), null);
  assert.equal(m.parseDetails(null), null);
  assert.throws(() => m.oneItem({ errors: [] }));
  assert.equal(m.parseDetails({ id: 5, price: null, owned: "yes" }).owned, false);
  assert.equal(m.parseDetails({ id: 5, collectibleItemId: "../x" }).collectibleItemId, null, "it goes into an address");
  assert.deepEqual([...m.manyItems({ data: [{ id: 1, itemType: "Asset" }, { id: 1, itemType: "Bundle" }, { id: "x" }] }).keys()], ["Asset:1", "Bundle:1"]);
  assert.throws(() => m.manyItems({}));
});
test("versions: the creator, or owner and admin of the community", () => { // breaks when the rank check moves
  const roles = (rank) => ({ data: [{ group: { id: 7 }, role: { rank } }] });
  assert.equal(m.mayEdit({ id: 1, type: "User" }, 1, null), true);
  assert.equal(m.mayEdit({ id: 1, type: "User" }, 2, null), false);
  assert.equal(m.mayEdit({ id: 7, type: "Group" }, 1, roles(254)), true);
  assert.equal(m.mayEdit({ id: 7, type: "Group" }, 1, roles(253)), false);
  assert.equal(m.mayEdit({ id: 8, type: "Group" }, 1, roles(255)), false, "another community");
  assert.equal(m.mayEdit({ id: 7, type: "User" }, null, null), false, "signed out");
  assert.deepEqual(m.assetCreator({ Creator: { CreatorTargetId: 7, CreatorType: "Group" } }), { id: 7, type: "Group" });
  assert.equal(m.assetCreator({}), null);
});
test("an inventory answer we can't read is an error, not an empty inventory", () => {
  assert.throws(() => m.parseInventoryPage({}));
  assert.deepEqual(m.parseInventoryPage({ avatarInventoryItems: [{ itemId: 5, acquisitionTime: "x" }], nextPageToken: "n" }), { items: [{ itemId: 5, acquisitionTime: undefined, lastEquipTime: undefined }], next: "n" });
});
test("links", () => {
  assert.equal(m.itemHref({ type: "Bundle", id: 3 }, "A & B!"), "/bundles/3/A-B");
  assert.match(m.itemHref({ type: "Asset", id: 3 }, "帽子"), /^\/catalog\/3\/[\w-]+$/, "never an empty name part");
  assert.equal(m.cardItem("https://x.example/catalog/5/x")?.id, 5); // only the path counts: the link we draw is always relative
});
test("an id is a safe whole number above 0, or 1 to 20 digits as text", () => {
  for (const v of [5, "5", "0".repeat(19) + "5"]) assert.equal(m.posId(v), 5);
  for (const v of ["", "+5", "5 ", "1e3", "5.0", "0", "0".repeat(20) + "5", "9".repeat(20), 0, -5, 1.5, 2 ** 53, NaN, null, true, [5]]) assert.equal(m.posId(v), null, String(v));
});
