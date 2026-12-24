// The look being edited: undo, what counts as changed, merging with a change from somewhere else, wearing, limits, and the table of requests.
// Breaks if: a drag makes many undo steps, undoing back still says "unsaved", a set leaves its old parts on, a limit is not noticed before Save, or a
// request with a missing or extra part gets through.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage } from "../kit.mjs";
import { A, colors, loadPage, look, SCALES } from "./frame.mjs";

const m = await loadPage(["page/state", "page/wear", "steps"].map((f) => `export * from "./features/avatar/editor/${f}";`).join("\n"));
const D = (assets, over, bg = null) => ({ look: look(assets, over), bg }), ids = (d) => d.look.assets.map((a) => a.id);
const store = (d = D([A(1)])) => { const s = m.makeStore(d); s.reset(d); return s; };

test("nothing can be edited before the avatar was read", () => { const s = m.makeStore(D([])); s.set(D([A(1)])); s.live(D([A(2)])); assert.deepEqual(ids(s.doc), []); });
test("a drag is one step; undoing it means nothing to save", () => {
  const s = store(); for (const h of [0.99, 0.98, 0.97]) s.live(D([A(1)], { scales: { ...SCALES, height: h } })); s.set(D([A(1)], { scales: { ...SCALES, height: 0.97 } }));
  assert.deepEqual(s.dirty, ["UpdateScales"]); s.undo(); assert.equal(s.doc.look.scales.height, 1); assert.equal(s.canUndo, false); assert.deepEqual(s.dirty, []);
  s.redo(); assert.equal(s.doc.look.scales.height, 0.97);
});
test("a drag that is given up leaves nothing behind", () => { const s = store(); s.live(D([A(1), A(2)])); s.drop(); assert.deepEqual(ids(s.doc), [1]); assert.equal(s.canUndo, false); });
test("a new edit ends redo", () => { const s = store(); s.set(D([A(1), A(2)])); s.undo(); s.set(D([A(3)])); assert.equal(s.canRedo, false); });
test("order, letter case and rounding are not changes; position is", () => {
  assert.deepEqual(m.changedParts(D([A(1), A(2)]), D([A(2), A(1)], { colors: colors("#ffcc99"), scales: { ...SCALES, height: 1.0001 } })), []);
  assert.deepEqual(m.changedParts(D([A(1, 8, { version: 1 })]), D([A(1, 8, { version: 1, position: { X: 0.1, Y: 0, Z: 0 } })])), ["UpdateAssets"]);
  assert.deepEqual(m.changedParts(D([], {}, A(9, 92)), { ...D([]), bg: undefined }), [], "what a side does not know is never a change"); assert.deepEqual(m.changedParts({ ...D([]), bg: undefined }, D([], {}, A(9, 92))), ["UpdateBackground"], "one that was chosen is");
});
test("two shirts, one from each side: a clash, and mine wins after a yes", () => {
  const base = D([]), mine = D([A(1, 11)]), r = m.rebase(base, mine, D([A(2, 11), A(3)]));
  assert.deepEqual(r.clash.sort(), ["Item 1", "Item 2"]); assert.deepEqual(ids(m.mineFirst(mine, r.doc)).sort(), [1, 3]);
});
test("a classic head from one side and a dynamic one from the other: a clash, mine wins, and both together stop a Save", () => {
  const mine = D([A(2, 79)]), r = m.rebase(D([A(1, 17)]), mine, D([A(3, 17)])); assert.deepEqual(r.clash.sort(), ["Item 2", "Item 3"]); assert.deepEqual(ids(m.mineFirst(mine, r.doc)), [2]);
  assert.match(m.issues(look([A(2, 79), A(3, 17)]))[0].text, /Two of the same kind/);
});
test("the bar and Save count the same: the extras an item has, not how they were written down", () => {
  const n = (was, is) => { const a = D([was].flat()), b = D([is].flat()), n = m.changeCount(a, b); assert.equal(n > 0, m.changedParts(a, b).length > 0); return n; }, moved = { version: 1, position: { X: 0.1, Y: 0, Z: 0 } };
  assert.equal(n(A(1, 79), A(1, 79, { version: 1, headShape: "Roundy" })), 1); assert.equal(n(A(1, 79), A(1, 79, { version: 1, staticFacialAnimation: true })), 1); assert.equal(n(A(1, 8, moved), A(1)), 1, "taken off and put on again: back in its plain place");
  assert.equal(n(A(1, 65), A(1, 65, { order: 3 })), 1); assert.equal(n(A(1, 79), A(1, 79, { staticFacialAnimation: false })), 0); assert.equal(n(A(1), A(1, 8, { version: 1, scale: { X: 1, Y: 1, Z: 1 } })), 0);
  const hair = D([A(1, 41)]), hat = A(2); assert.equal(m.changeCount(hair, m.press(m.press(hair, hat), hat)), 0, "a hat on and off writes down the hair's layer, and that is no change");
});
test("a layer that only got another number, because something else was put on, is not what somebody changed", () => {
  const J = (id, order) => A(id, 67, { order }), was = D([J(5, 12)]), pressed = D([J(7, 12), J(5, 13)]);
  for (const r of [m.rebase(was, pressed, D([])), m.rebase(was, D([]), pressed)]) { assert.deepEqual(r.clash, []); assert.deepEqual(ids(r.doc), [7]); }
});
test("taking off here what was moved there is a clash", () => { assert.deepEqual(m.rebase(D([A(1)]), D([]), D([A(1, 8, { position: { X: 1, Y: 0, Z: 0 } })])).clash, ["Item 1"]); });

test("a press puts on, a second one takes off; one shirt at a time", () => {
  let d = m.press(D([A(1, 11)]), A(2, 11)); assert.deepEqual(ids(d), [2]); d = m.press(d, A(2, 11)); assert.deepEqual(ids(d), []);
  assert.equal(m.press(d, A(5, 61)), null, "an emote is played, not worn"); d = m.press(d, A(7, 92)); assert.equal(d.bg.id, 7); assert.equal(m.press(d, A(7, 92)).bg, null);
});
test("more than the limit may be tried, and says so before Save", () => {
  let d = D([]); for (let i = 1; i <= 12; i++) d = m.press(d, A(i)); assert.equal(ids(d).length, 12);
  const [i] = m.issues(d.look); assert.match(i.text, /12 accessories.*allows 10/); assert.equal(i.ids.length, 2); assert.deepEqual(m.issues(D(Array.from({ length: 10 }, (_, k) => A(k + 1))).look), []);
  assert.match(m.issues(D([A(1, 11), A(2, 11)]).look)[0].text, /Two of the same kind/); assert.match(m.issues(D([A(1, 999)]).look, [8])[0].text, /can't be worn/);
});
test("a head replaces the old head with its face; a second press takes the set off", () => {
  const head = look([A(20, 79), A(21, 78)]), d = m.pressSet(D([A(10, 79), A(11, 78), A(1)]), head, "head"); assert.deepEqual(ids(d).sort((a, b) => a - b), [1, 20, 21]); assert.deepEqual(ids(m.pressSet(d, head, "head")), [1]);
});
const has = (d, ...n) => assert.deepEqual(ids(d).sort((a, b) => a - b), n), put = (worn, set, kind = null) => m.pressSet(D(worn), look(set), kind);
test("one head at the end, whatever a set or a press brings, or Save sends two. The face stays unless the set has its own", () => {
  has(put([A(10, 79), A(11, 78), A(1)], [A(20, 17), A(2)]), 1, 2, 20); has(put([A(20, 17), A(12, 78)], [A(10, 79), A(11, 78)]), 10, 11); has(put([], [A(20, 17), A(10, 79)]), 10); has(put([], [A(10, 79), A(20, 17)]), 20);
  has(m.press(D([A(10, 79), A(11, 78)]), A(20, 17)), 20); has(m.press(D([A(20, 17)]), A(10, 79)), 10);
});
test("a classic head takes brows, lashes and mood off, alone and in a set; a dynamic head leaves them", () => {
  const face = [A(1), A(10, 79), A(11, 76), A(12, 77), A(13, 78)]; has(m.press(D(face), A(20, 17)), 1, 20); has(put(face, [A(20, 17), A(27, 27)], "character"), 1, 20, 27); has(put(face, [A(21, 79)], "head"), 1, 11, 12, 13, 21);
});
test("a set with both kinds of head: worn with the one it puts on, and a second press takes it off", () => { const set = [A(20, 17), A(21, 79), A(2)], d = put([A(1)], set); has(d, 1, 2, 21); assert.equal(m.setOn(d, look(set)), true); has(m.pressSet(d, look(set), null), 1); });
test("a background in a set goes behind the avatar, never among what is worn; taking the set off takes it away only while it is the current one", () => {
  const set = look([A(2), A(9, 92)]), d = m.pressSet(D([A(1)]), set, null); has(d, 1, 2); assert.equal(d.bg.id, 9); const off = m.pressSet(d, set, null); has(off, 1); assert.equal(off.bg, null);
  assert.equal(m.pressSet({ ...d, bg: A(8, 92) }, set, null).bg.id, 9, "another one behind it: the set is not all on, so it goes on again"); const other = m.wearAll(D([A(1)]), look([A(9, 92)])); has(other, 1); assert.equal(other.bg.id, 9); has(m.wearAll(D([A(1)]), set), 2);
});
test("a set clears the whole place of what it brings, a single piece only its own type", () => {
  const moves = [A(1, 48), A(2, 51), A(3, 55)], shoes = [A(4, 70), A(5, 71)], makeup = [A(6, 88), A(7, 90)], all = [...moves, ...shoes, ...makeup, A(8)];
  has(put(all, [A(20, 55), A(21, 53)], "moves"), 4, 5, 6, 7, 8, 20, 21); has(put(all, [A(20, 70), A(21, 71)], "shoes"), 1, 2, 3, 6, 7, 8, 20, 21); has(put(all, [A(20, 89)], "makeup"), 1, 2, 3, 4, 5, 8, 20);
  has(m.press(D(all), A(20, 55)), 1, 2, 4, 5, 6, 7, 8, 20); has(m.press(D(all), A(20, 70)), 1, 2, 3, 5, 6, 7, 8, 20); has(m.press(D(all), A(20, 88)), 1, 2, 3, 4, 5, 7, 8, 20);
});
test("only a character brings its body size", () => { const set = look([A(9, 27)], { scales: { ...SCALES, height: 1.05 } }); assert.equal(m.pressSet(D([]), set, "character").look.scales.height, 1.05); assert.equal(m.pressSet(D([]), set, null).look.scales.height, 1); });
test("an emote in a set does not count: a second press takes the rest off", () => { const set = look([A(1), A(5, 61)]), d = m.pressSet(D([]), set, null); assert.deepEqual(ids(d), [1]); assert.deepEqual(ids(m.pressSet(d, set, null)), []); });
test("what an outfit does not say stays as it was", () => { const d = m.wearAll(D([A(1)], {}, A(9, 92)), look([A(2)], { type: null, colors: null, scales: null })); assert.equal(d.look.type, "R15"); assert.deepEqual(d.look.colors, colors()); assert.equal(d.bg.id, 9); });

const L = look([A(1), A(2, 41)]), cam = { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: 1 };
const good = () => [m.saveStep(L, 0, ["UpdateAssets", "UpdateBodyColors", "UpdateAvatarType", "UpdateScales", "UpdateBackground"]), m.newOutfitStep("A", L, 0), m.updateOutfitStep(5, "A", L, 3), m.renameOutfitStep(5, "B", L, 0), m.deleteOutfitStep(5), m.redrawStep(), m.publishStep("A", "", L), m.unpublishStep("ab-1"), m.pictureStep(1, 0, cam)];
test("each request we build is on the table", () => { for (const s of good()) assert.doesNotThrow(() => m.allowed(s), s.label); });
test("a part Roblox did not tell us is left out of the request", () => { const s = m.saveStep(look([A(1)], { colors: null, scales: null }), 0, ["UpdateAssets", "UpdateBodyColors", "UpdateScales"]); assert.deepEqual(s.body.updateTypes, ["UpdateAssets"]); assert.equal("bodyColors" in s.body.avatarDefinition.updateAvatarModel, false); });
test("replacing an outfit never touches a background we don't know", () => {
  for (const s of [m.updateOutfitStep(5, "A", L, null), m.renameOutfitStep(5, "B", L, null)]) { assert.ok(!s.body.updateTypes.includes("UpdateBackground")); assert.ok(!("updateOutfitConfig" in s.body.outfitDefinition)); assert.doesNotThrow(() => m.allowed(s)); }
  assert.ok(m.updateOutfitStep(5, "A", L, 0).body.updateTypes.includes("UpdateBackground"), "0 means none, and is written");
});
test("anything bent is stopped", () => {
  const bend = (i, f) => { const s = structuredClone(good()[i]); f(s); assert.throws(() => m.allowed(s), undefined, `${s.label}: ${f}`); };
  bend(0, (s) => { delete s.body.avatarDefinition.updateAvatarModel.assets; }); bend(0, (s) => { s.body.updateTypes.push("UpdateEverything"); }); bend(0, (s) => { s.body.updateTypes = []; }); bend(0, (s) => { s.body.updateTypes.push("UpdateEmotes"); });
  bend(0, (s) => { s.body.avatarDefinition.updateAvatarModel.assets[0].id = "1"; }); bend(0, (s) => { s.body.avatarDefinition.updateAvatarModel.assets.push(s.body.avatarDefinition.updateAvatarModel.assets[0]); });
  bend(0, (s) => { s.body.avatarDefinition.updateAvatarModel.bodyColors.headColor = "red"; }); bend(0, (s) => { s.body.avatarDefinition.updateAvatarModel.scale.height = NaN; }); bend(0, (s) => { s.url += "?x=1"; }); bend(0, (s) => { s.method = "POST"; });
  bend(1, (s) => { s.body.outfitDefinition.updateOutfitModel.name = " "; }); bend(2, (s) => { s.url = s.url.replace("/5", "/0"); }); bend(3, (s) => { s.body.updateTypes = ["UpdateName", "UpdateAssets"]; }); bend(4, (s) => { s.body = { x: 1 }; }); bend(6, (s) => { s.body.name = "x".repeat(51); }); bend(7, (s) => { s.url += "/../5"; });
});
test("Undo of Discard brings the changes back and keeps what was put on since", async () => {
  Object.assign(fakePage().body.constructor.prototype, { classList: { add() {}, toggle() {} }, dataset: {} }); const ui = globalThis.ui = {}, el = `const el = () => document.createElement("div");`, UI = "../../../../ui", none = "export {};", handle = `(o) => { ui[o.label] = o.onPress; return { el: el(), set() {} }; }`;
  const { openEditor } = await loadPage(`export { openEditor } from "./features/avatar/editor/page/app";`, {
    [UI]: `${el} export const button = ${handle}, iconButton = button, focused = () => null, mount = () => ({ box: el() });`, [`${UI}/flow.shared`]: `${el} export const skeleton = el, swap = () => {};`, [`${UI}/float.shared`]: "export const openMenu = () => {}, tooltip = () => {};",
    [`${UI}/icons`]: `export const ${["Bolt", "Camera", "Cart", "Gear", "Layers", "Left", "Move", "Person", "Play", "Redo", "Undo"].map((x) => `i${x} = ""`).join(", ")};`, [`${UI}/toast.shared`]: "export const toast = () => {}, undoable = (_, undo) => { ui.undo = undo; };",
    "../../view.shared": `export const failed = () => {}, VIEW_CSS = "", waitText = () => "";`, "./browse": `${el} export const browse = el, firstSpot = () => ({});`, "./now": "export const rulesNow = async () => ({});", "./style": `export const CSS = "";`,
    "./reads": "export const reader = (ctx, me, store) => { ui.store = store; return { first: async () => false, again: async () => {}, stale() {} }; };", "./stage": `${el} export const readPrefs = async () => ({}), makeStage = () => ({ el: el(), top: el(), show() {} });`,
    "./visible": "export const watchBar = (x) => x;", "./worn": `${el} export const wornList = el;`, "./recovery": none, "./save": none, "../../api/avatar.shared": none, ...Object.fromEntries(["adjust", "layers", "picture", "shot", "render", "settings", "cart", "more", "play"].map((f) => [`./tools/${f}`, none])) });
  const stop = new AbortController(); openEditor({ signal: stop.signal, on() {}, back() {}, undo() {}, after() {}, again: async (run) => run() }, { me: 10, theme: "dark" }, () => {});
  const s = ui.store; s.reset(D([A(1)])); s.set(D([A(1), A(2)])); ui.Discard(); assert.deepEqual(ids(s.doc), [1]); s.set(D([A(1), A(3)])); ui.undo(); assert.deepEqual(ids(s.doc).sort(), [1, 2, 3]); stop.abort();
});
