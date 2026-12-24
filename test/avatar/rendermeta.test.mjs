// What is sent along with each item when Roblox is asked to draw an avatar (POST v1/avatar/render). No network.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load(null, { code: `export * from "./features/avatar/viewer/rendermeta";` });

const I = { position: { X: 0, Y: 0, Z: 0 }, rotation: { X: 0, Y: 0, Z: 0 }, scale: { X: 1, Y: 1, Z: 1 } };
const body = { thumbnailConfig: { thumbnailId: 3, thumbnailType: "3d", size: "420x420" }, avatarDefinition: { bodyColors: {}, scales: {}, playerAvatarType: { playerAvatarType: "R15" }, assets: [
  { id: 1, assetType: { id: 8, name: "Hat" }, meta: { ...I, version: 1 } },                                                      // identity refinement: dropped
  { id: 2, assetType: { id: 8, name: "Hat" }, meta: { ...I, position: { X: 0, Y: 0.5, Z: 0 }, scale: { X: 1, Y: 1.5, Z: 1.1 }, version: 1 } }, // moved: kept, uniform scale
  { id: 3, assetType: { id: 79, name: "DynamicHead" }, meta: { headShape: 0, staticFacialAnimation: true, version: 1 } },        // nothing the route takes
  { id: 4, assetType: { id: 79, name: "DynamicHead" }, meta: { headShape: 2, staticFacialAnimation: true, version: 1 } },
  { id: 5, assetType: { id: 65, name: "ShirtAccessory" }, meta: { order: 3, puffiness: 0.5, version: 1 } },
  { id: 6, assetType: { id: 65, name: "ShirtAccessory" }, meta: { order: 0, puffiness: 0 } },
  { id: 7, assetType: { id: 67, name: "JacketAccessory" }, meta: { order: 2 } },                                                // puffiness defaults to 1
  { id: 8, assetType: { id: 11, name: "Shirt" }, meta: { order: 1 } },                                                          // classic shirt: none
  { id: 9, meta: { order: 1 } },                                                                                                  // unknown type: none
  { id: 10, assetType: { id: 8, name: "Hat" }, currentVersionId: 4 },
] } };
const frozen = JSON.stringify(body);
const c = m.cleanRenderBody(body), moved = c.avatarDefinition.assets[1].meta, size = moved.scale.X;
assert.deepEqual(moved.scale, { X: size, Y: size, Z: size }, "one size for all three axes"); assert.ok(size > 1 && size < 1.5, "between the smallest and the largest");
assert.equal(JSON.stringify(body), frozen, "input not mutated");
assert.deepEqual(c.avatarDefinition.assets.map((a) => a.meta ?? null), [null,
  { position: { X: 0, Y: 0.5, Z: 0 }, rotation: { X: 0, Y: 0, Z: 0 }, scale: moved.scale, version: 1 }, null,
  { headShape: 2, version: 1 }, { order: 3, puffiness: 0.5, version: 1 }, null, { order: 2, puffiness: 1 }, null, null, null]);
assert.ok(c.avatarDefinition.assets.every((a) => !("meta" in a) || a.meta), "no empty meta keys");
assert.deepEqual(c.avatarDefinition.assets[9], { id: 10, assetType: { id: 8, name: "Hat" }, currentVersionId: 4 }, "other fields kept");
assert.deepEqual(c.thumbnailConfig, body.thumbnailConfig);
assert.equal(m.renderMeta(8, null), undefined);
assert.equal(m.renderMeta(undefined, { order: 1 }), undefined);
assert.equal(m.renderMeta(8, { position: { X: "a", Y: 0, Z: 0 }, rotation: I.rotation, scale: I.scale }), undefined, "bad vectors: none");
assert.deepEqual(m.renderMeta(65, { order: 2, puffiness: "1", version: null }), { order: 2, puffiness: 1 }, "null and text count as missing");
assert.equal(m.renderMeta(65, { order: "2", version: 1 }), undefined); assert.equal(m.renderMeta(79, { headShape: "", version: 1 }), undefined, "an empty shape is the plain one");
assert.deepEqual(m.renderMeta(8, { ...I, position: { X: 1, Y: 0, Z: 0, W: 5 } }).position, { X: 1, Y: 0, Z: 0 }, "nothing but X, Y, Z");
console.log("rendermeta ok");
