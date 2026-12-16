import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/bots.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// One "close enough" limit for both users of the helper (game chip: scoreBots, member check: similarClusters).
// Breaks if one of them goes back to its own number: the chip and the member check would call different avatars "the same".
const base = "1".repeat(64);
const flip = (n) => "0".repeat(n) + "1".repeat(64 - n);
assert.equal(m.hashDistance(base, flip(m.BOT_SIMILARITY)), m.BOT_SIMILARITY);
assert.deepEqual(m.similarClusters([{ id: 1, hash: base }, { id: 2, hash: flip(m.BOT_SIMILARITY) }]), [[1, 2]], "exactly at the limit: same avatar");
assert.deepEqual(m.similarClusters([{ id: 1, hash: base }, { id: 2, hash: flip(m.BOT_SIMILARITY + 1) }]), [], "one bit over: different");
// 60 headshots, all far apart inside every window of 10
const spread = Array.from({ length: 60 }, (_, i) => flip(7 * (i % 8)).slice(0, 56) + (i % 2 ? "01010101" : "10101010"));
const withTwin = [...spread]; withTwin[1] = withTwin[0];
assert.ok(m.scoreBots(withTwin).bots >= 2, "two identical headshots in one window are both counted");
assert.equal(m.scoreBots(spread.slice(0, 10)).level, "unknown", "too few headshots: no verdict");
console.log("bots ok");
