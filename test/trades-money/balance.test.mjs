// Ported from test/unit/navbal.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
// Top-bar balance precision (shared/navbal.ts).
import assert from "node:assert/strict";
const m = await old("navbal");

// formatting: truncated, never rounded up (nobody is shown Robux they don't have)
assert.equal(m.formatBalance(1_239_999, "2", "en-US"), "1.23M");
assert.equal(m.formatBalance(1_239_999, "1", "en-US"), "1.2M");
assert.equal(m.formatBalance(1_239_999, "3", "en-US"), "1.239M");
assert.equal(m.formatBalance(1_239_999, "full", "en-US"), "1,239,999");
assert.equal(m.formatBalance(19_999, "2", "en-US"), "19.99K");
assert.equal(m.formatBalance(999, "2", "en-US"), "999");
assert.equal(m.formatBalance(-5, "2", "en-US"), "0");
assert.equal(m.formatBalance(2_500_000_000, "2", "en-US"), "2.5B");

// Roblox's text
assert.deepEqual(m.parseNavText("12K+"), { min: 12_000, max: 12_999 });
assert.deepEqual(m.parseNavText("1.2M+"), { min: 1_200_000, max: 1_299_999 });
assert.deepEqual(m.parseNavText(" 460K+ "), { min: 460_000, max: 460_999 });
assert.deepEqual(m.parseNavText("1,234"), { exact: 1234 });
assert.deepEqual(m.parseNavText("87"), { exact: 87 });
assert.equal(m.parseNavText("12 k+ Robux"), null);
assert.equal(m.parseNavText(""), null);
assert.equal(m.parseNavText(null), null);

// only rewrite what Roblox abbreviated
assert.equal(m.needsExact("12K+", "2"), true);
assert.equal(m.needsExact("1,234", "2"), false);
assert.equal(m.needsExact("12K+", "default"), false);
assert.equal(m.needsExact("?", "full"), false);

// remembered number must still match the rounded text
assert.equal(m.fits(12_345, "12K+"), true);
assert.equal(m.fits(13_000, "12K+"), false);
assert.equal(m.needsExact("1.234K+", "2"), true, "shortened, though only one balance is written so"); assert.equal(m.fits(1_234, "1.234K+"), true); assert.equal(m.fits(12_999, "12K+"), true); assert.equal(m.fits(11_999, "12K+"), false); assert.equal(m.fits(0, "?"), false);
assert.equal(m.fits(1_234, "1,234"), true);
assert.equal(m.fits(1_235, "1,234"), false);
assert.equal(m.isPrecision("2"), true);
assert.equal(m.isPrecision("4"), false);
console.log("navbal: ok");
