// Which presses start Roblox. Breaks if: a page script's click launches, a double click launches twice, 25 different servers are taken for
// one, or a lookup slower than the click's 5 seconds ends in nothing.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const { createJoin } = await load("features/servers/launch/guard.ts");

function setup(answer = async () => "player") {
  const seen = { launched: [], notices: [], late: [], opts: [] };
  let time = 0;
  const join = createJoin({
    launch: async (t, o) => { const x = await t; if (!x) return "none"; const r = await answer(x, o); if (r === "player") { seen.launched.push(x); seen.opts.push(o); } return r; },
    showLaunch: (l) => seen.notices.push(l), showLate: (again) => seen.late.push(again), now: () => time,
  });
  return { join, seen, wait: (ms) => { time += ms; } };
}
const real = { isTrusted: true }, fake = { isTrusted: false }, game = { kind: "public", placeId: 5 }, server = (jobId) => ({ kind: "server", placeId: 5, jobId });

test("a script-made click launches nothing, a real one does", async () => {
  const { join, seen } = setup();
  assert.equal(await join(game, { press: fake, notice: { kind: "auto" } }), "none");
  assert.deepEqual([seen.launched, seen.notices], [[], []]);
  assert.equal(await join(game, { press: real, notice: { kind: "auto" } }), "player");
  assert.deepEqual([seen.launched, seen.notices], [[game], [{ kind: "auto" }]]);
});
test("a double press launches once, also with a lookup; later it launches again", async () => {
  const { join, seen, wait } = setup();
  assert.deepEqual(await Promise.all([join(game, { press: real }), join(game, { press: real })]), ["player", "duplicate"]);
  const look = () => Promise.resolve(server("a"));
  assert.deepEqual(await Promise.all([join(look(), { press: real }), join(look(), { press: real })]), ["player", "duplicate"]);
  wait(2001);
  assert.equal(await join(look(), { press: real }), "player");
  assert.equal(seen.launched.length, 3);
});
test("25 quick joins to different servers all go through", async () => {
  const { join, seen } = setup();
  for (let i = 0; i < 25; i++) await join(Promise.resolve(server("s" + i)), { press: "kit" });
  assert.equal(seen.launched.length, 25);
});
test("nothing found, a failed lookup and a bad target launch nothing and show no notice", async () => {
  const { join, seen } = setup();
  for (const t of [null, Promise.resolve(null), Promise.reject(new Error("x")), { kind: "public", placeId: -1 }, Promise.resolve({ kind: "server", placeId: 5, jobId: "" })]) assert.equal(await join(t, { press: real, notice: { kind: "server" } }), "none");
  assert.deepEqual([seen.launched, seen.notices], [[], []]);
});
test("too late for the click: one more press joins the same server, at once", async () => {
  let first = true;
  const { join, seen } = setup(async () => { if (first) { first = false; return "late"; } return "player"; });
  assert.equal(await join(Promise.resolve(server("a")), { press: real }), "late");
  assert.deepEqual([seen.launched.length, seen.late.length], [0, 1]);
  seen.late[0]();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(seen.launched, [server("a")]);
});
test("only the queue is armed; the notice can depend on the server that was found", async () => {
  const { join, seen } = setup();
  await join(server("q"), { press: "armed" }); await join(server("r"), { press: "kit", notice: (t) => ({ kind: "server", title: t.jobId }) });
  assert.deepEqual([seen.opts.map((o) => o.armed), seen.notices], [[true, false], [{ kind: "server", title: "r" }]]);
});
