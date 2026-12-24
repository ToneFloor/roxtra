// What the review of all account changes found (2026-12-21), one test each.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const [{ makeStage }, { rebase }, { merge }, { makeStacker }, { diffLooks }, { mergeRefine, REFINE_DEFAULT }, { makeChanger }, { takeTurn }] = await Promise.all(
  ["staged/state", "look/draft", "look/merge", "look/stacker", "look/diff", "look/refine", "api/change", "timed/turn.shared"].map((f) => load(`features/avatar/${f}.ts`)));
const W = [[8, "Hat", 3], [11, "Shirt", 1], [65, "Shirt Accessory", 1], [67, "Jacket Accessory", 1]].map(([id, name, maxNumber]) => ({ id, name, maxNumber }));
const RULES = { wearableAssetTypes: W, accessoryRefinementTypes: [8] };
const A = (id, t = 8, meta) => ({ id, name: "n" + id, assetType: { id: t, name: "Hat" }, ...(meta ? { meta } : {}) });
const v = (X = 0, Y = 0, Z = 0) => ({ X, Y, Z }), M = (position = v(), rotation = v(), scale = v(1, 1, 1)) => ({ version: 1, position, rotation, scale });
const colors = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [k + "Color3", "#FFFFFF"])), scales = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 };
const L = (...assets) => ({ type: "R15", assets, colors, scales }), ids = (l) => l.map((a) => a.id).sort((a, b) => a - b);

test("undo after Save does not take off what was added on the phone", async () => {
  let worn = L(A(1));
  const s = makeStage(worn, RULES, { say() {}, saved() {}, change: async (edit) => { worn = edit(worn); return { state: "done", look: worn }; } });
  s.toggle(A(3)); worn = L(A(1), A(7)); await s.save();
  assert.deepEqual(ids(worn.assets), [1, 3, 7]); assert.equal(s.canUndo, false); s.undo(); assert.deepEqual(ids(s.draft), [1, 3, 7]);
});
test("presses while saving do nothing and say so", async () => {
  let go; const said = [], s = makeStage(L(A(1)), RULES, { say: (t) => said.push(t), saved() {}, change: async (edit) => { const l = edit(L(A(1))); await new Promise((r) => { go = r; }); return { state: "done", look: l }; } });
  s.toggle(A(3)); const p = s.save(); await Promise.resolve();
  const n = said.length; assert.equal(s.toggle(A(1)), false); assert.equal(said.length, n + 1, "says why nothing happens"); s.begin(); s.refine(1, REFINE_DEFAULT); assert.deepEqual(ids(s.draft), [1, 3]);
  go(); await p; assert.deepEqual(ids(s.draft), [1, 3]);
});
test("full elsewhere: what no longer fits is named", () => {
  const said = [], s = makeStage(L(A(1)), RULES, { say: (t) => said.push(t), saved() {}, change() {} });
  s.toggle(A(3)); s.take(L(...Array.from({ length: 10 }, (_, i) => A(20 + i))));
  assert.match(said.at(-1), /n3/);
});
test("turning a hat here keeps the move made in another tab", () => {
  const base = [A(1, 8, M())], mine = [A(1, 8, M(v(), v(0, 15)))], there = [A(1, 8, M(v(0.2)))];
  const m = rebase(base, mine, there, RULES)[0].meta;
  assert.deepEqual([m.position, m.rotation, m.scale], [v(0.2), v(0, 15), v(1, 1, 1)]);
  assert.deepEqual(mergeRefine(REFINE_DEFAULT, { ...REFINE_DEFAULT, position: v(0.1) }, { ...REFINE_DEFAULT, position: v(0, 0.2) }).position, v(0.1, 0.2));
  assert.deepEqual(rebase(base, base, there, RULES), there);
});
test("the layer of an added item is the one the user gave it", () => {
  const shirt = (o) => A(1, 65, { version: 1, order: o }), draft = [shirt(12), A(2, 67, { version: 1, order: 10 })];
  const order = (l) => Object.fromEntries(l.map((a) => [a.id, a.meta?.order]));
  assert.deepEqual(order(rebase([shirt(5)], draft, [shirt(5)], RULES)), { 1: 12, 2: 10 });
  const other = order(rebase([shirt(5)], draft, [shirt(5), A(9)], RULES)); assert.deepEqual([other[1], other[2]], [12, 10]);
});
test("equip multiple: never two shirts", () => {
  const out = merge([A(11, 11), A(1)], [10, 1], [A(12, 11), A(1)], (id) => (id === 1 ? 8 : 11), [10, 10], 12);
  assert.deepEqual(ids(out ?? [A(12, 11), A(1)]), [1, 12]);
});
test("equip multiple: an old list is read again; if that fails the known one is used; an unreadable row corrects nothing", async () => {
  let at = 0, worn = [A(1)], reads = 0;
  const s = makeStacker({ now: () => at, seen() {}, reread: async () => (reads++, worn) });
  s.own([A(1)]); s.heard({ k: 1, n: 0, u: "v2/avatar/avatar", s: 200, t: JSON.stringify({ assets: [A(1)] }), x: false });
  worn = [A(1), A(7)]; at = 600_000; s.clicked(3);
  assert.deepEqual(ids(JSON.parse(await s.ask(1, JSON.stringify({ assets: [A(1), A(3)] }))).assets), [1, 3, 7]); assert.equal(reads, 1);
  const t = makeStacker({ now: () => at, seen() {}, reread: async () => null }); at = 0; t.own([A(1), A(2)]); at = 600_000; t.clicked(3);
  t.heard({ k: 1, n: 0, u: "v2/avatar/avatar", s: 200, t: JSON.stringify({ assets: [A(1), { id: "x" }] }), x: false });
  assert.deepEqual(ids(JSON.parse(await t.ask(1, JSON.stringify({ assets: [A(1), A(3)] })) ?? '{"assets":[]}').assets), [1, 2, 3]);
});
test("equip multiple: a list asked for before the newest save is old, so an item just put on stays on", async () => { // breaks if the next press takes it off
  const waits = [], s = makeStacker({ now: () => 0, seen() {}, reread: () => new Promise((ok) => { waits.push(ok); }) }), save = async (n, id, ...req) => { s.clicked(id); return ids(JSON.parse(await s.ask(n, JSON.stringify({ assets: req.map((x) => A(x)) })) ?? '{"assets":[]}').assets); };
  const heard = (k, n, status, l) => s.heard({ k, n, u: "v2/avatar/avatar", s: status, t: JSON.stringify(l ? { assets: l } : { success: true }), x: k === 2 });
  // Roblox's own read, and one of ours
  s.own([A(1), A(2)]); assert.deepEqual(await save(5, 3, 1, 3), [1, 2, 3]); heard(1, 4, 200, [A(1), A(2)]); assert.deepEqual(await save(6, 4, 3, 4), [1, 2, 3, 4]);
  heard(2, 5, 200); heard(2, 6, 200); void s.reread(); s.own([A(1), A(2)]); assert.deepEqual(await save(7, 3, 1, 3), [1, 2, 3]); waits.shift()([A(1), A(2)]); await Promise.resolve(); assert.deepEqual(await save(8, 4, 3, 4), [1, 2, 3, 4]);
  // Roblox refuses one while the next is on its way: what is read then can be from before that one
  heard(2, 7, 400); const next = save(9, 5, 4, 5); heard(2, 8, 200); waits.shift()([A(1), A(2)]); await new Promise(setImmediate); waits.shift()([A(1), A(2), A(4)]); assert.deepEqual(await next, [1, 2, 4, 5]);
  // we knew too late what is worn, and Roblox's own save went out
  void s.reread(); const without = save(10, 6, 5, 6); heard(2, 10, 200); waits.shift()([A(1)]); await new Promise(setImmediate); waits.shift()([A(1), A(6)]); assert.deepEqual(await without, []); assert.deepEqual(await save(11, 7, 6, 7), [1, 6, 7]);
});
test("an adjustment on an item without extras is a change; one that says nothing is not", () => {
  assert.equal(diffLooks(L(A(1)), L(A(1, 8, M(v(0.1))))).metaChanged.length, 1);
  assert.equal(diffLooks(L(A(1)), L(A(1, 8, M()))).noop, true); assert.equal(diffLooks(L(A(1, 8, M(v(0.1)))), L(A(1))).noop, true);
});
test("Stop while a change waits its turn: nothing is sent", async () => {
  const raw = { playerAvatarType: "R15", assets: [A(1)], bodyColor3s: colors, scales }, sent = [];
  let on = true;
  const c = makeChanger({ read: async (_l, _u, o) => o.parse(raw), write: async (_l, u) => { sent.push(u); return { state: "done", value: { success: true } }; }, viewer: async () => 5 }, async (_u, run) => { on = false; return run(); });
  const life = { signal: new AbortController().signal }, r = await c.change(life, 5, (cur) => ({ ...cur, assets: [A(2)] }), { still: async () => on });
  assert.equal(r.state, "refused"); assert.deepEqual(sent, []);
});
test("a turn that only half worked says so, and is not worn", async () => {
  let s = { userId: 5, enabled: true, outfitIds: [1, 2], intervalMinutes: 30, lastRotatedAt: 1, claim: null, lastOutfitId: null, lastOutfitName: null, lastResult: null };
  const ok = await takeTurn(5, { read: async () => s, change: async (_u, f) => (s = { ...s, ...(f(s) ?? {}) }), who: async () => 5, sleep: async () => {}, now: () => 1e12, claim: () => "c", outfit: async () => ({ name: "Red", wear: async (still) => (await still()) && "partly" }) });
  assert.equal(ok, false); assert.equal(s.lastResult, "failed"); assert.equal(s.lastOutfitName, "Red");
});
