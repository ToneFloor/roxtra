// The server list, quick join, dice and play mode in the built extension:  node build.mjs && node test/servers/list.browser.mjs
// Breaks if: something is asked before the tab opens, sorting asks again, one press asks twice, a script-made click launches, Play does nothing, a friend's row blinks or stands beside
// Roblox's own, or the page jumps while you scroll, because the height kept for a card is not a card's.
import { openBrowser } from "../browser.mjs";
import { cardHeights, catchLaunches, checker, foreign, gamePage, ME, ours, PLACE, press, roblox, soon, target } from "./mock.mjs";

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
  const tall = await cardHeights(page); check("the height kept for a card is a card's", tall[0] === tall[1], tall);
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
  check("rate limited: a countdown, and the buttons wait", /Try again in \d seconds?\./.test(await text("#rx-servers .rx-msg")) && await page.locator("#rx-refresh").isDisabled() && await page.locator("#rx-quick-rand").isDisabled());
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

  // friends: switched on while the list is there, and more of them than fit
  await b.set({ "servers.friends": false });
  const crowd = roblox({ "https://games.roblox.com/v1/games/*/servers/Friend*": (q) => { crowd.calls.push(q.url()); return { json: { data: Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, maxPlayers: 12, playing: crowd.playing ?? 3, fps: 60, ping: 60, playerTokens: [], players: [{ id: 20 + i, name: `pal${i}` }] })) } }; } });
  await b.worker.evaluate((d) => chrome.storage.local.set(d), { [`roxtra.servers.recent@${ME}`]: { [PLACE]: [{ id: "f0", t: now }] } });
  const pals = await b.page(`/games/${PLACE}/Tower`, gamePage(), crowd.routes), away = () => pals.locator("#rx-friends > li:not([data-rx-leaving])").count();
  await pals.click("#tab"); await pals.waitForSelector("#rx-list > li"); await pals.waitForTimeout(500);
  check("friends off: not asked for", crowd.count("/servers/Friend") === 0);
  await b.set({ "servers.friends": true });
  check("switched on: they come without Refresh and without a new list", await soon(away, (n) => n === 8) === 8 && crowd.count("/servers/Friend") === 1 && crowd.count("/servers/Public") === 1, crowd.calls);
  await press(pals.locator("#rx-friends-box").getByRole("button", { name: "Show all" })); check("all of them can be reached", await soon(away, (n) => n === 12) === 12);
  await press(pals.getByRole("button", { name: /Recent servers/ })); await pals.waitForSelector("#rx-recent > li");
  const rows = await pals.locator("#rx-friends > li:first-child, #rx-recent > li").elementHandles(), read = () => Promise.all(rows.map((r) => r.evaluate((e) => e.isConnected && !e.hasAttribute("data-rx-leaving") && e.querySelector(".rx-count").textContent)));
  crowd.playing = 4; await press(pals.locator("#rx-refresh")); const now4 = await soon(read, (l) => l.every((s) => /^4 of 12/.test(s)));
  check("a new number is written into a friend's row and a recent one, nothing is made anew", rows.length === 2 && now4.every((s) => /^4 of 12/.test(s)) && await pals.locator("#rx-friends > li").count() === 12, now4); await pals.close();
  let list = () => {}; const PUBLIC = "https://games.roblox.com/v1/games/*/servers/Public*", quick = roblox(), early = await b.page(`/games/${PLACE}/Tower`, gamePage(), { ...quick.routes, [PUBLIC]: async (q) => { await new Promise((go) => { list = go; }); return quick.routes[PUBLIC](q); } });
  await early.click("#tab"); await soon(() => quick.count("/servers/Friend"), (n) => n === 1); await early.waitForTimeout(400);
  const tooEarly = await early.locator("#rx-friends > li").count(); list(); await early.waitForSelector("#rx-friends > li");
  check("the friends answer first: their rows wait for the list, or a server on it would come and go", tooEarly === 0 && await early.locator("#rx-friends > li").evaluateAll((l) => l.map((e) => e.dataset.id).join()) === "f-away", tooEarly); await early.close();
  const own = roblox(), both = await b.page(`/games/${PLACE}/Tower`, gamePage().replace(/<div id="rbx-public.*?<\/div>/, ""), own.routes); // Roblox's list comes after lookups of its own, later than ours
  await both.click("#tab"); await both.waitForSelector("#rx-friends-only"); const first = await both.locator("#rx-friends > li").count();
  await both.evaluate(() => document.querySelector("#rx-servers").insertAdjacentHTML("beforebegin", '<div id="rbx-friends-running-games">Servers My Friends Are In</div><div id="rbx-public-running-games"></div>')); await both.waitForTimeout(500);
  check("Roblox's own part with friends' servers: no row of ours, before it comes or after, and Friends only is still offered", first === 0 && await both.locator("#rx-friends > li").count() === 0 && await both.locator("#rx-friends-only").isVisible(), first); await both.close();
  const shy = roblox({ "https://games.roblox.com/v1/games/*/servers/Friend*": (q) => { shy.calls.push(q.url()); return { status: 403 }; } }), alone = await b.page(`/games/${PLACE}/Tower`, gamePage(), shy.routes);
  await alone.click("#tab"); await alone.waitForSelector("#rx-list > li"); await alone.waitForTimeout(1200);
  check("a refused friends request is not sent again by itself", shy.count("/servers/Friend") === 1, shy.calls);
  check("the servers go on without them: no friends' part, no message about it", await alone.locator("#rx-list > li").count() === 24 && await alone.locator("#rx-friends-box").isHidden() && await alone.locator("#rx-friends-only").isHidden() && /24 shown of \d+ loaded/.test(await alone.locator("#rx-servers .rx-msg").textContent()), await alone.locator("#rx-servers .rx-msg").textContent());
  await alone.close();
  const refusal = (e) => /status of 403/.test(e) || /^\[ROXTRA\] servers\/list ApiError: 403 from \S+\/servers\/Friend\s/.test(e), told = b.errors.filter(refusal);
  check("the refusal is logged once", told.filter((e) => e.startsWith("[ROXTRA]")).length === 1 && told.length === 2, told);
  b.errors.splice(0, b.errors.length, ...b.errors.filter((e) => !refusal(e))); // only these two: any other error still fails the last check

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
