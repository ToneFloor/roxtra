// The badge list: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/games/badges.browser.mjs
// Breaks if: a failed read dims badges, the "x of y" line claims a total it doesn't know, sorting or paging leaves Roblox's list on screen, or
// your own badges are read before you ask for the hidden ones.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { badge, checks, gamePage, record, ROUTES, until } from "./page.mjs";

const b = await openBrowser(), many = Array.from({ length: 40 }, (_, i) => badge(i + 1));
const DATES = "https://badges.roblox.com/v1/users/1/badges/awarded-dates*", LIST = "https://badges.roblox.com/v1/universes/7/badges*", MINE = "https://badges.roblox.com/v1/users/1/badges?*";
const show = async (html, routes) => { const p = await b.page("/games/500/x", html, routes); await p.locator(".game-badges-list").scrollIntoViewIfNeeded(); return p; };
const pick = async (p, label) => { await p.locator(".rx-bsort").getByRole("combobox").or(p.locator(".rx-bsort button")).first().click(); await p.getByRole("option", { name: label }).or(p.getByRole("menuitemradio", { name: label })).first().click(); };
const names = (p) => p.locator(".rx-sorted-list .badge-name").allInnerTexts();
await checks(b, {
  async "dates, dimming, compact numbers"() {
    const dates = record(ROUTES[DATES]), p = await show(gamePage(), { ...ROUTES, [DATES]: dates });
    await until(() => p.locator(".rx-badge-earned").count(), 1, "one earned"); assert.match(await p.locator(".rx-badge-earned").innerText(), /You earned this: .*2026/);
    assert.equal(await p.locator(".rx-badge-unowned").count(), 2, "two dimmed"); assert.equal(dates.sent.length, 1, "one request for all rows");
    assert.match(await p.locator(".rx-badge-progress").innerText(), /You have 1 of 3 badges/);
    assert.equal(await p.locator(".badge-stats-info").first().innerText(), "0.3%"); assert.equal(await p.locator(".badge-stats-info").first().getAttribute("title"), "Impossible (0.3%)");
  },
  async "a failed read dims nothing"() {
    const p = await show(gamePage(), { ...ROUTES, [DATES]: () => ({ status: 500 }) }); await p.waitForTimeout(1500);
    assert.equal(await p.locator(".rx-badge-unowned, .rx-badge-earned, .rx-badge-progress").count(), 0);
  },
  async "sort and pages"() {
    const p = await show(gamePage(), { ...ROUTES, [LIST]: { data: many, nextPageCursor: null } });
    await pick(p, "Easiest"); await until(() => names(p).then((x) => `${x.length} ${x[0]}`), "15 Badge 40", "first page");
    assert.equal(await p.locator(".game-badges-list > ul.stack-list").isVisible(), false, "Roblox's list is hidden");
    await until(() => p.locator(".rx-badge-progress").innerText(), /of 40 badges/, "the line speaks about the sorted list");
    await p.locator(".rx-bmore").getByRole("button", { name: "Next" }).click(); await until(() => names(p).then((x) => x[0]), "Badge 25", "second page"); assert.match(await p.locator(".rx-bmore").innerText(), /Page 2 of 3/);
    await p.reload(); await p.locator(".game-badges-list").scrollIntoViewIfNeeded(); await until(() => names(p).then((x) => x[0]), "Badge 40", "remembered after a reload");
    await pick(p, "Default order"); await until(() => p.locator(".game-badges-list > ul.stack-list").isVisible().then(String), "true", "Roblox's list back"); assert.equal((await names(p)).length, 0);
  },
  async "a failed sort says so"() {
    const p = await show(gamePage(), { ...ROUTES, [LIST]: record((q, n) => n === 1 ? { status: 500 } : { json: { data: many, nextPageCursor: null } }) });
    await pick(p, "Name (A-Z)"); await until(() => p.locator(".rx-bsort").innerText(), /Couldn't load all badges/, "message"); assert.equal(await p.locator(".game-badges-list > ul.stack-list").isVisible(), true);
    await p.locator(".rx-bsort").getByRole("button", { name: "Retry" }).click(); await until(() => names(p).then((x) => x.length), 15, "after Retry");
  },
  async "hidden badges"() {
    const mine = record({ data: [badge(1), badge(77, { enabled: false }), badge(78, { awarder: { id: 999, type: "Place" } })], nextPageCursor: null });
    const p = await show(gamePage(), { ...ROUTES, [MINE]: mine, "https://develop.roblox.com/v2/universes/7/places*": { data: [{ id: 500, universeId: 7, name: "Lobby" }], nextPageCursor: null } });
    const go = p.getByRole("button", { name: "Find hidden badges I earned" }); await go.waitFor(); assert.equal(mine.sent.length, 0, "nothing before the click");
    await go.click(); await until(() => p.locator("#rx-hb a b").allInnerTexts().then(String), "Badge 77", "only this game's, not in its list"); assert.match(await p.locator("#rx-hb").innerText(), /Disabled by the experience/);
  },
});
