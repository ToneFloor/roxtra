// The Store tab: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/games/store.browser.mjs
// Breaks if: something is asked before the tab opens, a pass shows twice, spending is read without a click, a failed page empties the total,
// a total looks complete when it is not, or switching one of the two parts off takes the other with it.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { checks, choose, gamePage, press, record, ROUTES, until } from "./page.mjs";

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
    await p.click("#tab-store a"); await until(() => tiles(p), "Zebra,Apple,Mine", "on sale first");
    assert.match(await p.locator("#rx-store .count").first().innerText(), /4 loaded: 3 on sale, 1 off sale, 1 owned/);
    await choose(p, "#rx-store", "Sale filter", "Off sale"); await until(() => tiles(p), "Old one", "off sale");
    await choose(p, "#rx-store", "Sale filter", "All"); await choose(p, "#rx-store", "Sort", "Price: low to high"); await until(() => tiles(p), "Zebra,Mine,Apple,Old one", "by price, no price last");
    await p.locator("#rx-store").getByRole("searchbox", { name: "Search game passes" }).fill("app"); await until(() => tiles(p), "Apple", "search"); assert.equal(asked.sent.length, 1, "one request for all of it");
  },
  async "Roblox's own cards"() {
    const p = await b.page("/games/500/x", gamePage({ store: CARDS }), { ...ROUTES, [PASSES]: passes() }); await p.click("#tab-store a");
    await until(() => tiles(p), "Mine", "only what Roblox does not show"); const theirs = p.locator(".store-cards > li");
    await choose(p, "#rx-store", "Sort", "Name: A to Z"); await until(() => theirs.evaluateAll((l) => l.sort((x, y) => x.style.order - y.style.order).map((x) => x.innerText.split("\n")[0]).join()), "Apple,Zebra", "sorted with CSS order");
    await p.locator("#rx-store").getByRole("searchbox", { name: "Search game passes" }).fill("zeb"); await until(() => theirs.evaluateAll((l) => l.filter((x) => x.offsetParent).length), 1, "searched");
    await b.set({ "store.passes": false, "store.spent": false }); await until(() => theirs.evaluateAll((l) => l.filter((x) => x.offsetParent && !x.style.order).length), 2, "off: as Roblox drew them");
    await b.set({ "store.passes": true, "store.spent": true });
  },
  async "developer products"() {
    const products = record({ developerProducts: [{ ProductId: 21, Name: "100 coins", PriceInRobux: 25, IsForSale: true, IconImageAssetId: 0, UniverseId: 7 }], nextPageCursor: null });
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: passes(), [PRODUCTS]: products }); await p.click("#tab-store a"); await until(() => tiles(p), /Zebra/, "passes"); assert.equal(products.sent.length, 0);
    await p.getByRole("button", { name: "Developer products" }).click(); await until(() => tiles(p), /100 coins/, "products");
  },
  async "what I spent"() {
    const spent = record((q, n) => n === 1 ? { json: { data: [buy(1, 100), buy(2, 50), buy(3, 999, { details: { name: "Elsewhere", place: { placeId: 8, universeId: 8 } } })], nextPageCursor: "two" } } : n === 2 ? { status: 500 } : { json: { data: [buy(2, 50), buy(4, 7)], nextPageCursor: null } });
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [PASSES]: passes(), [SPENT]: spent }); await p.click("#tab-store a"); await until(() => tiles(p), /Zebra/, "passes"); assert.equal(spent.sent.length, 0, "not before the click");
    await p.getByRole("button", { name: "Total I spent in this game" }).click(); const box = p.getByRole("region", { name: "Total I spent in this game" });
    await until(() => box.innerText(), /2 purchases in this game\. Roblox stopped answering\. So far: your last 3 purchases/, "a failed page keeps the total");
    await press(box.getByRole("button", { name: "Try again" })); await until(() => box.innerText(), /3 purchases in this game\. Read 4 purchases, back to .*\. That is your whole history/, "goes on, counts a repeat once");
    assert.match(await box.innerText(), /Sword[\s\S]*R\$ 100[\s\S]*Shield ×2[\s\S]*R\$ 57/); assert.equal(await box.locator("[data-rx-private=amounts]").count(), 1, "masked in streamer mode");
    assert.ok(spent.sent.every((s) => s.method === "GET" && /transactionType=Purchase&limit=100&sortOrder=Desc/.test(s.url)));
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
