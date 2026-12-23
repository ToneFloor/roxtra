// Breaks if the game page and the member check stop agreeing on what "the same avatar" is, a verdict starts at another share or from fewer players, or a picture gets another code.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/profile/bots.ts");
const base = "1".repeat(64), flip = (n) => "0".repeat(n) + "1".repeat(64 - n);

test("one limit for both users", () => {
  assert.equal(m.hashDistance(base, flip(m.BOT_SIMILARITY)), m.BOT_SIMILARITY);
  assert.deepEqual(m.similarClusters([{ id: 1, hash: base }, { id: 2, hash: flip(m.BOT_SIMILARITY) }]), [[1, 2]], "exactly at the limit: same avatar");
  assert.deepEqual(m.similarClusters([{ id: 1, hash: base }, { id: 2, hash: flip(m.BOT_SIMILARITY + 1) }]), [], "one bit over: different");
});
test("scoring", () => {
  // random codes: about half of the places differ between any two
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const n = 300, spread = Array.from({ length: n }, () => Array.from({ length: 64 }, () => rnd() < 0.5 ? "1" : "0").join(""));
  assert.equal(m.scoreBots(spread).bots, 0);
  const withTwin = [...spread]; withTwin[1] = withTwin[0];
  assert.equal(m.scoreBots(withTwin).bots, 2, "two identical headshots beside each other are both counted");
  assert.notEqual(m.scoreBots(Array(n).fill(base)).level, m.scoreBots(spread).level, "all alike is another verdict than all different");
  assert.equal(m.scoreBots(spread.slice(0, 3)).level, "unknown", "too few headshots: no verdict");
});
let seed = 7;
const code = () => Array.from({ length: 64 }, () => (seed = seed * 16807 % 2147483647) < 1073741823 ? "1" : "0").join("");
/** `n` players of whom the first `k` look like the others in their group of 20. */
const crowd = (n, k) => { const twin = Array.from({ length: Math.ceil(n / 20) }, code); return Array.from({ length: n }, (_, i) => i < k ? twin[Math.floor(i / 20)] : code()); };
test("the borders of the verdict, and the fewest players for one", () => {
  for (const [bots, level] of [[12, "none"], [13, "some"], [35, "some"], [36, "lots"]]) assert.deepEqual(m.scoreBots(crowd(100, bots)), { sampled: 100, bots, pct: bots, level });
  assert.deepEqual(m.scoreBots(crowd(39, 39)), { sampled: 39, bots: 0, pct: 0, level: "unknown" });
  assert.equal(m.scoreBots([...crowd(40, 40), null]).level, "lots"); assert.equal(m.scoreBots([...crowd(39, 39), null]).level, "unknown", "a missing picture is no player");
});
test("twins count beside each other in the list, not across two groups", () => {
  const list = crowd(60, 0);
  assert.equal(m.scoreBots(list.with(19, list[0])).bots, 2); assert.equal(m.scoreBots(list.with(20, list[0])).bots, 0);
});
test("the codes of a small known picture", () => {
  assert.equal(m.aHash(Array.from({ length: 64 }, (_, i) => i < 16 ? 200 : 10)), "1".repeat(16) + "0".repeat(48)); assert.equal(m.aHash(Array(64).fill(90)), "0".repeat(64), "as bright as the average is not brighter");
  const row = [1, 2, 3, 3, 2, 1, 5, 5, 9]; // to the right: up, up, same, down, down, up, same, up
  assert.equal(m.dHash(Array.from({ length: 72 }, (_, i) => row[i % 9])), "11000101".repeat(8));
});
