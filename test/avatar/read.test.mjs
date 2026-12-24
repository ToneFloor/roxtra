// An answer we can't read is an error, never "nothing worn" (DECISIONS.md, decision 40). In 0.8.0 every case below became an empty avatar, and the
// next click then took everything off.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/avatar/look/read.ts");

const HEX = { headColor3: "#111111", torsoColor3: "222222", leftArmColor3: "#333333", rightArmColor3: "#444444", leftLegColor3: "#555555", rightLegColor3: "#666666" };
const SC = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
const HAT = { id: 1, name: "a", assetType: { id: 8, name: "Hat" }, currentVersionId: 5, meta: { order: 2 } };
const AVATAR = { playerAvatarType: 3, bodyColor3s: HEX, scales: SC, assets: [HAT, { id: 2, assetType: { id: 11, name: "Shirt" } }, HAT] };

test("a whole avatar", () => {
  const look = m.readAvatar(AVATAR);
  assert.equal(look.type, "R15");
  assert.deepEqual(look.assets, [HAT, { id: 2, name: "#2", assetType: { id: 11, name: "Shirt" } }], "an item listed twice counts once");
  assert.equal(look.colors.torsoColor3, "#222222");
  assert.deepEqual(look.scales, SC);
  assert.deepEqual(m.readAvatar({ ...AVATAR, assets: [] }).assets, [], "really wearing nothing is fine");
});
test("anything else is an error", () => {
  const bad = {
    null: null, undefined: undefined, text: "ok", list: [], empty: {}, "error body": { errors: [{ code: 0, message: "x" }] },
    "renamed list": { ...AVATAR, assets: undefined, items: AVATAR.assets }, "list is null": { ...AVATAR, assets: null },
    "ids as text": { ...AVATAR, assets: [{ ...HAT, id: "1" }] }, "one bad row": { ...AVATAR, assets: [HAT, null] }, "bare ids": { ...AVATAR, assets: [7] }, "negative id": { ...AVATAR, assets: [{ ...HAT, id: -3 }] },
    "item without a type": { ...AVATAR, assets: [{ id: 1, name: "a" }] }, "too long": { ...AVATAR, assets: Array.from({ length: 5000 }, (_, i) => ({ ...HAT, id: i + 1 })) },
    "unknown body type": { ...AVATAR, playerAvatarType: 2 }, "one bad colour": { ...AVATAR, bodyColor3s: { ...HEX, headColor3: "nope" } }, "no colours": { ...AVATAR, bodyColor3s: undefined },
    "scale as text": { ...AVATAR, scales: { ...SC, height: "1" } }, "no scales": { ...AVATAR, scales: null },
  };
  for (const [name, raw] of Object.entries(bad)) assert.throws(() => m.readAvatar(raw), m.UnreadableError, name);
});
test("outfits", () => {
  const raw = { id: 9, name: " Mine ", playerAvatarType: "R6", bodyColor3s: HEX, scale: SC, assets: [HAT] };
  const o = m.readOutfit(raw, 9);
  assert.equal(o.name, "Mine"); assert.equal(o.look.type, "R6"); assert.equal(o.look.scales.width, 0.9, "outfit scale field is singular");
  assert.equal(m.readOutfit({ ...raw, bodyColor3s: undefined, scale: undefined }, 9).look.colors, null, "an old outfit may leave these out");
  for (const x of [{}, null, { errors: [] }, { ...raw, assets: undefined }, { ...raw, scale: { height: 1 } }, { ...raw, playerAvatarType: undefined }, { ...raw, id: 10 }]) assert.throws(() => m.readOutfit(x, 9), m.UnreadableError);
});
test("outfit pages and rules", () => {
  assert.deepEqual(m.readOutfitPage({ data: [{ id: 1, name: "a" }, { id: 2 }], paginationToken: "x" }), { data: [{ id: 1, name: "a" }, { id: 2, name: "Outfit 2" }], next: "x" });
  assert.deepEqual(m.readOutfitPage({ data: [] }), { data: [], next: "" });
  for (const x of [null, {}, { data: null }, { data: [{ name: "a" }] }]) assert.throws(() => m.readOutfitPage(x), m.UnreadableError);
  const rules = { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 3 }] };
  assert.equal(m.readRules(rules), rules);
  for (const x of [null, {}, { wearableAssetTypes: [] }, { wearableAssetTypes: [{ id: 8, name: "Hat" }] }]) assert.throws(() => m.readRules(x), m.UnreadableError);
});
test("types and colours", () => {
  assert.equal(m.normType(1), "R6"); assert.equal(m.normType(3), "R15"); assert.equal(m.normType("R15"), "R15"); assert.equal(m.normType(2), null);
  assert.equal(m.normHex("#abc"), "#AABBCC"); assert.equal(m.normHex("ff8800"), "#FF8800"); assert.equal(m.normHex("#12345"), null); assert.equal(m.normHex(5), null);
});
