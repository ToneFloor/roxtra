// RoValra wave 2, Marketplace / item lane: pure logic (shared/rovalraMkt.ts) and the registry. Pages: test/e2e-rovalra-mkt.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const M = await load("src/shared/rovalraMkt.ts");
const { OPTIONS } = await load("src/shared/settings.ts");

const style = { backgroundLayers: { default: [{ type: "ImageBackground", resourceIdentifier: { default: "rbxassetid://11", xLarge: "rbxassetid://12" } }], light: [{ type: "ImageBackground", resourceIdentifier: { default: "rbxassetid://13" } }] } };

test("parseHeroes: hero widgets only, per-theme background, column cap, bad items dropped", () => {
  const r = { widgets: {
    a: { type: "HeroUnitWidget", template: { title: "T", localizedTitle: "Winter", availableUntil: "2027-01-01T00:00:00Z", previewColumns: { xLarge: 2 }, widgetStyle: style },
      content: [{ id: 1, type: "Bundle" }, { id: -1 }, { id: 2 }, { id: 3 }] },
    b: { type: "OtherWidget", content: [{ id: 9 }] },
    c: { type: "HeroUnitWidget", template: {}, content: [] },
  } };
  const [h, ...rest] = M.parseHeroes(r, "dark");
  assert.equal(rest.length, 0);
  assert.equal(h.title, "Winter");
  assert.equal(h.bg, 12);
  assert.deepEqual(h.items, [{ id: 1, type: "Bundle" }, { id: 2, type: "Asset" }]);
  assert.equal(M.parseHeroes(r, "light")[0].bg, 13);
  assert.deepEqual(M.parseHeroes(null, "dark"), []);
  assert.equal(M.backgroundAsset({ backgroundLayers: { default: [{ type: "ImageBackground", resourceIdentifier: { default: "https://evil/x" } }] } }, "dark"), 0);
});

test("previousPrice: only off-sale items, never the 0 / 1 placeholders", () => {
  assert.equal(M.previousPrice({ isOffSale: true, price: 75 }), 75);
  assert.equal(M.previousPrice({ priceStatus: "Off Sale", price: 75 }), 75);
  for (const d of [{ price: 75 }, { isOffSale: true, price: 1 }, { isOffSale: true, price: 0 }, { isOffSale: true }, null]) assert.equal(M.previousPrice(d), null);
  const now = Date.parse("2026-12-21T00:00:00Z");
  assert.equal(M.lastOnSale("2026-01-02T00:00:00Z", now), Date.parse("2026-01-02T00:00:00Z"));
  for (const v of ["2027-01-01T00:00:00Z", "1970-01-01T00:00:00Z", "x", null]) assert.equal(M.lastOnSale(v, now), null);
});

test("parentBundle and acquiredIn", () => {
  assert.equal(M.parentBundle({ look: { items: [{ itemType: "Asset", id: 5 }, { itemType: "Bundle", id: 7, assetsInBundle: [{ id: 5 }] }] } }, 5), 7);
  assert.equal(M.parentBundle({}, 5), 0);
  assert.equal(M.acquiredIn({ data: [{ assetId: 5, created: "2025-05-01T00:00:00Z" }, { assetId: 5, created: "2024-05-01T00:00:00Z" }, { assetId: 6, created: "2000-01-01T00:00:00Z" }] }, 5), "2024-05-01T00:00:00Z");
  assert.equal(M.acquiredIn({ data: [] }, 5), null);
});

test("AI thumbnail guess", () => {
  const made = { Name: "My castle", Created: "2026-05-01T00:00:00Z", Updated: "2026-05-01T00:00:00.5Z" };
  assert.equal(M.looksBuildMade(made), true);
  assert.equal(M.looksBuildMade({ ...made, Updated: "2026-05-02T00:00:00Z" }), false);
  assert.equal(M.looksBuildMade({ ...made, Name: "Personalized Thumbnail 3" }), false);
  assert.equal(M.looksBuildMade({ ...made, Created: "2025-05-01T00:00:00Z", Updated: "2025-05-01T00:00:00Z" }), false);
  assert.equal(M.looksBuildMade(null), false);
  assert.deepEqual(M.mediaImageIds({ data: [{ assetType: "Image", imageId: 4 }, { assetType: "YouTubeVideo" }, { assetType: "Image", imageId: null }] }), [4]);
});

test("attributes from class names, sold-in-experiences flag", () => {
  const roots = [{ className: "Accessory", children: [{ className: "Part", children: [{ className: "ParticleEmitter", children: [] }, { className: "Script", children: [] }] }] }];
  const classes = M.classNamesOf(roots);
  assert.deepEqual(M.attributesOf(classes, false), ["Particles", "Scripts"]);
  assert.deepEqual(M.attributesOf(new Set(), true), ["Can't be sold in experiences"]);
  assert.equal(M.shopOnly({ saleLocationType: "ShopOnly" }), true);
  assert.equal(M.shopOnly({ saleLocation: { saleLocationType: "ShopOnly" } }), true);
  assert.equal(M.shopOnly({}), false);
});

test("registry: new switches, defaults, all read-only", () => {
  const by = Object.fromEntries(OPTIONS.map((o) => [o.id, o]));
  const want = { "catalog.heroUnits": false, "items.previousPrice": true, "items.friendsOwnSince": true, "items.recentChanges": true, "games.aiThumbNotice": false, "item.attributes": true }; // aiThumbNotice OFF: it labels a creator's work on a guess (owner decides)
  for (const [id, def] of Object.entries(want)) { assert.equal(by[id]?.default, def, id); assert.equal(by[id].risk, undefined, id); }
});
