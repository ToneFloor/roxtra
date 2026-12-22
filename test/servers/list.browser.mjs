// The server list, quick join, dice and play mode in the built extension:  node build.mjs && node test/servers/list.browser.mjs
// Breaks if: something is asked before the tab opens, sorting asks again, one press asks twice, a script-made click launches, or Play does nothing.
import { openBrowser } from "../browser.mjs";
import { catchLaunches, checker, foreign, gamePage, ME, ours, PLACE, press, roblox, soon, target } from "./mock.mjs";

const { check, end } = checker(), shots = process.env.RX_SHOTS;
const b = await openBrowser({ settings: {} });
try {
  const launched = await catchLaunches(b.ctx), r = roblox(), now = Date.now();
  await b.ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  await b.worker.evaluate((d) => chrome.storage.local.set(d), { [`roxtra.servers.recent@${ME}`]: { [PLACE]: [{ id: "gone", t: now - 300_000 }, { id: "a09", t: now - 1_200_000 }] }, "roxtra.servers.recent@888": { [PLACE]: [{ id: "a07", t: now }] } });
  const page = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes);
  const ids = () => page.locator("#rx-list > li:not([data-rx-leaving])").evaluateAll((l) => l.map((e) => e.dataset.id));
  const text = (sel) => page.locator(sel).first().textContent(), last = () => target(launched.at(-1));

  await page.waitForSelector("#rx-quick-chev");
  check("the dice and the arrow stand in Roblox's own Play box", await page.evaluate(() => [...document.querySelector("#game-details-play-button-container").children].map((e) => e.id).join()) === "rbx-play,rx-quick-rand,rx-quick-chev");
  check("nothing is asked before the tab opens", r.calls.length === 0, r.calls);
  await page.evaluate(() => { document.querySelector("#rx-quick-rand").click(); document.querySelector("#rx-quick-chev").click(); });
  await page.waitForTimeout(300);
  check("script-made clicks do nothing", r.calls.length === 0 && launched.length === 0 && await page.locator("#rx-quick").count() === 0);

  await page.click("#tab"); await page.waitForSelector("#rx-list > li"); await page.waitForSelector("#rx-friends > li");
  check("opening it: one list and one friends request", r.count("/servers/Public") === 1 && r.count("/servers/Friend") === 1, r.calls);
  check("Roblox's own list is hidden", await page.locator("#rbx-public-running-games").isHidden());
  check("24 cards, fewest players first", (await ids()).length === 24 && (await ids())[0] === "a00", await ids());
  check("the friends' server is marked, the other one has a shortcut", /Ann, ben/.test(await text('#rx-list [data-id="a05"] .rx-fr')) && /cat/.test(await text("#rx-friends")));
  check("a laggy server says so", /Laggy/.test(await text('#rx-list [data-id="a01"] .rx-chips')));
  await page.waitForFunction(() => document.querySelector("#rx-servers").shadowRoot.querySelector('[data-id="a02"] [data-tok] img')?.naturalWidth > 0, null, { timeout: 4000 }).catch(() => {});
  check("faces arrive", await page.locator('#rx-list [data-id="a02"] img').count() === 2);
  if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/servers-list.png`, fullPage: true }); }

  await page.click("#rx-sort"); await press(page.getByRole("option", { name: "Best ping" }));
  const rising = (l) => l.length > 1 && l.every((p, i) => !i || l[i - 1] <= p), pings = await soon(() => page.locator("#rx-list > li:not([data-rx-leaving]) .rx-ping").evaluateAll((l) => l.map((e) => parseInt(e.textContent))), rising);
  check("best ping sorts what is loaded, without a request", rising(pings) && r.count("/servers/Public") === 1, pings);
  await page.click("#rx-sort"); await press(page.getByRole("option", { name: "Fewest players" }));
  await page.click("#rx-filters"); await press(page.locator("#rx-hide-laggy")); await page.fill("#rx-min", "2"); await page.fill("#rx-max", "4");
  const few = await soon(ids, (l) => l.join() === "a02,a03"); check("filters: 2 to 4 players and not laggy", few.join() === "a02,a03", few);
  if (shots) await page.screenshot({ path: `${shots}/servers-filters.png` });
  await page.fill("#rx-min", "9");
  const why = /Min is above max/; check("min above max says why", why.test(await soon(() => text("#rx-servers .k-em"), (t) => why.test(t))));
  check("Filter is lit while one is on", await page.locator("#rx-filters").getAttribute("aria-pressed") === "true");
  await page.getByRole("button", { name: "Clear filters" }).click(); await soon(ids, (l) => l.length === 24); await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  await page.click("#rx-more");
  check("Load more first shows what is loaded", (await soon(ids, (l) => l.length === 30)).length === 30 && r.count("/servers/Public") === 1);
  await page.click("#rx-more");
  check("then it asks for the next page, once", (await soon(ids, (l) => l.length === 34)).length === 34 && r.count("cursor=p2") === 1, r.calls);

  await page.getByRole("button", { name: /Recent servers/ }).click(); await page.waitForTimeout(400);
  check("recent: only this account's, Rejoin only when it is loaded", await page.locator("#rx-recent > li").count() === 2 && await page.locator('#rx-recent [data-id="a09"] a').count() === 1 && await page.locator('#rx-recent [data-id="gone"] a').count() === 0);

  await page.locator('#rx-list [data-id="a05"] a.rx-join').dblclick(); await soon(() => launched.length, (n) => n > 0); await page.waitForTimeout(800);
  check("Join opens that server once, also on a double click", launched.length === 1 && last() === "server a05", launched.map(target));
  const kept = await b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], `roxtra.servers.recent@${ME}`);
  check("and is remembered for this account", kept[PLACE][0].id === "a05" && kept[PLACE].length === 3, kept);
  if (shots) await page.screenshot({ path: `${shots}/servers-notice.png` });

  await page.click("#rx-quick-chev"); await page.waitForSelector("#rx-q-small"); await page.waitForTimeout(2100);
  if (shots) await page.screenshot({ path: `${shots}/servers-menu.png` });
  await page.click("#rx-q-small"); await soon(last, (t) => t === "server a00");
  check("Smallest is answered from the loaded list", last() === "server a00" && r.count("/servers/Public") === 2, launched.map(target));
  await page.click("#rx-q-full"); await soon(last, (t) => t === "server o01");
  check("Fullest asks once for servers with room, and takes the healthy one", last() === "server o01" && r.count("excludeFullGames=true") === 1, launched.map(target));
  await page.fill("#rx-quick input", "33"); await page.keyboard.press("Enter"); await soon(last, (t) => t === "server b02");
  check("Emptiest with at least 33", last() === "server b02", launched.map(target));
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  check("Esc closes the menu, the focus goes back to the arrow", await page.evaluate(() => document.activeElement?.id) === "rx-quick-chev");

  r.state.limit = true; await page.click("#rx-refresh"); await soon(() => text("#rx-servers .rx-msg"), (t) => /Try again in/.test(t));
  const n = r.count("/servers/Public");
  check("rate limited: a countdown, and the buttons wait", /Try again in \ds/.test(await text("#rx-servers .rx-msg")) && await page.locator("#rx-refresh").isDisabled() && await page.locator("#rx-quick-rand").isDisabled());
  await soon(() => r.count("/servers/Public"), (c) => c > n); await page.waitForTimeout(3000); await soon(() => page.locator("#rx-refresh").isEnabled(), Boolean); await page.waitForTimeout(1500);
  check("one try by itself after the countdown, no more, and the buttons come back", r.count("/servers/Public") === n + 1 && await page.locator("#rx-refresh").isEnabled() && await page.locator("#rx-quick-rand").isEnabled());
  await b.set({ "servers.randomButton": false }); await page.waitForTimeout(500);
  check("the dice goes without a reload", await page.locator("#rx-quick-rand").count() === 0);
  await page.close();

  // Roblox does not answer: a button to ask again, not only a line
  r.state.down = true; r.state.limit = false;
  const down = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes);
  await down.click("#tab"); await down.locator("#rx-servers .k-fa").getByText("Couldn't load the servers.").waitFor(); r.state.down = false;
  await press(down.locator("#rx-servers .k-fa").getByRole("button", { name: "Try again" })); await down.waitForSelector("#rx-list > li");
  check("Try again brings the servers, and the message goes", !await down.locator("#rx-servers .k-fa").isVisible()); await down.close();
  b.errors.splice(0, b.errors.length, ...b.errors.filter((e) => !/status of 500/.test(e))); // the refusal above

  // Play mode: the user's rule, and Roblox's pick when there is no server to find
  await b.set({ "servers.joinMode": "smallest" }); r.state.limit = false; launched.length = 0;
  const two = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes);
  await two.waitForSelector("#rx-quick-chev"); await two.waitForTimeout(300);
  await two.click("#rbx-play"); await soon(() => launched.length, (n) => n > 0); await two.waitForTimeout(500);
  check("Play joins the smallest server", target(launched[0]) === "server a00" && launched.length === 1, launched.map(target));
  await two.close(); launched.length = 0; r.state.limit = true;
  const three = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes);
  await three.waitForSelector("#rx-quick-chev"); await three.waitForTimeout(300);
  await three.click("#rbx-play"); await soon(() => launched.length, (n) => n > 0);
  check("rate limited: Play still plays", target(launched[0]) === `public ${PLACE}`, launched.map(target));
  await three.close(); launched.length = 0;
  const four = await b.page(`/games/${PLACE}/Tower`, gamePage({ play: '<button type="button" class="btn-common-play-game-lg" id="rbx-play"><span class="icon-robux-white"></span>250</button>' }), r.routes);
  await four.waitForSelector("#rx-quick-chev"); await four.waitForTimeout(300);
  await four.click("#rbx-play"); await four.waitForTimeout(500);
  check("a Buy button stays Roblox's", launched.length === 0, launched.map(target));
  check("no other request of ours, no page errors", !ours(b).length && !b.errors.filter((e) => !foreign(e)).length, { leaks: ours(b), errors: b.errors });
} finally { await b.close(); end(); }
