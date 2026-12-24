// The Store tab: node build.mjs --test && RX_OUT=dist-test node test/games/store.browser.mjs
// Breaks if: something is asked before the tab opens, a pass shows twice, spending is read without a click, a failed page empties the total,
// a total looks complete when it is not, or switching one of the two parts off takes the other with it.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { inExtension } from "../items/old.mjs";
import { checks, choose, DAY, dress, gamePage, PICTURES, pictures, press, record, ROUTES, shot, until } from "./page.mjs";

const b = await openBrowser();
const pass = (id, name, price, over = {}) => ({ id, name, displayName: name, displayDescription: "", displayIconImageAssetId: 0, isForSale: price !== null, price, isOwned: false, ...over });
const PASSES = "https://apis.roblox.com/game-passes/v1/universes/7/game-passes*", PRODUCTS = "https://apis.roblox.com/developer-products/v2/universes/7/developerproducts*", SPENT = "https://apis.roblox.com/transaction-records/v1/users/1/transactions*";
const passes = () => record({ gamePasses: [pass(11, "Zebra", 50), pass(12, "Apple", 300), pass(13, "Old one", null), pass(14, "Mine", 80, { isOwned: true })], nextPageToken: "" });
const buy = (n, amount, over = {}) => ({ id: 0, idHash: `h${n}`, transactionType: "Purchase", created: new Date(Date.UTC(2026, 5, 1) - n * 3_600_000).toISOString(), isPending: false, currency: { amount: -amount, type: "Robux" }, details: { name: n % 2 ? "Sword" : "Shield", type: "GamePass", place: { placeId: 500, universeId: 7, name: "x" } }, ...over });
const CARDS = `<ul class="store-cards" style="display:flex">${[[11, "Zebra"], [12, "Apple"]].map(([id, n]) => `<li class="list-item"><a href="https://www.roblox.com/game-pass/${id}/x"><span>${n}</span></a></li>`).join("")}</ul>`;
const tiles = (p) => p.locator("#rx-store .in b").allInnerTexts().then((x) => x.join());
await checks(b, {
  async passes() {
    const asked = passes(), p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: asked }); await p.waitForSelector(".rx-live"); assert.equal(asked.sent.length, 0, "nothing before the tab opens");
    assert.equal(await p.locator("#tab-rx-store").count(), 0, "no second tab beside Roblox's Store");
    let go; const hold = new Promise((r) => { go = r; }), plus = (text) => until(() => p.locator("#rx-store .in small").first().innerText(), text, "the price with Plus"); await p.route("**/get-profiles", (r) => hold.then(() => r.fallback()));
    await p.click("#tab-store a"); await until(() => tiles(p), "Zebra,Apple,Mine", "on sale first");
    await b.set({ "plus.showFor": "always" }); await b.set({ "plus.tier": "off" }); go(); await p.waitForTimeout(300); await plus(""); await b.set({ "plus.tier": "20" }); await plus("R$ 40 with Plus"); await b.set({ "plus.tier": "auto", "plus.showFor": "member" }); await plus(""); // breaks if: the open tab keeps the old prices, or the late answer to the setting before wins
    assert.match(await p.locator("#rx-store .count").first().innerText(), /4 loaded: 3 on sale, 1 off sale, 1 owned/);
    await choose(p, "#rx-store", "Sale filter", "Off sale"); await until(() => tiles(p), "Old one", "off sale");
    await choose(p, "#rx-store", "Sale filter", "All"); await choose(p, "#rx-store", "Sort", "Price: low to high"); await until(() => tiles(p), "Zebra,Mine,Apple,Old one", "by price, no price last");
    await p.locator("#rx-store").getByRole("searchbox", { name: "Search game passes" }).fill("app"); await until(() => tiles(p), "Apple", "search"); assert.equal(asked.sent.length, 1, "one request for all of it");
  },
  async "bought with Roblox's own button, and back after a while"() { // breaks if: the pass is still for sale, a lost answer empties the list, or cards that say the same are drawn anew
    let bought = false, price = 300, down = false; const asked = record(() => down ? { status: 500 } : { json: { gamePasses: [pass(11, "Zebra", 50, { isOwned: bought }), pass(12, "Apple", price), pass(14, "Mine", 80, { isOwned: true })], nextPageToken: "" } });
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: asked }), count = () => p.locator("#rx-store .count").first().innerText(); await p.click("#tab-store a"); await until(() => tiles(p), "Zebra,Apple,Mine", "there"); await until(count, /1 owned/, "one is yours");
    const cards = await p.locator("#rx-store .in").elementHandles(), same = () => Promise.all(cards.map((c) => c.evaluate((e) => e.isConnected))).then(String), paid = () => p.evaluate(() => dispatchEvent(new CustomEvent("navigation-update-user-currency")));
    down = true; const n = asked.sent.length; await paid(); await until(async () => asked.sent.length > n, true, "asked"); await p.waitForTimeout(300); assert.match(await count(), /3 loaded.*1 owned/, "no answer: what was known stays");
    down = false; bought = true; await paid(); await until(count, /2 owned/, "counted"); assert.equal(await same(), "false,true,true", "only the card that says something else is another one");
    await p.waitForTimeout(5300); price = 200; // after the second look a purchase brings
    await inExtension(p, "{ const now = Date.now; Date.now = () => now() + 61_000; }"); await p.evaluate(() => { dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); }); await until(() => p.locator("#rx-store .price").allInnerTexts().then(String), "R$ 50,R$ 200,R$ 80", "the price of now", 3000);
  },
  async "nothing on sale"() { // breaks if: a shop that sells nothing any more opens empty, with no way to its passes
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: { gamePasses: [pass(13, "Old one", null)], nextPageToken: "" } }); await p.click("#tab-store a"); await press(p.locator("#rx-store").getByRole("button", { name: "Clear filters" })); await until(() => tiles(p), "Old one", "all passes");
  },
  async "a word without a hit"() { // breaks if: the filter gets the blame for a word that nothing has, or clearing it takes the word along
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: passes() }), box = p.locator("#rx-store"), find = box.getByRole("searchbox", { name: "Search game passes" }), clear = box.getByRole("button", { name: "Clear filters" }); await p.click("#tab-store a"); await until(() => tiles(p), "Zebra,Apple,Mine", "there");
    await find.fill("qqq"); await until(() => box.getByText("Try another word.").isVisible().then(String), "true", "the plain words"); assert.equal(await clear.count(), 0, "no filter hides it");
    await find.fill("old"); await press(clear); await until(() => tiles(p), "Old one", "it is off sale"); assert.equal(await find.inputValue(), "old", "the word stays");
  },
  async "a word without a hit while the list is read again"() { // breaks if: that read gets no answer, and the place below the search stays empty without a word
    let hold = null, go; const asked = record(async () => { if (!hold) return { json: { gamePasses: [pass(11, "Zebra", 50)], nextPageToken: "" } }; await hold; return { status: 500 }; });
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: asked }), box = p.locator("#rx-store"), words = () => box.getByText("Try another word.").isVisible().then(String); await p.click("#tab-store a"); await until(() => tiles(p), "Zebra", "there");
    const n = asked.sent.length; hold = new Promise((r) => { go = r; }); await p.evaluate(() => dispatchEvent(new CustomEvent("navigation-update-user-currency"))); await until(async () => asked.sent.length > n, true, "asked");
    await box.getByRole("searchbox", { name: "Search game passes" }).fill("qqq"); await until(words, "true", "at once"); go(); await until(async () => asked.sent.length > n + 1, true, "asked once more"); await p.waitForTimeout(500); assert.equal(await words(), "true", "and after both were lost");
  },
  async "Roblox's own cards"() {
    const p = await b.page("/games/500/x", gamePage({ store: `${CARDS}<ul class="their-products"><li class="list-item"><span>Old one</span></li></ul>` }), { ...ROUTES, [PASSES]: passes() }); await p.click("#tab-store a");
    await until(() => tiles(p), "Mine", "only what Roblox does not show"); const theirs = p.locator(".store-cards > li");
    assert.ok(await p.locator(".their-products > li").isVisible(), "a product with the name of a pass that is off sale stays");
    await choose(p, "#rx-store", "Sort", "Name: A to Z"); await until(() => theirs.evaluateAll((l) => l.sort((x, y) => x.style.order - y.style.order).map((x) => x.innerText.split("\n")[0]).join()), "Apple,Zebra", "sorted with CSS order");
    await p.locator("#rx-store").getByRole("searchbox", { name: "Search game passes" }).fill("zeb"); await until(() => theirs.evaluateAll((l) => l.filter((x) => x.offsetParent).length), 1, "searched");
    await b.set({ "store.passes": false, "store.spent": false }); await until(() => theirs.evaluateAll((l) => l.filter((x) => x.offsetParent && !x.style.order).length), 2, "off: as Roblox drew them");
    await b.set({ "store.passes": true, "store.spent": true });
  },
  async "Roblox's cards come later"() { // breaks if: ours stand there first and push what Roblox draws a second later down and up again
    const p = await b.page("/games/500/x", gamePage({ store: "" }), { ...ROUTES, [PASSES]: passes() }), count = p.locator("#rx-store .count").first(); await p.click("#tab-store a"); await until(async () => /4 loaded/.test(await count.innerText()), true, "read"); await p.waitForTimeout(400);
    assert.deepEqual(await p.evaluate(() => [document.querySelector("#rx-store").shadowRoot.querySelectorAll(".in").length, document.querySelector('[data-rx-slot="games/storebar"]').offsetHeight]), [0, 101], "only the bar");
    await p.evaluate((html) => document.getElementById("store").insertAdjacentHTML("beforeend", html), CARDS); await until(() => tiles(p), "Mine", "then what Roblox does not show");
  },
  async "Roblox redraws the inside of a card"() { // breaks if: our line on it stays away because the card itself is the same one
    const p = await b.page("/games/500/x", gamePage({ store: CARDS.replace("</ul>", '<li class="list-item"><a href="https://www.roblox.com/game-pass/14/x"><span>Mine</span></a></li></ul>') }), { ...ROUTES, [PASSES]: passes() }), line = p.locator(".store-cards .rx-gs-inl"); await p.click("#tab-store a");
    await until(() => line.allInnerTexts().then(String), "Owned", "our line");
    assert.equal(await p.locator('[data-rx-slot="games/storebar"]').evaluate((e) => e.offsetHeight), 101, "the room kept for our bar is its height: Roblox's cards stay where they are");
    await p.locator(".store-cards > li").last().evaluate((li) => { li.innerHTML = '<a href="https://www.roblox.com/game-pass/14/x"><span>Mine</span></a>'; }); await until(() => line.allInnerTexts().then(String), "Owned", "back again");
  },
  async "developer products"() {
    const products = record({ developerProducts: [{ ProductId: 21, Name: "100 coins", PriceInRobux: 25, IsForSale: true, IconImageAssetId: 0, UniverseId: 7 }], nextPageCursor: null });
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: passes(), [PRODUCTS]: products }); await p.click("#tab-store a"); await until(() => tiles(p), /Zebra/, "passes"); assert.equal(products.sent.length, 0);
    await p.getByRole("button", { name: "Developer products" }).click(); await until(() => tiles(p), /100 coins/, "products");
  },
  async "the game's own shop, and discounts"() {
    const products = { developerProducts: [21, 22].map((n) => ({ ProductId: n, Name: n === 21 ? "100 coins" : "Pet egg", PriceInRobux: 25, IsForSale: true, IconImageAssetId: 4 })), nextPageCursor: null };
    const widget = record({ categories: [{ name: "Boosts", items: [{ type: "Product", id: 21 }, { type: "GamePass", id: 12 }, { type: "Product", id: 99 }] }, { name: "Pets", items: [{ type: "Product", id: 22 }] }] }), asked = passes();
    const SHOP = { ...ROUTES, ...PICTURES, [PASSES]: asked, [PRODUCTS]: products, "https://apis.roblox.com/marketplace-widgets/v1/widgets/shop-widgets*": widget,
      "https://apis.roblox.com/checkout/v1/offers*": { offers: [{ offerStatus: "AVAILABLE", expirationTimeInUTC: new Date(Date.now() + 3 * DAY).toISOString(), presentationData: [{ type: "BANNER", banner: { title: "20% off your next purchase", modal: { body: "For developer products and passes." } } }] }] } };
    for (const light of [true, false]) {
      const p = await b.page("/games/500/x", dress(gamePage(), light), SHOP), box = p.locator("#rx-store"); await pictures(p); await p.click("#tab-store a"); await box.getByText("20% off your next purchase").waitFor(); const before = widget.sent.length;
      await press(box.getByRole("button", { name: "Developer products" })); const part = box.locator("section[aria-label='Developer products']"), inPart = () => part.locator(".in b").allInnerTexts().then(String); await until(inPart, "100 coins,Pet egg", "all products"); assert.equal(widget.sent.length, before + 1);
      await press(part.getByRole("button", { name: /Boosts/ })); await until(inPart, "100 coins,Apple", "a category: its product and its pass"); await until(() => part.locator(".count").innerText(), /1 more only in the game/, "what the website does not list");
      await shot(p, `store-${light ? "light" : "dark"}`, { fullPage: true });
      if (!light) { assert.equal(asked.sent.length, 2, "the passes are not read again"); await press(part.getByRole("button", { name: /^All/ })); await until(inPart, "100 coins,Pet egg", "all again");
        await b.set({ "store.shopWidgets": false, "store.offers": false }); await until(() => part.getByRole("button", { name: /Boosts/ }).count().then(async (n) => n && await part.getByRole("button", { name: /Boosts/ }).isVisible() ? "there" : "gone"), "gone", "off"); await until(() => box.getByText("20% off your next purchase").count(), 0, "discounts off"); await b.set({ "store.shopWidgets": true, "store.offers": true }); }
    }
  },
  async "the shop switched off while Roblox answers"() { // breaks if: a late answer brings the categories back after the switch went off
    let send; const late = new Promise((r) => (send = r)), widget = record(async () => { await late; return { json: { categories: [{ name: "Boosts", items: [{ type: "Product", id: 21 }] }] } }; });
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: passes(), [PRODUCTS]: { developerProducts: [{ ProductId: 21, Name: "100 coins", PriceInRobux: 25, IsForSale: true, IconImageAssetId: 0 }], nextPageCursor: null }, "https://apis.roblox.com/marketplace-widgets/v1/widgets/shop-widgets*": widget });
    await p.click("#tab-store a"); await press(p.locator("#rx-store").getByRole("button", { name: "Developer products" })); await until(async () => widget.sent.length, 1, "asked");
    await b.set({ "store.shopWidgets": false }); await p.waitForTimeout(300); send(); await p.waitForTimeout(500);
    assert.equal(await p.locator("#rx-store").getByRole("button", { name: /Boosts/ }).count(), 0, "a late answer is dropped"); await b.set({ "store.shopWidgets": true });
  },
  async "what I spent"() {
    const spent = record((q, n) => n === 1 ? { json: { data: [buy(1, 100), buy(2, 50), buy(3, 999, { details: { name: "Elsewhere", place: { placeId: 8, universeId: 8 } } })], nextPageCursor: "two" } } : n === 2 ? { status: 400 } : { json: { data: [buy(2, 50), buy(4, 7)], nextPageCursor: null } });
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: passes(), [SPENT]: spent }); await p.click("#tab-store a"); await until(() => tiles(p), /Zebra/, "passes"); assert.equal(spent.sent.length, 0, "not before the click");
    await p.getByRole("button", { name: "Total I spent in this game" }).click(); const box = p.getByRole("region", { name: "Total I spent in this game" });
    await until(() => box.innerText(), /2 purchases in this game\. Roblox stopped answering\. So far: your last 3 purchases/, "a failed page keeps the total");
    await press(box.getByRole("button", { name: "Try again" })); await until(() => box.innerText(), /3 purchases in this game\. Read 4 purchases, back to .*\. That is your whole history/, "goes on, counts a repeat once");
    assert.match(await box.innerText(), /Sword[\s\S]*R\$ 100[\s\S]*Shield ×2[\s\S]*R\$ 57/); assert.equal(await box.locator("[data-rx-private=amounts]").count(), 2, "masked in streamer mode: the sums, and the line that says how many");
    assert.ok(spent.sent.every((s) => s.method === "GET" && /transactionType=Purchase&limit=100&sortOrder=Desc/.test(s.url)));
  },
  async "a lost purchase history is not an empty one"() {
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: passes(), [SPENT]: () => ({ status: 400 }) }); await p.click("#tab-store a"); await until(() => tiles(p), /Zebra/, "passes");
    await press(p.getByRole("button", { name: "Total I spent in this game" })); const box = p.getByRole("region", { name: "Total I spent in this game" });
    await until(() => box.innerText(), /Couldn't read your purchases/, "it says so"); assert.doesNotMatch(await box.innerText(), /No purchases|R\$ 0/);
  },
  async "one switch at a time"() {
    const spent = record({ data: [buy(1, 100)], nextPageCursor: null }), p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: passes(), [SPENT]: spent }); await p.click("#tab-store a"); await until(() => tiles(p), "Zebra,Apple,Mine", "passes");
    const tools = () => p.locator("#rx-store .tools button").allInnerTexts().then((x) => x.join()), sum = () => p.locator("#rx-store .sum .sr").textContent();
    await press(p.getByRole("button", { name: "Total I spent in this game" })); await until(sum, "R$ 100", "total");
    await b.set({ "store.passes": false }); await until(tools, "Total I spent in this game", "only its own button is left"); await until(() => tiles(p), "", "passes gone"); assert.equal(await sum(), "R$ 100", "the total stays");
    await b.set({ "store.passes": true }); await until(() => tiles(p), "Zebra,Apple,Mine", "passes back"); await until(tools, "Developer products,Total I spent in this game", "both buttons");
    await b.set({ "store.spent": false }); await until(tools, "Developer products", "spent gone"); assert.equal(await tiles(p), "Zebra,Apple,Mine", "passes stay"); assert.equal(spent.sent.length, 1);
    await b.set({ "store.spent": true });
  },
  async "no Store tab"() {
    const p = await b.page("/games/500/x", gamePage({ store: null }), { ...ROUTES, [PASSES]: passes() }); await p.click("#tab-rx-store a"); await until(() => tiles(p), "Zebra,Apple,Mine", "in our own tab");
  },
  async "no Store tab, signed out"() {
    const p = await b.page("/games/500/x", gamePage({ store: null, signedIn: false }), { ...ROUTES, [PASSES]: passes() }), tab = p.locator("#tab-rx-store"); await tab.waitFor();
    await b.set({ "store.passes": false }); await until(() => tab.isVisible().then(String), "false", "spending alone needs an account"); await b.set({ "store.passes": true }); await until(() => tab.isVisible().then(String), "true", "back");
  },
});
