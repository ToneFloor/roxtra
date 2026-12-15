import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/avatareditor.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const A = (id, type, name = "n" + id, extra = {}) => ({ id, name, assetType: { id: type, name: "T" + type }, ...extra });
const HEX = { headColor3: "#111111", torsoColor3: "#222222", leftArmColor3: "#333333", rightArmColor3: "#444444", leftLegColor3: "#555555", rightLegColor3: "#666666" };
const SC = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
const RULES = { wearableAssetTypes: m.FALLBACK_TYPES, scales: undefined, bodyColorsPalette: [{ brickColorId: 194, hexColor: "#A3A2A5", name: "Medium stone grey" }, { brickColorId: 1004, hexColor: "#FF0000", name: "Really red" }] };

// ── normalising ──
assert.equal(m.normType(1), "R6"); assert.equal(m.normType(3), "R15"); assert.equal(m.normType("R15"), "R15"); assert.equal(m.normType(2), null);
assert.equal(m.normHex("#abc"), "#AABBCC"); assert.equal(m.normHex("ff8800"), "#FF8800"); assert.equal(m.normHex("#12345"), null); assert.equal(m.normHex(5), null);
const look = m.lookFromAvatar({ playerAvatarType: 3, bodyColor3s: HEX, scales: SC, assets: [{ id: 1, name: "a", assetType: { id: 8, name: "Hat" } }, { id: 1, name: "dup", assetType: { id: 8, name: "Hat" } }, { id: -3 }, "x", null, 7] });
assert.deepEqual(look.assets.map((a) => a.id), [1, 7], "duplicates, negatives and garbage dropped; bare ids kept");
assert.equal(look.type, "R15"); assert.equal(look.colors.headColor3, "#111111");
assert.equal(m.lookFromAvatar({ bodyColor3s: { ...HEX, headColor3: "nope" } }).colors, null, "one bad colour -> no colours, never half a set");
assert.equal(m.lookFromOutfit({ playerAvatarType: "R6", scale: SC }).scales.width, 0.9, "outfit scale field is singular");
assert.equal(m.lookFromAvatar(null).assets.length, 0);

// ── cost (rules shared with the item tiles, see outfitMath.ts) ──
const det = new Map([
  [1, { price: 100 }], [2, { price: 0 }], [3, { priceStatus: "Free" }], [4, {}],
  [5, { itemRestrictions: ["Limited"], lowestResalePrice: 5000, price: 10, isOffSale: true }], [6, { itemRestrictions: ["Collectible"], lowestPrice: 300 }],
  [7, { itemRestrictions: ["LimitedUnique"] }], [9, { itemRestrictions: ["Limited"], lowestResalePrice: 900, price: 40 }], [10, { price: 5, isOffSale: false }],
]);
const worn = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((id) => A(id, 8));
const cost = m.costOf([...worn, A(30, 27, "torso", {}), A(1, 8)], new Map([...det, [30, { price: 999 }]]));
assert.equal(cost.paid, 105, "regular price: 100 + 5 (id 2 has price 0 but is not marked free, so it is off sale, not free)");
assert.equal(cost.limited, 5000 + 300 + 40, "limited = cheapest way to own it: resale 5000 for an off-sale shop price 10, listing 300, on-sale shop price 40 beats resale 900");
assert.equal(cost.total, 105 + 5340);
assert.equal(cost.free, 1); assert.equal(cost.offSale, 2); assert.equal(cost.unknown, 1, "not in the catalog response = unknown, never counted as 0 robux of cost"); assert.equal(cost.limitedNoListing, 1);
assert.equal(cost.exact, false);
assert.match(cost.text, /on sale \(R\$ 105\)/);
assert.equal(m.costOf([A(30, 27)], new Map([[30, { price: 999 }]])).total, 0, "body parts (27-31) are never counted");
assert.equal(m.costOf([A(1, 8), A(1, 8)], det).paid, 100, "an id listed twice counts once");
assert.equal(m.costOf([], det).total, 0);
// a price bug (summing off-sale price 0 as free, or using the shop price of an off-sale Limited) would break the numbers above

// ── limited value ──
const lv = m.limitedValue(worn, det, new Map([[5, 4800]]));
assert.equal(lv.lines.length, 4, "only limiteds (5, 6, 7, 9)");
assert.equal(lv.lines.find((l) => l.id === 5).value, 4800); assert.equal(lv.lines.find((l) => l.id === 5).source, "rap");
assert.equal(lv.lines.find((l) => l.id === 6).source, "resale"); assert.equal(lv.lines.find((l) => l.id === 7).source, "none");
assert.equal(lv.total, 4800 + 300 + 40);
assert.equal(m.limitedValue(worn, det, new Map([[5, 0]])).lines.find((l) => l.id === 5).value, 5000, "RAP 0 falls back to the cheapest way to own it");

// ── diff ──
const cur = { type: "R15", assets: [A(1, 8), A(2, 11), A(3, 42, "c", { meta: { order: 1 } })], colors: HEX, scales: SC };
const tgt = { type: "R6", assets: [A(2, 11), A(3, 42, "c", { meta: { order: 2 } }), A(4, 8, "newhat")], colors: { ...HEX, headColor3: "#ABCDEF" }, scales: { ...SC, height: 0.95 } };
const d = m.diffLooks(cur, tgt);
assert.deepEqual(d.added.map((a) => a.id), [4]); assert.deepEqual(d.removed.map((a) => a.id), [1]); assert.deepEqual(d.kept.map((a) => a.id), [2, 3]);
assert.deepEqual(d.metaChanged.map((a) => a.id), [3]);
assert.deepEqual(d.type, { from: "R15", to: "R6" });
assert.deepEqual(d.scales.map((s) => [s.key, s.from, s.to]), [["height", 1, 0.95]]);
assert.deepEqual(d.colors.map((c) => [c.key, c.to]), [["headColor3", "#ABCDEF"]]);
assert.equal(d.noop, false);
assert.equal(m.diffLooks(cur, cur).noop, true, "identical looks are a no-op");
assert.equal(m.diffLooks(cur, { ...cur, scales: { ...SC, height: 1.004 } }).scales.length, 0, "differences under 0.005 are rounding noise");
assert.equal(m.diffLooks(cur, { ...cur, assets: [A(1, 8), A(2, 11), A(3, 42, "c")] }).metaChanged.length, 0, "an outfit that lists no meta does not count as changed");
assert.equal(m.diffLooks({ ...cur, type: null }, tgt).type, null, "unknown type on one side: no claim");
const lines = m.describeDiff(d);
assert.ok(lines.some((l) => l.startsWith("Take off (1): n1")) && lines.some((l) => l.startsWith("Put on (1): newhat")) && lines.some((l) => /R15 to R6/.test(l)) && lines.some((l) => /Head #111111 to #ABCDEF/.test(l)), lines.join("|"));
assert.deepEqual(m.describeDiff(m.diffLooks(cur, cur)), ["Nothing would change."]);
assert.ok(m.describeDiff(d, { add: "Added to the outfit", remove: "Removed from the outfit" })[0].startsWith("Removed from the outfit"));

// ── wearing payload ──
const pl = m.wearingPayload([A(10, 41, "hair", { meta: { order: 13, version: 2, junk: 1 }, currentVersionId: 99 }), A(11, 8)]);
assert.deepEqual(pl, { assets: [{ id: 10, assetType: { id: 41, name: "T41" }, meta: { version: 2, order: 13 }, currentVersionId: 99 }, { id: 11, assetType: { id: 8, name: "T8" } }] });
assert.equal(m.wearingPayload([A(1, 8, "x", { meta: { order: 3 } })]).assets[0].meta.version, 1, "meta without version gets version 1");
assert.equal("name" in pl.assets[0], false, "names are not sent");
assert.deepEqual(m.wearingPayload([A(1, 79, "dh", { meta: { headShape: 4, staticFacialAnimation: true } })]).assets[0].meta, { version: 1, headShape: 4, staticFacialAnimation: true }, "dynamic-head meta survives a re-save");

// ── limits and plan ──
const accs = (n, start = 100) => Array.from({ length: n }, (_, i) => A(start + i, 42));
assert.deepEqual(m.countLimits([...accs(3), A(64, 64), A(70, 70), A(41, 41), A(11, 11)]), { accessories: 4, layered: 2 });
let plan = m.buildPlan(accs(9), [A(500, 42, "faceB"), A(501, 8, "hatB")], new Set(), RULES);
assert.equal(plan.assets.length, 10, "9 + 1 fits, the 11th is refused");
assert.equal(plan.added.length, 1); assert.equal(plan.errors.length, 1); assert.match(plan.errors[0], /hatB: accessory limit reached \(10\)/);
assert.equal(plan.limits.accessories, 10);
assert.equal(m.buildPlan(accs(10), [A(500, 42)], new Set([100]), RULES).errors.length, 0, "taking one off makes room");
assert.equal(m.buildPlan(accs(10), [A(500, 42)], new Set(), RULES).assets.length, 10);
// same-type accessories stack (that is the point), but a second shirt replaces the first
plan = m.buildPlan([A(1, 42, "f1")], [A(2, 42, "f2")], new Set(), RULES);
assert.deepEqual(plan.assets.map((a) => a.id).sort(), [1, 2]);
assert.deepEqual(plan.beyondEditor, [{ typeId: 42, name: "Face Accessory", count: 2, max: 1 }], "2 face accessories is beyond the editor's rule of 1");
plan = m.buildPlan([A(11, 11, "s1")], [A(12, 11, "s2")], new Set(), RULES);
assert.deepEqual(plan.assets.map((a) => a.id), [12]); assert.deepEqual(plan.replaced.map((a) => a.id), [11]);
assert.equal(m.buildPlan([A(1, 8)], [A(1, 8)], new Set(), RULES).errors[0], "n1: already worn");
assert.match(m.buildPlan([], [A(9, 9999)], new Set(), RULES).errors[0], /cannot be worn/);
assert.match(m.buildPlan([], [A(9, 61)], new Set(), RULES).errors[0], /cannot be worn/, "emotes (maxNumber 0) are not wearable through set-wearing-assets");
assert.equal(m.buildPlan([], [A(9, 9999)], new Set(), null).errors.length, 0, "without rules nothing is rejected on type");
// layered clothing: meta.order required, defaults, shifting
plan = m.buildPlan([A(65, 65, "shirt", { meta: { order: 10, version: 1 } })], [A(66, 65, "shirt2")], new Set(), RULES);
assert.equal(plan.assets.find((a) => a.id === 66).meta.order, 10, "new layered item gets the default order");
assert.equal(plan.assets.find((a) => a.id === 65).meta.order, 11, "the one already at that order is pushed up");
assert.equal(m.buildPlan([], [A(41, 41, "hair")], new Set(), RULES).assets[0].meta.order, 13, "hair needs meta.order 13");
const ten = Array.from({ length: 10 }, (_, i) => A(200 + i, 64 + (i % 9), "l" + i, { meta: { order: i } }));
assert.match(m.buildPlan(ten, [A(300, 68)], new Set(), RULES).errors[0], /layered clothing limit reached \(10\)/);

// ── requests ──
const wo = m.wearOutfitSteps({ ...cur, type: "R15" }, { type: "R6", assets: [A(4, 8)], colors: HEX, scales: SC });
assert.deepEqual(wo.map((s) => s.url.replace("https://avatar.roblox.com", "")), ["/v1/avatar/set-player-avatar-type", "/v2/avatar/set-body-colors", "/v2/avatar/set-wearing-assets", "/v1/avatar/set-scales"], "type first, scales last");
assert.deepEqual(wo[0].body, { playerAvatarType: 1 }); assert.deepEqual(m.typeStep("R15").body, { playerAvatarType: 3 });
assert.deepEqual(wo[1].body, HEX); assert.deepEqual(wo[3].body, SC);
assert.equal(m.wearOutfitSteps({ ...cur, type: "R15" }, { type: "R15", assets: [], colors: null, scales: null }).length, 1, "same type, no colours, no scales: only the items");
for (const s of wo) assert.doesNotThrow(() => m.assertAllowedStep(s));
const cr = m.createOutfitStep("  My look ", { type: "R15", assets: [A(1, 8)], colors: HEX, scales: SC });
assert.equal(cr.url, "https://avatar.roblox.com/v3/outfits/create"); assert.equal(cr.method, "POST");
assert.deepEqual(cr.body, { name: "My look", bodyColor3s: HEX, assets: [{ id: 1, assetType: { id: 8, name: "T8" } }], scale: SC, playerAvatarType: "R15", outfitType: 1 });
const ow = m.overwriteOutfitStep(55, "Keep", { type: "R6", assets: [], colors: null, scales: null });
assert.equal(ow.method, "PATCH"); assert.equal(ow.url, "https://avatar.roblox.com/v3/outfits/55"); assert.equal(ow.body.playerAvatarType, "R6");
assert.throws(() => m.overwriteOutfitStep(0, "x", cur)); assert.throws(() => m.overwriteOutfitStep(1.5, "x", cur));
assert.doesNotThrow(() => m.assertAllowedStep(cr)); assert.doesNotThrow(() => m.assertAllowedStep(ow));
// the whitelist: anything else must be refused (these fail if the whitelist is loosened)
for (const bad of [
  { method: "POST", url: "https://avatar.roblox.com/v1/outfits/5/delete" }, { method: "POST", url: "https://avatar.roblox.com/v2/avatar/set-wearing-assets/x" },
  { method: "POST", url: "https://evil.example.com/v2/avatar/set-wearing-assets" }, { method: "POST", url: "https://avatar.roblox.com.evil.com/v2/avatar/set-body-colors" },
  { method: "PATCH", url: "https://avatar.roblox.com/v3/outfits/abc" }, { method: "PATCH", url: "https://avatar.roblox.com/v3/outfits/5/x" }, { method: "POST", url: "https://avatar.roblox.com/v3/outfits/5" },
  { method: "PATCH", url: "https://avatar.roblox.com/v2/avatar/set-scales" }, { method: "POST", url: "https://friends.roblox.com/v1/users/1/unfriend" },
]) assert.throws(() => m.assertAllowedStep({ label: "x", body: {}, ...bad }), /blocked request/, bad.url);
assert.equal(m.checkOutfitName(""), "Give the outfit a name."); assert.equal(m.checkOutfitName("   "), "Give the outfit a name."); assert.ok(m.checkOutfitName("x".repeat(101))); assert.equal(m.checkOutfitName("ok"), null);

// ── result parsing ──
assert.deepEqual(m.parseWearResult({ success: true, invalidAssetIds: [] }), { ok: true, invalid: [] });
assert.deepEqual(m.parseWearResult({ success: false, invalidAssetIds: [] }), { ok: false, invalid: [] });
assert.deepEqual(m.parseWearResult({ success: true, invalidAssetIds: [4, 5] }), { ok: false, invalid: [4, 5] }, "success true but invalid ids = not ok");
assert.equal(m.parseWearResult({}).ok, true, "set-wearing-assets can answer {}; only an explicit failure counts");
assert.equal(m.errorText({ errors: [{ code: 1, message: "You already have the maximum number of outfits" }] }, "x"), "You already have the maximum number of outfits (code 1)");
assert.equal(m.errorText(undefined, "fallback"), "fallback");

// ── scales ──
let v = m.validateScales({ height: "0.95", width: "0.80" }, SC, null);
assert.equal(v.ok, true); assert.equal(v.scales.height, 0.95); assert.equal(v.scales.width, 0.8); assert.equal(v.scales.depth, 0.9, "depth is carried unchanged");
v = m.validateScales({ height: "1.2" }, SC, null);
assert.equal(v.ok, false); assert.match(v.errors[0], /height: 1.2 is outside 0.9 to 1.05/); assert.equal(v.scales.height, 1, "an out-of-range value is rejected, not clamped");
assert.equal(m.validateScales({ head: "0.94" }, SC, null).ok, false); assert.equal(m.validateScales({ head: "0.95" }, SC, null).ok, true, "range edges are inclusive");
assert.equal(m.validateScales({ height: "1,02" }, SC, null).scales.height, 1.02, "decimal comma");
assert.equal(m.validateScales({ height: "abc" }, SC, null).ok, false);
assert.equal(m.validateScales({ height: "0.954" }, SC, null).scales.height, 0.95, "rounded to the 0.01 increment");
assert.equal(m.validateScales({ proportion: "1" }, SC, { scales: { proportion: { min: 0, max: 0.5, increment: 0.01 } } }).ok, false, "live rules override the fallback");
assert.equal(m.validateScales({ depth: "5" }, SC, null).scales.depth, 0.9, "depth cannot be set here");
assert.deepEqual(Object.keys(m.scalesStep(SC).body), ["height", "width", "head", "depth", "proportion", "bodyType"]);

// ── colours ──
const P = RULES.bodyColorsPalette;
assert.deepEqual(m.parseColor("#ff8800", P), { ok: true, hex: "#FF8800" });
assert.deepEqual(m.parseColor("ff8800", P), { ok: true, hex: "#FF8800" });
assert.deepEqual(m.parseColor("#f80", P), { ok: true, hex: "#FF8800" });
assert.deepEqual(m.parseColor("194", P), { ok: true, hex: "#A3A2A5", brickColorId: 194, name: "Medium stone grey" });
assert.deepEqual(m.parseColor("BrickColor 1004", P), { ok: true, hex: "#FF0000", brickColorId: 1004, name: "Really red" });
assert.equal(m.parseColor("brickcolor:194", P).hex, "#A3A2A5");
assert.equal(m.parseColor("really RED", P).hex, "#FF0000", "palette name, any case");
assert.equal(m.parseColor("123456", P).hex, "#123456", "six digits are hex");
assert.equal(m.parseColor("#123", P).hex, "#112233", "a leading # always means hex");
assert.equal(m.parseColor("999", P).ok, false, "BrickColor outside the palette is refused"); assert.match(m.parseColor("999", P).error, /not in Roblox's allowed palette/);
for (const bad of ["", "  ", "#GG0000", "#12345", "zzz", "12345678", "#1234567"]) assert.equal(m.parseColor(bad, P).ok, false, bad);
assert.equal(m.nameOfHex("#a3a2a5", P), "Medium stone grey"); assert.equal(m.nameOfHex("#000000", P), null);
assert.deepEqual(Object.keys(m.colorsStep(HEX).body), ["headColor3", "torsoColor3", "leftArmColor3", "rightArmColor3", "leftLegColor3", "rightLegColor3"]);

// ── owned-item search and paging ──
const owned = [
  { id: 1, name: "Red Fedora", typeId: 8, typeName: "Hat", creator: "Roblox" }, { id: 2, name: "Blue Fedora", typeId: 8, typeName: "Hat", creator: "Bob" },
  { id: 3, name: "Fedora Wings", typeId: 46, typeName: "Back Accessory", creator: "Bobby" }, { id: 4, name: "No creator", typeId: 46, typeName: "Back Accessory" },
];
const f = (o) => m.filterItems(owned, { q: "", typeId: 0, creator: "", ...o }).map((i) => i.id);
assert.deepEqual(f({}), [1, 2, 3, 4]); assert.deepEqual(f({ q: "fedora" }), [1, 2, 3]); assert.deepEqual(f({ q: "FEDORA", typeId: 8 }), [1, 2]);
assert.deepEqual(f({ creator: "bob" }), [2, 3]); assert.deepEqual(f({ creator: "bob", q: "wings" }), [3]); assert.deepEqual(f({ q: "4" }), [4], "exact id match");
assert.deepEqual(f({ q: "nothing" }), []); assert.deepEqual(f({ creator: "zzz" }), [], "no creator never matches a creator filter"); assert.equal(f({ creator: "r" }).includes(4), false);
assert.equal(m.MAX_AUTO_PAGES, 2);
assert.equal(m.autoLoadAllowed(0), true); assert.equal(m.autoLoadAllowed(1), true); assert.equal(m.autoLoadAllowed(2), false, "the third automatic page is refused"); assert.equal(m.autoLoadAllowed(9), false);
const iu = new URL(m.inventoryUrl(8, "tok/en=")); assert.equal(iu.host, "avatar.roblox.com"); assert.equal(iu.pathname, "/v1/avatar-inventory");
assert.equal(iu.searchParams.get("itemCategories[0].ItemSubType"), "8"); assert.equal(iu.searchParams.get("itemCategories[0].ItemType"), "Asset"); assert.equal(iu.searchParams.get("pageToken"), "tok/en="); assert.equal(iu.searchParams.get("pageLimit"), "50");
assert.equal(new URL(m.inventoryUrl(8)).searchParams.has("pageToken"), false);
assert.throws(() => m.inventoryUrl(0)); assert.throws(() => m.inventoryUrl(NaN)); assert.throws(() => m.outfitsUrl(0)); assert.throws(() => m.outfitDetailsUrl(-1));
const ou = new URL(m.outfitsUrl(77, "p2")); assert.equal(ou.pathname, "/v2/avatar/users/77/outfits"); assert.equal(ou.searchParams.get("paginationToken"), "p2"); assert.equal(ou.searchParams.get("outfitType"), "1"); assert.equal(ou.searchParams.get("itemsPerPage"), "50");
assert.equal(m.outfitDetailsUrl(9), "https://avatar.roblox.com/v3/outfits/9/details");
const ch = m.typeChoices(RULES);
assert.ok(ch.find((g) => g.group === "Accessories").types.some((t) => t.id === 8));
assert.equal(ch.flatMap((g) => g.types).some((t) => t.id === 61), false, "emotes (maxNumber 0) are not offered");
assert.ok(m.typeChoices(null).length > 3, "fallback list when the live rules are not loaded");

console.log("avatareditor: all assertions passed");
