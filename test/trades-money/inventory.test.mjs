// Ported from test/unit/inventory.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
import assert from "node:assert/strict";
const m = await old("inventory");

// ── routing ──
assert.deepEqual(m.parsePath("/users/3/inventory/"), { uid: 3, mode: "inventory" });
assert.deepEqual(m.parsePath("/users/261/favorites"), { uid: 261, mode: "favorites" });
assert.deepEqual(m.parsePath("/users/12/inventory/something"), { uid: 12, mode: "inventory" });
assert.equal(m.parsePath("/users/friends"), null);
assert.deepEqual([m.parsePath("/users/inventory", 5), m.parsePath("/de/users/favorites/", 5), m.parsePath("/users/3/inventory", 5), m.parsePath("/users/inventory")], [{ uid: 5, mode: "inventory" }, { uid: 5, mode: "favorites" }, { uid: 3, mode: "inventory" }, null], "Roblox's menu leads to your own one, without a number");
assert.equal(m.parsePath("/users/abc/inventory"), null, "non numeric id");
assert.equal(m.parsePath("/users/12/profile"), null);
assert.equal(m.parsePath("/users/12/inventoryx"), null, "must be a whole path segment");
assert.equal(m.parsePath("/users/0/inventory"), null, "id 0 is not a user");
assert.equal(m.parsePath("/x/users/3/inventory"), null);
assert.deepEqual(m.parsePath("/de/users/3/inventory"), { uid: 3, mode: "inventory" }, "language prefix"); // fails if the path check drops the prefix
assert.deepEqual(m.parsePath("/pt-br/users/3/favorites"), { uid: 3, mode: "favorites" });

// ── urls ──
assert.equal(m.inventoryUrl(3, 8), "https://inventory.roblox.com/v2/users/3/inventory/8?limit=100&sortOrder=Desc");
assert.equal(m.inventoryUrl(3, 8, "a b", "Asc"), "https://inventory.roblox.com/v2/users/3/inventory/8?limit=100&sortOrder=Asc&cursor=a%20b", "cursor encoded");
assert.match(m.collectiblesUrl(3), /v1\/users\/3\/assets\/collectibles\?limit=100&sortOrder=Desc$/);
assert.match(m.favoritesUrl(261, 11, "c1"), /favorites\/users\/261\/favorites\/11\/assets\?limit=100&cursor=c1$/);
assert.equal(m.unfavoriteUrl(10, 55), "https://catalog.roblox.com/v1/favorites/users/10/assets/55/favorite");
assert.equal(m.canViewUrl(1), "https://inventory.roblox.com/v1/users/1/can-view-inventory");
for (const bad of [() => m.inventoryUrl(3, NaN), () => m.inventoryUrl(NaN, 8), () => m.favoritesUrl(1.5, 8), () => m.unfavoriteUrl(1, -4), () => m.inventoryUrl("3/../x", 8)]) assert.throws(bad, /bad/, "ids cannot reshape the path");
const lim = m.CATEGORIES.find((x) => x.id === 0), hat = m.CATEGORIES.find((x) => x.id === 8);
assert.match(m.requestUrl("inventory", 3, lim, null, "Desc"), /assets\/collectibles/, "category 0 is the collectibles endpoint");
assert.match(m.requestUrl("inventory", 3, hat, null, "Asc"), /inventory\/8\?.*sortOrder=Asc/);
assert.match(m.requestUrl("favorites", 3, hat, "z", "Asc"), /users\/3\/favorites\/8\/assets.*cursor=z/);
assert.equal(m.itemLink(hat, 5), "https://www.roblox.com/catalog/5");
assert.equal(m.itemLink(m.CATEGORIES.find((x) => x.id === 3), 5), "https://www.roblox.com/library/5");
assert.ok(!m.categoriesFor("favorites").some((x) => x.id === 0 || x.id === 21 || x.id === 34), "no collectibles / badges / passes in favorites");
assert.ok(!m.categoriesFor("inventory").some((x) => x.id === 16), "Avatars is favorites only");
assert.equal(new Set(m.CATEGORIES.map((x) => x.id)).size, m.CATEGORIES.length, "no duplicate category ids");

// ── unfavorite gate (state-changing) ──
assert.equal(m.canUnfavorite(true, 10, 10, "favorites"), true);
assert.equal(m.canUnfavorite(false, 10, 10, "favorites"), false, "setting off");
assert.equal(m.canUnfavorite(true, 10, 99, "favorites"), false, "someone else's favorites");
assert.equal(m.canUnfavorite(true, null, 10, "favorites"), false, "not logged in");
assert.equal(m.canUnfavorite(true, 10, 10, "inventory"), false, "inventory page");

// ── acquired date ──
assert.equal(m.acquiredAt("2025-11-13T03:14:37.958Z", "2026-09-23T04:16:24.687Z"), Date.parse("2026-09-23T04:16:24.687Z"), "traded copy: updated wins");
assert.equal(m.acquiredAt("2019-09-29T19:09:02.487Z", "2019-09-29T19:09:02.327Z"), Date.parse("2019-09-29T19:09:02.487Z"), "updated a few ms earlier: created");
assert.equal(m.acquiredAt("2020-01-01T00:00:00Z", undefined), Date.parse("2020-01-01T00:00:00Z"));
assert.equal(m.acquiredAt(undefined, "2020-01-01T00:00:00Z"), Date.parse("2020-01-01T00:00:00Z"));
assert.equal(m.acquiredAt("garbage", null), null);

// ── normalise ──
const inv = (id, name, o = {}) => ({ userAssetId: 1000 + id, assetId: id, assetName: name, serialNumber: null, created: "2024-01-0" + (id % 9 + 1) + "T00:00:00Z", updated: "2024-01-0" + (id % 9 + 1) + "T00:00:00Z", ...o });
let rows = m.normaliseInventory([inv(1, "Red Egg"), inv(2, "blue egg"), inv(3, "Egg 10"), inv(4, "Egg 9"), inv(1, "Red Egg", { userAssetId: 1001 }), { assetId: null, assetName: "bad" }, { userAssetId: 5, assetId: -3 }, inv(6, "  ")]);
assert.equal(rows.length, 5, "duplicate copy key and unusable rows dropped");
assert.equal(rows[4].name, "Item 6", "blank name gets a fallback");
const two = m.normaliseInventory([inv(1, "Red Egg"), inv(1, "Red Egg", { userAssetId: 2002 })]);
assert.equal(two.length, 2, "two COPIES of one asset are two rows");
const col = m.normaliseInventory([{ userAssetId: 9, assetId: 7, name: "Dominus", serialNumber: 12, recentAveragePrice: 5000, originalPrice: 0, assetStock: 100, isOnHold: true }], true);
assert.equal(m.normaliseInventory([{ userAssetId: 1, assetId: 2, name: "n", serialNumber: 0 }], true)[0].serial, null, "serial 0 means unnumbered, not serial #0");
assert.equal(col[0].limited, true); assert.equal(col[0].rap, 5000); assert.equal(col[0].serial, 12); assert.equal(col[0].held, true); assert.equal(col[0].name, "Dominus");

// ── merge details ──
const det = new Map([
  [1, { price: 100, itemRestrictions: [] }],
  [2, { price: 50, lowestResalePrice: 900, itemRestrictions: ["Collectible"] }],
  [3, { priceStatus: "Off Sale" }],
]);
const merged = m.mergeDetails(rows, det);
assert.equal(merged.find((r) => r.assetId === 1).price, 100); assert.equal(merged.find((r) => r.assetId === 1).limited, false);
assert.equal(merged.find((r) => r.assetId === 2).price, 900, "limited uses the lowest resale price, not the original price");
assert.equal(merged.find((r) => r.assetId === 2).limited, true);
assert.equal(merged.find((r) => r.assetId === 3).offSale, true);
assert.equal(merged.find((r) => r.assetId === 4).offSale, false, "no catalog answer = unknown, not 'off sale'");
assert.equal(rows.find((r) => r.assetId === 2).limited, false, "input rows are not mutated");

// off-sale items come back from Roblox as price 0 + "Off Sale" (live shape): must NOT read as Free
const off = m.mergeDetails(m.normaliseInventory([inv(20, "Gone"), inv(21, "Free thing"), inv(22, "Gone limited"), inv(23, "Dead limited"), inv(24, "Flag only"), inv(25, "Sold out")]), new Map([
  [20, { price: 0, lowestPrice: 0, lowestResalePrice: 0, priceStatus: "Off Sale", isOffSale: true, itemRestrictions: [] }],
  [21, { price: 0, lowestPrice: 0, priceStatus: "Free", isOffSale: false, itemRestrictions: [] }],
  [22, { price: 0, lowestResalePrice: 640, priceStatus: "Off Sale", isOffSale: true, itemRestrictions: ["LimitedUnique"] }],
  [23, { price: 0, lowestResalePrice: 0, priceStatus: "Off Sale", isOffSale: true, itemRestrictions: ["Limited"] }],
  [24, { price: 5, isOffSale: true }],
  [25, { price: 0, lowestResalePrice: 0, priceStatus: "No Resellers", itemRestrictions: ["Collectible"] }],
]));
assert.deepEqual(off.map((r) => [r.price, r.offSale]), [[null, true], [0, false], [640, false], [null, true], [null, true], [null, true]],
  "off-sale = no price (not Free); real free = 0; a resellable off-sale limited keeps its resale price; flag alone is enough; a Limited nobody resells is not Free");

// ── favorites ──
const favs = m.normaliseFavorites([
  { id: 11, itemType: "Asset", name: "Hat A", price: 20, itemRestrictions: [], creatorName: "Roblox", itemCreatedUtc: "2020-05-01T00:00:00Z" },
  { id: 12, name: "Limited B", price: 10, lowestPrice: 400, itemRestrictions: ["Limited"] },
  { id: 13, name: "Gone C", priceStatus: "Off Sale" },
  { id: 11, name: "dup" }, { name: "no id" },
]);
assert.equal(favs.length, 3); assert.equal(favs[0].price, 20); assert.equal(favs[0].creator, "Roblox");
assert.equal(favs[1].limited, true); assert.equal(favs[1].price, 400, "limited favorite shows the lowest price");
assert.equal(favs[2].offSale, true);
assert.deepEqual(m.normaliseFavorites([{ id: 1 }, { id: 2, itemRestrictions: ["Limited"] }, { id: 3, itemRestrictions: ["Limited"], lowestResalePrice: 0 }, { id: 4, isOffSale: true }]).map((r) => [r.price, r.offSale]),
  [[null, false], [null, false], [null, true], [null, true]], "off sale only on a real sign, else unknown");
const dead = { itemRestrictions: ["Limited"], price: 0, lowestPrice: 400, lowestResalePrice: 0 };
assert.deepEqual(m.normaliseFavorites([
  { ...dead, priceStatus: "No Resellers" }, dead, { ...dead, lowestPrice: 0 }, { ...dead, lowestResalePrice: null, priceStatus: "No Resellers" }, { ...dead, priceStatus: "Off Sale" },
  { ...dead, price: 100 }, { ...dead, priceStatus: "Free" }, { ...dead, lowestResalePrice: null }, { ...dead, lowestResalePrice: 640 },
].map((d, i) => ({ id: i + 1, ...d }))).map((r) => [r.price, r.offSale]),
  [...Array(5).fill([null, true]), [100, false], [0, false], [400, false], [640, false]], "without resellers the old lowest price is no price; what its maker still sells or gives away keeps its own");

// ── filter ──
const sample = m.mergeDetails(rows, det);
const names = (a) => a.map((r) => r.name);
assert.deepEqual(names(m.filterRows(sample, { text: "egg" })), ["Red Egg", "blue egg", "Egg 10", "Egg 9"], "search is case-insensitive");
assert.deepEqual(names(m.filterRows(sample, { text: "egg blue" })), ["blue egg"], "every word must match");
assert.deepEqual(names(m.filterRows(sample, { text: "2" })), ["blue egg"], "asset id is searchable");
assert.deepEqual(names(m.filterRows(sample, { limitedOnly: true })), ["blue egg"]);
assert.equal(m.filterRows(sample, { text: "zzz" }).length, 0);
const arch = new Set([2, 4]);
assert.deepEqual(names(m.filterRows(sample, { archived: arch })), ["Red Egg", "Egg 10", "Item 6"], "archived hidden by default");
assert.equal(m.filterRows(sample, { archived: arch, showArchived: true }).length, 5, "Show archived brings them back");
assert.deepEqual(names(m.filterRows(sample, { archived: arch, limitedOnly: true })), [], "archived limited stays hidden");

// ── sort ──
const s = (k) => names(m.sortRows(sample, k));
assert.deepEqual(s("name"), ["blue egg", "Egg 9", "Egg 10", "Item 6", "Red Egg"], "natural, case-insensitive name order (Egg 9 before Egg 10)");
const dated = m.mergeDetails(m.normaliseInventory([
  inv(1, "A", { created: "2024-01-05T00:00:00Z", updated: null }), inv(2, "B", { created: "2024-03-01T00:00:00Z", updated: null }),
  inv(3, "C", { created: null, updated: null }), inv(4, "D", { created: "2022-01-01T00:00:00Z", updated: null }),
]), new Map([[1, { price: 30 }], [2, { price: 10 }], [4, { price: 20 }]]));
const d = (k) => names(m.sortRows(dated, k));
assert.deepEqual(d("newest"), ["B", "A", "D", "C"], "undated rows last");
assert.deepEqual(d("oldest"), ["D", "A", "B", "C"], "undated rows last in this direction too");
assert.deepEqual(d("priceAsc"), ["B", "D", "A", "C"], "unknown price last (ascending)");
assert.deepEqual(d("priceDesc"), ["A", "D", "B", "C"], "unknown price last (descending)");
assert.deepEqual(d("api"), ["A", "B", "C", "D"], "api = load order");
const raps = m.normaliseInventory([{ userAssetId: 1, assetId: 1, name: "x", recentAveragePrice: 5 }, { userAssetId: 2, assetId: 2, name: "y", recentAveragePrice: 50 }, { userAssetId: 3, assetId: 3, name: "z" }], true);
assert.deepEqual(names(m.sortRows(raps, "rapDesc")), ["y", "x", "z"]);
const orig = dated.slice(); m.sortRows(dated, "name"); assert.deepEqual(dated, orig, "sortRows does not mutate its input");
assert.equal(m.serverOrder("oldest"), "Asc"); assert.equal(m.serverOrder("newest"), "Desc"); assert.equal(m.serverOrder("name"), "Desc");
// stability: equal prices keep load order
const eq = m.mergeDetails(m.normaliseInventory([inv(1, "P"), inv(2, "Q"), inv(3, "R")]), new Map([[1, { price: 5 }], [2, { price: 5 }], [3, { price: 5 }]]));
assert.deepEqual(names(m.sortRows(eq, "priceAsc")), ["P", "Q", "R"]); assert.deepEqual(names(m.sortRows(eq, "priceDesc")), ["P", "Q", "R"]);

// ── totals ──
const tt = m.totals(raps);
assert.deepEqual(tt, { count: 3, limited: 3, rap: 55, rapCount: 2 });
const dup = m.totals(m.normaliseInventory([{ userAssetId: 1, assetId: 9, name: "d", recentAveragePrice: 100 }, { userAssetId: 2, assetId: 9, name: "d", recentAveragePrice: 100 }], true));
assert.equal(dup.rap, 200, "two copies count twice");
assert.deepEqual(m.totals([]), { count: 0, limited: 0, rap: 0, rapCount: 0 });

// ── archive ──
assert.deepEqual(m.parseArchive([3, 3, "x", -1, 1.5, 7, null]), [3, 7]);
assert.deepEqual(m.parseArchive("nope"), []); assert.deepEqual(m.parseArchive(undefined), []);

// ── csv ──
const csvRows = m.normaliseInventory([
  { userAssetId: 1, assetId: 5, assetName: '=HYPERLINK("http://x"),evil', created: "2024-01-01T00:00:00Z", serialNumber: 3 },
  { userAssetId: 2, assetId: 6, assetName: "Hat, Red", created: "2024-02-01T00:00:00Z" },
  { userAssetId: 3, assetId: 7, assetName: "Line\nbreak", recentAveragePrice: 77 },
], false);
const csv = m.toCsv(csvRows, new Set([6]));
const lines = csv.split("\r\n");
assert.ok(lines[0].startsWith("Name,Asset ID,User asset ID,Serial,"), "header first");
assert.ok(csv.endsWith("\r\n")); assert.equal(lines.length, 5, "header + 3 rows + trailing empty");
assert.ok(csv.includes(`"'=HYPERLINK(""http://x""),evil"`), "formula cell guarded and quoted");
assert.ok(csv.includes('"Hat, Red"')); assert.ok(csv.includes('"Line\nbreak"'));
assert.ok(lines[2].endsWith(",true"), "archived flag on the archived row"); assert.ok(lines[1].endsWith(",false"));
assert.ok(lines[1].includes("2024-01-01T00:00:00.000Z"), "UTC ISO date");
assert.ok(lines[3].includes(",77,"), "RAP column");
assert.equal(m.toCsv([]).split("\r\n").length, 2, "empty list: header only");

console.log("inventory unit tests passed");
