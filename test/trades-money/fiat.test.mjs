// Ported from test/unit/robuxconv.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
// Robux to real money (src/shared/robuxconv.ts): rates, conversion maths, amount parsing, rounding and currency text.
// Run: node test/unit/robuxconv.test.mjs
import assert from "node:assert/strict";
const m = await old("robuxconv");
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

// ── rates: the three modes are different numbers, in the right order (buy > premium > devex) ─────────────────────
assert.equal(m.RATE_USD.buy, 0.0125);
assert.ok(Math.abs(m.RATE_USD.buy / m.RATE_USD.premium - 1.1) < 0.01, "Premium: 10% more Robux for the same money");
assert.equal(m.RATE_USD.devexFallback, 0.0038);
assert.ok(m.RATE_USD.buy > m.RATE_USD.premium && m.RATE_USD.premium > m.RATE_USD.devexFallback);
near(m.usdRate("buy"), 0.0125); near(m.usdRate("premium"), m.RATE_USD.premium); near(m.usdRate("devex"), 0.0038);
near(m.usdRate("devex", 0.0035), 0.0035); // Roblox's live figure replaces the constant
near(m.usdRate("buy", 0.0035), 0.0125);   // ...and only for DevEx

// ── conversion ───────────────────────────────────────────────────────────────────────────────────────────────────
near(m.convert(400, "buy", "USD").value, 5);
near(m.convert(400, "premium", "USD").value, 400 * m.RATE_USD.premium);
near(m.convert(1000, "devex", "USD").value, 3.8);
near(m.convert(1000, "devex", "USD", 0.0035).value, 3.5);
assert.equal(m.convert(1000, "devex", "USD", 0.0035).live, true);
assert.equal(m.convert(1000, "devex", "USD").live, false);
near(m.convert(100, "buy", "EUR").value, 100 * m.RATE_USD.buy * m.FX.EUR);
near(m.convert(1000, "buy", "JPY").value, 1000 * m.RATE_USD.buy * m.FX.JPY);
near(m.convert(0, "buy", "USD").value, 0);
assert.equal(m.convert(-1, "buy", "USD"), null);
assert.equal(m.convert(NaN, "buy", "USD"), null);
assert.equal(m.convert(Infinity, "buy", "USD"), null);
assert.equal(m.convert(100, "buy", "XXX"), null);
assert.equal(m.convert(100, "buy", "__proto__"), null); // inherited keys are not currencies
assert.equal(m.convert(100, "buy", "toString"), null);
// a non-USD currency scales the USD rate and keeps the per-Robux figure
near(m.convert(1, "buy", "GBP").perRobux, m.RATE_USD.buy * m.FX.GBP);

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
for (const two of ["50 45", "50\n45", "1 234", "1,234.567"]) assert.equal(amt(two), null, "two prices are not one");
assert.deepEqual(amt("1\u00a0234\u202f567"), null); assert.deepEqual(amt("1\u202f234\u202f567"), { value: 1234567, approx: false });
assert.equal(amt("999,999,999,999,999,999"), null); assert.equal(amt("99999999999B"), null); // too big to be exact
assert.deepEqual(amt("1,234+"), { value: 1234, approx: true }); assert.deepEqual(amt("robux 1.2 k"), { value: 1200, approx: true });

// ── rounding and currency text ───────────────────────────────────────────────────────────────────────────────────
const f = (v, c = "USD") => m.formatMoney(v, c);
assert.equal(f(1.25), "$1.25");
assert.equal(f(5), "$5.00");
assert.equal(f(12500), "$12,500.00");
assert.equal(f(0), "$0.00");
assert.equal(f(0.0125), "$0.0125");        // one Robux must not collapse to $0.01
assert.match(f(0.01237), /^\$0\.012(4|37)$/); // rounds, not truncates
assert.equal(f(0.5), "$0.50");             // sub-dollar amounts keep their normal two digits
assert.equal(f(0.6875), "$0.69");          // 55 Robux: cents, not $0.6875
assert.notEqual(f(0.0125), f(0.0137));     // a few cents or less: still told apart
assert.equal(f(0.1), "$0.10");
assert.equal(f(0.001), "$0.001");
assert.equal(f(1.004), "$1.00");           // one dollar and over: the currency's own digits
assert.equal(f(1840.004, "JPY"), "¥1,840");  // yen has no minor unit
assert.equal(f(0.6, "JPY"), "¥0.6");             // ...but under one yen it keeps up to two digits instead of showing 1 or 0
assert.equal(f(1.84, "JPY"), "¥2");
assert.equal(f(1.234, "EUR"), "€1.23");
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
assert.ok(t.sub.includes("$0.0125"), "says what one Robux counts for");
assert.equal(t.note, "");                                            // USD buy: no caveat
t = m.describe(m.convert(100, "buy", "EUR"));
assert.equal(t.main, m.formatMoney(100 * m.RATE_USD.buy * m.FX.EUR, "EUR"));
assert.ok(t.note.includes(m.FX_DATE));                    // stale-table warning appears for non-USD only
t = m.describe(m.convert(1000, "devex", "USD"));
assert.equal(t.main, "$3.80");
assert.ok(t.sub.includes("$0.0038"));
const byDefault = t.note; assert.ok(byDefault);                                 // fallback is admitted, not hidden
t = m.describe(m.convert(1000, "devex", "USD", 0.0035));
assert.equal(t.main, "$3.50");
assert.ok(t.sub.includes("$0.0035")); assert.notEqual(t.note, byDefault, "nobody takes one for the other");
assert.ok(!t.note.includes(byDefault));
t = m.describe(m.convert(1200, "buy", "USD"), true);
assert.match(t.main, /^\D+\$15\.00$/); // a word before it: not exact
assert.ok(t.note);

console.log("robuxconv: all assertions passed");
