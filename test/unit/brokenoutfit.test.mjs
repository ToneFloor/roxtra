// Pure logic of "outfits with deleted items" (src/shared/brokenOutfit.ts). Shapes below are the real ones seen logged out on 2026-12-18
// (avatar v3 outfit details, thumbnails users/outfits + assets); ids and names are synthetic.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const m = await load("src/shared/brokenOutfit.ts");
const ae = await load("src/shared/avatareditor.ts");

// a v3 details answer: one deleted shirt ("[ Content Deleted ]"), one moderated pants item that kept its name, two healthy items
const RAW = {
  id: 2001, name: "Old look", playerAvatarType: "R15", outfitType: "Avatar", isEditable: true, universeId: 0, inventoryType: "Outfit",
  assets: [
    { id: 11, name: "[ Content Deleted ]", assetType: { id: 11, name: "Shirt" }, currentVersionId: 110 },
    { id: 12, name: "Cool Pants", assetType: { id: 12, name: "Pants" }, currentVersionId: 120 },
    { id: 13, name: "Red Cap", assetType: { id: 8, name: "Hat" }, currentVersionId: 130 },
    { id: 14, name: "Smile - Head", assetType: { id: 79, name: "DynamicHead" }, currentVersionId: 140, meta: { headShape: "Roundy", version: 1 } },
  ],
  bodyColor3s: { headColor3: "FFCC99", torsoColor3: "FFCC99", rightArmColor3: "FFCC99", leftArmColor3: "FFCC99", rightLegColor3: "FFCC99", leftLegColor3: "FFCC99" },
  scale: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 },
};
const look = ae.lookFromOutfit(RAW);
const STATES = m.parseStates({ data: [{ targetId: 11, state: "Blocked", imageUrl: "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter" },
  { targetId: 12, state: "Blocked", imageUrl: "x" }, { targetId: 13, state: "Completed", imageUrl: "y" }, { targetId: 14, state: "Completed" }, { targetId: "bad", state: "Blocked" }, null, { targetId: 15 }] });
assert.deepEqual([...STATES], [[11, "Blocked"], [12, "Blocked"], [13, "Completed"], [14, "Completed"]], "bad rows are skipped");
assert.deepEqual([...m.parseStates(null)], []); assert.deepEqual([...m.parseStates({ data: "x" })], []);

// ── detection ──
const bad = m.unavailableAssets(look.assets, STATES);
assert.deepEqual(bad.map((a) => a.id), [11, 12], "deleted name OR blocked asset thumbnail");
assert.deepEqual(m.unavailableAssets(look.assets, new Map()).map((a) => a.id), [11], "the deleted name alone is enough (thumbnail states unknown)");
assert.deepEqual(m.unavailableAssets(look.assets, new Map([[13, "Pending"], [14, "Error"]])).map((a) => a.id), [11], "Pending / Error asset thumbnails are not evidence");
assert.equal(m.DELETED_NAME.test("[Content Deleted]"), true); assert.equal(m.DELETED_NAME.test("[ content  deleted ]"), true);
assert.equal(m.DELETED_NAME.test("Content Deleted Hat"), false, "only Roblox's exact marker"); assert.equal(m.DELETED_NAME.test("[ Deleted ]"), false);
// failing-case guard: a healthy outfit has nothing unavailable
assert.deepEqual(m.unavailableAssets(look.assets.slice(2), STATES), []);
// outfit thumbnail states
for (const s of ["Blocked", "Error"]) assert.equal(m.isBrokenState(s), true, s);
for (const s of ["Completed", "Pending", "InReview", undefined, null, ""]) assert.equal(m.isBrokenState(s), false, String(s));

// ── the look without them, and the render request body ──
const rest = m.withoutAssets(look, bad);
assert.deepEqual(rest.assets.map((a) => a.id), [13, 14]);
assert.equal(look.assets.length, 4, "never mutates the input");
assert.deepEqual(rest.colors, look.colors); assert.deepEqual(rest.scales, look.scales); assert.equal(rest.type, "R15");
const body = m.repairBody(look, bad);
assert.deepEqual(body.thumbnailConfig, { thumbnailId: 1, thumbnailType: "2d", size: "420x420" }, "a 2D picture, same config as the banned-avatar pictures");
assert.deepEqual(body.avatarDefinition.assets, [
  { id: 13, assetType: { id: 8, name: "Hat" }, currentVersionId: 130 },
  { id: 14, assetType: { id: 79, name: "DynamicHead" }, currentVersionId: 140, meta: { headShape: "Roundy", version: 1 } },
], "only the remaining items, with type, version and meta");
assert.equal(body.avatarDefinition.bodyColors.headColor, "#FFCC99", "hex body colours with #");
assert.deepEqual(body.avatarDefinition.playerAvatarType, { playerAvatarType: "R15" });
assert.deepEqual(body.avatarDefinition.scales, { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 });
assert.ok(!JSON.stringify(body).includes('"id":11') && !JSON.stringify(body).includes('"id":12'), "no unavailable id anywhere in the body");

// ── text ──
assert.equal(m.badgeText(1), "1 item unavailable"); assert.equal(m.badgeText(3), "3 items unavailable");
assert.equal(m.itemLine(look.assets[0]), "Deleted item (Shirt) #11", "a deleted item has no real name left");
assert.equal(m.itemLine(look.assets[1]), "Cool Pants (Pants) #12");
assert.equal(m.itemLine({ id: 9, name: "#9", assetType: { id: 0, name: "Unknown" } }), "#9 #9");

// ── batching: <= 100 ids per thumbnails GET, unique and valid, none for none ──
assert.deepEqual(m.idBatches([]), []);
assert.deepEqual(m.idBatches([3, 3, -1, 0, 1.5, 4]), [[3, 4]]);
const many = m.idBatches(Array.from({ length: 250 }, (_, i) => i + 1));
assert.deepEqual(many.map((b) => b.length), [100, 100, 50]);
console.log("brokenoutfit: ok");
