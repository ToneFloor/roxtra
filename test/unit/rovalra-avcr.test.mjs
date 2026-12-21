// RoValra wave 2 "avcr" ports: pure logic (src/shared/rovalraAvcr.ts) and the setting defaults.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const load = async (entry) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const L = await load("src/shared/rovalraAvcr.ts");
const { OPTIONS } = await load("src/shared/settings.ts");

assert.ok(L.matchesSearch("Red Valkyrie Helm", "valk red"));
assert.ok(L.matchesSearch("Anything", "  "));
assert.ok(!L.matchesSearch("Red Cap", "blue"));
assert.equal(L.priceInput(" 250 "), 250);
for (const bad of ["", "-1", "1.5", "abc"]) assert.equal(L.priceInput(bad), null);

const facts = L.parseItemFacts({ data: [
  { id: 1, itemType: "Asset", price: 100, creatorName: "Roblox", itemRestrictions: [] },
  { id: 2, itemType: "Asset", priceStatus: "Off Sale", creatorName: "Bob", itemRestrictions: [] },
  { id: 3, itemType: "Asset", price: 50, lowestPrice: 900, itemRestrictions: ["Collectible"] },
  { id: 4, itemType: "Bundle", priceStatus: "Free", isOffSale: false },
  { id: "x" }, null,
] });
assert.equal(facts.size, 4);
assert.deepEqual(facts.get("Asset:3"), { creator: "", price: 900, onSale: true, limited: true });
assert.equal(facts.get("Bundle:4").price, 0);
assert.equal(L.parseItemFacts(null).size, 0);
const f = (p) => ({ ...L.NO_FILTERS, ...p });
assert.ok(L.passesFilters(undefined, L.NO_FILTERS), "no filter: everything shows");
assert.ok(!L.passesFilters(undefined, f({ sale: "on" })), "unknown item hidden while filtering");
assert.ok(L.passesFilters(facts.get("Asset:1"), f({ creator: "rob", max: 100, min: 100, sale: "on" })));
assert.ok(!L.passesFilters(facts.get("Asset:2"), f({ sale: "on" })));
assert.ok(L.passesFilters(facts.get("Asset:2"), f({ sale: "off" })));
assert.ok(!L.passesFilters(facts.get("Asset:2"), f({ min: 0 })), "no price: a price filter hides it");
assert.ok(!L.passesFilters(facts.get("Asset:1"), f({ limited: true })));

const manifest = { clips: [{ frames: [{ index: 0, duration: 50 }, { index: 1, duration: 1 }] }], frames: [{ asset: "rbxassetid://7", rect: [0, 0, 10, 10] }, { asset: "rbxassetid://7", rect: [10, 0, 20, 10] }] };
assert.deepEqual(L.parseAnimation(JSON.stringify(manifest)), [{ sheet: 7, x: 0, y: 0, w: 10, h: 10, ms: 50 }, { sheet: 7, x: 10, y: 0, w: 10, h: 10, ms: 20 }]);
assert.equal(L.parseAnimation("<roblox!"), null);
assert.equal(L.parseAnimation("{}"), null);
assert.equal(L.parseAnimation(JSON.stringify({ ...manifest, frames: [{ asset: "http://x", rect: [0, 0, 1, 1] }, { asset: "http://x", rect: [0, 0, 1, 1] }] })), null, "only asset ids");
assert.equal(L.parseAnimation(JSON.stringify({ ...manifest, frames: [{ asset: "rbxassetid://7", rect: [0, 0, 99999, 10] }, {}] })), null);

assert.equal(L.versionPlaceId("/dashboard/creations/experiences/1/places/23/version-history"), 23);
assert.equal(L.versionPlaceId("/dashboard/creations/experiences/1/places/23/configure"), 0);
assert.equal(L.versionNumber(" 1,234 "), 1234);
assert.equal(L.versionNumber("v12 Published"), 12);
assert.equal(L.versionNumber("Dec 2"), 0);
assert.equal(L.placeFileName("My <Place>!", 3), "My-Place-v3");
assert.equal(L.placeFileName("???", 3), "place-v3");

assert.equal(L.ageChecked([false, true]), true);
assert.equal(L.ageChecked([false, false]), false);
assert.equal(L.ageChecked([false, null]), null);
assert.equal(L.ageChecked([]), null);

const by = new Map(OPTIONS.map((o) => [o.id, o]));
for (const id of ["avatar.r6NoWarn", "item.storeFavorite"]) { assert.equal(by.get(id).default, false, id); assert.equal(by.get(id).risk, "acts-on-account", id); }
assert.equal(by.get("bar.webClient").default, false);
assert.equal(by.get("bar.webClient").risk, "launches");
for (const id of ["avatar.stickyPreview", "avatar.gridSearch", "avatar.gridFilters", "item.placeVersions", "item.animPreview", "item.offSalePage", "profile.ageChecked", "profile.playtime"]) assert.equal(by.get(id).default, true, id);
console.log("rovalra-avcr: ok");
