// Account actions in a row: what happens on Stop, a rate limit, a lost answer, another account, a second run.
// Breaks if: Stop is not checked before every request, the wait can't be ended, a lost answer is sent again, or two runs work side by side.
import { test } from "node:test";
import assert from "node:assert/strict";
import { later, load } from "../kit.mjs";
const { runAll, pause } = await load("features/communities/run.ts");
const status = (s, retryAfter) => Object.assign(new Error("x"), { status: s, retryAfter });
const base = (o = {}) => { const stop = new AbortController(), sent = []; return { stop, sent, o: { items: [1, 2, 3, 4], gap: 0, allowed: () => true, stop: stop.signal, send: async (x) => { sent.push(x); }, ...o } }; };
const words = (r) => r.map((x) => x.status);

test("one after the other, in order, with the gap between", async () => {
  const { sent, o } = base(), waits = [];
  const r = await runAll({ ...o, gap: 1100, wait: async (ms) => { waits.push(ms); } });
  assert.deepEqual(words(r), ["done", "done", "done", "done"]);
  assert.deepEqual([sent, waits], [[1, 2, 3, 4], [1100, 1100, 1100]]);
});
test("the list is fixed at the start: changing the source changes nothing", async () => {
  const items = [1, 2], { sent, o } = base({ items });
  const p = runAll({ ...o, step: () => { items.push(9); } });
  await p; assert.deepEqual(sent, [1, 2]);
});
test("Stop: nothing is sent after it, and the rest is skipped (old bug 1)", async () => {
  const { sent, stop, o } = base();
  const r = await runAll({ ...o, step: (_, n) => { if (n === 1) stop.abort(); } });
  assert.deepEqual([sent, words(r)], [[1], ["done", "skipped", "skipped", "skipped"]]);
});
test("Stop during a 60 s rate limit ends at once (old bug 6)", async () => {
  const { stop, o } = base({ send: async () => { throw status(429, 60); } }), t = performance.now();
  setTimeout(() => stop.abort(), 20);
  const r = await runAll(o);
  assert.ok(performance.now() - t < 120, "did not wait it out");
  assert.deepEqual(words(r), ["skipped", "skipped", "skipped", "skipped"]);
});
test("a rate limit is waited out as long as Roblox says, then sent again", async () => {
  let n = 0; const waits = [], { o } = base({ items: [1], send: async () => { if (n++ < 2) throw status(429, 7); } });
  assert.deepEqual(words(await runAll({ ...o, wait: async (ms) => { waits.push(ms); } })), ["done"]);
  assert.deepEqual([n, waits], [3, [7000, 7000]]);
});
test("no answer or a server error may have worked: unknown, sent once (old bug 7)", async () => {
  for (const e of [new TypeError("Failed to fetch"), status(0), status(500), status(504)]) {
    let n = 0; const { o } = base({ items: [1], send: async () => { n++; throw e; } });
    assert.deepEqual([words(await runAll(o)), n], [["unknown"], 1], String(e.status));
  }
});
test("a refusal is a refusal, with its number; the others go on", async () => {
  const { o } = base({ items: [1, 2], send: async (x) => { if (x === 1) throw status(403); } }), r = await runAll(o);
  assert.deepEqual(r.map((x) => [x.status, x.code]), [["refused", 403], ["done", 0]]);
});
test("logged out: the run ends", async () => {
  const { sent, o } = base(); const r = await runAll({ ...o, send: async (x) => { sent.push(x); throw status(401); } });
  assert.deepEqual([sent, words(r)], [[1], ["refused", "skipped", "skipped", "skipped"]]);
});
test("another account, another community, or a check that fails: nothing more is sent", async () => {
  for (const allowed of [(n) => n < 2, async (n) => n < 2, async (n) => { if (n >= 2) throw new Error("no session"); return true; }]) {
    const { sent, o } = base(); let asked = 0;
    const r = await runAll({ ...o, allowed: () => allowed(asked++) });
    assert.deepEqual([sent, words(r)], [[1, 2], ["done", "done", "skipped", "skipped"]]);
  }
});
test("the check runs again after a rate limit wait", async () => {
  let ok = true, n = 0; const { o } = base({ items: [1], allowed: () => ok, send: async () => { n++; throw status(429, 1); } });
  const r = await runAll({ ...o, wait: async () => { ok = false; } });
  assert.deepEqual([n, words(r)], [1, ["skipped"]]);
});
test("a second run cannot start while one is alive (old bug 2)", async () => {
  let open; const gate = new Promise((r) => { open = r; }), a = base({ items: [1], send: () => gate }), b = base();
  const first = runAll(a.o); await later(5);
  assert.equal(await runAll(b.o), null); assert.deepEqual(b.sent, []);
  open(); assert.deepEqual(words(await first), ["done"]);
  assert.equal((await runAll(b.o)).length, 4, "free again");
});
test("pause ends on time and on stop", async () => {
  const s = new AbortController(); let t = performance.now(); await pause(30, s.signal); assert.ok(performance.now() - t >= 25);
  t = performance.now(); setTimeout(() => s.abort(), 5); await pause(5000, s.signal); assert.ok(performance.now() - t < 100);
});
