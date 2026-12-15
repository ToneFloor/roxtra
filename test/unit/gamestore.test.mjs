import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const src = process.env.GAMESTORE_SRC ?? "src/shared/gamestore.ts"; // lets a mutated copy be run to prove these tests can fail
const out = await esbuild.build({ entryPoints: [src], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// Row shapes below are the ones seen live (logged out) on apis.roblox.com for Adopt Me, 2026-12-15.
const pass = (o) => ({ id: 1, productId: 11, name: "A", isForSale: true, price: 50, userBasePriceInRobux: 50, priceDiscountDetails: [], isOwned: false, displayName: "A", displayDescription: "", displayIconImageAssetId: 9, ...o });
const raw = [
  pass({ id: 1, displayName: "Zebra Pass", price: 300, userBasePriceInRobux: 300 }),
  pass({ id: 2, displayName: "apple pass", price: 50, userBasePriceInRobux: 50, isOwned: true }),
  pass({ id: 3, displayName: "Off Sale 10", isForSale: false, price: null, userBasePriceInRobux: 0 }),
  pass({ id: 4, displayName: "Sale pass", price: 80, userBasePriceInRobux: 100 }),
  pass({ id: 5, displayName: "Pass 2", price: 50, userBasePriceInRobux: 50 }),
  pass({ id: 6, displayName: "Plus listed", price: 90, userBasePriceInRobux: 100, priceDiscountDetails: [{ percent: 10, amountInRobux: 10 }] }),
  pass({ id: 7, displayName: "Off Sale 2", isForSale: false, price: null, userBasePriceInRobux: 0 }),
];
const items = m.normalizePasses(raw);
const ids = (l) => l.map((i) => i.id);

// ── normalise ──
assert.equal(items.length, 7);
assert.equal(items[2].price, null, "off-sale price is null, not 0");
assert.equal(items[2].forSale, false);
assert.equal(items[1].owned, true);
assert.equal(items[0].iconId, 9);
assert.deepEqual(ids(m.normalizePasses([...raw, raw[0], { id: -4, name: "bad" }, null, { name: "noid" }, "x"])), [1, 2, 3, 4, 5, 6, 7], "dupes, bad ids and junk dropped");
assert.deepEqual(m.normalizePasses(undefined), []);
assert.deepEqual(m.normalizePasses({ gamePasses: [] }), [], "not an array -> empty");
assert.equal(m.normalizePasses([pass({ id: 8, price: 0, userBasePriceInRobux: 0 })])[0].price, 0, "a free pass keeps price 0 (not null)");
// an off-sale row that still carries a price must not show it as buyable
assert.equal(m.normalizePasses([pass({ id: 9, isForSale: false, price: 40 })])[0].price, null);

// ── discount detection ──
assert.equal(items[3].discountPct, 20, "80 vs base 100 = 20%");
assert.equal(items[5].discountPct, 10, "priceDiscountDetails percent wins");
assert.equal(items[0].discountPct, null);
assert.equal(items[2].discountPct, null, "off sale is never discounted");
assert.equal(m.discountPercent([{ Percent: 15 }], 85, 100), 15, "PascalCase percent (developer products)");
assert.equal(m.discountPercent([], 100, 100), null);
assert.equal(m.discountPercent([{ percent: 0 }], 100, 100), null, "0% is not a discount");
assert.equal(m.discountPercent(null, 200, 100), null, "price above base is not a discount");
assert.equal(m.discountPercent(null, 0, 100), 100, "free from 100 is a 100% discount");
assert.equal(m.discountPercent(null, 33, 100), 67);
assert.equal(m.discountPercent(null, 2, 3), 33.3);

// ── developer products (PascalCase, verified live) ──
const prod = (o) => ({ ProductId: 1, DeveloperProductId: 7, Name: "P", DisplayName: "P", PriceInRobux: 24, IsForSale: true, UserBasePriceInRobux: 24, PriceDiscountDetails: [], DisplayIconImageAssetId: 5, ...o });
const prods = m.normalizeProducts([prod({ ProductId: 10, DisplayName: "55 Bucks" }), prod({ ProductId: 11, DisplayName: "gone", IsForSale: false, PriceInRobux: null, UserBasePriceInRobux: 0 }), prod({ ProductId: 12, DisplayName: "Cheap", PriceInRobux: 5, UserBasePriceInRobux: 10 }), prod({ ProductId: 10 })]);
assert.deepEqual(ids(prods), [10, 11, 12], "id is ProductId, not DeveloperProductId; dupes dropped");
assert.equal(prods[1].price, null);
assert.equal(prods[2].discountPct, 50);
assert.equal(prods[0].kind, "product");
assert.equal(prods[0].owned, false);
assert.equal(m.normalizeProducts([{ ProductId: 3, Name: "OnlyName", IsForSale: true, PriceInRobux: 7 }])[0].name, "OnlyName", "falls back to Name");
assert.deepEqual(ids(m.mergeItems(prods, m.normalizeProducts([prod({ ProductId: 12 }), prod({ ProductId: 13 })]))), [10, 11, 12, 13], "merge keeps the first copy");
assert.deepEqual(m.mergeItems(prods, m.normalizeProducts([prod({ ProductId: 13 })])).map((i) => i.index), [0, 1, 2, 3], "merge renumbers for stable sorts");

// ── filter ──
assert.deepEqual(ids(m.filterItems(items, "all", "")), [1, 2, 3, 4, 5, 6, 7]);
assert.deepEqual(ids(m.filterItems(items, "onSale", "")), [1, 2, 4, 5, 6]);
assert.deepEqual(ids(m.filterItems(items, "offSale", "")), [3, 7]);
assert.deepEqual(ids(m.filterItems(items, "discounted", "")), [4, 6], "discounted = on sale AND discount");
assert.deepEqual(ids(m.filterItems(items, "owned", "")), [2]);
assert.deepEqual(ids(m.filterItems(items, "all", "  PASS 2 ")), [5], "search is case-insensitive and ANDs the words");
assert.deepEqual(ids(m.filterItems(items, "all", "off sale")), [3, 7]);
assert.deepEqual(ids(m.filterItems(items, "onSale", "off")), [], "filter and search combine");
assert.deepEqual(ids(m.filterItems(items, "all", "zzz")), []);
// a discounted item that is off sale must not pass the discounted filter
assert.deepEqual(ids(m.filterItems([{ ...items[2], discountPct: 30 }], "discounted", "")), []);

// ── sort ──
assert.deepEqual(ids(m.sortItems(items, "default")), [1, 2, 3, 4, 5, 6, 7]);
assert.deepEqual(ids(m.sortItems(items, "priceAsc")), [2, 5, 4, 6, 1, 3, 7], "off-sale last; ties (50,50) keep Roblox order");
assert.deepEqual(ids(m.sortItems(items, "priceDesc")), [1, 6, 4, 2, 5, 3, 7], "off-sale STILL last when descending");
assert.deepEqual(ids(m.sortItems(items, "nameAsc")), [2, 7, 3, 5, 6, 4, 1], "apple, Off Sale 2 before 10 (numeric), Pass 2, Plus, Sale, Zebra");
assert.deepEqual(ids(m.sortItems(items, "nameDesc")).slice(0, 2), [1, 4]);
const before = ids(items); m.sortItems(items, "priceDesc"); assert.deepEqual(ids(items), before, "sort must not mutate");

// ── counts ──
assert.deepEqual(m.countItems(items), { total: 7, onSale: 5, offSale: 2, discounted: 2, owned: 1 });

// ── Plus price ──
const tier10 = { pct: 10, assumed: false, source: "setting", member: true, label: "Plus 10% (your setting)" };
assert.equal(m.plusFor(items[0], tier10).plus, 270, "300 -> 270");
assert.equal(m.plusFor(items[0], tier10).save, 30);
assert.equal(m.plusFor(items[0], null), null, "no tier -> nothing");
assert.equal(m.plusFor(items[2], tier10), null, "off sale -> nothing");
assert.equal(m.plusFor(items[1], tier10), null, "owned pass (price 50) gets no Plus price");
assert.equal(m.plusFor({ ...items[1], owned: false }, tier10).plus, 45, "same pass unowned: 50 -> 45");
assert.equal(m.plusFor(items[3], tier10).plus, 80, "already discounted by Roblox: not discounted twice");
assert.equal(m.plusFor(items[3], tier10).applied, true);
assert.equal(m.plusFor(m.normalizePasses([pass({ id: 20, price: 0, userBasePriceInRobux: 0 })])[0], tier10), null, "free -> nothing");
assert.equal(m.plusFor(m.normalizePasses([pass({ id: 21, price: 2_000_000, userBasePriceInRobux: 2_000_000 })])[0], tier10), null, "over 1,000,000 -> nothing");
assert.equal(m.plusFor(items[0], { ...tier10, pct: 20 }).plus, 240);

// ── total spent in this game ──
const tx = (o) => ({ id: 1, idHash: "h1", transactionType: "Purchase", created: "2026-12-10T10:00:00.000Z", isPending: false, details: { id: 5, name: "Gold Pass", type: "GamePass", place: { placeId: 920587237, universeId: 383310974, name: "Adopt Me" } }, currency: { amount: -100, type: "Robux" }, ...o });
const ctx = { universeId: 383310974, placeIds: [920587237, 111] };
const rows = [
  tx({ idHash: "a" }),
  tx({ idHash: "b", currency: { amount: -50, type: "Robux" }, details: { id: 6, name: "Dev Product", place: { placeId: 111, universeId: 383310974, name: "Adopt Me" } } }),
  tx({ idHash: "c", details: { id: 7, name: "Other Game Pass", place: { placeId: 999, universeId: 555, name: "Other" } } }),   // other universe
  tx({ idHash: "d", details: { id: 8, name: "Hat", type: "Asset", place: null } }),                                           // avatar item, no place
  tx({ idHash: "a" }),                                                                                                       // duplicate row (same idHash)
  tx({ idHash: "e", currency: { amount: 25, type: "Robux" }, isPending: true }),                                             // positive sign, pending
  tx({ idHash: "f", transactionType: "Sale" }),                                                                              // not a purchase
  tx({ idHash: "g", created: "2026-01-02T00:00:00.000Z", details: { name: "Gold Pass", place: { placeId: 920587237, name: "Adopt Me" } } }), // no universeId: matched by placeId
  tx({ idHash: "h", details: { name: "Wrong place", place: { placeId: 4242, name: "x" } } }),                                // no universeId, placeId not ours
  tx({ idHash: "i", currency: null }),                                                                                       // no amount
  null,
];
const s = m.spentInGame(rows, ctx);
assert.equal(s.total, 100 + 50 + 25 + 100, "100 + 50 + |+25| + 100 (placeId match); other universe, avatar item, Sale, duplicate excluded");
assert.equal(s.count, 4);
assert.equal(s.pending, 1);
assert.deepEqual(s.byItem.map((x) => [x.name, x.total, x.count]), [["Gold Pass", 225, 3], ["Dev Product", 50, 1]]);
assert.equal(s.oldest, Date.parse("2026-01-02T00:00:00.000Z"));
assert.equal(m.spentInGame([], ctx).total, 0);
assert.equal(m.spentInGame(rows, { universeId: 1, placeIds: [] }).total, 0, "other game: nothing");
assert.equal(m.rowInGame(tx({ details: { place: { universeId: 383310974, placeId: 7 } } }), ctx), true, "universeId decides even if the placeId is unknown");
assert.equal(m.rowInGame(tx({ details: { place: { universeId: 555, placeId: 920587237 } } }), ctx), false, "a different universeId wins over a matching placeId");
assert.equal(m.rowInGame(tx({ details: {} }), ctx), false);

// ── private servers ──
const pr = m.normalizePrivateRows([
  { vipServerId: 101, name: "Mine", owner: { id: 7, name: "me" }, playing: 2, accessCode: "abc" },
  { vipServerId: 102, name: "Theirs", owner: { id: 8, name: "you" } },
  { vipServerId: 101, name: "dupe" }, { name: "noid" }, null,
]);
assert.deepEqual(pr.map((r) => r.vipServerId), [101, 102]);
assert.equal(pr[0].accessCode, "abc");
assert.equal(pr[1].playing, 0);
assert.deepEqual(m.ownedRows(pr, 7).map((r) => r.vipServerId), [101], "only servers the viewer owns");
assert.deepEqual(m.ownedRows(pr, null), [], "logged out -> none");
assert.deepEqual(m.ownedRows(pr, 9), []);
assert.deepEqual(m.normalizePrivateRows({ data: [] }), []);

const exp = Date.parse("2027-01-15T00:00:00Z");
const d = m.normalizeVipDetails({ link: "https://www.roblox.com/games/920587237?privateServerLinkCode=123", active: true, subscription: { active: true, expired: false, expirationDate: "2027-01-15T00:00:00Z", price: 100, hasRecurringProfile: true } });
assert.equal(d.expiresAt, exp); assert.equal(d.price, 100); assert.equal(d.renews, true); assert.equal(d.expired, false); assert.equal(d.active, true);
const fmt = () => "15 Jan 2027";
assert.equal(m.renewalText(d, exp - 1e9, fmt), "Renews 15 Jan 2027 for R$ 100");
assert.equal(m.renewalText({ ...d, renews: false }, exp - 1e9, fmt), "Ends 15 Jan 2027 (will not renew)");
assert.equal(m.renewalText(d, exp + 1e9, fmt), "Expired 15 Jan 2027", "past expiry date reads Expired");
assert.equal(m.renewalText({ ...d, expired: true }, exp - 1e9, fmt), "Expired 15 Jan 2027");
assert.equal(m.renewalText(null, 0, fmt), "Details unavailable");
assert.equal(m.renewalText({ ...d, expiresAt: null, price: null, renews: null }, 0, fmt), "Subscription active");
assert.equal(m.renewalText({ ...d, price: 0 }, exp - 1e9, fmt), "Renews 15 Jan 2027", "no price shown for 0");
assert.equal(m.normalizeVipDetails(null), null);
assert.equal(m.normalizeVipDetails({ subscription: { expired: true } }).expired, true);
assert.equal(m.normalizeVipDetails({ active: false }).active, false);
assert.equal(m.normalizeVipDetails({}).active, null, "unknown stays unknown, not false");

assert.equal(m.canRegenerate(d), true);
assert.equal(m.canRegenerate({ ...d, active: false }), false, "inactive server: regenerate disabled (RoValra behaviour)");
assert.equal(m.canRegenerate({ ...d, expired: true }), false);
assert.equal(m.canRegenerate({ ...d, active: null }), true);
assert.equal(m.canRegenerate(null), false);

// invite links: only roblox.com game links may reach the clipboard
assert.equal(m.safeInviteLink("https://www.roblox.com/games/920587237?privateServerLinkCode=123"), "https://www.roblox.com/games/920587237?privateServerLinkCode=123");
assert.equal(m.safeInviteLink("https://evil.example/games/1?privateServerLinkCode=1"), null);
assert.equal(m.safeInviteLink("https://www.roblox.com.evil.example/games/1"), null);
assert.equal(m.safeInviteLink("http://www.roblox.com/games/1"), null);
assert.equal(m.safeInviteLink("javascript:alert(1)"), null);
assert.equal(m.safeInviteLink(""), null);
assert.equal(m.safeInviteLink("https://www.roblox.com/users/1/profile"), null);

console.log("gamestore unit tests passed");
