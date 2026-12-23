// Ported from test/unit/plus.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
const m = await old("plus");

// ── rounding (UNVERIFIED rule: floor). These break if floor becomes round/ceil. ──
assert.equal(m.plusPrice(100, 10), 90);            // doc example
assert.equal(m.plusPrice(100, 20), 80);            // doc example
assert.equal(m.plusPrice(1584, 10), 1425);         // 1425.6: floor 1425, round/ceil 1426
assert.equal(m.plusPrice(15, 10), 13);             // 13.5: floor 13, round 14
assert.equal(m.plusPrice(7, 20), 5);               // 5.6: floor 5, round 6
assert.equal(m.plusPrice(1, 10), 0);               // 0.9 floors to 0
assert.equal(m.plusPrice(1000000, 20), 800000);
assert.equal(m.plusPrice(999, 10), 899);           // 899.1
assert.equal(m.plusPrice(17000, 10), 15300);       // exact division stays exact (no float drift to 15299)
assert.equal(m.plusPrice(30, 10), 27);             // 30*90/100 = 27 exactly
assert.equal(m.plusPrice(10, 12.5), 8);            // fractional pct: 8.75 -> 8
assert.equal(m.plusPrice(80, 12.5), 70);           // 80*87.5/100 = 70 exactly, must not drift to 69
// invalid inputs leave the price alone
assert.equal(m.plusPrice(100, 0), 100);
assert.equal(m.plusPrice(100, -5), 100);
assert.equal(m.plusPrice(100, 100), 100);
assert.equal(m.plusPrice(100, NaN), 100);
assert.equal(m.plusPrice(NaN, 10), NaN);

// ── eligibility ──
assert.deepEqual(m.plusEligibility({ price: 100 }), { ok: true });
assert.deepEqual(m.plusEligibility({ price: 1 }), { ok: true });
assert.deepEqual(m.plusEligibility({ price: 1000000 }), { ok: true });                 // the cap itself is eligible
assert.deepEqual(m.plusEligibility({ price: 1000001 }), { ok: false, reason: "over-cap" });
assert.deepEqual(m.plusEligibility({ price: 100, resale: true }), { ok: false, reason: "resale" });
assert.deepEqual(m.plusEligibility({ price: 0 }), { ok: false, reason: "free" });
assert.deepEqual(m.plusEligibility({ price: -3 }), { ok: false, reason: "free" });
assert.deepEqual(m.plusEligibility({ price: null }), { ok: false, reason: "no-price" });
assert.deepEqual(m.plusEligibility({ price: undefined }), { ok: false, reason: "no-price" });
assert.deepEqual(m.plusEligibility({ price: NaN }), { ok: false, reason: "no-price" });
assert.deepEqual(m.plusEligibility({ price: 5000000, resale: true }), { ok: false, reason: "resale" });

// ── looksResale (Limited items: "Best Price ... See More Resellers") ──
assert.equal(m.looksResale("Best Price\n1,584\nSee More Resellers\nBuy"), true);
assert.equal(m.looksResale("Price\n17,000\nBuy\nAdd to cart"), false);

// ── flag parsing ──
assert.equal(m.parsePlusFlag({ profileDetails: [{ userId: 5, hasRobloxSubscription: true }] }, 5), true);
assert.equal(m.parsePlusFlag({ profileDetails: [{ userId: 5, hasRobloxSubscription: false }] }, 5), false);
assert.equal(m.parsePlusFlag({ profileDetails: [{ userId: 9, hasRobloxSubscription: false }, { userId: 5, hasRobloxSubscription: true }] }, 5), true); // picks the right row
assert.equal(m.parsePlusFlag({ profileDetails: [{ userId: 5 }] }, 5), null);       // missing field is unknown, not false
assert.equal(m.parsePlusFlag({ profileDetails: [{ userId: 5, hasRobloxSubscription: "true" }] }, 5), null);
assert.equal(m.parsePlusFlag({}, 5), null);
assert.equal(m.parsePlusFlag(null, 5), null);

// ── discount detection ──
const di = (campaign, pct, original = 100) => ({ discountInformation: { originalPrice: original, totalDiscountPercentage: pct, totalDiscountAmount: 0, discounts: [{ robuxDiscountAmount: 0, robuxDiscountPercentage: pct, discountCampaign: campaign, localizedDiscountAttribution: "" }] } });
assert.deepEqual(m.detectPlusDiscount(di("RobloxPlus", 20), 100), { pct: 20, original: 100, alreadyApplied: false }); // price still the original
assert.deepEqual(m.detectPlusDiscount(di("RobloxPlus", 20), 80), { pct: 20, original: 100, alreadyApplied: true });  // price already discounted
assert.equal(m.detectPlusDiscount(di("SummerSale", 30), 70), null);       // a sale is not the Plus tier
assert.equal(m.detectPlusDiscount(di("RobloxPlus", 0), 100), null);
assert.equal(m.detectPlusDiscount(di("RobloxPlus", 90), 100), null);      // implausible percentage ignored
assert.equal(m.detectPlusDiscount({ discountInformation: null }, 100), null);
assert.equal(m.detectPlusDiscount({}, 100), null);
assert.equal(m.detectPlusDiscount(null, 100), null);
assert.deepEqual(m.detectPlusDiscount({ PriceDiscountDetails: [{ Percent: 10, AmountInRobux: 10 }], UserBasePriceInRobux: 100 }, 100), { pct: 10, original: 100, alreadyApplied: false });
assert.equal(m.detectPlusDiscount({ PriceDiscountDetails: [] }, 100), null);

// ── tier resolution ──
const T = (o) => m.resolveTier({ showFor: "member", detected: null, ...o });
assert.equal(T({ setting: "off", hasPlus: true }), null);
assert.equal(T({ setting: "off", hasPlus: true, showFor: "always" }), null);
assert.equal(T({ setting: "auto", hasPlus: false }), null);                 // no flag, nothing shown
assert.equal(T({ setting: "auto", hasPlus: null }), null);                  // unknown counts as no Plus
assert.equal(T({ setting: "20", hasPlus: false }), null);                   // manual tier does not override "no Plus"
const a = T({ setting: "auto", hasPlus: true });
assert.deepEqual([a.pct, a.assumed, a.source, a.member], [10, true, "assumed", true]);
assert.equal(a.label, "Plus (10% assumed, set your tier in settings)");
const rb = T({ setting: "auto", hasPlus: true, detected: { pct: 20, original: 100, alreadyApplied: false } });
assert.deepEqual([rb.pct, rb.assumed, rb.source], [20, false, "roblox"]);
assert.equal(T({ setting: "10", hasPlus: true, detected: { pct: 20, original: null, alreadyApplied: false } }).pct, 10); // manual wins over detected
assert.equal(T({ setting: "20", hasPlus: true }).pct, 20);
assert.equal(T({ setting: "20", hasPlus: true }).assumed, false);
const pv = T({ setting: "auto", hasPlus: false, showFor: "always" });
assert.deepEqual([pv.pct, pv.assumed, pv.member], [10, true, false]);
assert.equal(T({ setting: "20", hasPlus: null, showFor: "always" }).pct, 20);
assert.equal(T({ setting: "auto", hasPlus: false, showFor: "always", detected: { pct: 20, original: 1, alreadyApplied: false } }).pct, 10); // non-members never use detected

// ── quotes ──
const t10 = T({ setting: "10", hasPlus: true });
assert.deepEqual(m.plusQuote({ price: 1584, tier: t10 }), { plus: 1425, save: 159, pct: 10, applied: false });
assert.equal(m.plusQuote({ price: 1584, resale: true, tier: t10 }), null);
assert.equal(m.plusQuote({ price: 1000001, tier: t10 }), null);
assert.equal(m.plusQuote({ price: 0, tier: t10 }), null);
assert.equal(m.plusQuote({ price: null, tier: t10 }), null);
assert.deepEqual(m.plusQuote({ price: 1000000, tier: T({ setting: "20", hasPlus: true }) }), { plus: 800000, save: 200000, pct: 20, applied: false });
// Roblox already discounted the displayed price: never discount twice
const t20 = T({ setting: "auto", hasPlus: true, detected: { pct: 20, original: 100, alreadyApplied: true } });
assert.deepEqual(m.plusQuote({ price: 80, tier: t20, detected: { pct: 20, original: 100, alreadyApplied: true } }), { plus: 80, save: 20, pct: 20, applied: true });
assert.deepEqual(m.plusQuote({ price: 80, tier: t10, detected: { pct: 20, original: 100, alreadyApplied: true } }), { plus: 80, save: 20, pct: 20, applied: true }); // manual tier does not re-discount either
// ── no subscription lookup when it cannot change the answer ── Fails if "always + a fixed tier" waits for hasPlus() again (the e2e line showed nothing within 6 s when that lookup was slow),
// or if the lookup is skipped where the answer does depend on Plus (member-only, or auto).
for (const setting of ["10", "20"]) {
  assert.equal(m.needsPlusLookup(setting, "always"), false);
  const [a, b, c] = [true, false, null].map((hasPlus) => m.resolveTier({ setting, hasPlus, showFor: "always" }));
  for (const t of [b, c]) assert.deepEqual({ ...t, member: 0 }, { ...a, member: 0 }, "the tier does not depend on Plus here");
  assert.equal(m.needsPlusLookup(setting, "member"), true);
}
assert.equal(m.needsPlusLookup("auto", "always"), true); assert.equal(m.needsPlusLookup("auto", "member"), true);
console.log("plus unit tests: PASS");
// ── the line under a price ── Fails if a lost answer is not asked for again, if the line of the last price stands under a new one, or if an older price's later tries go on or take the new line away.
test("a price that changes while Roblox is away", async (t) => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/catalog/5/x"), price = page.el("span", { class: "text-robux-lg" }, "100"), life = new AbortController(); Element.prototype.after = function (x) { this.insertAdjacentElement("afterend", x); };
  page.body.append(page.el("div", { class: "price-row-container" }, page.el("div", { class: "item-price-value" }, price)));
  const { start, again } = await load(null, { code: `export { start } from "./features/trades-money/page/plusItem.feature"; export { again } from "./core/again";`, stub: { ui: "export const enter = () => {};", "features/trades-money/page/tier": `export const tierFor = async () => ({ pct: 10, label: "Plus" });` } });
  t.mock.timers.enable({ apis: ["setTimeout"] }); const pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); } };
  let up = false; const asked = fakeRoblox(() => up ? { json: { itemRestrictions: [] } } : { status: 503 }); const line = () => document.querySelector("#rx-plus")?.textContent ?? "", to = async (n, on) => { up = on; price.textContent = n; price.append(page.el("i")); await pass(500); const at = line(); await pass(2000); return [at, line()]; };
  start({ signal: life.signal, page: { id: 5, name: "item" }, style() {}, watch() {}, each: (_, on) => on(price), again: (go) => again(life, "plus", go) });
  await pass(5000); assert.equal(line(), ""); up = true; await pass(15_000); assert.match(line(), /90 with Plus/);
  assert.deepEqual(await to("200", false), ["", ""], "never the old price's"); assert.match((await to("300", true))[1], /270 with Plus/); up = false; const n = asked.length; await pass(80_000); assert.match(line(), /270 with Plus/); assert.equal(asked.length, n);
});
