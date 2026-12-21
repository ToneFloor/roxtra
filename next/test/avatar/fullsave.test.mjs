// The full editor's Save: one request, only what changed, nothing unknown, nothing half.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load(null, { code: ["api/change", "editor/save", "staged/state", "look/diff", "look/steps"].map((f) => `export * from "./features/avatar/${f}";`).join("\n") });
const colors = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [k + "Color3", "#111111"])), scales = { height: 1, width: 0.9, head: 1, depth: 0.95, proportion: 0, bodyType: 0 };
const A = (id, t = 8) => ({ id, name: "n" + id, assetType: { id: t, name: "Hat" } }), L = (assets, over = {}) => ({ type: "R15", assets, colors, scales, ...over });
const RULES = { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 3 }], accessoryRefinementTypes: [8] };
const life = { signal: new AbortController().signal };
function world(answer) {
  const w = { raw: { playerAvatarType: "R15", assets: [A(1)], bodyColor3s: colors, scales }, sent: [], me: 5, said: [] };
  const c = m.makeChanger({ viewer: async () => w.me, read: async (_l, _u, o) => o.parse(structuredClone(w.raw)), write: async (_l, url, o) => {
    w.sent.push({ url, ...o }); const a = answer?.(w, o); if (a) return a;
    const b = o.body.avatarDefinition.updateAvatarModel; if (b.assets) w.raw.assets = b.assets.map((x) => ({ name: "n" + x.id, ...x })); if (b.bodyColors) w.raw.bodyColor3s = b.bodyColors; if (b.scale) w.raw.scales = b.scale; if (b.playerAvatarType) w.raw.playerAvatarType = b.playerAvatarType;
    return { state: "done", value: { success: true } };
  } }, (_u, run) => run());
  const s = m.makeStage(L([A(1)]), RULES, { say: (t, tone) => w.said.push([t, tone]), saved() {}, change: (edit, bg) => c.change(life, 5, edit, { whole: m.wholeLook(bg) }) }, 0);
  return { w, s };
}
const types = (x) => x.body.updateTypes, model = (x) => x.body.avatarDefinition.updateAvatarModel;

test("everything at once is one request; a second Save sends nothing", async () => {
  const { w, s } = world(); s.toggle(A(3)); s.put(s.draft, { type: "R6", scales: { ...scales, height: 0.95 }, colors: { ...colors, headColor3: "#FF0000" }, background: 77 });
  await s.save();
  assert.equal(w.sent.length, 1); assert.equal(w.sent[0].as, 5); assert.equal(w.sent[0].method, "PATCH");
  assert.deepEqual(types(w.sent[0]).sort(), ["UpdateAssets", "UpdateAvatarType", "UpdateBackground", "UpdateBodyColors", "UpdateScales"]);
  assert.deepEqual(w.sent[0].body.avatarDefinition.updateAvatarConfig, { backgroundRequestModel: { id: 77 } }); assert.equal(s.dirty(), false);
  await s.save(); assert.equal(w.sent.length, 1);
});
test("one colour: only colours are sent, items and scales changed elsewhere stay", async () => {
  const { w, s } = world(); s.put(s.draft, { colors: { ...colors, headColor3: "#FF0000" } });
  w.raw.assets = [A(1), A(9)]; w.raw.scales = { ...scales, height: 0.9 }; await s.save();
  assert.deepEqual(types(w.sent[0]), ["UpdateBodyColors"]); assert.equal(s.rest.scales.height, 0.9); assert.deepEqual(s.draft.map((a) => a.id), [1, 9]);
});
test("undo covers the body; a slider is one step; an unknown backdrop is never written", async () => {
  const { w, s } = world(); s.begin(); for (const h of [0.99, 0.98, 0.97]) s.shape({ scales: { ...scales, height: h } }); s.end();
  s.undo(); assert.equal(s.rest.scales.height, 1); assert.equal(s.canUndo, false); s.redo(); assert.equal(s.rest.scales.height, 0.97);
  await s.save(); assert.deepEqual(types(w.sent[0]), ["UpdateScales"]);
  const u = m.makeStage(L([A(1)]), RULES, { say() {}, saved() {}, change: async (_e, bg) => { assert.equal(bg, undefined); return { state: "done", look: L([A(1), A(3)]) }; } });
  u.toggle(A(3)); await u.save(); assert.equal(u.rest.background, null);
});
test("no answer: done when it shows, unknown when a backdrop was in it, and never sent twice", async () => {
  const lost = (w, o) => { const b = o.body.avatarDefinition.updateAvatarModel; if (b.assets) w.raw.assets = b.assets.map((x) => ({ name: "x", ...x })); return { state: "unknown" }; };
  const a = world(lost); a.s.toggle(A(3)); await a.s.save(); assert.equal(a.w.sent.length, 1); assert.equal(a.s.dirty(), false);
  const b = world(lost); b.s.put(b.s.draft, { background: 7 }); await b.s.save(); assert.equal(b.w.sent.length, 1); assert.ok(b.s.dirty()); assert.match(b.w.said.at(-1)[0], /did not answer/);
});
test("Roblox says 200 but refuses an item: said by name, the draft stays", async () => {
  const { w, s } = world(() => ({ state: "done", value: { success: true, invalidAssets: [{ assetId: 3 }] } })); s.toggle(A(3)); await s.save();
  assert.match(w.said.at(-1)[0], /did not accept n3/); assert.ok(s.dirty()); assert.equal(w.sent.length, 1);
});
test("another account, or an avatar we can't read: nothing is sent", async () => {
  const a = world(); a.s.toggle(A(3)); a.w.me = 6; await a.s.save(); assert.equal(a.w.sent.length, 0); assert.match(a.w.said.at(-1)[0], /switched accounts/);
  const b = world(); b.s.toggle(A(3)); b.w.raw = { errors: [{}] }; await b.s.save(); assert.equal(b.w.sent.length, 0); assert.ok(b.s.dirty());
});
test("the allow list: only a whole, named part gets through", () => {
  const url = "https://avatar.roblox.com/v4/avatar", ok = { label: "", method: "PATCH", url, body: { updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: { assets: [{ id: 1 }] } } } };
  assert.equal(m.checkLookStep(ok), ok);
  const def = (updateTypes, updateAvatarModel, updateAvatarConfig) => ({ ...ok, body: { updateTypes, avatarDefinition: { updateAvatarModel, ...(updateAvatarConfig ? { updateAvatarConfig } : {}) } } });
  for (const bad of [{ ...ok, method: "POST" }, { ...ok, url: url + "?x" }, { ...ok, url: "https://evil.io/v4/avatar" }, { ...ok, body: null }, { ...ok, body: { ...ok.body, more: 1 } }, def([], {}), def(["UpdateAssets"], {}), def(["UpdateAssets"], { assets: [{ id: "1" }] }), def(["UpdateAssets"], { assets: [{ id: 1 }], scale: scales }),
    def(["UpdateEmotes"], {}, { emoteRequestModels: [] }), def(["UpdateScales"], { scale: { height: 1 } }), def(["UpdateBodyColors"], { bodyColors: { ...colors, headColor3: "red" } }), def(["UpdateAvatarType"], { playerAvatarType: "R7" }), def(["UpdateBackground"], {}), def(["UpdateBackground"], {}, { backgroundRequestModel: { id: -1 } }), def(["UpdateAssets"], { assets: [{ id: 1 }] }, { backgroundRequestModel: { id: 1 } })])
    assert.throws(() => m.checkLookStep(bad), /blocked request/, JSON.stringify(bad.body));
});
