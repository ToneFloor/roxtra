// Asking Roblox for pictures and models: one at a time, never again before "too many" is over, and nothing for nobody.
import assert from "node:assert/strict";
import test from "node:test";
import { later, load } from "../kit.mjs";
const m = await load(null, { code: `export * from "./features/avatar/api/render"; export * from "./features/avatar/viewer/model.shared"; export { persp, lookAt, times } from "./features/avatar/viewer/gl";` });
const ctx = { signal: new AbortController().signal }, err = (status, retryAfter) => Object.assign(new Error("x"), { status, retryAfter });
const body = m.renderBody({ playerAvatarType: "R15", assets: [{ id: 1, assetType: { id: 64, name: "x" }, meta: { order: 3, junk: 1 } }] });
const queue = (answers, now = () => 0) => { const sent = []; return { sent, go: m.makeRenderer(async (_c, _u, o) => { sent.push(o.body); const a = answers.shift(); if (a instanceof Error) throw a; return o.parse(a); }, now, () => (sent.length > 5 ? null : 0)) }; };
const DONE = { state: "Completed", imageUrl: "https://t1.rbxcdn.com/a" };

test("waits while Roblox builds, and sends clean extras only", async () => {
  const q = queue([{ state: "Pending" }, { state: "Pending" }, DONE]);
  assert.deepEqual(await q.go(ctx, body), { url: DONE.imageUrl });
  assert.equal(q.sent.length, 3); assert.deepEqual(q.sent[0].avatarDefinition.assets[0].meta, { order: 3, puffiness: 1 });
});
test("a 400 is tried once more without extras; twice is the end", async () => {
  let q = queue([err(400), DONE]);
  assert.ok("url" in await q.go(ctx, body)); assert.equal("meta" in q.sent[1].avatarDefinition.assets[0], false);
  q = queue([err(400), err(400), DONE]);
  assert.deepEqual(await q.go(ctx, body), { fail: "bad" }); assert.equal(q.sent.length, 2);
});
test("too many: nothing is sent until the time is over, for anybody", async () => {
  let t = 0; const q = queue([err(429, 40), DONE], () => t);
  assert.deepEqual(await q.go(ctx, body), { fail: "rate", retryAfter: 40 });
  assert.deepEqual(await q.go(ctx, body), { fail: "rate", retryAfter: 40 }); assert.equal(q.sent.length, 1);
  t = 40_000; assert.ok("url" in await q.go(ctx, body));
});
test("too many: the wait is the one Roblox names, 30 seconds when it names none", async () => {
  for (const [said, wait] of [[3, 3], [null, 30], [999, 300]]) assert.deepEqual(await queue([err(429, said)]).go(ctx, body), { fail: "rate", retryAfter: wait });
});
test("one at a time; a waiting one that nobody wants is dropped", async () => {
  let open, busy = 0, most = 0, sent = 0;
  const go = m.makeRenderer(async (_c, _u, o) => { sent++; most = Math.max(most, ++busy); await new Promise((r) => { open = r; }); busy--; return o.parse(DONE); });
  let gone = false;
  const a = go(ctx, body), b = go(ctx, body, () => gone), c = go(ctx, body);
  await later(); gone = true; open(); await a;
  assert.deepEqual(await b, { fail: "cancelled" }); await later(); open(); await c;
  assert.equal(most, 1); assert.equal(sent, 2);
});
test("other answers", async () => {
  for (const [a, fail] of [[err(401), "login"], [err(403), "login"], [err(500), "error"], [{ state: "Error" }, "state"], [null, "state"], [{ state: "Completed" }, "state"]]) assert.equal((await queue([a]).go(ctx, body)).fail, fail);
  assert.equal((await queue(Array(9).fill({ state: "Pending" })).go(ctx, body)).fail, "timeout");
});
test("camera: the middle of the model lands in the middle of the picture, up is up", () => {
  const at = (p) => { const c = m.times(m.persp(Math.PI / 6, 1.5, 0.1, 100), m.times(m.lookAt([3, 4, 12], [0, 3, 0]), [...p, 1])); return [c[0] / c[3], c[1] / c[3], c[3]]; };
  const mid = at([0, 3, 0]); assert.ok(Math.abs(mid[0]) < 1e-6 && Math.abs(mid[1]) < 1e-6 && Math.abs(mid[2] - Math.hypot(3, 1, 12)) < 1e-4);
  assert.ok(at([0, 4, 0])[1] > 0.1); assert.ok(at([1, 3, 0])[0] > 0.1, "right is right");
});
