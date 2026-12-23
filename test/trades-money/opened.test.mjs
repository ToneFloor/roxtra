// The verdict before a trade is sent, which trade is the open one, and the communities of the top bar. Each case names the break it catches.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, load } from "../kit.mjs";

fakeChrome();
const M = await load("", { code: `export * from "./features/trades-money/trades/opened.shared"; export { sideOfHeading } from "./features/trades-money/trades/reading"; export * from "./features/trades-money/page/fundsRead"; export * from "./features/trades-money/trades/onetrade";` });
const it = (value, rap = value) => ({ value, rap, defaultValue: null }), VALUES = new Map([[1, it(1500, 1100)], [4, it(600)]]);
const offer = (ids, robux = 0, unread = 0) => ({ items: ids.map((id) => ({ id, copy: null, rap: null })), robux, unread });
const judge = (give, get, basis = "value") => M.judge({ give, get }, VALUES, basis, 5, true);

test("a loss is a loss, and received Robux count after the fee", () => {
  const j = judge(offer([1]), offer([4], 100)); assert.deepEqual([j.out.verdict, j.out.gave, j.out.got, j.missing], ["loss", 1500, 670, 0]);
  assert.equal(judge(offer([4]), offer([1])).out.verdict, "win");
});
test("anything unread means no verdict, never fair or a win", () => {
  for (const [name, a, b] of [["an item without a price", offer([1]), offer([4, 99])], ["a copy nobody named", offer([1]), { items: [{ id: null, copy: "x", rap: null }], robux: 0, unread: 0 }], ["a picture of something", offer([4]), offer([1], 0, 1)], ["an odd Robux amount", offer([4]), offer([1], null)], ["nothing at all", offer([]), offer([])]])
    assert.equal(judge(a, b).out.verdict, "unknown", name);
});
test("a bundle has only its RAP, and that is enough", () => {
  const j = judge({ items: [{ id: null, copy: "b", rap: 800 }], robux: 0, unread: 0 }, offer([4])); assert.deepEqual([j.out.verdict, j.out.gave], ["loss", 800]);
});
test("copies: ids and RAP by copy, a bundle's id is no asset's, another shape is an error", () => {
  const raw = { items: [{ itemTarget: { itemType: "Asset", targetId: "1" }, instances: [{ collectibleItemInstanceId: "a", recentAveragePrice: 1100 }, { collectibleItemInstanceId: 5 }] }, { itemTarget: { itemType: "Bundle", targetId: 4 }, instances: [{ collectibleItemInstanceId: "b", recentAveragePrice: 800 }] }], nextPageCursor: "n" };
  assert.deepEqual(M.parseCopies(raw), { items: [["a", { id: 1, rap: 1100 }], ["b", { id: null, rap: 800 }]], next: "n" });
  assert.throws(() => M.parseCopies({ data: [] }));
});
test("headings of the window where a trade is made", () => assert.deepEqual(["Your Offer", "Your Request", "Your offers were declined", "Your inventory"].map(M.sideOfHeading), ["give", "get", null, null]));

test("community ids as people type them", () => assert.deepEqual(M.idsIn("12, 34\n12 https://www.roblox.com/communities/56/x 0"), [12, 34, 56]));
test("a community that can't be read is counted apart, never as 0", () => assert.deepEqual(M.sumOf([{ robux: 700 }, { robux: null }, { robux: undefined }, { robux: 0 }]), { total: 700, unread: 2 }));
test("the box and the page's card can't disagree: the same trade, the same three settings, the same verdict", async () => { // breaks if the box gets its own sums
  const { summarize } = await load("features/trades-money/public.ts"), item = (assetId, recentAveragePrice) => ({ id: 0, assetId, recentAveragePrice, serialNumber: null, name: "" });
  const t = { id: 1, offers: [{ user: { id: 10, name: "me" }, userAssets: [item(1, 1100)], robux: 50 }, { user: { id: 11, name: "bob" }, userAssets: [item(4, 700)], robux: 1000 }] };
  const of = (o) => ({ items: o.userAssets.map((a) => ({ id: a.assetId, copy: null, rap: a.recentAveragePrice })), robux: o.robux, unread: 0 });
  for (const basis of ["value", "rap"]) for (const afterTax of [true, false]) for (const band of [1, 25]) {
    const s = summarize(t, 10, band, { afterTax, basis, worthOf: (a) => VALUES.get(a.assetId).value }), { out } = M.judge({ give: of(t.offers[0]), get: of(t.offers[1]) }, VALUES, basis, band, afterTax);
    assert.deepEqual([out.verdict, out.gave, out.got], [s.verdict, s.giveTotal, s.getTotal], `${basis} ${afterTax} ${band}`);
  }
});

test("the proof picture's trade: one that can't be read doesn't block another (breaks if it does, or if two that fit are taken for one)", async () => {
  const tr = (id, shown = null) => ({ id, shown, why: new Error("404") }), a = tr(1, {}), b = tr(2), c = tr(3), asked = [], read = async (t) => { asked.push(t.id); };
  assert.equal(await M.oneTrade([a, b], read, () => [a]), a); assert.deepEqual(asked, [2], "only what was not read yet");
  await assert.rejects(M.oneTrade([a, c], read, () => [a, c]), /^Error: Two of your trades/); await assert.rejects(M.oneTrade([a], read, () => []), /not among your latest/);
  await assert.rejects(M.oneTrade([a, b], read, () => []), /404/, "it may be the unread one"); await assert.rejects(M.oneTrade([b], async () => { throw new Error("429"); }, () => [a]), /429/, "Roblox is limiting requests: stop");
});
