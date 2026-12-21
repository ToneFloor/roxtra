// The full editor's rules: lists from Roblox, what a card does to the draft, outfit changes, and avatars saved on this device.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, load, ROBLOX_TAB, startWorker } from "../kit.mjs";
const m = await load(null, { code: ["editor/sources", "editor/sets", "editor/device", "editor/outfit4"].map((f) => `export * from "./features/avatar/${f}";`).join("\n") });
const colors = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [k + "Color3", "#112233"])), scales = { height: 1, width: 0.9, head: 1, depth: 0.95, proportion: 0, bodyType: 0 };
const A = (id, t = 8, meta) => ({ id, name: "n" + id, assetType: { id: t, name: "T" + t }, ...(meta ? { meta } : {}) }), L = (assets, over = {}) => ({ type: "R15", assets, colors, scales, ...over });
const RULES = { wearableAssetTypes: [[8, 3], [11, 1], [17, 1], [27, 1], [28, 1], [29, 1], [30, 1], [31, 1], [51, 1], [70, 1], [71, 1], [78, 1], [79, 1]].map(([id, maxNumber]) => ({ id, name: "T" + id, maxNumber })), accessoryRefinementTypes: [8] };
const draft = (assets, background = 5) => ({ assets, rest: { type: "R15", colors, scales, background } }), ids = (l) => l.map((a) => a.id).sort((a, b) => a - b);
const bad = (f, re = /./) => assert.throws(f, re);

test("addresses: what the user types is always escaped", () => {
  const f = { ...m.noFilter(true), q: "black & white", creator: "a&b=c", min: 0, max: 50, sort: "4" }, u = new URL(m.shopUrl("tax", f, "", true));
  assert.equal(u.searchParams.get("keyword"), "black & white"); assert.equal(u.searchParams.get("creatorName"), "a&b=c"); assert.equal(u.searchParams.get("minPrice"), "0"); assert.equal(u.searchParams.has("categoryFilter"), false); assert.equal(u.searchParams.get("limit"), "120");
  assert.equal(new URL(m.shopUrl("tax", m.noFilter(true), "", true)).searchParams.get("categoryFilter"), "6"); assert.equal(new URL(m.shopUrl("tax", m.noFilter(true), "", false)).searchParams.has("categoryFilter"), false);
  const o = new URL(m.ownUrl({ types: [1, 5], outfit: true, sort: "1" }, "t&1")); assert.equal(o.searchParams.get("pageToken"), "t&1"); assert.equal(o.searchParams.get("itemCategories[1].ItemSubType"), "5"); assert.equal(o.searchParams.get("itemCategories[1].ItemType"), "Outfit");
  assert.match(m.lookUrl("../x?y"), /looks\/\.\.%2Fx%3Fy$/); bad(() => m.listUrl(0, 17, "")); assert.match(m.favUrl(7, [1, "Bundle"], "c"), /users\/7\/favorites\/1\/bundles\?/); assert.match(m.favUrl(7, [0, "Look"], ""), /looks\/favorites\?.*userId=7/);
});
test("a list we can't read is an error, one odd row is left out", () => {
  for (const p of [m.parseOwn, m.parseCatalog, m.parseList(17), m.parseFavBundles(1), m.parseFavLooks, m.parseMyLooks, m.parseMenu, m.parseWidgets, m.parseShapes]) for (const raw of [null, {}, { errors: [{}] }, []]) bad(() => p(raw), /could not be read/);
  const p = m.parseOwn({ nextPageToken: "n", avatarInventoryItems: [{ itemId: 3, itemName: "Cap", itemCategory: { itemType: 1, itemSubType: 8 }, expirationTime: "2027-01-01T00:00:00Z" }, { itemId: 4, itemName: "Mine", itemCategory: { itemType: 0, itemSubType: 3 }, outfitDetail: { assets: [{ id: 9 }] } }, { itemId: "x" }] });
  assert.equal(p.next, "n"); assert.deepEqual(p.cards.map((c) => [c.kind, c.id, c.type, c.items]), [["Asset", 3, 8, undefined], ["Outfit", 4, 3, [9]]]); assert.ok(p.cards[0].expires > 0);
});
test("filters: an unknown price never passes as cheap or free", () => {
  const f = m.noFilter(false), c = (price) => ({ kind: "Asset", id: 1, name: "Red Cap", type: 8, creator: "Bob", ...(price ? { price } : {}) });
  assert.ok(m.passes(c(), f)); assert.ok(m.passes(c(), { ...f, q: "red" })); assert.ok(!m.passes(c(), { ...f, q: "blue" })); assert.ok(!m.passes(c(), { ...f, max: 10 })); assert.ok(m.passes(c({ price: 5, isOffSale: false }), { ...f, max: 10 }));
  assert.ok(m.passes(c({ price: 0, priceStatus: "Free" }), { ...f, min: 0, max: 10 })); assert.ok(!m.passes(c({ price: 5, isOffSale: true }), { ...f, offSale: false })); assert.ok(!m.passes(c({ price: 5 }), { ...f, limited: true })); assert.ok(m.passes(c({ lowestResalePrice: 90, itemRestrictions: ["Collectible"] }), { ...f, limited: true, min: 80 }));
  assert.ok(m.passes(c(), { ...f, creator: "bob" })); assert.ok(!m.passes(c(), { ...f, creator: "bo" }));
});
test("Marketplace menu: hair with accessories, classic first, looks at the end", () => {
  const sub = (subcategory, name) => ({ subcategory, name, taxonomy: "t" + name }), g = m.parseMenu({ categories: [{ category: "Clothing", name: "Clothing", taxonomy: "c", subcategories: [sub("a", "New"), sub("b", "Classic")] }, { category: "Body", name: "Body", taxonomy: "b", subcategories: [sub("HairAccessories", "Hair"), sub("h", "Heads")] }, { category: "Accessories", name: "Accessories", taxonomy: "x", subcategories: [sub("n", "Neck Accessory")] }] });
  assert.deepEqual(g.map((x) => [x.label, x.tabs.map((t) => t.label)]), [["Clothing", ["All", "Classic", "New"]], ["Body", ["All", "Heads"]], ["Accessories", ["All", "Hair", "Neck"]], ["Avatars", ["All"]]]);
});
test("sets: a character changes body and scales only, an outfit everything, a look keeps the backdrop", () => {
  const d = draft([A(1), A(2, 11), A(17, 17), A(27, 27)]), small = { ...scales, height: 0.9 }, body = L([A(79, 79), A(37, 27)], { scales: small });
  const c = m.putSet(d, body, "character", RULES); assert.deepEqual(ids(c.assets), [1, 2, 37, 79]); assert.deepEqual(c.rest, { scales: small });
  const o = m.putSet(d, L([A(9)]), "outfit", RULES, 0); assert.deepEqual(ids(o.assets), [9]); assert.equal(o.rest.background, 0);
  assert.equal("background" in m.putSet(d, L([A(9)]), "look", RULES, 77).rest, false); assert.equal("background" in m.putSet(d, L([A(9)]), "outfit", RULES).rest, false);
  const old = m.putSet(d, L([A(9)], { colors: null, scales: null }), "outfit", RULES); assert.equal("colors" in old.rest, false);
  const p = m.putSet(draft([A(51, 51), A(78, 78), A(1)]), L([A(52, 51)]), "animations", RULES); assert.deepEqual(ids(p.assets), [1, 52]);
  const off = m.putSet(draft([A(1), A(70, 70), A(71, 71)]), L([A(70, 70), A(71, 71)]), "shoes", RULES); assert.ok(off.off); assert.deepEqual(ids(off.assets), [1]);
  const odd = m.putSet(draft([A(1)]), L([A(900, 999)]), "plain", RULES); assert.deepEqual(ids(odd.assets), [1]); assert.equal(odd.left.length, 1);
});
test("published looks: whole or an error, places in our letters", () => {
  const look = (over) => ({ look: { name: "N", avatarProperties: { playerAvatarType: "R15", scale: scales, bodyColor3s: colors }, items: [{ id: 1, itemType: "Asset", assetType: 8, name: "Hat", meta: { position: { x: 1, y: 0, z: 0 }, headShape: "Invalid", order: null } }, { id: 50, itemType: "Bundle", assetsInBundle: [{ id: 2, assetType: 27, isIncluded: true }, { id: 3, assetType: 28, isIncluded: false }] }], ...over } });
  const l = m.readLook(look()); assert.deepEqual(l.parts.map((p) => [p.id, p.type]), [[1, 8], [2, 27]]); assert.deepEqual(l.parts[0].meta, { version: 1, position: { X: 1, Y: 0, Z: 0 } });
  for (const raw of [null, {}, look({ items: null }), look({ avatarProperties: null }), look({ items: [{ id: 1, itemType: "Asset", assetType: null }] })]) bad(() => m.readLook(raw), /could not be read/);
});
test("backdrop: unknown is not none", () => {
  const c = (background) => ({ avatarConfigurations: { ...(background === undefined ? {} : { background }) } });
  assert.equal(m.readBackground(c({ backgroundAsset: { id: 7 } })), 7); assert.equal(m.readBackground(c(null)), 0); assert.equal(m.readBackground(c({ backgroundAsset: null })), 0);
  for (const raw of [null, {}, c(), c({}), c({ backgroundAsset: { id: "7" } })]) assert.equal(m.readBackground(raw), null);
  assert.equal(m.depthOf(0.7), 0.85); assert.equal(m.withShape([A(79, 79), A(1)], "Trim")[0].meta.headShape, "Trim"); assert.equal("headShape" in m.withShape([A(79, 79, { version: 1, headShape: "Trim" })], null)[0].meta, false);
});
test("outfit changes: only whole ones, only these addresses", () => {
  const l = L([A(1)]), ok = [m.createStep(" N ", l, 5), m.createStep("N", l, null), m.replaceStep(3, "N", l, 0), m.replaceStep(3, "N", l, null), m.renameStep(3, "New"), m.deleteStep(3), m.publishStep("N", "D", l), m.unpublishStep("abc-1")];
  for (const s of ok) assert.equal(m.checkOutfitStep(s), s);
  assert.equal(ok[0].body.outfitDefinition.updateOutfitModel.name, "N"); assert.equal(ok[0].body.outfitDefinition.updateOutfitConfig.backgroundRequestModel.id, 5); assert.equal("updateOutfitConfig" in ok[1].body.outfitDefinition, false); assert.ok(!ok[3].body.updateTypes.includes("UpdateBackground"));
  const over = (s, body) => ({ ...s, body: { ...s.body, ...body } });
  for (const s of [{ ...ok[0], url: "https://avatar.roblox.com/v4/avatar" }, { ...ok[0], url: "https://evil.io/v4/outfits/create" }, { ...ok[2], url: ok[2].url + "/../9" }, { ...ok[5], url: ok[5].url + "?x" }, { ...ok[7], url: ok[7].url + "/x" }, { ...ok[4], method: "DELETE" }, over(ok[2], { updateTypes: ["UpdateAssets"] }), over(ok[4], { updateTypes: ["UpdateName", "UpdateAssets"] }), over(ok[5], { a: 1 }),
    m.createStep("N", { ...l, colors: null }, 0), m.createStep("N", { ...l, type: null }, 0), m.createStep("  ", l, 0), m.replaceStep(3, "N", { ...l, scales: null }, 0), m.renameStep(3, " "), m.publishStep("N", "D", { ...l, colors: null }), { ...ok[0], body: null }]) bad(() => m.checkOutfitStep(s), /blocked request/);
  bad(() => m.unpublishStep("../x")); bad(() => m.deleteStep(-1));
});
const K = (name, date, more = {}) => ({ name, id: 1, creator: 5, date, buffer: m.pack(L([A(1)])), bg: 0, ...more });
test("saved avatars: packed and back, also the ones 0.8.0 wrote", () => {
  const l = L([A(1), A(2 ** 40 + 5, 8, { version: 1, order: 3, position: { X: 0.25, Y: 0, Z: -1 }, rotation: { X: 90, Y: 0, Z: 0 }, scale: { X: 1.5, Y: 1.5, Z: 1.5 } }), A(79, 79, { version: 1, headShape: "Trim", staticFacialAnimation: true })], { colors: { ...colors, headColor3: "#FF0080" }, scales: { ...scales, bodyType: 0.3, proportion: 0.5 } });
  const u = m.unpack(m.pack(l)); assert.equal(u.type, "R15"); assert.deepEqual(u.colors, l.colors); assert.deepEqual(u.scales, l.scales); assert.deepEqual(u.assets.map((a) => a.id), l.assets.map((a) => a.id)); assert.equal(u.assets[1].meta.order, 3);
  for (const [k, by] of [["position", 0.005], ["rotation", 0.4], ["scale", 0.004]]) for (const x of ["X", "Y", "Z"]) assert.ok(Math.abs(u.assets[1].meta[k][x] - l.assets[1].meta[k][x]) <= by, k + x);
  assert.deepEqual(u.assets[2].meta, { version: 1, headShape: "Trim", staticFacialAnimation: true }); assert.equal(u.assets[0].meta, undefined);
  // R6, one colour, made by user 7, one asset with a version number that is skipped
  const old = m.unpack(Buffer.from([2 + 4, 7, 0, 0, 0, 100, 100, 100, 100, 0, 1, 2, 3, 32, 9, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]).toString("base64")); assert.equal(old.type, "R6"); assert.equal(old.colors.torsoColor3, "#010203"); assert.deepEqual(old.assets, [{ id: 9 }]);
  for (const cut of [[], [1], [3, 100, 100, 100, 100, 0, 1, 2, 3, 0, 9, 0], [3, 100, 100, 100, 100, 0, 1, 2, 3, 128, 9, 0, 0, 0, 255, 255, 255, 255]]) bad(() => m.unpack(Buffer.from(cut).toString("base64")), /damaged/);
});
test("the same bytes as 0.8.0's own writer", () => { // flags, five scales, one colour, then id 1 without extras
  assert.deepEqual([...Buffer.from(m.pack(L([A(1)])), "base64")], [3, 100, 90, 95, 100, 0, 0x11, 0x22, 0x33, 0, 1, 0, 0, 0]);
});
test("the stored list: nothing is lost, doubles are left out, 1000 at most", () => {
  const strange = { hello: 1 }, have = [K("a", 1), strange];
  const add = m.applyOp(have, { op: "add", rows: [K("a", 1), K("a", 2)] }); assert.equal(add.done, 1); assert.equal(add.left, 1); assert.deepEqual(add.list.map((x) => x.date), [1, undefined, 2]);
  assert.equal(m.applyOp(have, { op: "remove", key: "a|1" }).list.length, 1); assert.equal(m.applyOp(have, { op: "remove", key: "b|1" }).list, null); assert.equal(m.applyOp(have, { op: "put", key: "a|1", row: K("b", 1) }).list[0].name, "b"); assert.equal(have[0].name, "a");
  assert.equal(m.applyOp(undefined, { op: "add", rows: [K("a", 1)] }).list.length, 1); bad(() => m.applyOp("x", { op: "add", rows: [K("a", 1)] }), /nothing was changed/);
  const full = m.applyOp(Array.from({ length: 999 }, (_, i) => K("x", i)), { op: "add", rows: [K("y", 1), K("y", 2)] }); assert.equal(full.list.length, 1000); assert.equal(full.left, 1);
  assert.equal(m.keptOf({ ...K("a", 1), buffer: "<script>" }), null); assert.equal("image" in m.keptOf({ ...K("a", 1), image: "https://x" }), false); assert.equal("evil" in m.keptOf({ ...K("a", 1), evil: 1 }), false);
  assert.deepEqual(m.readOptions({ "rxav.s-mute-sounds": true, "rxav.s-rbfquality": "yes" }), { effects: false, quality: false, mute: true, counters: false, recovery: true });
});
test("through the worker: only from our script on roblox.com, only these keys", async () => {
  fakeChrome({ local: { localOutfits: [K("a", 1)] } }); const { data } = globalThis.chrome.storage.local, w = await startWorker(`export { worker } from "./features/avatar/worker";`);
  await w.send("rx-avatar-device", { op: "add", rows: [K("b", 2)] }); assert.deepEqual(data.localOutfits.map((x) => x.name), ["a", "b"]);
  await w.send("rx-avatar-device", { op: "remove", key: "a|1" }); assert.deepEqual(data.localOutfits.map((x) => x.name), ["b"]);
  await w.send("rx-avatar-last", { row: K("last", 3) }); assert.equal(data["rxav.recovery-outfit"].name, "last"); await w.send("rx-avatar-last", { row: null }); assert.equal(data["rxav.recovery-outfit"] ?? null, null);
  await w.send("rx-avatar-option", { name: "mute", on: true }); assert.equal(data["rxav.s-mute-sounds"], true);
  const before = JSON.stringify(data);
  for (const [name, d, from] of [["rx-avatar-device", { op: "add", rows: [{ name: "x" }] }], ["rx-avatar-device", { op: "wipe" }], ["rx-avatar-option", { name: "toString", on: true }], ["rx-avatar-last", {}], ["rx-avatar-device", { op: "remove", key: "b|2" }, { ...ROBLOX_TAB, url: "https://evil.io/" }]]) await w.send(name, d, from);
  assert.equal(JSON.stringify(data), before);
});
