// The editor's Save, from the page through the worker to a Roblox with a memory. Breaks if: more than what changed is sent, a change from somewhere else is
// lost, another account or an answer nobody can read leads to a write, or a lost answer is called a failure or sent again.
import assert from "node:assert/strict";
import test from "node:test";
import { A, colors, loadPage, look, ME, roblox, SCALES, worker } from "./frame.mjs";

globalThis.document ??= { hidden: false, addEventListener() {}, querySelector: () => null };
await worker();
const p = await loadPage(`export * from "./features/avatar/editor/page/saved"; export { write, setMe } from "./features/avatar/editor/page/net"; export { setCode } from "./features/avatar/editor/page/wire";`);
p.setCode("0123456789abcdef0123456789abcdef"); p.setMe(ME);
const life = () => ({ signal: new AbortController().signal });
const base = () => ({ look: look([A(1), A(2, 41)]), bg: null });
const save = (b, mine) => p.save(life(), ME, b, mine), types = (w) => w.sent[0].body.updateTypes;

test("only the part that changed goes out, in one request", async () => {
  const w = roblox(), r = await save(base(), { ...base(), look: look([A(1), A(2, 41)], { scales: { ...SCALES, height: 0.95 } }) });
  assert.equal(r.state, "done"); assert.equal(w.sent.length, 1); assert.deepEqual(types(w), ["UpdateScales"]); assert.equal(w.worn.scales.height, 0.95);
});
test("everything at once is still one request", async () => {
  const w = roblox(), r = await save(base(), { look: look([A(1), A(9)], { type: "R6", colors: colors("#ff0000"), scales: { ...SCALES, width: 0.8 } }), bg: { ...A(77, 92) } });
  assert.equal(r.state, "done", JSON.stringify(r)); assert.equal(w.sent.length, 1); assert.equal(types(w).length, 5); assert.equal(w.bg, 77);
  assert.equal(w.sent[0].body.avatarDefinition.updateAvatarModel.bodyColors.headColor, "#FF0000");
  assert.deepEqual(r.differs, []);
});
test("nothing changed: nothing is sent", async () => { const w = roblox(); assert.equal((await save(base(), base())).state, "nothing"); assert.equal(w.sent.length, 0); });
test("another account is signed in: nothing is sent", async () => {
  const w = roblox({ me: 11 }), r = await save(base(), { ...base(), look: look([A(1)]) });
  assert.equal(r.state, "refused"); assert.match(r.why, /account|signed/i); assert.equal(w.sent.length, 0);
});
const WHY = /read|understand|answer/i;
for (const [name, worn, why] of [["an answer without items", { playerAvatarType: "R15" }, WHY], ["an empty object", {}, WHY], ["a list with a broken item", { playerAvatarType: "R15", assets: [{ name: "x" }] }, WHY], ["suddenly nothing worn", { playerAvatarType: "R15", bodyColor3s: colors(), scales: SCALES, assets: [] }, /wear nothing/]])
  test(`${name}: nothing is sent`, async () => { const w = roblox({ worn }), r = await save(base(), { ...base(), look: look([A(1), A(2, 41), A(9)]) }); assert.equal(r.state, "refused", JSON.stringify(r)); assert.match(r.why, why); assert.equal(w.sent.length, 0); });
test("a hat put on somewhere else stays on", async () => {
  const w = roblox(); w.worn.assets = [A(1), A(2, 41), A(5)];
  const r = await save(base(), { ...base(), look: look([A(1), A(2, 41), A(9)]) });
  assert.equal(r.state, "done"); assert.deepEqual(w.worn.assets.map((a) => a.id).sort(), [1, 2, 5, 9]);
});
test("the same thing changed in both places: asks, sends nothing; then yes sends mine", async () => {
  const w = roblox(); w.worn.assets = [A(1), A(2, 41, { position: { X: 1, Y: 0, Z: 0 }, version: 1 })];
  const mine = { ...base(), look: look([A(1), A(2, 41, { position: { X: 2, Y: 0, Z: 0 }, version: 1 })]) }, r = await save(base(), mine);
  assert.equal(r.state, "clash"); assert.equal(w.sent.length, 0);
  assert.equal((await save(r.now, mine)).state, "done"); assert.equal(w.worn.assets[1].meta.position.X, 2);
});
test("the answer is lost but it worked: done, and not sent twice", async () => {
  const w = roblox({ next: "silent" }), r = await save(base(), { ...base(), look: look([A(1)]) });
  assert.equal(r.state, "done"); assert.equal(w.sent.length, 1);
});
test("the answer is empty but it worked: done", async () => {
  const w = roblox({ next: "bare" }), r = await save(base(), { ...base(), look: look([A(1)]) });
  assert.equal(r.state, "done"); assert.equal(w.sent.length, 1);
});
test("the answer is lost and nothing changed: says so, and does not send again", async () => {
  const w = roblox({ next: "lost" }), r = await save(base(), { ...base(), look: look([A(1)]) });
  assert.equal(r.state, "unknown"); assert.equal(w.sent.length, 1);
});
test("Roblox says no: refused, with what is worn now", async () => {
  const w = roblox({ next: { status: 400, json: { errors: [{ code: 3, message: "Not owned" }] } } }), r = await save(base(), { ...base(), look: look([A(1), A(2, 41), A(9)]) });
  assert.equal(r.state, "refused"); assert.equal(w.sent.length, 1); assert.equal(r.now.look.assets.length, 2);
});
test("a background Roblox does not name is never written", async () => {
  const w = roblox({ bgKnown: false }), r = await save({ ...base(), bg: undefined }, { look: look([A(1)]), bg: undefined });
  assert.equal(r.state, "done"); assert.deepEqual(types(w), ["UpdateAssets"]);
});
test("more than Roblox allows, both sides together: nothing is sent", async () => {
  const w = roblox(), hats = (from, n) => Array.from({ length: n }, (_, i) => A(from + i)); w.worn.assets = [A(1), A(2, 41), ...hats(100, 5)];
  const r = await save(base(), { ...base(), look: look([A(1), A(2, 41), ...hats(200, 5)]) });
  assert.equal(r.state, "refused"); assert.match(r.why, /Together/); assert.equal(w.sent.length, 0);
});
test("the page can't send what is not on the list, whatever it says", async () => {
  const w = roblox();
  for (const [method, url, body] of [["POST", "https://economy.roblox.com/v1/purchases/products/1", { expectedPrice: 0 }], ["PATCH", "https://avatar.roblox.com/v4/avatar", { updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: {} } }], ["DELETE", "https://avatar.roblox.com/v4/avatar", ""]])
  {
    const r = await p.write(life(), url, { as: ME, method, body });
    assert.equal(r.state, "refused", url); assert.match(r.body.errors[0].message, /list of changes/);
  }
  assert.equal(w.sent.length, 0);
});
