// Profile thumbnail camera + pose (src/shared/thumbcam.ts) and the v4 PATCH guard in assertAllowedStep (src/shared/avatareditor.ts).
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const m = await load("src/shared/thumbcam.ts");
const av = await load("src/shared/avatareditor.ts");

// ── clamping: RoGold's ranges, step snap, garbage -> default ──
const { fieldOfView: FOV, yaw: YAW, distanceScale: DIST } = m.CAM_RANGE;
assert.deepEqual([FOV.min, FOV.max, FOV.default, YAW.min, YAW.max, DIST.min, DIST.max], [15, 45, 30, -60, 60, 0.5, 4]);
assert.equal(m.clampCam(99, FOV), 45); assert.equal(m.clampCam(-5, FOV), 15); assert.equal(m.clampCam(30.3, FOV), 30.5); assert.equal(m.clampCam(30.2, FOV), 30);
assert.equal(m.clampCam(NaN, FOV), 30); assert.equal(m.clampCam("x", YAW), 0); assert.equal(m.clampCam(null, DIST), 1); assert.equal(m.clampCam("", DIST), 1);
assert.equal(m.clampCam("2,5", DIST), 2.5, "comma decimals from a typed value"); assert.equal(m.clampCam(-61, YAW), -60); assert.equal(m.clampCam(1.234, DIST), 1.25);
assert.equal(m.clampCam(Infinity, YAW), 0);
const n = m.normalizeCam({ custom: true, poseAssetId: -4, fieldOfView: 100, yaw: "12", distanceScale: 9 });
assert.deepEqual(n, { custom: true, poseAssetId: null, fieldOfView: 45, yaw: 12, distanceScale: 4 });
assert.equal(m.normalizeCam({ custom: "yes" }).custom, false, "only true is custom");
assert.equal(m.normalizeCam({ poseAssetId: 1.5 }).poseAssetId, null);

// ── serialising (RoGold Gg / Ij / TW) ──
const cam = { custom: true, poseAssetId: 507, fieldOfView: 20, yaw: -15, distanceScale: 2 };
assert.deepEqual(m.camToModel("headshot", cam), { thumbnailType: 1, emoteAssetId: 507, camera: { fieldOfViewDeg: 20, yRotDeg: -15, distanceScale: 2 } });
assert.deepEqual(m.camToModel("fullBody", cam), { thumbnailType: 2, emoteAssetId: 507, camera: { fieldOfViewDeg: 20, yRotDeg: -15, distanceScale: 1 } }, "full body always sends distance 1");
assert.deepEqual(m.camToModel("fullBody", { ...cam, custom: false }), { thumbnailType: 2, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1 } }, "not custom = Roblox's default");
assert.deepEqual(m.camToModel("headshot", { ...cam, poseAssetId: null }).emoteAssetId, 0, "no pose = emote 0");
assert.deepEqual(m.defaultModel("headshot"), { thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1 } });
assert.deepEqual(m.modelToCam(m.camToModel("headshot", cam)), cam, "round trip");
assert.equal(m.modelToCam(m.defaultModel("fullBody")).custom, false);
assert.equal(m.modelToCam({ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1 } }, { ...m.defaultCam(), distanceScale: 3 }).distanceScale, 3, "'not set' keeps the slider's distance");
assert.equal(m.modelToCam({ thumbnailType: 2, emoteAssetId: 12, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1 } }).custom, true, "a pose alone is a customization");
assert.equal(m.modelToCam({ thumbnailType: 2, emoteAssetId: 0, camera: { fieldOfViewDeg: 200, yRotDeg: 0, distanceScale: 1 } }).fieldOfView, 45, "out-of-range answers are clamped");

// ── reading GET /v4/avatar?selectionTypes=4 ──
assert.equal(m.THUMB_READ_URL, "https://avatar.roblox.com/v4/avatar?selectionTypes=4");
const st = m.parseThumbState({ avatarConfigurations: { thumbnailCustomizations: [{ thumbnailType: 2, emoteAssetId: 9, camera: { fieldOfViewDeg: 25, yRotDeg: 10, distanceScale: 1 } }] } });
assert.equal(st.fullBody.custom, true); assert.equal(st.fullBody.poseAssetId, 9); assert.equal(st.fullBody.fieldOfView, 25);
assert.equal(st.headshot.custom, false, "a type Roblox does not list is not customised");
assert.deepEqual(m.parseThumbState({ avatarConfigurations: null }), m.defaultState(), "nothing customised");
assert.deepEqual(m.parseThumbState({}), m.defaultState());
assert.equal(m.parseThumbState(null), null); assert.equal(m.parseThumbState([]), null);
assert.equal(m.parseThumbState({ avatarConfigurations: { thumbnailCustomizations: "x" } }), null);
assert.equal(m.parseThumbState({ avatarConfigurations: { thumbnailCustomizations: [{ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: "30" } }] } }), null, "a listed row with a bad camera is refused (RoGold Ofe)");
assert.equal(m.parseThumbState({ avatarConfigurations: { thumbnailCustomizations: [{ thumbnailType: 0, foo: 1 }] } }).fullBody.custom, false, "other thumbnail types are ignored");

// ── the request body ──
const step = m.thumbStep({ headshot: cam });
assert.equal(step.method, "PATCH"); assert.equal(step.url, "https://avatar.roblox.com/v4/avatar");
assert.deepEqual(step.body, { updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels: [{ thumbnailType: 1, emoteAssetId: 507, camera: { fieldOfViewDeg: 20, yRotDeg: -15, distanceScale: 2 } }] } } });
assert.deepEqual(m.thumbStep({ fullBody: cam, headshot: cam }).body.avatarDefinition.updateAvatarConfig.thumbnailCustomizationModels.map((x) => x.thumbnailType), [2, 1], "only the kinds given, full body first");
assert.throws(() => m.thumbStep({}), /no thumbnail/);
assert.deepEqual(m.resetStep(["fullBody", "headshot"]).body.avatarDefinition.updateAvatarConfig.thumbnailCustomizationModels, [m.defaultModel("fullBody"), m.defaultModel("headshot")]);
assert.doesNotThrow(() => av.assertAllowedStep(step), "the thumbnail PATCH is whitelisted");
assert.doesNotThrow(() => av.assertAllowedStep(m.resetStep(["headshot"])));
assert.doesNotThrow(() => av.assertAllowedStep(av.emoteStep([{ assetId: 1, name: "a" }, null, null, null, null, null, null, null])), "the emote PATCH still passes");

// ── the v4 guard: no other update type, never the avatar model half ──
const v4 = (body) => ({ label: "x", method: "PATCH", url: "https://avatar.roblox.com/v4/avatar", body });
assert.throws(() => av.assertAllowedStep(v4({ updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: { assets: [] } } })), /update types/);
assert.throws(() => av.assertAllowedStep(v4({ updateTypes: ["UpdateThumbnailCustomizations", "UpdateBackground"], avatarDefinition: { updateAvatarConfig: {} } })), /update types/);
assert.throws(() => av.assertAllowedStep(v4({ updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: {}, updateAvatarModel: { scales: {} } } })), /update types/);
assert.throws(() => av.assertAllowedStep(v4({ updateTypes: [], avatarDefinition: { updateAvatarConfig: {} } })), /update types/);
assert.throws(() => av.assertAllowedStep(v4(null)), /update types/);
assert.throws(() => av.assertAllowedStep({ ...step, method: "POST" }), /blocked/);

// ── what the confirm says ──
const saved = m.defaultState(), draft = m.defaultState();
draft.fullBody = { custom: true, poseAssetId: 5, fieldOfView: 40, yaw: 0, distanceScale: 1 };
assert.deepEqual(m.changedKinds(saved, draft), ["fullBody"]);
assert.deepEqual(m.describeThumbChange("fullBody", saved.fullBody, draft.fullBody, (id) => "Wave " + id), ["Full body: custom camera instead of Roblox's default", "Full body pose: default pose to Wave 5", "Full body field of view: 30° to 40°"]);
assert.deepEqual(m.describeThumbChange("headshot", saved.headshot, saved.headshot), ["Headshot: no change"]);
assert.deepEqual(m.describeThumbChange("fullBody", draft.fullBody, saved.fullBody), ["Full body: back to Roblox's default camera and pose"]);
const hs = { custom: true, poseAssetId: null, fieldOfView: 30, yaw: 0, distanceScale: 2 };
assert.deepEqual(m.describeThumbChange("headshot", { ...hs, distanceScale: 1.5 }, hs), ["Headshot distance: 1.5x to 2x"]);
assert.equal(m.sameOnWire("fullBody", { ...hs, distanceScale: 3 }, hs), true, "full-body distance is not sent, so it is no change");
assert.deepEqual(m.changedKinds(saved, { ...saved, fullBody: { ...saved.fullBody, fieldOfView: 44 } }), [], "edits under an unticked Custom change nothing");

// ── the answer ──
assert.deepEqual(m.parseThumbResult({ success: true, validation: { invalidThumbnailCustomizations: [] } }), { ok: true, errors: [] });
assert.deepEqual(m.parseThumbResult({ success: false, validation: { invalidThumbnailCustomizations: [{ ThumbnailCustomizationModel: { thumbnailType: 1 }, Error: "Emote not owned" }] } }), { ok: false, errors: ["Headshot: Emote not owned"] });
assert.equal(m.parseThumbResult({}).ok, false); assert.equal(m.parseThumbResult(null).ok, false);

// ── preview camera ──
assert.deepEqual(m.previewCamera("headshot", hs), { framing: "headshot", fov: 30, yaw: 0, pitch: 0, distanceScale: 2 });
assert.deepEqual(m.previewCamera("fullBody", { ...hs, fieldOfView: 20, yaw: 15 }), { framing: "body", fov: 20, yaw: 15, pitch: 10, distanceScale: 1 });
assert.equal(m.previewCamera("headshot", { ...hs, custom: false }).distanceScale, 1, "not custom previews Roblox's default framing");
console.log("thumbcam ok");
