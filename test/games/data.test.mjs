// The shared reads. Breaks if: two features ask twice, the pace is not the fastest one's, a failed first read never recovers (0.8.0 lost the
// whole strip), a failed ownership read counts as "not owned" or asks again in a loop, old bot results pile up, or a lost answer is kept as a bot result.
import assert from "node:assert/strict";
import test from "node:test";
import { later, load } from "../kit.mjs";
const { feed } = await load("features/games/logic/feed.ts");
const { ownership } = await load("features/games/logic/ownership.ts"), { gameOf } = await load("features/games/game.shared.ts");
const { readBots, saveBots } = await load("features/games/logic/botcache.ts");

/** A clock with the core's `every`: it sleeps while hidden and catches up once. */
function world(answers) {
  const w = { now: 1e12, hidden: false, reads: [], timers: new Set() };
  w.ctx = (name) => {
    const stop = new AbortController(), undos = [];
    return { name, signal: stop.signal, undo: (f) => undos.push(f), every(ms, run) { const t = { ms, run, at: w.now + ms }; w.timers.add(t); undos.push(() => w.timers.delete(t)); return () => w.timers.delete(t); }, stop() { stop.abort(); for (const f of undos) f(); } };
  };
  w.go = async (ms) => {
    const end = w.now + ms;
    for (;;) {
      const t = [...w.timers].filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!t || w.hidden) break;
      w.now = Math.max(w.now, t.at); t.at = w.now + t.ms; t.run(); await later();
    }
    w.now = end;
  };
  w.feed = feed(async (ctx, maxAge) => { w.reads.push([ctx.name, w.now, maxAge]); const a = answers.length > 1 ? answers.shift() : answers[0]; if (a instanceof Error) throw a; return a; }, () => w.now);
  return w;
}

test("one read for everybody, as often as the most eager one asks", async () => {
  const w = world([1]), a = w.ctx("strip"), b = w.ctx("updated"), seen = [];
  w.feed.follow(b, 300_000, (v) => seen.push(["b", v])); w.feed.follow(a, 60_000, (v) => seen.push(["a", v]));
  await later();
  assert.equal(w.reads.length, 1, "shared"); assert.deepEqual(seen, [["b", 1], ["a", 1]]);
  await w.go(600_000);
  assert.equal(w.reads.length, 11, "10 minutes: 10 more, the slow one adds none");
  a.stop();
  await w.go(600_000);
  assert.equal(w.reads.length, 13, "only the 5 minute reader is left");
  b.stop(); await w.go(600_000);
  assert.equal(w.reads.length, 13);
});

test("a late follower gets the value at once, without a read", async () => {
  const w = world([7]), got = [];
  w.feed.follow(w.ctx("a"), 60_000, () => {}); await later();
  w.feed.follow(w.ctx("tips"), 0, (v) => got.push(v));
  assert.deepEqual([got, w.reads.length], [[7], 1]);
});

test("nothing is read while hidden", async () => {
  const w = world([1]);
  w.feed.follow(w.ctx("a"), 60_000, () => {}); await later();
  w.hidden = true; await w.go(3_600_000); assert.equal(w.reads.length, 1);
  w.hidden = false; await w.go(0); assert.equal(w.reads.length, 2, "read at once on return, one time");
});

test("a failed first read recovers; a later failure keeps the value", async () => {
  const w = world([new Error("503"), 5, new Error("503"), 6]), got = [];
  w.feed.follow(w.ctx("a"), 60_000, (v) => got.push(v)); await later();
  assert.deepEqual([got, w.feed.value], [[], null]);
  await w.go(15_000); assert.deepEqual(got, [5], "tried again after 15 s");
  await w.go(110_000); assert.deepEqual([w.reads.length, w.feed.value], [3, 5], "failed: the last value stays");
  await w.go(60_000); assert.equal(w.feed.value, 6);
});

test("the reader leaves in the middle of the first read: the next one takes over", async () => {
  let fail; const seen = [];
  const f = feed((ctx) => ctx.name === "a" ? new Promise((_, no) => { fail = () => no(new Error("aborted")); }) : Promise.resolve(3));
  const w = world([0]), a = w.ctx("a"), b = w.ctx("b");
  f.follow(a, 0, () => {}); f.follow(b, 0, (v) => seen.push(v));
  a.stop(); fail(); await later();
  assert.deepEqual(seen, [3]);
});

test("after a move inside the page, the old game's data is not taken for the new game", async () => {
  const meta = (place, universe) => ({ dataset: { placeId: place, universeId: universe, placeName: `Game ${place}` } }), page = [meta("1", "10")];
  const ctx = { page: { path: "/games/2/new" }, find: async (sel) => { const want = /data-place-id="(\d+)"/.exec(sel)?.[1]; return page.find((m) => !want || m.dataset.placeId === want) ?? null; } };
  assert.equal(await gameOf(ctx), null, "only the old one is there");
  page.push(meta("2", "20"));
  assert.equal((await gameOf(ctx)).universeId, 20);
});

test("ownership: batches of 100, each badge once, a failure is told, stays unknown, and may be asked again; so may a \"no\", and it stands until then", async () => {
  const asks = [], o = ownership(), once = (go) => go();
  let fail = true;
  const ask = async (ids) => { asks.push(ids.length); if (fail && ids.includes(150)) throw new Error("429"); return new Map([[1, "2024-01-01T00:00:00Z"]]); };
  await assert.rejects(o.want(Array.from({ length: 180 }, (_, i) => i + 1), ask, once));
  assert.deepEqual(asks, [100, 80]);
  assert.deepEqual([o.known.get(1), o.known.get(2), o.known.has(150)], ["2024-01-01T00:00:00Z", null, false]);
  await o.want([1, 2], ask, once); assert.equal(asks.length, 2, "what is known is not asked again");
  fail = false; await o.want([1, 2, 150], ask, once);
  assert.deepEqual([asks.at(-1), o.known.get(150)], [80 - 79, null], "only the unknown one that is wanted");
  const asked = [], won = o.want([1, 2], async (ids) => { asked.push(...ids); await later(); return new Map([[2, "2024-02-02T00:00:00Z"]]); }, once, true);
  assert.deepEqual([asked, o.known.get(2)], [[2], null], "again: the one you did not have, not the one you have");
  await won; assert.equal(o.known.get(2), "2024-02-02T00:00:00Z", "won while the page was open");
});

test("ownership: back from the game, a lost batch goes out again alone, and without what was answered meanwhile", async (t) => {
  const { again } = await load("core/again.ts"), o = ownership(), sent = [], all = Array.from({ length: 250 }, (_, i) => i + 1), turn = () => new Promise(setImmediate);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.document = { hidden: false }; t.after(() => { delete globalThis.document; });
  let lose = false;
  const ask = async (ids) => { sent.push([ids[0], ids.length]); if (lose && ids[0] === 101) { lose = false; throw new Error("500"); } return new Map(ids.includes(150) ? [[150, "2024-02-02T00:00:00Z"]] : []); };
  const want = (ids, anew) => o.want(ids, ask, (go) => again(new AbortController(), "games.badges", go), anew);
  await want(all.filter((id) => id !== 150), false); // none of them yours, as it was at the start
  sent.length = 0; lose = true;
  const back = want(all, true); await turn();
  assert.deepEqual(sent, [[1, 100], [101, 100], [201, 50]]);
  await want([150], false); // its row came just now
  sent.length = 0; t.mock.timers.tick(15_000); await back;
  assert.deepEqual([sent, o.known.get(150), o.known.get(101)], [[[101, 99]], "2024-02-02T00:00:00Z", null]);
});

test("bot results: 0.8.0's shape is read, old and broken ones go when a new one is written", () => {
  const m = new Map(), store = { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const now = 1e12, s = { sampled: 250, bots: 40, pct: 16, level: "some" }, put = (id, age, x = s) => m.set(`rx.bot.${id}`, JSON.stringify({ t: now - age, s: x }));
  put(1, 60_000); put(2, 31 * 60_000); put(3, 6 * 60_000, { ...s, level: "unknown" }); m.set("rx.bot.4", "{oops"); m.set("rx.bot.5", '{"t":1}'); m.set("other", "x"); put(6, 0, { ...s, level: "<b>" });
  assert.deepEqual(readBots(store, 1, now), s);
  for (const id of [2, 3, 4, 5, 6, 7]) assert.equal(readBots(store, id, now), null, `rx.bot.${id}`);
  saveBots(store, 9, s, now);
  assert.deepEqual([...m.keys()].sort(), ["other", "rx.bot.1", "rx.bot.9"]);
});

test("bot check: lost answers and pictures still being drawn are a failure and nothing is kept; pictures that don't exist are no verdict, and it is not asked again", async () => {
  const kept = new Map(), T = globalThis.T = {}, players = { data: Array.from({ length: 6 }, (_, s) => ({ playerTokens: Array.from({ length: 10 }, (_, i) => `${s}-${i}`) })) };
  globalThis.localStorage = { get length() { return kept.size; }, key: (i) => [...kept.keys()][i] ?? null, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
  const { start } = await load("features/games/bots.feature.ts", { stub: {
    "core": "export const h = () => ({});",
    "core/net": "export const read = async (_, url, o) => o.parse(await globalThis.T.answer(url, o));",
    "features/games/game.shared": "export const gameOf = async () => ({ placeId: 500 }), creatorLine = async () => ({}), lineBox = () => null, addLine = () => {}, noLines = () => {};",
    "features/profile/public": "export { aHash, scoreBots } from './features/profile/bots'; export const grayGrid = async () => null;", // no picture can be read
  } });
  const run = (pictures) => { T.answer = async (url, { body, maxAge }) => { if (!url.endsWith("/batch")) return players; assert.equal(maxAge, 0, "the next try gets a new answer, not the kept one"); return pictures(body); }; return start({ signal: new AbortController().signal, undo() {} }); };
  const drawn = (state) => (body) => ({ data: body.map(({ requestId }) => ({ requestId, state, imageUrl: "https://tr.rbxcdn.com/x" })) });
  await assert.rejects(run(async () => { throw new Error("lost"); }), /lost/); await assert.rejects(run(drawn("Completed")), /headshot/);
  for (const state of ["Pending", "TemporarilyUnavailable"]) await assert.rejects(run(drawn(state)), /drawing/, state);
  assert.equal(kept.size, 0, "it is asked again");
  for (const state of ["Blocked", "Error"]) { kept.clear(); await run(drawn(state)); assert.equal(JSON.parse(kept.get("rx.bot.500")).s.level, "unknown", state); }
});
