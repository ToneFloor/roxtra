// Passes of games and pages Roblox does not open: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/games/closed.browser.mjs (SHOTS=<folder>)
// Breaks if: an off-sale pass shows a price, something can be bought here, the passes come before the card about the game, an unreadable record draws an empty
// card, or a pass page that works gets a card.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { checks, dress, PICTURES, pictures, record, ROUTES, shot, until } from "./page.mjs";

const b = await openBrowser(), page = (body) => `<!doctype html><html><head><title>x</title><meta name="user-data" data-userid="1" data-name="me"><style></style></head><body class="rbx-body dark-theme"><div id="content">${body}</div></body></html>`;
const SHELL = page(`<div id="game-detail-meta-data" data-universe-id="9" data-place-id="600"></div><div id="game-details-unavailable-container"><div class="flex flex-col items-center" style="display:flex;flex-direction:column;align-items:center"><p>This experience is not available.</p></div></div>`);
const PASSES = "https://apis.roblox.com/game-passes/v1/universes/9/game-passes*", INFO = "https://apis.roblox.com/game-passes/v1/game-passes/6/product-info", pass = (id, name, price) => ({ id, displayName: name, isForSale: price !== null, price, displayIconImageAssetId: 3 });
const routes = { ...ROUTES, ...PICTURES, "https://apis.roblox.com/universes/v1/places/600/universe": { universeId: 9 }, "https://games.roblox.com/v1/games?universeIds=9": { data: [{ id: 9, name: "Hidden Place", creator: { id: 4, name: "Maker", type: "User" }, rootPlaceId: 600, visits: 12 }] }, "https://games.roblox.com/v1/games/multiget-playability-status*": [{ universeId: 9, isPlayable: false, playabilityStatus: "ContextualPlayabilityUnrated" }],
  [PASSES]: { gamePasses: [pass(6, "VIP", 100), pass(7, "Old one", null), pass(8, "Double coins", 0)], nextPageToken: "" }, [INFO]: { TargetId: 6, Name: "VIP", Description: "Gold name and a private room.", PriceInRobux: 100, IsForSale: false, IconImageAssetId: 3, Creator: { Name: "Maker", CreatorTargetId: 4, CreatorType: "User" } } };
const go = async (at, html, over = {}, light = false) => { const p = await b.page(at, dress(html, light), { ...routes, ...over }); await pictures(p); return p; };
const ERROR = page(`<div class="request-error-page-content"><h3>Page cannot be found or no longer exists</h3></div>`);
await checks(b, {
  async "a game that is closed"() {
    for (const light of [false, true]) {
      const p = await go("/games/600/x", SHELL, {}, light), box = p.locator('section[aria-label="Passes"]'); await until(() => box.locator(".in b").allInnerTexts().then(String), "VIP,Old one,Double coins", "its passes"); await p.locator("#rx-restricted").waitFor();
      assert.deepEqual(await box.locator(".price").allInnerTexts(), ["R$ 100", "Off sale", "Free"]); assert.equal(await box.getByRole("button").count(), 0, "nothing to buy");
      assert.ok((await p.locator("#rx-restricted").boundingBox()).y < (await box.boundingBox()).y, "under the card about the game"); await shot(p, `closed-game-${light ? "light" : "dark"}`);
    }
    await b.set({ "games.restrictedPasses": false }); const p = await go("/games/600/x", SHELL); await p.locator("#rx-restricted").waitFor(); await p.waitForTimeout(400); assert.equal(await p.locator('section[aria-label="Passes"]').count(), 0, "off"); await b.set({ "games.restrictedPasses": true });
  },
  async "a pass page with an error"() {
    const p = await go("/game-pass/6/VIP", ERROR), box = p.locator("#rx-closed-pass"); await box.waitFor(); const text = await box.locator(".rx").innerText();
    assert.match(text, /Creator\s+Maker/); assert.match(text, /Off sale/); assert.doesNotMatch(text, /R\$/); await shot(p, "closed-pass-dark");
  },
  async "no record, and a page that works"() {
    let asked = record({ errors: [{ code: 1 }] }), p = await go("/game-pass/6/VIP", ERROR, { [INFO]: asked }); await until(async () => asked.sent.length, 1, "asked"); await p.waitForTimeout(300); assert.equal(await p.locator("#rx-closed-pass").count(), 0, "no empty card");
    asked = record({}); p = await go("/game-pass/6/VIP", page("<h1>VIP</h1>"), { [INFO]: asked }); await p.waitForTimeout(800); assert.equal(asked.sent.length, 0);
  },
});
