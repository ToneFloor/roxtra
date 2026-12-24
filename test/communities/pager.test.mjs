// Lists that load bit by bit. What breaks: a repeated cursor loading for ever, an old answer landing in a new list, Stop losing what was there,
// and reading again: a CSV of old roles, of half the rows, or an empty list on the way.
import assert from "node:assert/strict";
import { test } from "node:test";
import { later, load } from "../kit.mjs";
const { pager, reread } = await load(null, { code: `export { pager } from "./features/communities/pager"; export { reread } from "./features/communities/config-tabs";` });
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
test("read again: as many rows as before, in one go; a lost answer, another list or a bulk run leaves the old ones", async () => {
  const drawn = [], how = { gap: 1, draw: () => drawn.push(list.all.map((x) => x.role).join()), read: (raw) => raw.data, add: (a, b) => [...a, ...b] }, list = pager(new AbortController(), how);
  let role = "old", lost = false, asked = [];
  const ask = async (_, c) => { asked.push(c); if (lost && c) throw new Error("x"); const n = Number(c || 0); return { raw: { data: [{ n, role: n ? role : "same" }] }, next: n < 3 ? String(n + 1) : null }; };
  const again = (free) => reread(new AbortController(), list, how, ask, free), roles = () => list.all.map((x) => x.role).join();
  await list.restart(ask); await list.load(1); const first = list.all[0];
  role = "new"; drawn.length = 0; lost = true; await assert.rejects(again()); assert.equal(roles(), "same,old");
  lost = false; asked = []; assert.equal(await again(() => false), false); assert.deepEqual(asked, []);
  const late = again(); list.edit((all) => [...all]); assert.equal(await late, false); assert.equal(roles(), "same,old");
  drawn.length = 0; assert.equal(await again(), true); assert.deepEqual(drawn, ["same,new"]); assert.equal(list.all[0], first);
  await list.load(1); assert.equal(roles(), "same,new,new"); assert.equal(list.more, true);
});
test("read again with ticks: one pushed off the end is read too, one who left loses the tick, and the list does not grow for them", async () => {
  let ids = [...Array(350).keys()].map((i) => i + 1), pages = 0;
  const how = { gap: 0, draw() {}, read: (raw) => raw.data, add: (a, b) => [...a, ...b.filter((x) => !a.some((y) => y.userId === x.userId))] }, list = pager(new AbortController(), how);
  const ask = async (_, c) => { pages++; const n = Number(c || 0); return { raw: { data: ids.slice(n, n + 100).map((userId) => ({ userId })) }, next: n + 100 < ids.length ? String(n + 100) : null }; };
  const picked = new Set([1, 100]), again = () => reread(new AbortController(), list, how, ask, () => true, { picked, id: (m) => m.userId }), covered = () => list.all.filter((m) => picked.has(m.userId)).length;
  await list.restart(ask); ids = [999, ...ids];
  assert.equal(await again(), true); assert.deepEqual([picked.size, covered(), list.all.length], [2, 2, 200]);
  ids = ids.filter((x) => x !== 100); pages = 0;
  assert.equal(await again(), true); assert.deepEqual([[...picked], covered(), list.all.length, pages], [[1], 1, 200, 4]);
  await list.load(1); assert.equal(list.all.length, 300); assert.equal(new Set(list.all.map((m) => m.userId)).size, 300);
});
