// What Roblox Plus does to a price: for whom, how much, never twice.
import { old } from "./old.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
const m = await old("plus");
const T = (o) => m.resolveTier({ showFor: "member", ...o }), without = (setting) => T({ setting, hasPlus: false, showFor: "always" }), quote = (price, setting = "10", o = {}) => m.plusQuote({ price, tier: without(setting), ...o });

test("without Plus: what it would cost", () => {
  // rounding (UNVERIFIED rule: down). These break if it becomes round or up: 1425.6, 13.5, 13.6, 899.1. 17000 must not drift to 15299
  for (const [price, pct, want] of [[100, 10, 90], [100, 20, 80], [1584, 10, 1425], [15, 10, 13], [17, 20, 13], [999, 10, 899], [17_000, 10, 15_300], [30, 10, 27], [1_000_000, 20, 800_000]]) assert.equal(quote(price, String(pct)).plus, want, `${price} at ${pct}%`);
  assert.deepEqual(quote(10), { plus: 9, save: 1, pct: 10, applied: false });
  for (const price of [0, 1, 9, -3, 1_000_001, NaN, Infinity, null, undefined]) assert.equal(quote(price), null, String(price));
  assert.equal(quote(100, "10", { resale: true }), null);
});

test("which discount", () => {
  assert.equal(T({ setting: "off", hasPlus: true }), null); assert.equal(T({ setting: "off", hasPlus: true, showFor: "always" }), null);
  for (const hasPlus of [false, null]) for (const setting of ["auto", "20"]) assert.equal(T({ setting, hasPlus }), null); // unknown counts as no Plus, and a percentage set by hand does not change that
  assert.deepEqual(T({ setting: "auto", hasPlus: true }), { pct: 10, assumed: true, member: true, label: "10% off, as in the first two months of Plus" });
  assert.deepEqual(without("20"), { pct: 20, assumed: false, member: false, label: "20% off, your setting" });
});

const details = (campaign, pct, more = {}) => ({ discountInformation: { originalPrice: 100, totalDiscountPercentage: pct, discounts: [{ robuxDiscountPercentage: pct, discountCampaign: campaign, localizedDiscountAttribution: "", ...more }] } });
test("the discount a member's price has already", () => {
  const plus = details("RobloxPlusSubscription", 10, { robuxDiscountAmount: 10 }); // the real shape, 2026-12-23
  assert.deepEqual(m.givenDiscount(plus, 90), { pct: 10, save: 10 }); assert.deepEqual(m.givenDiscount(plus, 70), { pct: 10, save: 10 }, "another offer on top is not from Plus");
  assert.deepEqual(m.givenDiscount(details("RobloxPlus", 20), 80), { pct: 20, save: 20 });
  assert.equal(m.givenDiscount(plus, 100), null, "the page says the price before it");
  for (const d of [details("SummerSale", 30), details("RobloxPlus", 0), details("RobloxPlus", 90), { discountInformation: null }, {}, null]) assert.equal(m.givenDiscount(d, 70), null);
});

test("a member's price is never cut again, whatever the settings say", () => {
  for (const setting of ["auto", "10", "20"]) for (const showFor of ["member", "always"]) {
    const tier = T({ setting, hasPlus: true, showFor });
    assert.equal(m.plusQuote({ price: 15_300, tier }), null, `${setting}, ${showFor}`);
    assert.deepEqual(m.plusQuote({ price: 15_300, tier, given: { pct: 10, save: 1700 } }), { plus: 15_300, save: 1700, pct: 10, applied: true });
    assert.equal(m.plusQuote({ price: 70, tier, given: { pct: 10, save: 10 }, resale: true }), null, "a reseller below the maker's price");
  }
});

test("sold by its maker, or by a reseller", () => {
  assert.equal(m.looksResale("Best Price\n1,584\nSee More Resellers\nBuy"), true); assert.equal(m.looksResale("Price\n17,000\nBuy\nAdd to cart"), false);
  const item = (o) => ({ itemRestrictions: ["Collectible"], price: 90, unitsAvailableForConsumption: 5, ...o });
  assert.equal(m.isResale(item(), 90), false); assert.equal(m.isResale(item(), 250), true); assert.equal(m.isResale(item({ unitsAvailableForConsumption: 0 }), 90), true); assert.equal(m.isResale(item({ itemRestrictions: ["Limited"] }), 90), true); assert.equal(m.isResale({ itemRestrictions: [], price: 90 }, 100), false);
});

const TIER = { code: `export { tierFor } from "./features/trades-money/page/tier"; export { world } from "./core/lookups";`, stub: {
  "core/lookups": "export const world = { me: 10, has: null, asked: 0 }; export const hasPlus = async () => (world.asked++, world.has);", "features/trades-money/net": `import { world } from "./core/lookups"; export const whoIs = async () => world.me;` } };
// Fails if a price is cut for somebody we know nothing about, or by an old "no": a member would see the discount taken off twice.
test("who has Plus is asked before any price is made", async () => {
  const kept = new Map(), get = { "plus.tier": "20", "plus.showFor": "always" }, ctx = { get: (id) => get[id] };
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) } });
  const { tierFor, world } = await load(null, TIER);
  await assert.rejects(tierFor(ctx, true), /did not say/); assert.equal(await tierFor(ctx), null);
  world.has = false; assert.equal((await tierFor(ctx, true)).member, false);
  world.has = true; assert.equal((await tierFor(ctx, true)).member, true, "bought Plus a minute ago");
  world.has = false; get["plus.showFor"] = "member"; kept.clear(); await tierFor(ctx, true); const n = world.asked; assert.equal(await tierFor(ctx), null); assert.equal(world.asked, n, "a purchase waits for nothing it can't use"); assert.equal(await tierFor(ctx, true), null); assert.equal(world.asked, n, "without a price at stake: once in ten minutes");
  get["plus.showFor"] = "always"; Object.assign(world, { me: null, has: null }); assert.equal((await tierFor(ctx, true)).pct, 20, "signed out: nobody has a discount already");
});

// Fails if somebody whose Plus ended or began still gets the old price after F5, or if every later look on that page asks again.
test("F5 asks anew who has Plus", async (t) => {
  const had = performance.getEntriesByType; performance.getEntriesByType = () => [{ type: "reload" }]; t.after(() => { performance.getEntriesByType = had; });
  const kept = new Map([["rx.plus.10", JSON.stringify({ has: true, t: performance.timeOrigin - 1000 })]]), get = { "plus.tier": "20", "plus.showFor": "member" }, ctx = { get: (id) => get[id] };
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) } });
  const { tierFor, world } = await load(null, TIER); world.has = false;
  assert.equal(await tierFor(ctx, true), null); await tierFor(ctx, true); assert.equal(world.asked, 1);
});

// ── the line beside a price ── Fails if a lost answer is not asked for again, if the line of the last price stands beside a new one, or if an older price's later tries go on or take the new line away.
test("a price that changes while Roblox is away", async (t) => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/catalog/5/x"), price = page.el("span", { class: "text-robux-lg" }, "100"), life = new AbortController();
  page.body.append(page.el("div", { class: "price-row-container" }, page.el("div", { class: "item-price-value" }, price)));
  const { start, again } = await load(null, { code: `export { start } from "./features/trades-money/page/plusItem.feature"; export { again } from "./core/again";`, stub: { ui: "export const enter = () => {};", "features/trades-money/page/tier": `export const tierFor = async () => ({ pct: 10, label: "Plus" });` } });
  t.mock.timers.enable({ apis: ["setTimeout"] }); const pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); } };
  let up = false; const asked = fakeRoblox(() => up ? { json: { itemRestrictions: [] } } : { status: 503 }); const line = () => document.querySelector("#rx-plus")?.textContent ?? "", to = async (n, on) => { up = on; price.textContent = n; price.append(page.el("i")); await pass(500); const at = line(); await pass(2000); return [at, line()]; };
  start({ signal: life.signal, page: { id: 5, name: "item" }, style() {}, watch() {}, each: (_, on) => on(price), again: (go) => again(life, "plus", go) });
  await pass(5000); assert.equal(line(), ""); up = true; await pass(15_000); assert.match(line(), /90 with Plus/);
  assert.deepEqual(await to("200", false), ["", ""], "never the old price's"); assert.match((await to("300", true))[1], /270 with Plus/); up = false; const n = asked.length; await pass(80_000); assert.match(line(), /270 with Plus/); assert.equal(asked.length, n);
});
