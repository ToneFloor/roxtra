// Camera and pose of the two profile pictures (look/thumbcam.ts), and the guard on what a PATCH of v4/avatar may hold (look/steps.ts).
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("features/avatar/look/thumbcam.ts");
const av = await load(null, { code: `export * from "./features/avatar/look/steps"; export * from "./features/avatar/look/emotes";` });

// ── into the range and onto its steps; what is no number gives the default ──
const { fieldOfView: FOV, yaw: YAW, distanceScale: DIST } = m.CAM_RANGE;
assert.deepEqual([FOV.low, FOV.high, FOV.usual, YAW.low, YAW.high, DIST.low, DIST.high], [15, 45, 30, -60, 60, 0.5, 4]);
assert.equal(m.clampCam(99, FOV), 45); assert.equal(m.clampCam(-5, FOV), 15); 
for (const r of [FOV, YAW, DIST]) for (const v of [r.low, r.high, r.usual, r.low + r.step * 3.3, r.high - r.step * 7.6, 1.234, 20.77]) {
  const got = m.clampCam(v, r), steps = (got - r.low) / r.step, want = Math.min(r.high, Math.max(r.low, v));
  assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6 && Math.abs(got - want) <= r.step / 2 + 1e-9, `${v} becomes the nearest step, not ${got}`);
}
for (const [r, v] of [[FOV, 22.5], [FOV, 41], [YAW, -33], [DIST, 1.35], [DIST, 1.23]]) assert.equal(m.clampCam(v, r), v, "what a saved picture can hold stays as it is");
assert.equal(m.clampCam(1.3500000238, DIST), 1.35, "Roblox gives it back a little off");
assert.equal(m.clampCam(NaN, FOV), 30); assert.equal(m.clampCam("x", YAW), 0); assert.equal(m.clampCam(null, DIST), 1); assert.equal(m.clampCam("", DIST), 1);
assert.equal(m.clampCam("2,5", DIST), 2.5, "comma decimals from a typed value"); assert.equal(m.clampCam(-61, YAW), -60);
assert.equal(m.clampCam(Infinity, YAW), 0);
const n = m.normalizeCam({ custom: true, poseAssetId: -4, fieldOfView: 100, yaw: "12", distanceScale: 9 });
assert.deepEqual(n, { custom: true, poseAssetId: null, fieldOfView: 45, yaw: 12, distanceScale: 4 });
assert.equal(m.normalizeCam({ custom: "yes" }).custom, false, "only true is custom");
assert.equal(m.normalizeCam({ poseAssetId: 1.5 }).poseAssetId, null);

// ── to and from what Roblox stores ──
const cam = { custom: true, poseAssetId: 507, fieldOfView: 20, yaw: -15, distanceScale: 2 };
assert.deepEqual(m.camToModel("headshot", cam), { thumbnailType: 1, emoteAssetId: 507, camera: { fieldOfViewDeg: 20, yRotDeg: -15, distanceScale: 2 } });
assert.deepEqual(m.camToModel("fullBody", cam), { thumbnailType: 2, emoteAssetId: 507, camera: { fieldOfViewDeg: 20, yRotDeg: -15, distanceScale: 1 } }, "full body always sends distance 1");
assert.deepEqual(m.camToModel("fullBody", { ...cam, custom: false }), { thumbnailType: 2, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1 } }, "not custom = Roblox's default");
assert.deepEqual(m.camToModel("headshot", { ...cam, poseAssetId: null }).emoteAssetId, 0, "no pose = emote 0");
assert.deepEqual(m.camToModel("headshot", m.defaultCam()), { thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1 } });
assert.deepEqual(m.modelToCam(m.camToModel("headshot", cam)), cam, "round trip");
assert.equal(m.modelToCam(m.camToModel("fullBody", m.defaultCam())).custom, false);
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
assert.equal(m.parseThumbState({ avatarConfigurations: { thumbnailCustomizations: [{ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: "30" } }] } }), null, "a listed row with a bad camera is refused");
for (const emoteAssetId of [-1, 1.5, null, "7"]) assert.equal(m.parseThumbState({ avatarConfigurations: { thumbnailCustomizations: [{ thumbnailType: 1, emoteAssetId, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: 1 } }] } }), null, "a broken emote number is not 'no pose'");
assert.equal(m.modelToCam({ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1.5 } }).custom, false, "any distance below 0 is Roblox's own camera");
assert.equal(m.parseThumbState({ avatarConfigurations: { thumbnailCustomizations: [{ thumbnailType: 0, foo: 1 }] } }).fullBody.custom, false, "other thumbnail types are ignored");

// ── the request body ──
const step = m.thumbStep({ headshot: cam });
assert.equal(step.method, "PATCH"); assert.equal(step.url, "https://avatar.roblox.com/v4/avatar");
assert.deepEqual(step.body, { updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels: [{ thumbnailType: 1, emoteAssetId: 507, camera: { fieldOfViewDeg: 20, yRotDeg: -15, distanceScale: 2 } }] } } });
assert.deepEqual(m.thumbStep({ fullBody: cam, headshot: cam }).body.avatarDefinition.updateAvatarConfig.thumbnailCustomizationModels.map((x) => x.thumbnailType).sort(), [1, 2], "both when both are given");
assert.throws(() => m.thumbStep({}));
assert.deepEqual(m.thumbStep(m.defaultState()).body.avatarDefinition.updateAvatarConfig.thumbnailCustomizationModels.sort((a, b) => a.thumbnailType - b.thumbnailType), [m.camToModel("headshot", m.defaultCam()), m.camToModel("fullBody", m.defaultCam())], "back to Roblox's own pictures");
assert.doesNotThrow(() => av.assertAllowedStep(step), "the thumbnail PATCH is whitelisted");
assert.doesNotThrow(() => av.assertAllowedStep(av.emoteStep([{ assetId: 1, name: "a" }, null, null, null, null, null, null, null])), "the emote PATCH still passes");

// ── the v4 guard: no other update type, never the avatar model half ──
const v4 = (body) => ({ label: "x", method: "PATCH", url: "https://avatar.roblox.com/v4/avatar", body });
assert.throws(() => av.assertAllowedStep(v4({ updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: { assets: [] } } })), /blocked/);
assert.throws(() => av.assertAllowedStep(v4({ updateTypes: ["UpdateThumbnailCustomizations", "UpdateBackground"], avatarDefinition: { updateAvatarConfig: {} } })), /blocked/);
assert.throws(() => av.assertAllowedStep(v4({ updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: {}, updateAvatarModel: { scales: {} } } })), /blocked/);
assert.throws(() => av.assertAllowedStep(v4({ updateTypes: [], avatarDefinition: { updateAvatarConfig: {} } })), /blocked/);
assert.throws(() => av.assertAllowedStep(v4(null)), /blocked/);
assert.throws(() => av.assertAllowedStep({ ...step, method: "POST" }), /blocked/);

// ── what the confirm says ──
const saved = m.defaultState(), draft = m.defaultState();
draft.fullBody = { custom: true, poseAssetId: 5, fieldOfView: 40, yaw: 0, distanceScale: 1 };
assert.deepEqual(m.changedKinds(saved, draft), ["fullBody"]);
const says = (...a) => m.describeThumbChange(...a).join("\n");
const made = says("fullBody", saved.fullBody, draft.fullBody, (id) => "Wave " + id);
assert.match(made, /Wave 5/); assert.match(made, /30.*40/); assert.doesNotMatch(made, /Headshot|rotation|distance/i, "only what changes, and only this picture");
assert.doesNotMatch(says("headshot", saved.headshot, saved.headshot), /\d/, "nothing changes: no numbers");
assert.match(says("fullBody", draft.fullBody, saved.fullBody), /Full body.*default/); assert.equal(m.describeThumbChange("fullBody", draft.fullBody, saved.fullBody).length, 1);
const hs = { custom: true, poseAssetId: null, fieldOfView: 30, yaw: 0, distanceScale: 2 };
assert.match(says("headshot", { ...hs, distanceScale: 1.5 }, hs), /^Headshot.*distance.*1\.5.*2[^\n]*$/i, "one line, old and new");
assert.equal(m.sameOnWire("fullBody", { ...hs, distanceScale: 3 }, hs), true, "full-body distance is not sent, so it is no change");
assert.deepEqual(m.changedKinds(saved, { ...saved, fullBody: { ...saved.fullBody, fieldOfView: 44 } }), [], "edits under an unticked Custom change nothing");

// ── the answer ──
assert.deepEqual(m.parseThumbResult({ success: true, validation: { invalidThumbnailCustomizations: [] } }), { ok: true, errors: [] });
for (const success of [false, true]) {
  const no = m.parseThumbResult({ success, validation: { invalidThumbnailCustomizations: [{ ThumbnailCustomizationModel: { thumbnailType: 1 }, Error: "Emote not owned" }] } });
  assert.equal(no.ok, false); assert.equal(no.errors.length, 1); assert.match(no.errors[0], /Headshot.*Emote not owned/);
}
assert.equal(m.parseThumbResult({}).ok, false); assert.equal(m.parseThumbResult(null).ok, false);

// ── preview camera ──
assert.deepEqual(m.previewCamera("headshot", hs), { framing: "headshot", fov: 30, yaw: 0, pitch: 0, distanceScale: 2 });
const { pitch, ...bodyCam } = m.previewCamera("fullBody", { ...hs, fieldOfView: 20, yaw: 15 });
assert.deepEqual(bodyCam, { framing: "body", fov: 20, yaw: 15, distanceScale: 1 }); assert.ok(pitch >= 0 && pitch <= 20, "level or a little from above");
assert.equal(m.previewCamera("headshot", { ...hs, custom: false }).distanceScale, 1, "not custom previews Roblox's default framing");
console.log("thumbcam ok");
