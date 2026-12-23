// The verdict before a trade is sent, which trade is the open one, and the communities of the top bar. Each case names the break it catches.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";

fakeChrome();
const M = await load("", { code: `export * from "./features/trades-money/trades/opened.shared"; export { sideOfHeading } from "./features/trades-money/trades/reading"; export * from "./features/trades-money/page/fundsRead"; export * from "./features/trades-money/trades/onetrade";` });
const it = (value, rap = value) => ({ value, rap, defaultValue: null }), VALUES = new Map([[1, it(1500, 1100)], [4, it(600)]]);
const offer = (ids, robux = 0, unread = 0) => ({ items: ids.map((id) => ({ id, copy: null, rap: null })), robux, unread });
const judge = (give, get, basis = "value") => M.judge({ give, get }, VALUES, basis, 5, true);

test("a loss is a loss, and received Robux count after the fee", () => {
  const j = judge(offer([1]), offer([4], 100)); assert.deepEqual([j.out.verdict, j.out.gave, j.out.got], ["loss", 1500, 670]);
  assert.equal(judge(offer([4]), offer([1])).out.verdict, "win");
});
test("anything unread means no verdict, never fair or a win", () => {
  for (const [name, a, b] of [["an item without a price", offer([1]), offer([4, 99])], ["a copy nobody named", offer([1]), { items: [{ id: null, copy: "x", rap: null }], robux: 0, unread: 0 }], ["a picture of something", offer([4]), offer([1], 0, 1)], ["an odd Robux amount", offer([4]), offer([1], null)], ["nothing at all", offer([]), offer([])], ["nothing on one side", offer([4]), offer([], 900)]])
    assert.equal(judge(a, b).out.verdict, "unknown", name);
});
test("a bundle has only its RAP: no verdict by Value, one by RAP", () => { // breaks if its RAP stands in for a Value: Rolimons lists no bundles
  const side = (i) => ({ items: [{ copy: "b", ...i }], robux: 0, unread: 0 }), bundle = side({ id: null, rap: 800, bundle: true }), j = judge(bundle, offer([4])), r = judge(bundle, side({ id: 4, rap: 600 }), "rap");
  assert.deepEqual([j.out.verdict, j.give.bundles, j.give.unknownValue], ["unknown", 1, 1]); assert.deepEqual([r.out.verdict, r.out.gave], ["loss", 800]);
});
test("copies: ids and RAP by copy, a bundle's id is no asset's, another shape is an error", () => {
  const raw = { items: [{ itemTarget: { itemType: "Asset", targetId: "1" }, instances: [{ collectibleItemInstanceId: "a", recentAveragePrice: 1100 }, { collectibleItemInstanceId: 5 }] }, { itemTarget: { itemType: "Bundle", targetId: 4 }, instances: [{ collectibleItemInstanceId: "b", recentAveragePrice: 800 }] }], nextPageCursor: "n" };
  assert.deepEqual(M.parseCopies(raw), { items: [["a", { id: 1, rap: 1100 }], ["b", { id: null, bundle: true, rap: 800 }]], next: "n" });
  assert.throws(() => M.parseCopies({ data: [] }));
});
test("headings of the window where a trade is made", () => assert.deepEqual(["Your Offer", "Your Request", "Your offers were declined", "Your inventory"].map(M.sideOfHeading), ["give", "get", null, null]));

test("community ids as people type them", () => assert.deepEqual(M.idsIn("12, 34\n12 https://www.roblox.com/communities/56/x 0"), [12, 34, 56]));
test("a community that can't be read is counted apart, never as 0", () => assert.deepEqual(M.sumOf([{ robux: 700 }, { robux: null }, { robux: undefined }, { robux: 0 }]), { total: 700, unread: 2 }));
test("the box and the page's card can't disagree: the same trade, the same three settings, the same verdict", async () => { // breaks if the box gets its own sums
  const { summarize } = await load("features/trades-money/public.ts"), item = (assetId, recentAveragePrice) => ({ id: 0, assetId, recentAveragePrice, serialNumber: null, name: "" });
  const t = { id: 1, offers: [{ user: { id: 10, name: "me" }, bundles: [], userAssets: [item(1, 1100)], robux: 50 }, { user: { id: 11, name: "bob" }, bundles: [], userAssets: [item(4, 700)], robux: 1000 }] };
  const of = (o) => ({ items: o.userAssets.map((a) => ({ id: a.assetId, copy: null, rap: a.recentAveragePrice })), robux: o.robux, unread: 0 });
  for (const basis of ["value", "rap"]) for (const afterTax of [true, false]) for (const band of [1, 25]) {
    const s = summarize(t, 10, band, { afterTax, basis, worthOf: (a) => VALUES.get(a.assetId).value }), { out } = M.judge({ give: of(t.offers[0]), get: of(t.offers[1]) }, VALUES, basis, band, afterTax);
    assert.deepEqual([out.verdict, out.gave, out.got], [s.verdict, s.giveTotal, s.getTotal], `${basis} ${afterTax} ${band}`);
  }
});

// Breaks if an old trade's Robux count for the one on the page: 1,000 for "10K+" turned a loss into a win.
test("a trade of ours stands for the one on the page only when nothing speaks against it", async () => {
  fakePage("https://www.roblox.com/trades"); fakeRoblox(() => ({ json: { id: 10, name: "me", displayName: "me" } }));
  const S = await load("", { code: `export * from "./features/trades-money/trades/opened.shared"; export { listing, who } from "./features/trades-money/trades/store.shared";` }), life = { signal: new AbortController().signal };
  await S.who(life);
  const item = (assetId) => ({ assetId }), detail = (robux, ids = [4], bundles = []) => ({ id: 1, offers: [{ user: { id: 10 }, bundles, userAssets: [item(1)], robux: 0 }, { user: { id: 11 }, bundles: [], userAssets: ids.map(item), robux }] });
  const trade = (id, name, shown) => ({ id, user: { id: 11, name, displayName: name }, shown }), page = (says, robux = null, who = "Bob", bundles = []) => ({ who, give: { cards: [{ id: 1 }], bundles, robux: 0, says: "" }, get: { cards: [{ id: 4 }], bundles: [], robux, says } });
  const old = trade(1, "bob", detail(1000)), now = trade(2, "bob", null), ids = (o, tab) => S.sameTrades(o, tab).map((t) => t.id);
  S.listing("Completed").rows = [old]; S.listing("Inbound").rows = [now];
  assert.deepEqual(ids(page("1,000", 1000), "Inbound"), [2], "only the open tab's");
  assert.deepEqual(ids(page("10K+"), null), [2], "10K+ is no 1,000"); assert.deepEqual(ids(page("1K+"), null), [2, 1], "the unread one can be it too");
  now.shown = detail(10_500); assert.deepEqual([ids(page("10K+"), null), ids(page("10,000", 10_000), null), ids(page("10K+", null, "Alice"), null), ids(page("10K+", null, ""), null)], [[2], [], [], [2]]);
  now.shown = detail(5000); assert.deepEqual(ids(page("1,5K+"), null), [], "1,5K+ is no 5,000"); now.shown = detail(1500); assert.deepEqual([ids(page("1,5K+"), null), ids(page("1.5K+"), null)], [[2], [2]]);
  now.shown = detail(10_500, [4, 4]); assert.deepEqual(ids(page("10K+"), null), [], "two copies are not one");
  assert.equal(S.onPage(page("10K+"), detail(1000)), null); assert.equal(S.onPage(page("10K+"), detail(10_000)).theirs.robux, 10_000); assert.equal(S.onPage(page("10K+"), null), null);
  // breaks if a record that fits the item beside a bundle passes for the whole trade, or one that names the bundle is not found
  const with555 = page("10K+", null, "Bob", [{ id: 555 }]), names = (o, ...ids) => S.onPage(o, detail(10_000, [4], ids.map((id) => ({ id }))))?.mine.bundles.length ?? null;
  assert.deepEqual([names(with555, 555), names(with555), names(with555, 556), names(page("10K+"), 555), names(page("10K+", null, "Bob", [{ id: 0 }]), 555)], [1, null, null, null, null]);
});

test("the proof picture's trade: one that can't be read doesn't block another (breaks if it does, or if two that fit are taken for one)", async () => {
  const tr = (id, shown = null, partner = 11) => ({ id, shown, user: { id: partner }, why: new Error("404") }), a = tr(1, {}), b = tr(2), c = tr(3, {}), asked = [], read = async (t) => { asked.push(t.id); };
  assert.equal(await M.oneTrade([a, b], read, () => [a]), a); assert.deepEqual(asked, [2], "only what was not read yet");
  await assert.rejects(M.oneTrade([a, c], read, () => [a, c]), /^Error: Two of your trades/); await assert.rejects(M.oneTrade([a], read, () => []), /not among your latest/);
  await assert.rejects(M.oneTrade([a, tr(4, null, 12)], read, () => [a]), /404/, "somebody else's that can't be read may be the right one"); // breaks if another partner's trade gets into the picture
  await assert.rejects(M.oneTrade([a, b], read, () => []), /404/, "it may be the unread one"); await assert.rejects(M.oneTrade([b], async () => { throw new Error("429"); }, () => [a]), /429/, "Roblox is limiting requests: stop");
});
