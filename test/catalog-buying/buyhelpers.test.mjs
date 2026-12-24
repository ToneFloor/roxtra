// The balance line, paid tags and missing pages. Assertions of test/unit/buyhelpers.test.mjs, unchanged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";
const parts = await Promise.all(["buy/plus-line", "buy/words", "buy/texts", "cards/prices", "missing/records"].map((f) => load(`features/catalog-buying/${f}.ts`)));
const m = Object.assign({}, ...parts, { R: (await load("core/format.ts")).robux });

test("an amount with a struck price or a second number inside, and the word Robux", () => { // breaks when 250 and 200 become a price of 250,200, or a friend's name hides a game's price
  const t = (nodeValue) => ({ nodeType: 3, nodeValue }), el = (name, ...childNodes) => ({ nodeType: 1, name, childNodes }), amount = (...parts) => m.parseRobuxText(m.texts(el("span", ...parts), (e) => e.name === "s"));
  assert.equal(amount(el("s", t("250")), t("200")), 200); assert.equal(amount(el("s", t("250")), t(" "), t("200")), 200); assert.equal(amount(t("R$ "), el("b", t("1,234"))), 1234);
  assert.equal(amount(el("b", t("250")), el("b", t("200"))), null); for (const s of ["50\n100", "50\t100"]) assert.equal(m.parseRobuxText(s), null);
  for (const s of ["25 Robux", "Robux", "R$ 25", m.texts(el("p", el("b", t("25 Robux")), el("b", t("Playing"))), () => false)]) assert.equal(m.saysRobux(s), true, s);
  for (const s of ["RobuxKing99", "Robux99", "Robux_King", "robuxking99", "Free"]) assert.equal(m.saysRobux(s), false, s);
});

test("0.8.0's checks", () => {
  // ── parseRobuxText: exact amounts only ──
  assert.equal(m.parseRobuxText("1,234"), 1234);
  assert.equal(m.parseRobuxText(" R$ 12 "), 12);
  assert.equal(m.parseRobuxText("50"), 50);
  assert.equal(m.parseRobuxText("1,234,567"), 1234567);
  assert.equal(m.parseRobuxText("1.2K"), null);          // abbreviated: unusable for arithmetic
  assert.equal(m.parseRobuxText("3M+"), null);
  assert.equal(m.parseRobuxText("Free"), null);
  assert.equal(m.parseRobuxText("12,34"), null);         // malformed grouping
  assert.equal(m.parseRobuxText("1.5"), null);
  for (const s of ["1 234", "1\u202f234", "1\u00a0234 Robux"]) assert.equal(m.parseRobuxText(s), 1234, s); // a space as thousands sign
  for (const s of ["12 50", "1234 567", "250 90", "1 234,567", "1 2345"]) assert.equal(m.parseRobuxText(s), null, s); // two numbers side by side are not one
  assert.equal(m.parseRobuxText(""), null);
  assert.equal(m.parseRobuxText(null), null);

  // ── currency + affordability ──
  assert.equal(m.parseCurrency({ robux: 1500 }), 1500);
  assert.equal(m.parseCurrency({ robux: 12.9 }), 12);
  for (const v of [{ robux: -3 }, {}, null]) assert.throws(() => m.parseCurrency(v), "no balance is not kept as an answer");
  assert.deepEqual(m.afford(1000, 250), { after: 750, short: 0, ok: true });
  assert.deepEqual(m.afford(250, 250), { after: 0, short: 0, ok: true });     // exactly enough is fine
  assert.deepEqual(m.afford(100, 250), { after: -150, short: 150, ok: false });

  // ── dialog text ──
  let d = m.describePurchase({ balance: 1000, price: 250 });
  assert.equal(d.text, "Balance after: R$ 750"); assert.equal(d.warn, false); assert.equal(d.plusText, null);
  d = m.describePurchase({ balance: 1000, price: 1000 });
  assert.equal(d.text, "Balance after: R$ 0"); assert.equal(d.warn, false);
  d = m.describePurchase({ balance: 100, price: 250 });
  assert.equal(d.text, "Not enough Robux: R$ 150 short (balance R$ 100)"); assert.equal(d.warn, true);
  d = m.describePurchase({ balance: 1000, price: 100, plus: { plus: 90, pct: 10, assumed: false } });
  assert.equal(d.plusText, "R$ 90 with Plus (10% off), balance after: R$ 910");
  d = m.describePurchase({ balance: 1000, price: 100, plus: { plus: 90, pct: 10, assumed: true } });
  assert.equal(d.plusText, "~R$ 90 with Plus (10% off), balance after: R$ 910");
  d = m.describePurchase({ balance: 95, price: 100, plus: { plus: 90, pct: 10, assumed: false } });   // cannot pay full price but could pay with Plus
  assert.equal(d.warn, true); assert.equal(d.plusText, "R$ 90 with Plus (10% off), balance after: R$ 5");
  d = m.describePurchase({ balance: 50, price: 100, plus: { plus: 90, pct: 10, assumed: false } });
  assert.equal(d.plusText, "R$ 90 with Plus (10% off), still R$ 40 short");
  d = m.describePurchase({ balance: 1000, price: 100, plus: { plus: 100, pct: 10, assumed: false } });  // no saving: no line
  assert.equal(d.plusText, null);

  // ── Plus quote in the dialog (rules shared with src/shared/plus.ts: floor, no resale, cap) ──
  const t10 = { pct: 10, assumed: false, source: "setting", member: false, label: "x" };
  assert.deepEqual(m.dialogPlusQuote({ price: 100, tier: t10, resale: false, alreadyDiscounted: false }), { plus: 90, pct: 10, assumed: false });
  assert.equal(m.dialogPlusQuote({ price: 15, tier: t10, resale: false, alreadyDiscounted: false }).plus, 13);        // floor of 13.5, round would be 14
  assert.equal(m.dialogPlusQuote({ price: 100, tier: t10, resale: true, alreadyDiscounted: false }), null);          // resale excluded
  assert.equal(m.dialogPlusQuote({ price: 100, tier: t10, resale: false, alreadyDiscounted: true }), null);          // never discount twice
  assert.equal(m.dialogPlusQuote({ price: 100, tier: { ...t10, member: true }, resale: false, alreadyDiscounted: false }), null); // nor for a member: the dialog's price has it already
  assert.equal(m.dialogPlusQuote({ price: 1_000_001, tier: t10, resale: false, alreadyDiscounted: false }), null);  // over the cap
  assert.equal(m.dialogPlusQuote({ price: 0, tier: t10, resale: false, alreadyDiscounted: false }), null);
  assert.equal(m.dialogPlusQuote({ price: 100, tier: null, resale: false, alreadyDiscounted: false }), null);
  assert.equal(m.dialogPlusQuote({ price: 1, tier: t10, resale: false, alreadyDiscounted: false }), null);         // follows plus.ts: nothing under 10 Robux

  // ── which clicks open a purchase dialog ──
  assert.equal(m.looksLikeBuyButton("Buy"), true);
  assert.equal(m.looksLikeBuyButton("  Get "), true);
  assert.equal(m.looksLikeBuyButton("Buy Now"), true);
  assert.equal(m.looksLikeBuyButton("Purchase"), true);
  assert.equal(m.looksLikeBuyButton("Add to Cart"), false);
  assert.equal(m.looksLikeBuyButton("Report"), false);
  assert.equal(m.looksLikeBuyButton("Get Premium"), true);   // matches by word; the dialog read still needs a price, so nothing is shown for a non-purchase modal
  assert.equal(m.looksLikeBuyButton("Budget"), false);       // "bu" prefix must not match
  assert.equal(m.looksLikeBuyButton("Gettysburg"), false);

  // ── paid-access cards ──
  assert.equal(m.GAMES_BATCH, 50);
  assert.deepEqual(m.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(m.chunk([], 50), []);
  assert.equal(m.chunk(Array.from({ length: 120 }, (_, i) => i), m.GAMES_BATCH).length, 3);     // 50 + 50 + 20
  assert.equal(m.chunk(Array.from({ length: 120 }, (_, i) => i), m.GAMES_BATCH)[0].length, 50); // the API rejects 51 (live, 2026-12-15)
  assert.deepEqual(m.chunk([1, 2], 0), []);
  assert.equal(m.universeIdOfCard("5569032992", null), 5569032992);
  assert.equal(m.universeIdOfCard("", "https://www.roblox.com/games/1/x?page=gamesPage&placeId=1&universeId=77&position=0"), 77);
  assert.equal(m.universeIdOfCard(null, "https://www.roblox.com/games/1/x?universeId=88"), 88);
  // logged-in SDUI tile: absolute href, no id attribute, placeId listed BEFORE universeId
  assert.equal(m.universeIdOfCard(null, "https://www.roblox.com/games/16116270224/Dandys-World?appliedFilters=x&placeId=16116270224&universeId=5569032992&position=0&sortPos=1&isAd=false"), 5569032992);
  assert.equal(m.universeIdOfCard("", "https://www.roblox.com/games/1/x?placeId=1&universeId=42"), 42);
  assert.equal(m.universeIdOfCard("999", "https://www.roblox.com/games/1/x?universeId=42"), 42);   // the link's universeId wins over a stray id attribute
  assert.equal(m.universeIdOfCard(null, "https://www.roblox.com/games/1/x?placeId=777"), null);
  assert.equal(m.universeIdOfCard("abc", "https://www.roblox.com/games/1/x?placeId=1"), null);   // a place id is NOT a universe id
  assert.equal(m.universeIdOfCard(null, "https://www.roblox.com/games/1/x?notuniverseId=9"), null);
  const rows = [{ id: 1, price: null }, { id: 2, price: 0 }, { id: 3, price: 799 }, { id: 4, price: 200.9 }, { id: 5, price: -4 }, { id: 6 }, { id: 7, price: "50" }, null, { id: 8, price: 1 }];
  assert.deepEqual([...m.paidPrices(rows)], [[3, 799], [4, 200], [8, 1]]);
  assert.deepEqual([...m.playableIds([{ universeId: 3, isPlayable: true }, { universeId: 4, isPlayable: false }, { universeId: 5 }])], [3]);
  assert.equal(m.playableIds({}).size, 0);
  const NOW = 1_000_000;
  const fp = m.freshPrices({ 10: [500, NOW - 1000], 11: [300, NOW - 600_001], 12: [1, NOW + 5], abc: [1, NOW], 13: "x", 14: [1] }, NOW, 600_000);
  assert.deepEqual([...fp], [[10, { price: 500, at: NOW - 1000 }]]);   // stale, future-dated and malformed entries are dropped
  assert.equal(m.freshPrices(null, NOW, 600_000).size, 0);

  // ── hidden item page detection ──
  assert.equal(m.isMissingPage(404, false), "yes");   // Roblox answers a hidden item with 404 (live)
  assert.equal(m.isMissingPage(undefined, true), "yes");
  assert.equal(m.isMissingPage(200, false), "no");    // a normal item page: stop, no cost
  assert.equal(m.isMissingPage(200, true), "yes");
  assert.equal(m.isMissingPage(undefined, false), "unknown");

  // ── hidden item details (shape copied from the live economy.roblox.com/v2/assets/1028604/details answer) ──
  const live = { AssetId: 1028604, Name: "BaseballCap", Description: "", AssetTypeId: 4, Creator: { Id: 1, Name: "Roblox", CreatorType: "User", CreatorTargetId: 1, HasVerifiedBadge: true }, Created: "2007-05-30T07:13:54.637Z", Updated: "2007-05-30T07:13:54.637Z", PriceInRobux: null, IsForSale: false, IsLimited: false, IsLimitedUnique: false };
  let a = m.normalizeAsset(live);
  assert.equal(a.name, "BaseballCap"); assert.equal(a.type, "Mesh"); assert.deepEqual(a.creator, { id: 1, name: "Roblox", type: "User" });
  assert.equal(a.price, null); assert.equal(a.forSale, false); assert.equal(a.created, "2007-05-30T07:13:54.637Z");
  a = m.normalizeAsset({ ...live, Creator: { Id: 5, Name: "Grp", CreatorType: "Group", CreatorTargetId: 777 } });
  assert.deepEqual(a.creator, { id: 777, name: "Grp", type: "Group" });   // CreatorTargetId wins over Id
  assert.equal(m.normalizeAsset({ ...live, IsLimitedUnique: true }).limited, true);
  assert.equal(m.normalizeAsset({ ...live, AssetTypeId: 9999 }).type, "Item");
  assert.equal(m.normalizeAsset({ ...live, Created: "garbage" }).created, null);
  assert.equal(m.normalizeAsset({}), null); assert.equal(m.normalizeAsset(null), null); assert.equal(m.normalizeAsset({ AssetId: 1, Name: "" }), null);
  assert.equal(m.normalizeAsset({ errors: [{ code: 20 }] }), null);
  const bun = m.normalizeBundle({ id: 192, name: "Korblox Deathspeaker", bundleType: "BodyParts", creator: { id: 1, name: "Roblox", type: "User" }, product: { isForSale: true, priceInRobux: 17000 } });
  assert.equal(bun.type, "Bundle (Body Parts)"); assert.equal(bun.price, 17000); assert.equal(bun.forSale, true); assert.equal(bun.created, null);
  assert.equal(m.normalizeBundle({ errors: [] }), null);
  assert.equal(m.assetTypeName(8), "Hat"); assert.equal(m.assetTypeName(41), "Hair Accessory"); assert.equal(m.assetTypeName(undefined), "Item");
  // price line: never claims an off-sale item is for sale
  assert.deepEqual(m.priceInfo(a, null), { label: "Price", value: "Not for sale" });
  assert.deepEqual(m.priceInfo({ ...a, forSale: true, price: 25 }, null), { label: "Price", value: "R$ 25" });
  assert.deepEqual(m.priceInfo({ ...a, forSale: true, price: 0 }, null), { label: "Price", value: "Free" });
  assert.deepEqual(m.priceInfo({ ...a, forSale: false, price: 25 }, null), { label: "Last known price", value: "R$ 25 (not for sale)" });
  assert.deepEqual(m.priceInfo({ ...a, limited: true }, 1935), { label: "Recent average price", value: "R$ 1,935 (limited, not for sale)" });
  assert.equal(m.priceInfo({ ...a, forSale: false, price: 25 }, 1935).label, "Last known price");   // a real last price beats RAP
  assert.equal(m.parseRap({ recentAveragePrice: 1935 }), 1935); assert.equal(m.parseRap({ recentAveragePrice: 0 }), null); assert.equal(m.parseRap(null), null);
  // thumbnails: Blocked = removed image; only rbxcdn https images are used
  assert.deepEqual(m.thumbState({ state: "Completed", imageUrl: "https://tr.rbxcdn.com/abc/420/420/Mesh/Webp/noFilter" }), { url: "https://tr.rbxcdn.com/abc/420/420/Mesh/Webp/noFilter", note: null });
  assert.equal(m.thumbState({ state: "Blocked", imageUrl: null }).url, null);
  assert.ok(m.thumbState({ state: "Blocked" }).note); assert.equal(m.thumbState({ state: "Pending" }).note, null);
  assert.equal(m.thumbState({ state: "Completed", imageUrl: "https://evil.example/x.png" }).url, null);
  assert.equal(m.thumbState({ state: "Completed", imageUrl: "http://tr.rbxcdn.com/x" }).url, null);
  assert.equal(m.thumbState({ state: "Pending" }).url, null);
  assert.equal(m.thumbState(null).url, null);

  // ── restricted experiences (shape copied from the live games.roblox.com/v1/games?universeIds=1 answer) ──
  const gl = { data: [{ id: 1, rootPlaceId: 134080000, name: "test103120131046am's Place", creator: { id: 50655902, name: "test103120131046am", type: "User" }, price: null, playing: 0, visits: 0, maxPlayers: 10, created: "2013-10-31T17:46:29.823Z", updated: "2013-10-31T17:46:29.823Z", genre: "All", genre_l1: "Roleplay & Avatar Sim" }] };
  let g = m.normalizeGame(gl, 1);
  assert.equal(g.name, "test103120131046am's Place"); assert.equal(g.visits, 0); assert.equal(g.rootPlaceId, 134080000); assert.equal(g.genre, "Roleplay & Avatar Sim");
  assert.deepEqual(g.creator, { id: 50655902, name: "test103120131046am", type: "User" }); assert.equal(g.price, null);
  assert.equal(m.normalizeGame(gl, 2), null);                      // a row for ANOTHER universe must not be shown
  // the placeholder Roblox returns to a viewer who may not see the experience (live 2026-12-15) is NOT a record
  const redacted = { data: [{ id: 0, rootPlaceId: 0, name: "[TITLE UNAVAILABLE]", description: "[DESCRIPTION UNAVAILABLE]", creator: { id: 0, name: "[UNKNOWN]", type: "User" }, price: null, visits: 0 }] };
  assert.equal(m.normalizeGame(redacted, 1), null); assert.equal(m.normalizeGame(redacted, 0), null);
  assert.equal(m.normalizeGame({ data: [{ ...redacted.data[0], id: 1 }] }, 1), null);   // even with the right id, the placeholder name is rejected
  assert.equal(m.normalizeGame({ data: [] }, 1), null); assert.equal(m.normalizeGame(null, 1), null);
  assert.equal(m.normalizeGame({ data: [{ ...gl.data[0], price: 250 }] }, 1).price, 250);
  assert.equal(m.humanizeStatus("ContextualPlayabilityUnrated"), "Unrated");
  assert.equal(m.humanizeStatus("UnderReview"), "Under review");
  assert.equal(m.humanizeStatus("Playable"), null); assert.equal(m.humanizeStatus(null), null);
  assert.deepEqual(m.playabilityOf([{ universeId: 1, playabilityStatus: "ContextualPlayabilityUnrated", unplayableDisplayText: null }], 1), { status: "Unrated", text: null });
  assert.deepEqual(m.playabilityOf([{ universeId: 9, playabilityStatus: "UnderReview" }], 1), { status: null, text: null });
  assert.equal(m.playabilityOf([{ universeId: 1, playabilityStatus: "X", unplayableDisplayText: "Nope" }], 1).text, "Nope");
  assert.equal(m.gamePathPlaceId("/games/134080000/Title-Unavailable"), 134080000);
  assert.equal(m.gamePathPlaceId("/de/games/12/x"), 12);
  assert.equal(m.gamePathPlaceId("/games/"), null); assert.equal(m.gamePathPlaceId("/games/abc"), null); assert.equal(m.gamePathPlaceId("/game-pass/12"), null);

  assert.equal(m.R(1234.6), "R$ 1,235");
});

test("a restricted game: its facts stand there before its picture, which may come much later or never", async () => { // breaks when the picture is looked up once, by hand, before the words
  const page = fakePage("https://www.roblox.com/games/134/x"), T = globalThis.T = {}, box = page.el("div", { id: "game-details-unavailable-container" }), card = () => box.querySelector("#rx-restricted");
  globalThis.HTMLElement.prototype.replaceWith = function (el) { const p = this.parentElement, i = p.kids.indexOf(this); this.remove(); p.put(i, el); };
  globalThis.HTMLElement.prototype.prepend = function (el) { this.put(0, el); };
  page.body.append(box);
  fakeChrome();
  const { start, settingsReady } = await load("", { code: `export * from "./features/catalog-buying/missing/game.feature"; export { settingsReady } from "./core";`, stub: { "ui": "export const enter = null, pageCss = () => {};", "core/lookups": "export const thumb = (_, kind, id) => new Promise((done) => { T.asked = `${kind} ${id}`; T.done = done; });",
    "core/net": `export const read = async (_, url, o) => o.parse(/universe$/.test(url) ? { universeId: 77 } : /playability/.test(url) ? [] : { data: [{ id: 77, name: "Old town", rootPlaceId: 134 }] });` } });
  globalThis.requestAnimationFrame = () => 0; await settingsReady();
  const show = () => start({ again: (go) => go(), place: (el) => { box.append(el); return () => el.remove(); }, signal: new AbortController().signal });
  await show(); assert.match(card().textContent, /Old town.*Root place 134/); assert.equal(T.asked, "places/gameicons 134"); assert.equal(card().querySelector("img"), null);
  T.done("https://tr.rbxcdn.com/134"); await page.calm(); assert.equal(card().querySelector("img").getAttribute("src"), "https://tr.rbxcdn.com/134");
  card().remove(); await show(); T.done(null); await page.calm(); assert.equal(card().querySelector(".rx-thumb"), null, "none: no empty box stays");
});
