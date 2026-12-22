// Our tabs and the order of all of them: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/games/tabs.browser.mjs
// Breaks if: two tabs are open at once, Back does not close ours, a link to #!/subplaces opens nothing, search or sort asks Roblox again, or the
// saved order loses a tab that is not on this page.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { badge, checks, gamePage, inside, press, record, ROUTES, until } from "./page.mjs";

const b = await openBrowser({ settings: { "games.tabOrder": true, "games.badgeTab": true } });
const place = (id, name, updated) => ({ id, universeId: 7, name, isRootPlace: id === 500, created: "2025-01-01T00:00:00Z", updated });
const PLACES = "https://develop.roblox.com/v2/universes/7/places*", OPEN = "#horizontal-tabs > li.active, .rbx-tab-content > .tab-pane.active";
const routes = (places) => ({ ...ROUTES, [PLACES]: places, "https://develop.roblox.com/v1/assets/latest-versions": { results: [{ assetId: 500, versionNumber: 42 }] } });
const list = () => record({ data: [place(501, "Arena", "2026-03-01T00:00:00Z"), place(500, "Lobby", "2026-01-01T00:00:00Z"), place(502, "Boss room", "2026-02-01T00:00:00Z")], nextPageCursor: null });
const order = (p) => p.locator("#horizontal-tabs > li").evaluateAll((l) => l.sort((x, y) => x.style.order - y.style.order).map((x) => x.id).join());
const open = (p) => p.locator(OPEN).evaluateAll((l) => l.map((x) => x.id).join());
await checks(b, {
  async subplaces() {
    const places = list(), p = await b.page("/games/500/x", gamePage(), routes(places));
    await p.waitForSelector("#tab-rx-subplaces"); assert.equal(places.sent.length, 0, "nothing before the tab opens");
    await p.click("#tab-rx-subplaces a"); await until(() => open(p), "tab-rx-subplaces,rx-subplaces", "one tab open"); await p.waitForTimeout(500); assert.deepEqual([await open(p), new URL(p.url()).hash], ["tab-rx-subplaces,rx-subplaces", "#!/subplaces"], "still open once Roblox's page has written the address too");
    const names = () => p.locator("#rx-subplaces b").allInnerTexts().then((x) => x.join());
    await until(names, "Lobby,Arena,Boss room", "main place first"); await until(() => inside(p, "#rx-subplaces"), /v42/, "version");
    await p.getByRole("searchbox", { name: "Search subplaces" }).fill("ro"); await until(names, "Boss room", "search");
    assert.equal(places.sent.length, 1, "search asks nothing");
    await p.goBack(); await until(() => open(p), "tab-about,about", "Back closes it");
    await p.click("#tab-rx-subplaces a"); await p.click("#tab-game-instances a"); await until(() => open(p), "tab-game-instances,game-instances", "Roblox's tab takes over");
  },
  async "a link to the tab, and Try again"() {
    const places = record((q, n) => n === 1 ? { status: 500 } : { json: { data: [place(500, "Lobby", null)], nextPageCursor: null } });
    const p = await b.page("/games/500/x#!/subplaces", gamePage(), routes(places));
    await press(p.getByRole("button", { name: "Try again" })); await until(async () => places.sent.length, 2, "asked again"); await until(() => p.locator("#rx-subplaces b").allInnerTexts().then(String), "Lobby", "after Try again");
  },
  async "tab order"() {
    const p = await b.page("/games/500/x", gamePage(), routes(list())); await p.waitForSelector("#tab-rx-subplaces");
    await p.evaluate(() => localStorage.setItem("rx.gameTabOrder", JSON.stringify(["tab-store", "tab-gone", "tab-about"]))); await p.reload(); await p.waitForSelector("#tab-rx-subplaces");
    await until(() => order(p), /^tab-store,tab-about,/, "saved order");
    await p.locator("#tab-store a").focus(); await p.keyboard.press("Shift+ArrowRight"); await until(() => order(p), /^tab-about,tab-store,/, "moved with the keyboard");
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("rx.gameTabOrder"))); assert.ok(saved.includes("tab-gone"), `a tab that is not here is kept: ${saved}`);
    await p.locator("#tab-store").dragTo(p.locator("#tab-about"), { targetPosition: { x: 3, y: 5 } }); await until(() => order(p), /^tab-store,tab-about,/, "moved with the mouse");
    assert.deepEqual(await p.locator("#horizontal-tabs > li").evaluateAll((l) => l.slice(0, 3).map((x) => x.id)), ["tab-about", "tab-store", "tab-game-instances"], "Roblox's nodes never move");
  },
  async "badges in their own tab"() {
    const p = await b.page("/games/500/x", gamePage(), { ...routes(list()), "https://badges.roblox.com/v1/universes/7/badges*": { data: [badge(1)], nextPageCursor: null } });
    await p.waitForSelector("#tab-rx-badges"); assert.equal(await p.locator(".game-badges-list").isVisible(), false, "not in About");
    await p.click("#tab-rx-badges a"); await until(() => p.locator(".game-badges-list").isVisible().then(String), "true", "in its tab"); assert.equal(await p.locator(".game-stat-container").isVisible(), false);
    await p.click("#tab-about a"); await until(() => p.locator(".game-stat-container").isVisible().then(String), "true", "About again");
  },
});
