// The badge list: node build.mjs --test && RX_OUT=dist-test node test/games/badges.browser.mjs
// Breaks if: a failed read dims badges, the "x of y" line claims a total it doesn't know, sorting or paging leaves Roblox's list on screen, or
// your own badges are read before you ask for the hidden ones.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { load } from "../kit.mjs";
import { badge, checks, choose, dress, gamePage, inside, PICTURES, pictures, press, record, ROUTES, shot, until } from "./page.mjs";

const b = await openBrowser(), many = Array.from({ length: 40 }, (_, i) => badge(i + 1));
const SIZE = (await load("features/games/logic/badges.ts")).PAGE_SIZE; // of one page
const DATES = "https://badges.roblox.com/v1/users/1/badges/awarded-dates*", LIST = "https://badges.roblox.com/v1/universes/7/badges*", MINE = "https://badges.roblox.com/v1/users/1/badges?*";
const show = async (html, routes) => { const p = await b.page("/games/500/x", html, routes); await p.locator(".game-badges-list").scrollIntoViewIfNeeded(); return p; };
// Roblox's own rules for these rows, as its style sheet had them on 2026-12-22: they are as exact as ours, so without them a tile only looks right here
const THEIRS = `.stack .stack-list .stack-row{margin:0 0 6px;padding:12px;position:relative}.stack .stack-list .stack-row::before,.stack .stack-list .stack-row::after{content:" ";display:table}.game-badges-list .badge-row .badge-image{display:inline-block;float:left;width:150px;text-align:center}
.game-badges-list .badge-row .badge-image .badge-image-container{width:150px;height:150px;float:none;display:block;margin:0 auto}.game-badges-list .badge-row .badge-image .badge-image-container>img{width:150px;height:150px}.game-badges-list .badge-row .badge-content{float:left;width:calc(100% - 150px)}
.game-badges-list .badge-row .badge-data-container{float:left;width:100%;padding:0 12px}.game-badges-list .badge-row .badge-data-container p{height:48px;margin:6px 0}.game-badges-list .badge-row .badge-stats-container{float:right;width:100%;margin:6px 0 0;padding:0 12px}
.game-badges-list .badge-row .badge-stats-container li{margin:0 0 6px;width:33.3%;float:left}.game-badges-list .badge-row .badge-stats-container li::before,.game-badges-list .badge-row .badge-stats-container li::after{content:" ";display:table}.game-badges-list .badge-row .badge-stats-container li .badge-stats-info{margin:6px 0 0;text-align:center}`;
const pick = (p, label) => choose(p, ".rx-bsort", "Sort badges", label);
const names = (p) => p.locator(".rx-sorted-list .badge-name").allInnerTexts();
await checks(b, {
  async "dates, dimming, compact numbers"() {
    const dates = record(ROUTES[DATES]), p = await show(gamePage().replace("</style>", "p{line-height:24px}</style>"), { ...ROUTES, [DATES]: dates }); // Roblox's rule for every p
    await until(() => p.locator(".rx-badge-earned").count(), 1, "one earned"); assert.match(await p.locator(".rx-badge-earned").innerText(), /You earned this: .*2026/);
    assert.equal(await p.locator(".rx-badge-unowned").count(), 2, "two dimmed"); assert.equal(dates.sent.length, 1, "one request for all rows");
    assert.match(await p.locator(".rx-badge-progress").innerText(), /You have 1 of 3 badges/);
    assert.equal(await p.locator('[data-rx-slot="games/badges"]').evaluate((e) => e.offsetHeight), 32, "the space kept for the line is its height: the badges never move");
    assert.equal(await p.locator(".badge-stats-info").first().innerText(), "0.3%"); assert.equal(await p.locator(".badge-stats-info").first().getAttribute("title"), "Impossible (0.3%)");
  },
  async "a failed read dims nothing"() {
    const p = await show(gamePage(), { ...ROUTES, [DATES]: () => ({ status: 500 }) }); await p.waitForTimeout(1500);
    assert.equal(await p.locator(".rx-badge-unowned, .rx-badge-earned, .rx-badge-progress").count(), 0);
    b.errors.splice(0, b.errors.length, ...b.errors.filter((e) => !/games\/badges ApiError: 500/.test(e))); // the refusal above
  },
  async "list and grid, with sort, dates and progress"() {
    for (const light of [true, false]) {
      const p = await show(dress(gamePage({ badges: [1, 2, 3, 4, 5, 6] }).replace("</style>", THEIRS + "</style>"), light), { ...ROUTES, ...PICTURES, [LIST]: { data: many, nextPageCursor: null } }), columns = (at) => p.locator(at).evaluate((e) => new Set([...e.children].map((x) => Math.round(x.getBoundingClientRect().x))).size); await pictures(p);
      const head = p.locator(".game-badges-list > .container-header"), view = head.getByText("Grid", { exact: true }), menu = head.getByRole("button", { name: "Sort badges" }); await view.waitFor(); await menu.waitFor(); await p.locator(".rx-badge-progress").waitFor();
      const [h2, sort, grid] = [await head.locator("h2").boundingBox(), await menu.boundingBox(), await view.boundingBox()]; assert.ok(h2.x < sort.x && sort.x + sort.width <= grid.x, "title, sort, view: one row, one order");
      assert.equal(await columns(".game-badges-list > ul.stack-list"), 1, "a list first"); await press(view); await until(() => columns(".game-badges-list > ul.stack-list").then((n) => String(n > 2)), "true", "a grid"); await shot(p, `badges-grid-${light ? "light" : "dark"}`, { fullPage: true });
      await pick(p, "Easiest"); await until(() => columns(".rx-sorted-list ul.stack-list >> nth=-1").then((n) => String(n > 2)), "true", "the sorted list too");
      assert.deepEqual(await p.locator(".rx-sorted-list .badge-row >> nth=0").evaluate((r) => { const at = (s) => r.querySelector(s).getBoundingClientRect(), box = at(".badge-image"), pic = at(".rx-pic"), [a, z] = [at(".badge-stats-container > li > :first-child"), at(".badge-stats-container > li > :last-child")]; return [pic.width, pic.height, box.width, Math.abs(a.y - z.y) < 2 && a.right <= z.left]; }), [96, 96, 96, true], "the picture fills its box and no more; a number stands beside its label"); if (!light) await shot(p, "badges-sorted-dark", { fullPage: true });
      await p.reload(); await p.locator(".game-badges-list").scrollIntoViewIfNeeded(); await until(() => p.locator(".game-badges-list[data-rx-grid]").count(), 1, "remembered");
      await b.set({ "games.badgeSort": false }); await until(() => menu.count(), 0, "sort off"); assert.ok(await view.isVisible(), "the view stays"); await b.set({ "games.badgeGrid": false }); await until(() => p.locator(".game-badges-list[data-rx-grid]").count(), 0, "off: as Roblox drew it");
      await b.set({ "games.badgeSort": true, "games.badgeGrid": true }); await p.evaluate(() => localStorage.clear());
    }
  },
  async "a refused badge is not asked for again"() { // breaks if: a setting or an answer sends the ids once more that Roblox just refused
    const dates = record((q) => new URL(q.url()).searchParams.get("badgeIds").split(",").length > 3 ? { status: 400 } : { json: { data: [{ badgeId: 1, awardedDate: "2026-01-02T03:04:05Z" }] } }), p = await show(gamePage(), { ...ROUTES, [LIST]: { data: many, nextPageCursor: null }, [DATES]: dates });
    await until(() => p.locator(".rx-badge-earned").count(), 1, "the first rows"); await pick(p, "Easiest"); await until(async () => dates.sent.length > 1 && (await names(p)).length, SIZE, "sorted, and asked for"); await p.waitForTimeout(400); const n = dates.sent.length;
    await b.set({ "games.badgeDate": false }); await until(() => p.locator(".game-badges-list > ul.stack-list .rx-badge-earned").count(), 0, "dates off"); await p.waitForTimeout(400); assert.equal(dates.sent.length, n); await b.set({ "games.badgeDate": true });
    b.errors.splice(0, b.errors.length, ...b.errors.filter((e) => !/games\/badges ApiError: 400/.test(e))); // the refusal above
  },
  async "sort and pages"() {
    const p = await show(gamePage(), { ...ROUTES, [LIST]: { data: many, nextPageCursor: null } });
    await pick(p, "Easiest"); await until(() => names(p).then((x) => `${x.length} ${x[0]}`), `${SIZE} Badge 40`, "first page");
    assert.equal(await p.locator(".game-badges-list > ul.stack-list").isVisible(), false, "Roblox's list is hidden");
    await until(() => p.locator(".rx-badge-progress").innerText(), /of 40 badges/, "the line speaks about the sorted list");
    await p.locator(".rx-bmore").getByRole("button", { name: "Next" }).click(); await until(() => names(p).then((x) => x[0]), `Badge ${40 - SIZE}`, "second page"); assert.match(await inside(p, ".rx-bmore"), new RegExp(`(?<!\\d)2\\D+${Math.ceil(40 / SIZE)}(?!\\d)`));
    await p.reload(); await p.locator(".game-badges-list").scrollIntoViewIfNeeded(); await until(() => names(p).then((x) => x[0]), "Badge 40", "remembered after a reload");
    await pick(p, "Roblox order"); await until(() => p.locator(".game-badges-list > ul.stack-list").isVisible().then(String), "true", "Roblox's list back"); await until(() => names(p).then((x) => x.length), 0, "ours has left");
  },
  async "a failed sort says so"() {
    const p = await show(gamePage(), { ...ROUTES, [LIST]: record((q, n) => n === 1 ? { status: 400 } : { json: { data: many, nextPageCursor: null } }) });
    await pick(p, "Name: A to Z"); await until(() => p.locator(".rx-bsort").getByRole("button", { name: "Try again" }).count(), 1, "message"); assert.equal(await p.locator(".game-badges-list > ul.stack-list").isVisible(), true);
    await press(p.locator(".rx-bsort").getByRole("button", { name: "Try again" })); await until(() => names(p).then((x) => x.length), SIZE, "after Try again");
  },
  async "hidden badges"() {
    const mine = record({ data: [badge(1), badge(77, { enabled: false }), badge(78, { awarder: { id: 999, type: "Place" } })], nextPageCursor: null });
    const p = await show(gamePage(), { ...ROUTES, [MINE]: mine, "https://develop.roblox.com/v2/universes/7/places*": { data: [{ id: 500, universeId: 7, name: "Lobby" }], nextPageCursor: null } });
    const go = p.locator("#rx-hb").getByRole("button"); await go.waitFor(); assert.equal(mine.sent.length, 0, "nothing before the click");
    await go.click(); await until(() => p.locator("#rx-hb a b").allInnerTexts().then(String), "Badge 77", "only this game's, not in its list"); assert.match(await inside(p, "#rx-hb"), /disabled/i);
  },
});
