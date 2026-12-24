import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load(null, { code: `export * from "./features/avatar/look/types"; export * from "./features/avatar/look/read"; export * from "./features/avatar/look/cost"; export * from "./features/avatar/look/diff"; export * from "./features/avatar/look/plan"; export * from "./features/avatar/look/body"; export * from "./features/avatar/look/steps"; export * from "./features/avatar/look/emotes"; export * from "./features/avatar/look/rotate"; export * from "./features/avatar/look/games"; export * from "./features/avatar/look/code"; export * from "./features/avatar/look/owned"; export { lookToV2 } from "./features/avatar/look/groups"; export { assetIdsText, itemListText } from "./features/avatar/look/text";` });

const A = (id, type, name = "n" + id, extra = {}) => ({ id, name, assetType: { id: type, name: "T" + type }, ...extra });
const HEX = { headColor3: "#111111", torsoColor3: "#222222", leftArmColor3: "#333333", rightArmColor3: "#444444", leftLegColor3: "#555555", rightLegColor3: "#666666" };
const SC = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
const RULES = { wearableAssetTypes: m.FALLBACK_TYPES, scales: undefined, bodyColorsPalette: [{ brickColorId: 194, hexColor: "#A3A2A5", name: "Medium stone grey" }, { brickColorId: 1004, hexColor: "#FF0000", name: "Really red" }] };

// ── cost ──
const det = new Map([
  [1, { price: 100 }], [2, { price: 0 }], [3, { priceStatus: "Free" }], [4, {}],
  [5, { itemRestrictions: ["Limited"], lowestResalePrice: 5000, price: 10, isOffSale: true }], [6, { itemRestrictions: ["Collectible"], lowestPrice: 300 }],
  [7, { itemRestrictions: ["LimitedUnique"] }], [9, { itemRestrictions: ["Limited"], lowestResalePrice: 900, price: 40 }], [10, { price: 5, isOffSale: false }],
]);
const worn = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((id) => A(id, 8));
const cost = m.summarizeCost([...worn, A(30, 27, "torso", {}), A(1, 8)], new Map([...det, [30, { price: 999 }]]));
assert.equal(cost.onSaleTotal, 105, "regular price: 100 + 5 (id 2 has price 0 but is not marked free, so it is off sale, not free)");
assert.equal(cost.limitedTotal, 5000 + 300 + 40, "limited = cheapest way to own it: resale 5000 for an off-sale shop price 10, listing 300, on-sale shop price 40 beats resale 900");
assert.equal(cost.total, 105 + 5340);
assert.equal(cost.counts.free, 1); assert.equal(cost.counts.offSale, 2); assert.equal(cost.counts.unknown, 1, "not in the catalog response = unknown, never counted as 0 robux of cost"); assert.equal(cost.counts.limitedNoPrice, 1);
assert.equal(cost.exact, false);
assert.match(m.costBreakdown(cost), /on sale \(R\$ 105\)/);
assert.equal(m.summarizeCost([A(30, 27)], new Map([[30, { price: 999 }]])).total, 0, "body parts (27-31) are never counted");
assert.equal(m.summarizeCost([A(1, 8), A(1, 8)], det).onSaleTotal, 100, "an id listed twice counts once");
assert.equal(m.summarizeCost([], det).total, 0);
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
assert.equal(m.diffLooks(cur, { ...cur, scales: { ...SC, height: 1.001 } }).scales.length, 0, "far less than one step is rounding noise");
assert.equal(m.diffLooks(cur, { ...cur, assets: [A(1, 8), A(2, 11), A(3, 42, "c")] }).metaChanged.length, 0, "an outfit that lists no meta does not count as changed");
assert.equal(m.diffLooks({ ...cur, type: null }, tgt).type, null, "unknown type on one side: no claim");
const lines = m.describeDiff(d);
assert.ok(lines.some((l) => /^Take off.*n1/.test(l)) && lines.some((l) => /^Put on.*newhat/.test(l)) && lines.some((l) => /R15.*R6/.test(l)) && lines.some((l) => /Head.*#111111.*#ABCDEF/.test(l)), lines.join("|"));
assert.equal(m.describeDiff(m.diffLooks(cur, cur)).length, 1, "no change is said in one line, never an empty list");
assert.ok(m.describeDiff(d, { add: "Added to the outfit", remove: "Removed from the outfit" }).some((l) => l.startsWith("Removed from the outfit")));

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
assert.equal(plan.added.length, 1); assert.equal(plan.errors.length, 1); assert.match(plan.errors[0], /hatB.*\b10\b/);
assert.equal(plan.limits.accessories, 10);
assert.equal(m.buildPlan(accs(10), [A(500, 42)], new Set([100]), RULES).errors.length, 0, "taking one off makes room");
assert.equal(m.buildPlan(accs(10), [A(500, 42)], new Set(), RULES).assets.length, 10);
// same-type accessories stack (that is the point), but a second shirt replaces the first
plan = m.buildPlan([A(1, 42, "f1")], [A(2, 42, "f2")], new Set(), RULES);
assert.deepEqual(plan.assets.map((a) => a.id).sort(), [1, 2]);
assert.deepEqual(plan.beyondEditor, [{ typeId: 42, name: "Face Accessory", count: 2, max: 1 }], "2 face accessories is beyond the editor's rule of 1");
plan = m.buildPlan([A(11, 11, "s1")], [A(12, 11, "s2")], new Set(), RULES);
assert.deepEqual(plan.assets.map((a) => a.id), [12]); assert.deepEqual(plan.replaced.map((a) => a.id), [11]);
assert.equal(m.buildPlan([A(1, 8)], [A(1, 8)], new Set(), RULES).errors.length, 1, "worn already");
assert.match(m.buildPlan([], [A(9, 9999)], new Set(), RULES).errors[0], /n9/);
assert.match(m.buildPlan([], [A(9, 61)], new Set(), RULES).errors[0], /n9/, "emotes (maxNumber 0) are not wearable through set-wearing-assets");
assert.equal(m.buildPlan([], [A(9, 9999)], new Set(), null).errors.length, 0, "without rules nothing is rejected on type");
// layered clothing: meta.order required, defaults, shifting
plan = m.buildPlan([A(65, 65, "shirt", { meta: { order: 10, version: 1 } })], [A(66, 65, "shirt2")], new Set(), RULES);
assert.equal(plan.assets.find((a) => a.id === 66).meta.order, 10, "new layered item gets the default order");
assert.equal(plan.assets.find((a) => a.id === 65).meta.order, 11, "the one already at that order is pushed up");
assert.equal(m.buildPlan([], [A(41, 41, "hair")], new Set(), RULES).assets[0].meta.order, 13, "hair needs meta.order 13");
const ten = Array.from({ length: 10 }, (_, i) => A(200 + i, 64 + (i % 9), "l" + i, { meta: { order: i } }));
assert.match(m.buildPlan(ten, [A(300, 68)], new Set(), RULES).errors[0], /n300.*\b10\b/);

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
for (const bad of ["", "   ", "x".repeat(m.MAX_OUTFIT_NAME + 1)]) { const why = m.checkOutfitName(bad); assert.ok(typeof why === "string" && /name/i.test(why), why); }
for (const good of ["ok", "x".repeat(m.MAX_OUTFIT_NAME), ` ${"x".repeat(m.MAX_OUTFIT_NAME)} `]) assert.equal(m.checkOutfitName(good), null, "spaces around a name do not count");
assert.equal(m.checkOutfitName("x".repeat(60)), null, "the longest name Copy outfit suggests by itself (SUGGESTED in profile/copy/panel.ts)");

// ── result parsing ──
assert.deepEqual(m.parseWearResult({ success: true, invalidAssetIds: [] }), { ok: true, invalid: [] });
assert.deepEqual(m.parseWearResult({ success: false, invalidAssetIds: [] }), { ok: false, invalid: [] });
assert.deepEqual(m.parseWearResult({ success: true, invalidAssetIds: [4, 5] }), { ok: false, invalid: [4, 5] }, "success true but invalid ids = not ok");
assert.equal(m.parseWearResult({}).ok, true, "set-wearing-assets can answer {}; only an explicit failure counts");
assert.match(m.errorText({ errors: [{ code: 1, message: "You already have the maximum number of outfits" }] }, "x"), /^You already have the maximum number of outfits\b.*\b1\b/, "Roblox's own words first, then its code");
assert.equal(m.errorText(undefined, "fallback"), "fallback");

// ── scales ──
let v = m.validateScales({ height: "0.95", width: "0.80" }, SC, null);
assert.equal(v.ok, true); assert.equal(v.scales.height, 0.95); assert.equal(v.scales.width, 0.8); assert.equal(v.scales.depth, 0.9, "depth is carried unchanged");
v = m.validateScales({ height: "1.2" }, SC, null);
assert.equal(v.ok, false); assert.match(v.errors[0], /height.*1\.2.*0\.9.*1\.05/i); assert.equal(v.scales.height, 1, "an out-of-range value is rejected, not clamped");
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
assert.equal(m.parseColor("999", P).ok, false, "BrickColor outside the palette is refused"); assert.match(m.parseColor("999", P).error, /999/);
for (const known of ["194", "Really red"]) assert.notEqual(m.parseColor(known, []).error, m.parseColor(known, [{ brickColorId: 1, hexColor: "#F2F3F3", name: "White" }]).error, "without Roblox's list nobody can say that it is not in it");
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
assert.ok(ch.find((g) => g.types.some((t) => t.id === 8)).types.some((t) => t.id === 41), "hats and hair accessories share a group");
assert.equal(ch.flatMap((g) => g.types).some((t) => t.id === 61), false, "emotes (maxNumber 0) are not offered");
assert.ok(m.typeChoices(null).length > 3, "fallback list when the live rules are not loaded");

// The outfit tools find the refusal of an item by "<name>: ", for each of the reasons.
const none = { accessories: 0, layered: 0 }, capHat = A(5, 8, "Cap");
for (const e of [m.buildPlan([], [capHat], new Set(), null, none).errors[0], m.buildPlan([], [A(5, 65, "Cap")], new Set(), null, none).errors[0], m.buildPlan([], [A(5, 61, "Cap")], new Set(), RULES).errors[0], m.addMany([capHat], [capHat], null).errors[0]]) assert.ok(e.startsWith("Cap: "), e);

// ── configurable caps (Studio: wear MANY accessories) ──
assert.equal(m.clampCap(5), 5); assert.equal(m.clampCap(0), 1, "below min -> 1"); assert.equal(m.clampCap(999), 64, "above max -> 64"); assert.equal(m.clampCap("abc"), 20, "junk -> generous default"); assert.equal(m.clampCap(3.9), 3, "floored");
assert.deepEqual(m.capsFrom(12), { accessories: 12, layered: 12 }); assert.deepEqual(m.capsFrom("x"), { accessories: 20, layered: 20 });
assert.equal(m.DEFAULT_CAPS.accessories, m.MAX_ACCESSORIES); assert.equal(m.EDITOR_ACCESSORY_CAP, 10);
assert.match(m.buildPlan(accs(3), [A(500, 42, "x")], new Set(), RULES, { accessories: 3, layered: 3 }).errors[0], /x.*\b3\b/, "error text shows the configured cap, not a hard-coded 10");
assert.equal(m.buildPlan(accs(3), [A(500, 42)], new Set(), RULES, { accessories: 3, layered: 3 }).added.length, 0, "cap 3, 3 worn: the 4th is refused");
assert.equal(m.buildPlan(accs(12), [A(500, 42, "x")], new Set(), RULES, { accessories: 20, layered: 20 }).errors.length, 0, "cap 20: a 13th accessory fits (this is the whole point)");
assert.equal(m.buildPlan(accs(10), [A(500, 42)], new Set(), RULES).errors.length, 1, "omitting caps keeps the default 10 (11th refused) — guards against a cap regression");

// ── lookToV2 (render-ready avatar for the live 3D preview) ──
const L2 = { type: "R6", assets: [A(1, 8, "hat", { currentVersionId: 9, meta: { order: 1 } }), A(2, 11, "shirt")], colors: HEX, scales: SC };
const v2 = m.lookToV2(L2);
assert.equal(v2.playerAvatarType, "R6"); assert.deepEqual(v2.bodyColor3s, HEX); assert.deepEqual(v2.scales, SC);
assert.deepEqual(v2.assets[0], { id: 1, assetType: { id: 8, name: "T8" }, currentVersionId: 9, meta: { order: 1 } });
assert.deepEqual(v2.assets[1], { id: 2, assetType: { id: 11, name: "T11" } }, "no currentVersionId / no meta -> those keys omitted");
assert.deepEqual(m.lookToV2({ type: null, assets: [], colors: null, scales: null }), { playerAvatarType: "R15", scales: {}, bodyColor3s: {}, assets: [] }, "null type -> R15; null colours/scales -> empty objects");

// ── shareable look code: encode/decode round-trip + failing-case guards ──
const codeLook = { type: "R6", assets: [A(123, 8), A(456, 41)], colors: HEX, scales: SC };
const code = m.encodeLook(codeLook);
assert.ok(code.startsWith("RXA1~"), code);
const back = m.decodeLook(code);
assert.equal(back.type, "R6");
assert.deepEqual(m.decodeLook(` ${code.slice(0, 3)}\n${code.slice(3, 30)}\r\n${code.slice(30, 50)} \t${code.slice(50)}\n`), back, "a code wrapped by a mail or chat program is still whole");
assert.equal(m.decodeLook(code.slice(0, 40)), null, "a piece of a code is no code");
assert.deepEqual(back.assets.map((a) => [a.id, a.assetType.id]), [[123, 8], [456, 41]]);
assert.deepEqual(back.colors, HEX);
for (const k of Object.keys(SC)) assert.ok(Math.abs(back.scales[k] - SC[k]) < 1e-6, `scale ${k} round-trips`);
assert.equal(m.encodeLook(back), code, "decode then re-encode is stable");
assert.equal(back.assets[0].name, "#123", "names are not stored; a decoded item is a #id placeholder");
assert.equal(back.assets[1].assetType.name, "Hair Accessory", "type id resolves to a name via the fallback table");
const back2 = m.decodeLook(m.encodeLook({ type: "R15", assets: [A(7, 8)], colors: null, scales: null }));
assert.equal(back2.type, "R15"); assert.equal(back2.colors, null); assert.equal(back2.scales, null);
const b64 = (o) => "RXA1~" + Buffer.from(JSON.stringify(o)).toString("base64url");
for (const bad of ["", "nope", "RXA1~", "RXA1~!!!", b64("not json but quoted") + "~", b64({ v: 2, a: [] }), b64({ v: 1 }), b64({ v: 1, a: "x" })])
  assert.equal(m.decodeLook(bad), null, "malformed look code must return null, never throw: " + bad);
assert.equal(m.decodeLook("RXA1~" + Buffer.from("not json").toString("base64url")), null, "bad JSON -> null");
assert.equal(m.decodeLook(b64({ v: 1, t: 0, a: [], s: [1e6, 1, 1, 1, 0, 0] })).scales, null, "a wild size is no size: it would keep the 3D view busy for good");
const weird = m.decodeLook(b64({ v: 1, t: 0, a: [[5, 8], [5, 8], [-1, 8], ["x", 8]], c: ["zzz", "111111", "222222", "333333", "444444", "555555"], s: null }));
assert.deepEqual(weird.assets.map((a) => a.id), [5], "duplicate, negative and non-numeric ids dropped");
assert.equal(weird.colors, null, "one bad hex in the array -> colours dropped entirely, never half a set");

// ── copy helpers ──
assert.deepEqual(m.assetIdsText({ assets: [A(1, 8), A(2, 11)] }).match(/\d+/g), ["1", "2"]);
assert.match(m.itemListText({ assets: [A(9, 8, "Cool Hat")] }), /^(?=.*Cool Hat)(?=.*T8)(?=.*\b9\b).*$/, "one line per item: name, kind and id");
assert.equal(m.assetIdsText({ assets: [] }), "");

// ── outfit roller: one item per kind, locked kinds stay, no item twice ──
const slot = (tid, ids) => ({ typeId: tid, typeName: "T" + tid, pool: ids.map((id) => A(id, tid)) });
const rollSlotsA = [slot(8, [11, 12, 13]), slot(42, [21, 22]), slot(11, [31])];
assert.deepEqual(m.rollSlots(rollSlotsA, new Map(), () => 0).map((a) => a.id), [11, 21, 31], "rng->0 picks the first item of each slot");
assert.deepEqual(m.rollSlots([slot(8, [5, 6]), slot(42, [5, 7])], new Map(), () => 0).map((a) => a.id), [5, 7], "id 5 used by slot 8 -> slot 42 picks 7, never a duplicate");
const rl = m.rollSlots(rollSlotsA, new Map([[8, A(99, 8, "locked")]]), () => 0);
assert.equal(rl.find((a) => a.assetType.id === 8).id, 99, "a locked slot keeps its winner whatever the rng");
assert.equal(rl.find((a) => a.assetType.id === 42).id, 21, "unlocked slots still roll");
assert.equal(m.rollSlots([slot(8, [])], new Map(), () => 0).length, 0, "an empty pool is skipped");
assert.deepEqual(m.rollSlots([slot(8, [1, 2, 3])], new Map(), () => 0.999).map((a) => a.id), [3], "rng near 1 clamps to the last index (no out-of-range)");
const rollCur = [A(100, 8, "oldhat"), A(200, 11, "oldshirt"), A(300, 46, "cape")];
assert.deepEqual(m.applyRoll(rollCur, rollSlotsA, [A(11, 8), A(31, 11)]).map((a) => a.id).sort((a, b) => a - b), [11, 31, 300], "applyRoll replaces the rolled slot types (8,11) and keeps the rest (back accessory 46)");
{ // Roblox refuses the whole list when hair or a layer comes without its order
  const kinds = [slot(41, [51]), slot(67, [52])], body = m.wearingPayload(m.applyRoll([A(8, 65, "shirt", { meta: { order: 12, version: 1 } }), A(300, 46, "cape")], kinds, [A(51, 41), A(52, 67)])).assets, orders = [8, 51, 52].map((id) => body.find((a) => a.id === id).meta?.order);
  assert.ok(orders.every(Number.isFinite), orders.join()); assert.equal(new Set(orders).size, 3, "no two layers with one number"); assert.equal(body.find((a) => a.id === 300).meta, undefined, "a cape has no layer");
}


// ── drag-to-add verdict (the same rules as the + Wear plan button) ──
{
  const worn = [A(1, 8, "Worn Hat"), A(2, 11, "Shirt")];
  assert.deepEqual(m.dropVerdict(worn, [], new Set(), A(3, 8, "New Hat"), RULES), { ok: true });
  assert.match(m.dropVerdict(worn, [], new Set(), A(1, 8, "Worn Hat"), RULES).reason, /Worn Hat/, "an item you already wear cannot be dropped");
  assert.match(m.dropVerdict(worn, [A(3, 8, "New Hat")], new Set(), A(3, 8, "New Hat"), RULES).reason, /New Hat/, "dropping twice is refused");
  assert.deepEqual(m.dropVerdict(worn, [], new Set([1]), A(1, 8, "Worn Hat"), RULES), { ok: true }, "an item queued for take-off may be put back");
  const full = Array.from({ length: 10 }, (_, i) => A(500 + i, 8, "H" + i));
  assert.match(m.dropVerdict(full, [], new Set(), A(600, 8, "Eleventh"), RULES, { accessories: 10, layered: 10 }).reason, /Eleventh.*\b10\b/, "over the cap the drop is refused with the reason");
  assert.deepEqual(m.dropVerdict(full, [], new Set([500]), A(600, 8, "Eleventh"), RULES, { accessories: 10, layered: 10 }), { ok: true }, "taking one off makes room");
}

// ── emote slots ──
{
  const e = (id, name = "E" + id) => ({ assetId: id, name });
  const cur = m.emotesFromAvatar({ emotes: [{ assetId: 11, assetName: "Wave", position: 1 }, { assetId: 12, assetName: "Dance", position: 3 }, { assetId: 13, position: 3 }, { assetId: 14, position: 9 }, { assetId: -1, position: 2 }, "x", null] });
  assert.equal(cur.length, 8, "always 8 slots");
  assert.deepEqual(cur.map((s) => s?.assetId ?? 0), [11, 0, 12, 0, 0, 0, 0, 0], "slot 1 and 3 filled; a second row for slot 3, slot 9, a negative id and junk are dropped");
  assert.equal(cur[0].name, "Wave"); assert.equal(m.emotesFromAvatar(null).every((s) => s === null), true);
  const a = m.setEmoteSlot(cur, 2, e(12, "Dance"));
  assert.deepEqual(a.map((s) => s?.assetId ?? 0), [11, 12, 0, 0, 0, 0, 0, 0], "an emote already on the bar MOVES (never sits in two slots)");
  assert.deepEqual(cur.map((s) => s?.assetId ?? 0), [11, 0, 12, 0, 0, 0, 0, 0], "the input array is not mutated");
  assert.equal(m.setEmoteSlot(a, 1, null)[0], null, "null clears the slot");
  for (const slot of [0, 9, 1.5]) assert.throws(() => m.setEmoteSlot(cur, slot, e(1)));
  assert.deepEqual(m.diffEmotes(cur, a).map((c) => c.slot), [2, 3], "moving Dance from 3 to 2 changes exactly slots 2 and 3");
  assert.deepEqual(m.diffEmotes(cur, cur), []);
  const said = m.describeEmoteChanges(m.diffEmotes(cur, a));
  assert.equal(said.length, 2, "one line for each slot"); assert.match(said[0], /Slot 2\b.*Dance/); assert.match(said[1], /Slot 3\b.*Dance/); assert.notEqual(said[0].replace("2", "3"), said[1], "filled and emptied read differently");
  const st = m.emoteStep(a);
  assert.equal(st.method, "PATCH"); assert.equal(st.url, "https://avatar.roblox.com/v4/avatar");
  assert.deepEqual(st.body, { updateTypes: ["UpdateEmotes"], avatarDefinition: { updateAvatarConfig: { emoteRequestModels: [{ assetId: 11, position: 1 }, { assetId: 12, position: 2 }] } } }, "exact v4 emote payload: filled slots only, 1-based positions");
  assert.deepEqual(m.emoteStep(m.emptyEmoteSlots()).body.avatarDefinition.updateAvatarConfig.emoteRequestModels, [], "an all-empty bar is sent as an empty list (clears every slot)");
  assert.doesNotThrow(() => m.assertAllowedStep(st));
  for (const bad of [{ method: "POST", url: "https://avatar.roblox.com/v4/avatar" }, { method: "PATCH", url: "https://avatar.roblox.com/v4/avatar/users/1" }, { method: "PATCH", url: "https://avatar.roblox.com/v4/outfits/5" }, { method: "PATCH", url: "https://avatar.roblox.com/v4/avatar?x=1" }, { method: "PATCH", url: "https://avatar.roblox.com.evil.com/v4/avatar" }])
    assert.throws(() => m.assertAllowedStep({ label: "x", body: {}, ...bad }), /blocked request/, bad.method + " " + bad.url);
  assert.deepEqual(m.parseEmoteResult({ success: true, invalidAssets: [], validation: { invalidEmotes: [] } }), { ok: true, invalid: [] });
  assert.deepEqual(m.parseEmoteResult({ success: true, validation: { invalidEmotes: [{ assetId: 12, position: 2, error: "no" }] } }), { ok: false, invalid: [12] }, "success:true with a refused emote is still a failure");
  assert.deepEqual(m.parseEmoteResult({ success: true, validation: { invalidEmotes: [{ error: "no" }] } }), { ok: false, invalid: [] }, "also when its id can't be read");
  assert.equal(m.parseEmoteResult({}).ok, false, "no success flag is not success");
  assert.equal(m.parseEmoteResult(null).ok, false);
}

// ── layered clothing order ──
{
  const L = (id, type, order, extra = {}) => A(id, type, "L" + id, { meta: { order, version: 1, ...extra } });
  const worn = [A(1, 8, "hat"), L(10, 65, 10), L(11, 68, 11), L(12, 67, 12)]; // shirt-acc 10, sweater 11, jacket 12
  assert.deepEqual(m.layerSequence(worn).map((a) => a.id), [10, 11, 12], "inner to outer by meta.order; non-layered items are not in the sequence");
  const out = m.moveLayered(worn, 10, "out");
  assert.deepEqual(m.layerSequence(out).map((a) => a.id), [11, 10, 12], "moving the innermost item outward swaps it with its neighbour");
  assert.deepEqual([...m.layerOrders(out)], [[11, 10], [10, 11], [12, 12]], "the neighbours trade their order values");
  assert.equal(out.find((a) => a.id === 1).meta, undefined, "non-layered items are untouched");
  assert.equal(m.moveLayered(worn, 12, "out"), null, "the outermost item cannot go further out"); assert.equal(m.moveLayered(worn, 10, "in"), null, "nor the innermost further in");
  assert.equal(m.moveLayered(worn, 999, "in"), null); assert.equal(m.moveLayered(worn, 1, "out"), null, "a hat is not layered clothing");
  assert.deepEqual(m.layerSequence(m.moveLayered(m.moveLayered(worn, 10, "out"), 10, "out")).map((a) => a.id), [11, 12, 10], "two moves go two steps");
  // a tie (two items with the same order) must still swap; a plain value swap would do nothing here
  const tie = [L(20, 65, 5), L(21, 68, 5), L(22, 67, 6)];
  const tied = m.moveLayered(tie, 20, "out");
  assert.deepEqual(m.layerSequence(tied).map((a) => a.id), [21, 20, 22], "equal orders are broken so the move takes effect");
  const ords = [...m.layerOrders(tied).values()]; assert.deepEqual(ords, [...ords].sort((a, b) => a - b)); assert.equal(new Set(ords).size, ords.length, "orders stay strictly increasing and unique");
  // items without meta use the type default order (LAYER_ORDER) and still sort
  assert.deepEqual(m.layerSequence([A(30, 67), A(31, 66), A(32, 70)]).map((a) => a.id), [32, 31, 30], "defaults: shoes 5, pants 6, jacket 12");
  // payload: set-wearing-assets with order + puffiness + version on layered items only
  const step = m.wearStep(m.applyLayerMeta(out), "Set the layer order");
  assert.equal(step.url, "https://avatar.roblox.com/v2/avatar/set-wearing-assets"); assert.doesNotThrow(() => m.assertAllowedStep(step));
  const body = step.body.assets;
  assert.deepEqual(body.find((a) => a.id === 10), { id: 10, assetType: { id: 65, name: "T65" }, meta: { version: 1, order: 11, puffiness: 1 } }, "meta.order is the new order, puffiness defaults to 1, version kept");
  assert.deepEqual(body.find((a) => a.id === 11).meta, { version: 1, order: 10, puffiness: 1 });
  assert.equal(body.find((a) => a.id === 1).meta, undefined, "the hat carries no layered meta");
  assert.equal(m.wearStep(m.applyLayerMeta([L(40, 65, 3, { puffiness: 0.5 })]), "x").body.assets[0].meta.puffiness, 0.5, "an existing puffiness is kept, not reset to 1");
  assert.deepEqual(m.applyOrders(worn, new Map([[12, 1], [999, 5]])).find((a) => a.id === 12).meta, { order: 1, version: 1 }, "applyOrders sets known layered ids and ignores unknown ones");
}

// ── outfit rotator ──
{
  const S = (o = {}) => m.normalizeRotator({ enabled: true, userId: 7, outfitIds: [1, 2, 3], intervalMinutes: 30, lastRotatedAt: 1_000_000, ...o });
  for (const n of [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440]) assert.equal(m.clampInterval(n), n, "an interval somebody saved stays what it is");
  assert.equal(m.clampInterval(4), 5); assert.equal(m.clampInterval(31), 45, "rounds UP to an allowed value"); assert.equal(m.clampInterval(99999), 1440); assert.equal(m.clampInterval("x"), 60); assert.equal(m.clampInterval(NaN), 60); assert.equal(m.clampInterval(1440), 1440);
  assert.equal(m.MIN_ROTATION_OUTFITS, 2); assert.equal(m.MAX_ROTATION_OUTFITS, 100);
  const big = m.normalizeRotator({ enabled: true, userId: 1, outfitIds: Array.from({ length: 150 }, (_, i) => i + 1) });
  assert.equal(big.outfitIds.length, 100, "never more than 100 outfits");
  assert.deepEqual(m.normalizeRotator({ outfitIds: [3, 3, -1, 0, "x", 4, 2.5] }).outfitIds, [3, 4], "duplicates, non-positive and junk ids dropped");
  { const none = m.normalizeRotator("garbage"); assert.deepEqual([none.enabled, none.userId, none.outfitIds, none.claim], [false, 0, [], null]); } assert.equal(m.normalizeRotator({ enabled: "yes" }).enabled, false, "only a real true turns it on");
  // active = enabled + known user + at least 2 outfits
  assert.equal(m.isRotationActive(S()), true);
  assert.equal(m.isRotationActive(S({ enabled: false })), false); assert.equal(m.isRotationActive(S({ outfitIds: [1] })), false, "one outfit is not a rotation"); assert.equal(m.isRotationActive(S({ userId: 0 })), false);
  assert.equal(m.nextRotationAt(S()), 1_000_000 + 30 * 60_000); assert.equal(m.nextRotationAt(S({ enabled: false })), null);
  // round robin
  assert.equal(m.pickNextOutfitId(S({ lastOutfitId: null })), 1, "starts with the first"); assert.equal(m.pickNextOutfitId(S({ lastOutfitId: 1 })), 2);
  assert.equal(m.pickNextOutfitId(S({ lastOutfitId: 3 })), 1, "wraps around"); assert.equal(m.pickNextOutfitId(S({ lastOutfitId: 99 })), 1, "a last outfit no longer in the list restarts at the first");
  assert.equal(m.pickNextOutfitId(S({ outfitIds: [] })), null);
  // due / scheduling
  const at = 1_000_000 + 30 * 60_000;
  assert.equal(m.isRotationDue(S(), at - 1), false, "not before the interval is up"); assert.equal(m.isRotationDue(S(), at), true); assert.equal(m.isRotationDue(S(), at + 5e6), true);
  assert.equal(m.isRotationDue(S({ enabled: false }), at + 5e6), false, "STOPPED never rotates, however overdue");
  assert.equal(m.isRotationDue(S({ outfitIds: [1] }), at + 5e6), false);
  assert.equal(m.isRotationDue(S({ claim: `${at - m.ROTATOR_CLAIM_STALE_MS + 1} abc` }), at), false, "a young claim: another tab is at it");
  assert.equal(m.isRotationDue(S({ claim: `${at - m.ROTATOR_CLAIM_STALE_MS} abc` }), at), true, "a stale claim (crashed tab) can be taken over"); assert.equal(m.isRotationDue(S({ claim: `${at + 9e6} abc` }), at), true, "also one from before the clock was put back");
  assert.equal(m.isRotationDue(S({ claim: "4" }), at), true, "a count of lost answers stops nobody");
  assert.equal(m.rotatorDelayMs(S({ enabled: false }), 5), null, "stopped = NO timer at all");
  assert.equal(m.rotatorDelayMs(S({ outfitIds: [1] }), 5), null);
  assert.equal(m.rotatorDelayMs(S(), at - 600_000, 0), 600_000, "waits until due");
  assert.equal(m.rotatorDelayMs(S(), at + 99, 0), m.ROTATOR_MIN_DELAY_MS, "overdue still waits the floor (never fires the second a page opens)");
  assert.equal(m.rotatorDelayMs(S(), at + 99, 1), m.ROTATOR_MIN_DELAY_MS + m.ROTATOR_JITTER_MS, "plus some jitter");
  assert.equal(m.rotatorDelayMs(S({ intervalMinutes: 1440, lastRotatedAt: 9e15 }), 0, 0), m.ROTATOR_MIN_DELAY_MS, "the clock was ahead then: due now, not in years");
  assert.equal(m.rotatorDelayMs(S({ claim: `${at} x` }), at, 0), m.ROTATOR_CLAIM_STALE_MS, "another tab has the turn: a look when its claim is over");
  // picking outfits
  assert.deepEqual(m.toggleRotationOutfit(S({ outfitIds: [1, 2] }), 3), { outfitIds: [1, 2, 3], enabled: true });
  assert.deepEqual(m.toggleRotationOutfit(S({ outfitIds: [1, 2] }), 2), { outfitIds: [1], enabled: false }, "dropping below two outfits switches it off");
  assert.equal(m.toggleRotationOutfit(S({ outfitIds: Array.from({ length: 100 }, (_, i) => i + 1) }), 500).outfitIds.length, 100, "the 101st outfit is not added");
  // the confirm names the interval, the outfits and that it changes the avatar
  const lines = m.rotatorConfirmLines(30, ["Casual", "Fancy"], Date.UTC(2026, 0, 1, 12, 0)).join(" | ");
  assert.ok(lines.includes(m.intervalLabel(30)), "how often"); assert.match(lines, /avatar/i); assert.match(lines, /Casual.*Fancy/, "in their order"); assert.match(lines, /\d\D\d\d/, "when the first change comes"); assert.match(lines, /stop/i, "how to end it");
  assert.match(m.intervalLabel(15), /\b15 min/i); assert.match(m.intervalLabel(60), /hour/i); assert.match(m.intervalLabel(180), /\b3 h/i); assert.match(m.intervalLabel(1440), /day/i); assert.equal(new Set(m.ROTATION_INTERVALS.map(m.intervalLabel)).size, m.ROTATION_INTERVALS.length, "each its own words");
}

// ── outfit per game ──
{
  const map = m.normalizeGameOutfits({ 123: 77, 456: { default: 5, R6: 6, bad: 9 }, abc: 1, 0: 3, 789: { R15: -2 }, 55: "x" });
  assert.deepEqual(map, { 123: { default: 77 }, 456: { default: 5, R6: 6 } }, "legacy single id -> default; bad keys, ids and empty games dropped");
  assert.deepEqual(m.normalizeGameOutfits(null), {});
  const a = m.setGameOutfit({}, 100, "default", 7);
  assert.deepEqual(a, { 100: { default: 7 } });
  const b = m.setGameOutfit(a, 100, "R15", 9); assert.deepEqual(b, { 100: { default: 7, R15: 9 } }); assert.deepEqual(a, { 100: { default: 7 } }, "the input map is not mutated");
  assert.deepEqual(m.setGameOutfit(b, 100, "default", undefined), { 100: { R15: 9 } });
  assert.deepEqual(m.setGameOutfit(m.setGameOutfit(b, 100, "default", undefined), 100, "R15", undefined), {}, "a game with no outfit left is removed");
  assert.throws(() => m.setGameOutfit({}, 0, "default", 1), /place id/); assert.throws(() => m.setGameOutfit({}, 5, "default", -3), /outfit id/);
  const e = { default: 1, R6: 6 };
  assert.equal(m.resolveGameOutfit(e, "R6"), 6, "an R6 game uses the R6 slot"); assert.equal(m.resolveGameOutfit(e, "R15"), 1, "no R15 slot: the default"); assert.equal(m.resolveGameOutfit(e, "PlayerChoice"), 1); assert.equal(m.resolveGameOutfit(e, null), 1, "unreadable avatar type: the default");
  assert.equal(m.resolveGameOutfit({ R6: 6 }, null), null, "no default and no matching slot: no outfit, so no prompt"); assert.equal(m.resolveGameOutfit(undefined, "R6"), null);
  assert.equal(m.parsePlaceId("https://www.roblox.com/games/920587237/Adopt-Me"), 920587237); assert.equal(m.parsePlaceId("  12345 "), 12345); assert.equal(m.parsePlaceId("https://www.roblox.com/de/games/55?x=1"), 55);
  for (const bad of ["", "0", "abc", "https://evil.com/games/123", "https://www.roblox.com/users/123/profile", "https://www.roblox.com.evil.com/games/1", "12 34"]) assert.equal(m.parsePlaceId(bad), null, bad);
  assert.equal(m.placeIdFromPath("/games/606849621/Jailbreak"), 606849621); assert.equal(m.placeIdFromPath("/es/games/5"), 5); assert.equal(m.placeIdFromPath("/catalog/5"), null); assert.equal(m.placeIdFromPath("/games/0/x"), null); assert.equal(m.placeIdFromPath("/games"), null);
  assert.equal(m.parseGameStartType({ gameAvatarType: "MorphToR6" }), "R6"); assert.equal(m.parseGameStartType({ gameAvatarType: "MorphToR15" }), "R15"); assert.equal(m.parseGameStartType({ gameAvatarType: "PlayerChoice" }), "PlayerChoice"); assert.equal(m.parseGameStartType({}), null); assert.equal(m.parseGameStartType(null), null);
  assert.equal(m.gameStartInfoUrl(9), "https://avatar.roblox.com/v1/game-start-info?universeId=9"); assert.throws(() => m.gameStartInfoUrl(0)); assert.throws(() => m.gameStartInfoUrl(1.2));
}

console.log("avatareditor: all assertions passed");
