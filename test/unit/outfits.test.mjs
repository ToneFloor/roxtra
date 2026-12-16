import assert from "node:assert/strict";
import * as esbuild from "esbuild";
// OUTFIT_SRC lets a deliberately broken copy be run to prove these tests can fail.
const src = process.env.OUTFIT_SRC ?? "src/shared/outfitMath.ts";
const out = await esbuild.build({ entryPoints: [src], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// Rows shaped like real catalog.roblox.com/v1/catalog/items/details answers (probed 2026-12-15).
const jeans = { id: 1, price: 5, lowestPrice: 5, lowestResalePrice: 0 };                                       // on sale 5
const free = { id: 2, price: 0, lowestPrice: 0, lowestResalePrice: 0, priceStatus: "Free" };                    // really free
const offTorso = { id: 3, isOffSale: true };                                                                    // no price at all
const offZero = { id: 4, price: 0, isOffSale: true, itemRestrictions: [] };                                     // off sale carrying price 0
const hardHat = { id: 5, price: 0, lowestPrice: 900, lowestResalePrice: 900, itemRestrictions: ["Limited"], isOffSale: true };
const cap = { id: 6, price: 7, lowestPrice: 1584, lowestResalePrice: 1584, itemRestrictions: ["Limited"], isOffSale: true };
const limNoListing = { id: 7, price: 0, lowestPrice: 0, lowestResalePrice: 0, itemRestrictions: ["LimitedUnique"], isOffSale: true };
const limShopCheaper = { id: 8, price: 100, lowestResalePrice: 250, itemRestrictions: ["Limited"], isOffSale: false };
const legacyNoStatus = { id: 9 }; // old row: no price, no status

// ── classify ──
assert.deepEqual(m.classify(jeans), { kind: "onsale", price: 5 });
assert.deepEqual(m.classify(free), { kind: "free", price: 0 });
assert.deepEqual(m.classify(offTorso), { kind: "offsale", price: null });
// FAILING-CASE GUARD: an off-sale row with price 0 must never become "free"
assert.deepEqual(m.classify(offZero), { kind: "offsale", price: null });
assert.deepEqual(m.classify(hardHat), { kind: "limited", price: 900 });
// the Roblox shop price of a Limited that is off sale (7) must not be used: resale (1584) is the real cost
assert.deepEqual(m.classify(cap), { kind: "limited", price: 1584 });
assert.deepEqual(m.classify(limNoListing), { kind: "limited", price: null });
assert.deepEqual(m.classify(limShopCheaper), { kind: "limited", price: 100 }); // shop still sells it, cheaper than resale
assert.deepEqual(m.classify(legacyNoStatus), { kind: "offsale", price: null });
assert.deepEqual(m.classify(undefined), { kind: "unknown", price: null });
assert.deepEqual(m.classify({ id: 10, priceStatus: "Off Sale" }), { kind: "offsale", price: null });
assert.deepEqual(m.classify({ id: 11, price: 0, isOffSale: false }), { kind: "free", price: 0 }); // explicit 0 while on sale

// ── summarizeCost ──
const A = (id, typeId = 8) => ({ id, name: "n" + id, assetType: { id: typeId, name: "t" } });
const det = new Map([jeans, free, offTorso, offZero, hardHat, cap, limNoListing, limShopCheaper].map((d) => [d.id, d]));
let s = m.summarizeCost([A(1), A(2), A(3), A(4), A(5), A(6)], det);
assert.equal(s.onSaleTotal, 5);
assert.equal(s.limitedTotal, 900 + 1584);
assert.equal(s.total, 5 + 900 + 1584);
assert.equal(s.counts.free, 1, "only the genuinely free item may count as free");
assert.equal(s.counts.offSale, 2);
assert.equal(s.counts.onSale, 1);
assert.equal(s.counts.limited, 2);
assert.equal(s.exact, false);
assert.equal(m.costLabel(s), "R$ 2,489+");

// unknown ids (item not returned by the catalog) are not free and not priced
s = m.summarizeCost([A(1), A(99)], det);
assert.equal(s.total, 5);
assert.equal(s.counts.unknown, 1);
assert.equal(s.counts.free, 0);
assert.equal(s.exact, false);

// everything priced = exact, no "+"
s = m.summarizeCost([A(1), A(2), A(5)], det);
assert.equal(s.exact, true);
assert.equal(m.costLabel(s), "R$ 905");

// duplicates counted once; body parts (asset types 27-31) ignored
s = m.summarizeCost([A(1), A(1), A(3, 27), A(1, 8)], det);
assert.equal(s.n, 1);
assert.equal(s.total, 5);
assert.equal(s.counts.offSale, 0);

// Limited without any listing is noted, adds nothing, and makes the total a lower bound
s = m.summarizeCost([A(7), A(1)], det);
assert.equal(s.total, 5);
assert.equal(s.counts.limitedNoPrice, 1);
assert.equal(s.exact, false);
assert.match(m.costBreakdown(s), /1 Limited with no listing/);

// nothing priceable: never "R$ 0" (that would read as free)
s = m.summarizeCost([A(3), A(99)], det);
assert.equal(s.total, 0);
assert.equal(m.costLabel(s), "", "nothing priced: no label at all (not \"R$ 0\", not a message)");
assert.equal(m.costLabel(m.summarizeCost([A(2)], det)), "R$ 0", "a genuinely free outfit is R$ 0");

// empty
s = m.summarizeCost([], new Map());
assert.equal(s.total, 0);
assert.equal(s.exact, true);
assert.equal(m.costBreakdown(s), "No priced items");

// ── diff ──
const d = m.diffAssets([A(1), A(2), A(3)], [A(2), A(3), A(4)]);
assert.deepEqual(d.onlyOutfit.map((a) => a.id), [1]);
assert.deepEqual(d.onlyWorn.map((a) => a.id), [4]);
assert.equal(d.shared, 2);
const same = m.diffAssets([A(1)], [A(1)]);
assert.equal(same.onlyOutfit.length + same.onlyWorn.length, 0);

// ── filter ──
const outfits = [{ id: 1, name: "Casual Friday" }, { id: 2, name: "Formal" }, { id: 3, name: "Beach" }];
const items = new Map([[2, [{ id: 555, name: "Black Tuxedo" }]], [3, [{ id: 777, name: "Straw Hat" }]]]);
assert.deepEqual(m.filterOutfits(outfits, "", items).map((o) => o.id), [1, 2, 3]);
assert.deepEqual(m.filterOutfits(outfits, "friday", items).map((o) => o.id), [1]);
assert.deepEqual(m.filterOutfits(outfits, "TUXEDO", items).map((o) => o.id), [2]);
assert.deepEqual(m.filterOutfits(outfits, "777", items).map((o) => o.id), [3]);
assert.deepEqual(m.filterOutfits(outfits, "tuxedo", new Map()).map((o) => o.id), [], "no item match when details are not loaded");
assert.deepEqual(m.filterOutfits(outfits, "nothing-like-this", items), []);

// ── exports ──
assert.equal(m.assetIdList([A(3), A(3), A(4)]), "3\n4");
assert.equal(m.itemListText([{ id: 9, name: "Cap", assetType: { id: 8, name: "Hat" } }]), "Cap [Hat] https://www.roblox.com/catalog/9");
assert.deepEqual(m.openAllUrls([A(1), A(2, 27), A(1), A(3)]), ["https://www.roblox.com/catalog/1", "https://www.roblox.com/catalog/3"]);
assert.equal(m.openAllUrls(Array.from({ length: 40 }, (_, i) => A(i + 1))).length, 25);
assert.equal(m.isOpenableCatalogUrl("https://www.roblox.com/catalog/123"), true);
assert.equal(m.isOpenableCatalogUrl("https://evil.example/catalog/123"), false);
assert.equal(m.isOpenableCatalogUrl("https://www.roblox.com/catalog/123/../../x"), false);
assert.equal(m.isOpenableCatalogUrl("javascript:alert(1)"), false);

// ── scale ──
assert.equal(m.scaleLabel({ height: 1.05, width: 0.9, head: 1, depth: 1, proportion: 0.5, bodyType: 0 }),
  "Height 105% · Width 90% · Head 100% · Proportions 50% · Body type 0%");
assert.equal(m.scaleLabel(null), "");

console.log("outfits.test: all passed");
