// Dollar figures next to limited values (src/shared/limitedUsd.ts). Run: node test/unit/limitedusd.test.mjs
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/limitedUsd.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
assert.equal(m.usdText(6000, "buy"), "≈ $75.00");
assert.equal(m.usdText(6000, "devex"), "≈ $22.80");
assert.equal(m.usdText(1_000_000, "buy"), "≈ $12,500"); // no cents on big amounts
for (const none of [0, null, undefined, -5, NaN]) assert.equal(m.usdText(none, "buy"), "");
assert.equal(m.usdText(6000, "off"), "");
assert.equal(m.usdMode("nonsense"), "off");
assert.match(m.usdTitle("buy"), /Not a sale price/);
assert.match(m.usdTitle("devex"), /DevEx.*Not a sale price/);
console.log("limitedusd ok");
