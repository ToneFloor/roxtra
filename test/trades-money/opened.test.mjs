// The verdict before a trade is sent, which trade is the open one, and the communities of the top bar. Each case names the break it catches.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
import { DE, EN, nodePage } from "./tradespage.mjs";

fakeChrome();
const M = await load("", { code: `export * from "./features/trades-money/trades/opened.shared"; export * from "./features/trades-money/page/fundsRead"; export * from "./features/trades-money/trades/onetrade";` });
const it = (value, rap = value) => ({ value, rap, defaultValue: null }), VALUES = new Map([[1, it(1500, 1100)], [4, it(600)]]);
const offer = (ids, robux = 0) => ({ items: ids.map((id) => ({ id, rap: null })), robux });
const judge = (give, get, basis = "value") => M.judge({ give, get }, VALUES, basis, 5, true);

test("a loss is a loss, and received Robux count after the fee", () => {
  const j = judge(offer([1]), offer([4], 100)); assert.deepEqual([j.out.verdict, j.out.gave, j.out.got], ["loss", 1500, 670]);
  assert.equal(judge(offer([4]), offer([1])).out.verdict, "win");
});
test("anything unread means no verdict, never fair or a win", () => {
  for (const [name, a, b] of [["an item without a price", offer([1]), offer([4, 99])], ["a slot whose link can't be read", offer([4]), offer([1, null])], ["an odd Robux amount", offer([4]), offer([1], null)], ["nothing at all", offer([]), offer([])], ["nothing on one side", offer([4]), offer([], 900)]])
    assert.equal(judge(a, b).out.verdict, "unknown", name);
});
test("a bundle has only its RAP: no verdict by Value, one by RAP", () => { // breaks if its RAP stands in for a Value: Rolimons lists no bundles
  const side = (i) => ({ items: [i], robux: 0 }), bundle = side({ id: null, rap: 800, bundle: true }), j = judge(bundle, offer([4])), r = judge(bundle, side({ id: 4, rap: 600 }), "rap");
  assert.deepEqual([j.out.verdict, j.give.bundles, j.give.unknownValue], ["unknown", 1, 1]); assert.deepEqual([r.out.verdict, r.out.gave], ["loss", 800]);
});
test("community ids as people type them", () => assert.deepEqual(M.idsIn("12, 34\n12 https://www.roblox.com/communities/56/x 0"), [12, 34, 56]));
test("a community that can't be read is counted apart, never as 0", () => assert.deepEqual(M.sumOf([{ robux: 700 }, { robux: null }, { robux: undefined }, { robux: 0 }]), { total: 700, unread: 2 }));
test("the box and the page's card can't disagree: the same trade, the same three settings, the same verdict", async () => { // breaks if the box gets its own sums
  const { summarize } = await load("features/trades-money/public.ts"), item = (assetId, recentAveragePrice) => ({ id: 0, assetId, recentAveragePrice, serialNumber: null, name: "" });
  const t = { id: 1, offers: [{ user: { id: 10, name: "me" }, bundles: [], userAssets: [item(1, 1100)], robux: 50 }, { user: { id: 11, name: "bob" }, bundles: [], userAssets: [item(4, 700)], robux: 1000 }] };
  const of = (o) => ({ items: o.userAssets.map((a) => ({ id: a.assetId, rap: a.recentAveragePrice })), robux: o.robux });
  for (const basis of ["value", "rap"]) for (const afterTax of [true, false]) for (const band of [1, 25]) {
    const s = summarize(t, 10, band, { afterTax, basis, worthOf: (a) => VALUES.get(a.assetId).value }), { out } = M.judge({ give: of(t.offers[0]), get: of(t.offers[1]) }, VALUES, basis, band, afterTax);
    assert.deepEqual([out.verdict, out.gave, out.got], [s.verdict, s.giveTotal, s.getTotal], `${basis} ${afterTax} ${band}`);
  }
});

// Breaks if another trade with the same items stands for the one on the page: an old one with 1,000 Robux turned a loss into a win.
test("a trade of ours is the one on the page only when partner, items and Robux say so", async () => {
  const page = fakePage("https://www.roblox.com/trades"); fakeRoblox(() => ({ json: { id: 10, name: "me", displayName: "me" } }));
  const S = await load("", { code: `export * from "./features/trades-money/trades/opened.shared"; export { ROW } from "./features/trades-money/trades/page.shared"; export { listing, who } from "./features/trades-money/trades/store.shared";` });
  await S.who({ signal: new AbortController().signal });
  const detail = (robux, ids = [4], bundles = [], who = 11) => ({ id: 1, created: "2026-12-01T00:00:00Z", offers: [{ user: { id: 10, name: "me" }, robux: 0, bundles, userAssets: [{ assetId: 1 }] }, { user: { id: who, name: "bob" }, bundles: [], userAssets: ids.map((assetId) => ({ assetId })), robux }] });
  /** What the page shows for this trade. */
  const shows = (t, words = EN) => { page.body.textContent = ""; nodePage(page, { Inbound: [t] }, { words }); return S.shownTrade().trade; };
  const trade = (id, shown, who = 11) => ({ id, user: { id: who, name: "bob", displayName: "Bob" }, shown }), ids = (o, tab) => S.sameTrades(o, tab).map((t) => t.id), o = shows(detail(1000));
  S.listing("Completed").rows = [trade(1, detail(1000))]; S.listing("Inbound").rows = [trade(2, null), trade(3, detail(1000, [4], [], 12), 12)];
  assert.deepEqual([ids(o, "Inbound"), ids(o, null), ids(o, "Completed")], [[2], [2, 1], [1]], "the open tab's, and one that isn't read yet can be it too; nobody else's");
  const is = (o, ...d) => !!S.onPage(o, detail(...d)); assert.deepEqual([is(o, 1000), is(o, 999), is(o, 700), is(o, 0), is(o, null), is(o, 1000, [4, 4]), is(o, 1000, [5]), is(o, 1000, [4], [{ id: 5 }]), !!S.onPage(o, null)], [true, false, false, false, false, false, false, false, false], "700 is what the page says");
  assert.deepEqual([is(shows(detail(1_234_567), DE), 1_234_567), is(shows(detail(0)), 0), is(shows(detail(0)), 1000)], [true, true, false]);
  const both = shows(detail(0, [4, 4], [{ id: 555 }])); assert.deepEqual([is(both, 0, [4, 4], [{ id: 555 }]), is(both, 0, [4, 4]), is(both, 0, [4, 4], [{ id: 556 }]), is(both, 0, [4], [{ id: 555 }])], [true, false, false, false]);
});

test("the proof picture's trade: one that can't be read doesn't block another (breaks if it does, or if two that fit are taken for one)", async () => {
  const tr = (id, shown = null, partner = 11) => ({ id, shown, user: { id: partner }, why: new Error("404") }), a = tr(1, {}), b = tr(2), c = tr(3, {}), asked = [], read = async (t) => { asked.push(t.id); };
  assert.equal(await M.oneTrade([a, b], read, () => [a]), a); assert.deepEqual(asked, [2], "only what was not read yet");
  await assert.rejects(M.oneTrade([a, c], read, () => [a, c]), /^Error: Two of your trades/); await assert.rejects(M.oneTrade([a], read, () => []), /not among your latest/);
  await assert.rejects(M.oneTrade([a, tr(4, null, 12)], read, () => [a]), /404/, "somebody else's that can't be read may be the right one"); // breaks if another partner's trade gets into the picture
  await assert.rejects(M.oneTrade([a, b], read, () => []), /404/, "it may be the unread one"); await assert.rejects(M.oneTrade([b], async () => { throw new Error("429"); }, () => [a]), /429/, "Roblox is limiting requests: stop");
});
