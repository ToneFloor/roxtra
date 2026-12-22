// Lists that load bit by bit. What breaks: a repeated cursor loading for ever, an old answer landing in a new list, Stop losing what was there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { later, load } from "../kit.mjs";
const { pager } = await load("features/communities/pager.ts");
const make = (life = new AbortController()) => pager(life, { gap: 1, draw() {}, read: (raw) => raw, add: (a, b) => [...a, ...b] });

test("loads page by page and stops at a cursor that repeats", async () => {
  const p = make(), asked = [];
  await p.restart(async (_, c) => { asked.push(c); return { raw: [asked.length], next: asked.length === 1 ? "a" : "b" }; });
  assert.deepEqual([p.all, p.more], [[1], true]);
  await p.load(10);
  assert.deepEqual(asked, ["", "a", "b"]); assert.equal(p.more, false); assert.deepEqual(p.all, [1, 2, 3]);
});
test("another filter while one loads: the late answer is dropped", async () => {
  const p = make(); let answer;
  const old = p.restart(() => new Promise((ok) => { answer = ok; }));
  await p.restart(async () => ({ raw: ["new"], next: null }));
  answer({ raw: ["old"], next: "x" }); await old; await later(5);
  assert.deepEqual([p.all, p.more, p.busy], [["new"], false, false]);
});
test("an error keeps what is there and can be tried again; Stop is no error", async () => {
  const p = make(); let n = 0;
  await p.restart(async () => { if (++n === 2) throw new Error("x"); return { raw: [n], next: `c${n}` }; });
  await p.load(1); assert.equal(p.error.message, "x"); assert.deepEqual(p.all, [1]);
  await p.load(1); assert.equal(p.error, null); assert.deepEqual(p.all, [1, 3]);
  const going = p.load(100); await later(3); p.stop(); await going;
  assert.equal(p.error, null); assert.equal(p.busy, false); assert.ok(p.all.length >= 2 && p.all.length < 60);
});
