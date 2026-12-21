// Breaks if the game page and the member check stop agreeing on what "the same avatar" is.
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
  // 60 headshots, all far apart inside every window of 10
  const spread = Array.from({ length: 60 }, (_, i) => flip(7 * (i % 8)).slice(0, 56) + (i % 2 ? "01010101" : "10101010"));
  const withTwin = [...spread]; withTwin[1] = withTwin[0];
  assert.ok(m.scoreBots(withTwin).bots >= 2, "two identical headshots in one window are both counted");
  assert.equal(m.scoreBots(spread.slice(0, 10)).level, "unknown", "too few headshots: no verdict");
});
test("the same answers as 0.8.0 on random input", async () => {
  const old = await load("", { code: `export * from "../../src/shared/bots";` });
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let n = 0; n < 40; n++) {
    const hashes = Array.from({ length: 90 }, () => rnd() < 0.1 ? null : flip(Math.floor(rnd() * 64)));
    const rows = hashes.map((hash, id) => ({ id, hash })), grid = Array.from({ length: 72 }, () => Math.floor(rnd() * 255));
    assert.deepEqual(m.scoreBots(hashes), old.scoreBots(hashes));
    assert.deepEqual(m.similarClusters(rows), old.similarClusters(rows));
    assert.equal(m.dHash(grid), old.dHash(grid)); assert.equal(m.aHash(grid.slice(0, 64)), old.aHash(grid.slice(0, 64)));
  }
});
