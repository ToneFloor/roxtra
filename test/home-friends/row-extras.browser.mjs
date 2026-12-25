// Arrows on the friends row, Continue after playing, and quick privacy's two doors: node build.mjs --test && RX_OUT=dist-test node test/home-friends/row-extras.browser.mjs
// Breaks if: an arrow stays where there is no more, a scrollbar shows beside them, a tile or the page moves when they come, Continue answers from an old
// copy, or Home and the top bar disagree about your privacy.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { closeWelcome } from "../discover-chat/world.mjs";
import { press, until } from "../look/page.mjs";
import { homePage, homeRoutes } from "./mocks.mjs";

const SHOTS = process.env.SHOTS ?? "test/shots/topbar", PRIVACY = "https://apis.roblox.com/user-settings-api/v1/user-settings", options = (l) => l.map((optionValue) => ({ option: { optionValue } }));
const b = await openBrowser({ settings: { "peek.enabled": false, "home.friendsArrows": true, "home.privacy": true, "bar.privacy": true } });
const log = [], posts = [], game = (id, name) => ({ universeId: id, rootPlaceId: id * 100, name });
let recent = [game(3, "Gamma"), game(1, "Alpha")];
const friends = Array.from({ length: 24 }, (_, i) => [200 + i, `user${i}`, `Friend ${i + 1}`]);
const routes = homeRoutes(log, {
  "https://apis.roblox.com/search-landing-page-api/v1*": () => { log.push("recent"); return { json: { sorts: [{ sortId: "RecentlyVisited", games: recent }] } }; },
  [`${PRIVACY}/settings-and-options`]: { whoCanJoinMeInExperiences: { currentValue: "Friends", options: options(["All", "Friends", "NoOne"]) }, whoCanSeeMyOnlineStatus: { currentValue: "AllUsers", options: options(["AllUsers", "Friends", "NoOne"]) } },
  [PRIVACY]: (q) => { posts.push(JSON.parse(q.postData())); return { json: {} }; },
  "https://*": () => ({ json: { data: [] } }),
});
const page = (mode) => homePage({ friends }).replace("dark-theme", `${mode}-theme`).replace("<body", `${mode === "light" ? "<style>body.light-theme{background:#fff!important;color:#202227!important}</style>" : ""}<body`)
  .replace('<div class="content">', '<div id="header" style="position:fixed;inset:0 0 auto 0;height:40px;z-index:9"><ul class="nav rbx-navbar-icon-group" style="float:right;display:flex;list-style:none;margin:0"><li class="age-bracket-label">Mika</li></ul></div><div class="content" style="padding-top:44px">');
const names = [], step = async (name, run) => { try { await run(); console.log(`ok   ${name}`); } catch (e) { names.push(name); console.log(`FAIL ${name}\n     ${String(e?.stack ?? e).split("\n").slice(0, 8).join("\n     ")}`); } };
const LIST = ".friends-carousel-list-container-not-full", shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/${name}.png` }); } };
try {
  await closeWelcome(b.ctx);
  let p = await b.page("/home", page("dark"), routes);
  const next = () => p.getByRole("button", { name: "More friends" }), back = () => p.getByRole("button", { name: "Back", exact: true }), left = () => p.$eval(LIST, (l) => l.scrollLeft);
  await step("arrows only where there is more, no scrollbar, clear of the pins", async () => {
    await next().waitFor(); assert.equal(await back().count(), 0, "nothing before the first friend");
    const row = await p.$eval(LIST, (l) => ({ bar: getComputedStyle(l).scrollbarWidth, extra: l.offsetHeight - l.clientHeight }));
    assert.deepEqual(row, { bar: "none", extra: 0 });
    const a = await next().boundingBox(), pin = await p.locator(".rx-pin").first().boundingBox();
    assert.ok(!pin || a.y >= pin.y + pin.height, "an arrow never lies on a pin");
    await p.hover(LIST); await shot(p, "arrows-dark");
    await next().click(); await back().waitFor(); await until(async () => await left() > 100, true, "moved");
    /** Whole tiles in the row once it is still, how many are cut, and the last one's number. */
    const tiles = () => p.$eval(LIST, async (l) => {
      for (let same = 0, was = NaN; same < 12; await new Promise(requestAnimationFrame)) { same = l.scrollLeft === was ? same + 1 : 0; was = l.scrollLeft; }
      const box = l.getBoundingClientRect(), all = [...l.children].map((c) => c.getBoundingClientRect()), whole = all.filter((c) => c.left >= box.left - 1 && c.right <= box.right + 1);
      return { whole: whole.length, cut: all.filter((c) => c.right > box.left + 1 && c.left < box.right - 1).length - whole.length, last: all.indexOf(whole.at(-1)) + 1, of: all.length, free: Math.round(box.right - whole.at(-1).right) + 0 };
    });
    let now = await tiles(), presses = 1; const most = Math.ceil((now.of - now.whole) / now.whole);
    for (; await next().count() && presses < 9; now = await tiles()) { assert.deepEqual([now.cut, now.free], [0, 0], "whole tiles fill the row"); await next().click(); presses++; await tiles(); await p.waitForTimeout(250); }
    assert.deepEqual([now.cut, now.free, now.last, presses], [0, 0, now.of, most], "the last friend at the right edge, in the fewest presses");
    assert.equal(await next().count(), 0, "gone at the end"); await shot(p, "arrows-end-dark");
    // Roblox itself draws only those that fit, so each of these must make it draw the rest
    const lines = () => p.$eval(LIST, (l) => { const box = l.getBoundingClientRect(), all = [...l.children].map((c) => c.getBoundingClientRect()); return { drawn: all.length, lines: new Set(all.map((c) => Math.round(c.top))).size, seen: all.filter((c) => c.right <= box.right + 1 && c.bottom <= box.bottom + 1).length }; });
    await b.set({ "home.rows": "2" }); await until(() => p.locator("[data-rx-arrows]").count(), 0, "two rows have their own shape");
    await until(async () => { const l = await lines(); return l.drawn === now.of && l.lines === 2; }, true, "every friend, in two rows");
    await b.set({ "home.rows": "wrap" }); await until(async () => { const l = await lines(); return l.lines > 2 && l.seen === now.of; }, true, "every friend is in sight");
    await b.set({ "home.rows": "1" }); await until(() => p.locator("[data-rx-arrows]").count(), 1, "back");
  });
  await step("Home and the top bar say the same", async () => {
    const home = p.locator('[data-rx="privacy"]'), bar = p.locator('li.rx-bar[data-rx-key="bar:privacy"]');
    await home.scrollIntoViewIfNeeded(); await bar.locator("button").first().click();
    await bar.getByRole("button", { name: "Who sees me online: Everyone" }).waitFor();
    await home.getByRole("button", { name: "Who sees me online: Everyone" }).waitFor();
    await press(bar.getByRole("button", { name: "Who can join me: Friends" }));
    await press(bar.getByText("No one", { exact: true }));
    const yes = p.getByRole("button", { name: "Change", exact: true }); await until(() => yes.isEnabled(), true, "awake"); await yes.click();
    await home.getByRole("button", { name: "Who can join me: No one" }).waitFor();
    assert.deepEqual(posts, [{ whoCanJoinMeInExperiences: "NoOne" }]);
    await p.keyboard.press("Escape");
  });
  await step("back from a game: Continue is asked anew and moves", async () => {
    await p.locator("#Continue").scrollIntoViewIfNeeded();
    const focus = async () => { await p.waitForTimeout(1600); await p.evaluate(() => { dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); }); };
    const first = () => p.$$eval("#Continue>*", (cs) => cs.filter((c) => c.offsetWidth).sort((x, y) => x.getBoundingClientRect().x - y.getBoundingClientRect().x)[0].querySelector(".text-title-medium").textContent);
    await until(first, "Gamma", "the last answer"); let before = log.filter((l) => l === "recent").length;
    recent = [game(1, "Alpha"), game(3, "Gamma")];
    await p.waitForTimeout(1600); await p.evaluate(() => { for (const e of ["blur", "focus", "focus"]) dispatchEvent(new Event(e)); });
    await until(first, "Alpha", "the new one"); assert.equal(log.filter((l) => l === "recent").length, before + 1, "one request for two events");
    recent = []; await focus();
    await until(() => log.filter((l) => l === "recent").length > before + 1, true, "asked, and the answer has no list"); await p.waitForTimeout(300); assert.equal(await first(), "Alpha", "the order stays meanwhile");
    recent = [game(3, "Gamma"), game(1, "Alpha")]; await focus(); await until(first, "Gamma", "the next answer brings it"); before = log.filter((l) => l === "recent").length - 1;
    await b.set({ "home.continueRefresh": false }); await focus(); await p.waitForTimeout(300);
    assert.equal(log.filter((l) => l === "recent").length, before + 1, "off: nothing");
  });
  await step("light, and off leaves nothing", async () => {
    await p.close(); p = await b.page("/home", page("light"), routes);
    await next().waitFor(); await p.hover(LIST); await shot(p, "arrows-light");
    await b.set({ "home.friendsArrows": false }); await until(() => p.locator("[data-rx-arrows],[data-rx-line]").count(), 0, "gone");
    await until(() => next().count(), 0, "no arrow");
  });
  const bad = b.errors.filter((e) => /TypeError|ReferenceError/i.test(e));
  if (bad.length) { names.push("console"); console.log("FAIL console", bad.slice(0, 5)); }
} finally { await b.close(); }
console.log(names.length ? `${names.length} failed` : "all passed");
process.exitCode = names.length ? 1 : 0;
