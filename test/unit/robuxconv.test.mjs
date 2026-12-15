// Robux to real money (src/shared/robuxconv.ts): rates, conversion maths, amount parsing, rounding and currency text.
// Run: node test/unit/robuxconv.test.mjs
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/robuxconv.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

// ── rates: the three modes are different numbers, in the right order (buy > premium > devex) ─────────────────────
assert.equal(m.RATE_USD.buy, 0.0125);
assert.equal(m.RATE_USD.premium, 0.01136);
assert.equal(m.RATE_USD.devexFallback, 0.0038);
assert.ok(m.RATE_USD.buy > m.RATE_USD.premium && m.RATE_USD.premium > m.RATE_USD.devexFallback);
near(m.usdRate("buy"), 0.0125); near(m.usdRate("premium"), 0.01136); near(m.usdRate("devex"), 0.0038);
near(m.usdRate("devex", 0.0035), 0.0035); // Roblox's live figure replaces the constant
near(m.usdRate("buy", 0.0035), 0.0125);   // ...and only for DevEx

// ── conversion ───────────────────────────────────────────────────────────────────────────────────────────────────
near(m.convert(400, "buy", "USD").value, 5);
near(m.convert(400, "premium", "USD").value, 4.544);
near(m.convert(1000, "devex", "USD").value, 3.8);
near(m.convert(1000, "devex", "USD", 0.0035).value, 3.5);
assert.equal(m.convert(1000, "devex", "USD", 0.0035).live, true);
assert.equal(m.convert(1000, "devex", "USD").live, false);
near(m.convert(100, "buy", "EUR").value, 100 * 0.0125 * 0.857049);
near(m.convert(1000, "buy", "JPY").value, 1000 * 0.0125 * 147.20031818);
near(m.convert(0, "buy", "USD").value, 0);
assert.equal(m.convert(-1, "buy", "USD"), null);
assert.equal(m.convert(NaN, "buy", "USD"), null);
assert.equal(m.convert(Infinity, "buy", "USD"), null);
assert.equal(m.convert(100, "buy", "XXX"), null);
assert.equal(m.convert(100, "buy", "__proto__"), null); // inherited keys are not currencies
assert.equal(m.convert(100, "buy", "toString"), null);
// a non-USD currency scales the USD rate and keeps the per-Robux figure
near(m.convert(1, "buy", "GBP").perRobux, 0.0125 * 0.742845);

// ── Roblox's DevEx figure: trusted only in a sane range ──────────────────────────────────────────────────────────
assert.equal(m.parseDevexInfo({ conversionPercent: 0.0035 }), 0.0035);
assert.equal(m.parseDevexInfo({ conversionPercent: 0.38 }), null);   // a percent, not a rate: would show 100x the money
assert.equal(m.parseDevexInfo({ conversionPercent: 0 }), null);
assert.equal(m.parseDevexInfo({ conversionPercent: "0.0035" }), null);
assert.equal(m.parseDevexInfo({}), null);
assert.equal(m.parseDevexInfo(null), null);

// ── reading the amount off the page ──────────────────────────────────────────────────────────────────────────────
const amt = (s) => m.parseRobuxAmount(s);
assert.deepEqual(amt("100"), { value: 100, approx: false });
assert.deepEqual(amt("R$ 1,234"), { value: 1234, approx: false });
assert.deepEqual(amt("1,234,567"), { value: 1234567, approx: false });
assert.deepEqual(amt(" 55 "), { value: 55, approx: false });
assert.deepEqual(amt("1.234"), { value: 1234, approx: false });      // dot as thousands separator (other locales), not 1.234 Robux
assert.deepEqual(amt("1.2K+"), { value: 1200, approx: true });       // navbar rounding
assert.deepEqual(amt("3M+"), { value: 3000000, approx: true });
assert.deepEqual(amt("1,5K"), { value: 1500, approx: true });
assert.equal(amt("Free"), null);
assert.equal(amt("Offsale"), null);
assert.equal(amt(""), null);
assert.equal(amt(null), null);
assert.equal(amt("12.5"), null);
assert.equal(amt("1,23"), null);
assert.equal(amt("-5"), null);

// ── rounding and currency text ───────────────────────────────────────────────────────────────────────────────────
const f = (v, c = "USD") => m.formatMoney(v, c);
assert.equal(f(1.25), "$1.25");
assert.equal(f(5), "$5.00");
assert.equal(f(12500), "$12,500.00");
assert.equal(f(0), "$0.00");
assert.equal(f(0.0125), "$0.0125");        // one Robux must not collapse to $0.01
assert.equal(f(0.01136), "$0.0114");       // rounds, not truncates
assert.equal(f(0.5), "$0.50");             // sub-dollar amounts keep their normal two digits
assert.equal(f(0.6875), "$0.69");          // 55 Robux: cents, not $0.6875
assert.equal(f(0.0999), "$0.0999");        // just under the 0.1 line still shows the extra digits
assert.equal(f(0.1), "$0.10");
assert.equal(f(0.001), "$0.001");
assert.equal(f(1.004), "$1.00");           // one dollar and over: the currency's own digits
assert.equal(f(1840.0039772, "JPY"), "¥1,840");  // yen has no minor unit
assert.equal(f(0.6, "JPY"), "¥0.6");             // ...but under one yen it keeps up to two digits instead of showing 1 or 0
assert.equal(f(1.84, "JPY"), "¥2");
assert.equal(f(1.0713, "EUR"), "€1.07");
assert.equal(f(NaN), "");
assert.equal(m.formatMoney(1234.5, "EUR", "de-DE").replace(/\s| /g, ""), "1.234,50€"); // locale decides separators

// every currency offered in settings can actually be formatted and has a name
for (const c of Object.keys(m.FX)) {
  assert.ok(m.CURRENCY_NAMES[c], `${c} has a name`);
  assert.ok(m.FX[c] > 0, `${c} rate positive`);
  assert.ok(m.formatMoney(1, c).length > 0, `${c} formats`);
}
assert.equal(Object.keys(m.FX).length, Object.keys(m.CURRENCY_NAMES).length);
assert.equal(m.FX.USD, 1);

// ── the tooltip text ─────────────────────────────────────────────────────────────────────────────────────────────
let t = m.describe(m.convert(100, "buy", "USD"));
assert.equal(t.main, "$1.25");
assert.equal(t.sub, "Cost to buy these Robux: R$ 1 = $0.0125");
assert.equal(t.note, "");                                            // USD buy: no caveat
t = m.describe(m.convert(100, "buy", "EUR"));
assert.match(t.main, /^€1\.0[67]$/);
assert.match(t.note, /fixed table from Sep 2025/);                    // stale-table warning appears for non-USD only
t = m.describe(m.convert(1000, "devex", "USD"));
assert.equal(t.main, "$3.80");
assert.match(t.sub, /^DevEx cash-out value: R\$ 1 = \$0\.0038/);
assert.match(t.note, /Default rate/);                                 // fallback is admitted, not hidden
t = m.describe(m.convert(1000, "devex", "USD", 0.0035));
assert.equal(t.main, "$3.50");
assert.match(t.note, /read from Roblox/);
assert.doesNotMatch(t.note, /Default rate/);
t = m.describe(m.convert(1200, "buy", "USD"), true);
assert.match(t.main, /^about \$15\.00$/);
assert.match(t.note, /approximate/);

console.log("robuxconv: all assertions passed");
