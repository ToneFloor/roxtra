// Which presses start Roblox. Breaks if: a page script's click launches, a double click launches twice, an older press still opens its server after a newer one,
// 25 different servers are taken for one, or a lookup slower than the click's 5 seconds ends in nothing.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const { createJoin } = await load("features/servers/launch/guard.ts");

function setup(answer = async () => "player") {
  const seen = { launched: [], opened: [], notices: [], late: [] };
  let time = 0;
  const join = createJoin({
    launch: async (t, o) => { const x = await t; if (!x) return "none"; const r = await answer(x, o); if (!o.may()) return "none"; if (r === "player") seen.launched.push(x); return r; },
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
  assert.deepEqual(await Promise.all([join(look(), { press: real }), join(look(), { press: real })]), ["duplicate", "player"], "of two lookups the later press goes on");
  assert.equal(await join(look(), { press: real }), "duplicate", "that server was opened a moment ago");
  wait(2001);
  assert.equal(await join(look(), { press: real }), "player");
  assert.equal(seen.launched.length, 3);
});
/** Holds each login ticket back until `go(server)`. */
function slowly() {
  const tickets = {}, all = setup((t) => new Promise((r) => { tickets[t.jobId] = () => r("player"); })), turn = () => new Promise((r) => setTimeout(r));
  return { ...all, go: async (id) => { await turn(); tickets[id](); await turn(); }, press: (t) => all.join(t, { press: real, opened: (x) => all.seen.opened.push(x.jobId) }) };
}
test("Join on one server, then on another while the first still waits for its ticket: only the second opens (break: both do)", async () => {
  const { seen, go, press } = slowly(), both = [press(server("a")), press(server("b"))];
  await go("a"); assert.deepEqual(seen.launched, []);
  await go("b"); assert.deepEqual([await Promise.all(both), seen.launched, seen.opened], [["duplicate", "player"], [server("b")], ["b"]]);
});
test("a lookup counts from its press: the answer of an older one opens nothing, and the newest one may end at the server of an older press", async () => {
  const { seen, go, press } = slowly();
  let found; const old = press(new Promise((r) => { found = r; })), next = press(server("b"));
  found(server("a")); await go("b");
  assert.deepEqual([await old, await next, seen.launched], ["duplicate", "player", [server("b")]]);
  const direct = press(server("c")), look = press(new Promise((r) => { found = r; }));
  await go("c"); assert.equal(await direct, "duplicate");
  found(server("c")); await go("c");
  assert.deepEqual([await look, seen.opened], ["player", ["b", "c"]]);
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
  assert.equal(await join(Promise.resolve(server("a")), { press: real, opened: (t) => seen.opened.push(t.jobId) }), "late");
  assert.deepEqual([seen.launched.length, seen.opened, seen.late.length], [0, [], 1], "nothing opened: it is not in Recent servers yet");
  seen.late[0]();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([seen.launched, seen.opened], [[server("a")], ["a"]]);
});
test("the notice can depend on the server that was found", async () => {
  const { join, seen } = setup();
  await join(server("r"), { press: "kit", notice: (t) => ({ kind: "server", title: t.jobId }) });
  assert.deepEqual(seen.notices, [{ kind: "server", title: "r" }]);
});
