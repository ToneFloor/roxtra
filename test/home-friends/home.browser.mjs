// Home in the built extension, everything mocked: node build.mjs && node test/home-friends/home.browser.mjs
// Breaks if: Roblox is asked before the row is near, names come from the (empty) friends list, a game's name is read as HTML, a script's click pins or
// changes privacy, sections jump out of order, Continue loses one of Roblox's tiles, Customize Home falls below the heading,
// a friend's line stays "Offline" after Roblox's own badge changed,
// a badge newer than our line changes nothing,
// a pinned friend's own row keeps saying what it heard first, our own rows or the late friends row push Roblox's sections down after they were drawn,
// or switching everything off leaves something behind.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { closeWelcome, shown as whole } from "../discover-chat/world.mjs";
import { classic, day, FRIENDS, homePage, homeRoutes, ME, month, put, stored, steps, wrong } from "./mocks.mjs";

const PINS = `roxtra.friends.pins@${ME}`, SETTINGS = "https://apis.roblox.com/user-settings-api/v1/user-settings";
const until = (page, run, arg) => page.waitForFunction(run, arg, { timeout: 8000 });
const b = await openBrowser({ settings: {} });
try {
  await closeWelcome(b.ctx); // a tab over ours draws no frames, so nothing would fade in or out
  await put(b, { [PINS]: [110], "roxtra.friends.pins@77": [101], [`roxtra.tags.cats@${ME}`]: { defs: [], assign: { 102: ["best"] }, titles: { 101: "brother" } }, [month()]: { [day()]: { 99: 40, 8800: 15 } }, [month(0, 77)]: { [day()]: { 99: 777 } } });
  const log = [], posts = [], set = { join: "All", online: "AllUsers", refuse: false };
  const options = (l) => l.map((optionValue) => ({ option: { optionValue } }));
  const routes = homeRoutes(log, {
    [`${SETTINGS}/settings-and-options`]: () => { log.push("privacy"); return { json: { whoCanJoinMeInExperiences: { currentValue: set.join, options: options(["All", "Friends", "NoOne"]) }, whoCanSeeMyOnlineStatus: { currentValue: set.online, options: options(["AllUsers", "Friends", "NoOne"]) } } }; },
    [SETTINGS]: (q) => { posts.push(JSON.parse(q.postData())); return set.refuse ? { status: 400 } : { json: {} }; },
  });
  const { step, done } = steps("home", b, async () => { await page?.keyboard.press("Escape"); await page?.mouse.move(2, 2); });
  let page;

  await step("nothing is asked far above the row", async () => {
    // far below: only what is on screen may ask
    const far = await b.page("/home", homePage({ gap: 3000 }), routes);
    await far.waitForTimeout(1500);
    assert.deepEqual(log.filter((x) => x !== "recent"), [], "nothing is asked while the friends row is far below, but the order of the Continue row");
    await far.close();
  });

  await step("the friends row", async () => {
    // the last friend stands far outside the row's own scroll box (near() looks 300 px ahead): untouched until someone scrolls there
    page = await b.page("/home", homePage().replace("</head>", "<style id=far>.friends-carousel-list-container-not-full>div:last-child{margin-left:400px}</style></head>"), routes);
    await until(page, () => document.querySelectorAll(".rx-home-meta").length > 5);
    const kit = page.locator('.friends-carousel-tile:has(a[href*="/112/"])');
    assert.equal(await kit.locator(".rx-home-meta").count(), 0, "a tile nobody can see is not dressed");
    await kit.evaluate((t) => { t.closest(".friends-carousel-list-container-not-full").scrollLeft = 9999; });
    await kit.locator(".rx-hm-user").waitFor();
    await kit.evaluate((t) => { t.closest(".friends-carousel-list-container-not-full").scrollLeft = 0; document.getElementById("far").remove(); });
    const lines = await page.$$eval(".friends-carousel-tile", (ts) => Object.fromEntries(ts.map((t) => [t.querySelector(".text-truncate-end").textContent, [...t.querySelectorAll(".rx-hm-title,.rx-home-meta>div")].map((n) => n.textContent)])));
    assert.deepEqual(lines["Zed Z"], ["brother", "@zed", "Playing Adopt Me! · Nursery"]);
    assert.deepEqual(lines["Bo"], ["@bo", "Playing Blox <b>Fruits</b> · Sea <i>One</i>"], "text, never HTML");
    assert.deepEqual([lines["Fay"], lines["Kit"], lines["Add Friends"]], [["@fay", "Offline"], ["@kit"], []]);
    assert.deepEqual([log.filter((l) => l.startsWith("names")).length, log.filter((l) => l.startsWith("status")).length, log.filter((l) => l.startsWith("places")).length], [1, 1, 1], "one request each");
    const first = () => page.$$eval(".friends-carousel-tile", (ts) => ts.sort((x, y) => x.getBoundingClientRect().x - y.getBoundingClientRect().x).slice(0, 3).map((t) => t.querySelector(".text-truncate-end").textContent));
    for (let i = 0; i < 50 && (await first())[1] !== "Ivy"; i++) await page.waitForTimeout(100); // the tiles slide to their new places
    assert.deepEqual(await first(), ["Add Friends", "Ivy", "Zed Z"], "my pin first, the other account's pin nowhere");
    assert.equal(await page.locator("#friend-tile-button .rx-pin").count(), 0, "no button inside Roblox's button");
  });

  await step("a friend who starts playing while the page is open", async () => {
    const fay = FRIENDS.find((f) => f[2] === "Fay"), old = fay.slice(), asks = log.length;
    fay.splice(3, 2, 2, "Tower");
    const badge = page.locator(`.friends-carousel-tile:has(a[href*="/${fay[0]}/"]) .avatar-status`);
    await badge.evaluate((e) => { e.innerHTML = '<span class="game icon-game" title="Tower"></span>'; });
    await until(page, () => [...document.querySelectorAll(".rx-hm-status")].some((e) => e.textContent.startsWith("Playing Tower")));
    assert.deepEqual(log.slice(asks).filter((l) => l.startsWith("status")), [`status ${fay[0]}`], "only that friend is asked for again, once");
    fay.splice(0, fay.length, ...old);
    await badge.evaluate((e) => e.replaceChildren());
    await until(page, () => ![...document.querySelectorAll(".rx-hm-status")].some((e) => e.textContent.includes("Tower")));
  });

  await step("a badge that is newer than our line", async () => {
    // breaks when only later changes of a badge count: a tile that comes with its badge already in it, and another place in Studio
    const fay = FRIENDS.find((f) => f[2] === "Fay"), old = fay.slice(), tile = page.locator(`.friends-carousel-tile:has(a[href*="/${fay[0]}/"])`), says = (text) => until(page, (t) => [...document.querySelectorAll(".rx-hm-status")].some((e) => e.textContent === t), text);
    fay.splice(3, 2, 3, "Place A");
    await tile.evaluate((t) => { const fresh = t.cloneNode(true); fresh.querySelectorAll(".rx-home-meta,.rx-pin,.rx-hm-title,.rx-hm-best").forEach((e) => e.remove()); fresh.querySelector(".avatar-status").innerHTML = '<span class="studio icon-studio" title="Place A"></span>'; t.replaceWith(fresh); });
    await says("In Studio: Place A");
    fay[4] = "Place B"; await tile.evaluate((t) => { t.querySelector(".avatar-status>*").title = "Place B"; });
    await says("In Studio: Place B");
    fay.splice(0, fay.length, ...old); await tile.evaluate((t) => t.querySelector(".avatar-status").replaceChildren());
    await until(page, () => ![...document.querySelectorAll(".rx-hm-status")].some((e) => e.textContent.startsWith("In Studio: Place")));
  });

  await step("the same badge twice, with an answer that lags once", async () => {
    // breaks when what was dealt with once is remembered after the badge said something else: "Playing Tower" would stay for good
    const fay = FRIENDS.find((f) => f[2] === "Fay"), old = fay.slice(), badge = page.locator(`.friends-carousel-tile:has(a[href*="/${fay[0]}/"]) .avatar-status`), asks = () => log.filter((l) => l === `status ${fay[0]}`).length;
    const says = (t) => until(page, ([id, t]) => document.querySelector(`.friends-carousel-tile:has(a[href*="/${id}/"]) .rx-hm-status`)?.textContent.startsWith(t), [fay[0], t]), show = (on) => badge.evaluate((e, on) => { e.innerHTML = on ? '<span class="game icon-game" title="Tower"></span>' : ""; }, on);
    fay.splice(3, 2, 2, "Tower"); await show(true); await says("Playing Tower");
    const before = asks(); await show(false); for (let i = 0; i < 50 && asks() === before; i++) await page.waitForTimeout(100); await page.waitForTimeout(500); assert.equal(asks(), before + 1, "asked once"); await says("Playing Tower"); // Roblox's answer lags
    await show(true); await page.waitForTimeout(900); assert.equal(asks(), before + 1, "the badge agrees");
    fay.splice(0, fay.length, ...old); await show(false); await says("Offline"); assert.equal(asks(), before + 2);
  });

  await step("pinned friends in a row of their own", async () => {
    // breaks when that row does not hear what the friends row learns: its tile is hidden, but Roblox keeps the badge in it live
    await b.set({ "home.pinnedRow": true });
    const ivy = FRIENDS.find((f) => f[2] === "Ivy"), old = ivy.slice(), line = page.locator("#rx-pinrow .one .small"), badge = page.locator(`.friends-carousel-tile:has(a[href*="/${ivy[0]}/"]) .avatar-status`);
    await line.filter({ hasText: "Online" }).waitFor();
    const asks = log.length; ivy.splice(3, 2, 2, "Tower");
    await badge.evaluate((e) => { e.innerHTML = '<span class="game icon-game" title="Tower"></span>'; });
    await line.filter({ hasText: "Playing Tower" }).waitFor();
    assert.deepEqual(log.slice(asks).filter((l) => l.startsWith("status")), [`status ${ivy[0]}`], "one question for both rows");
    ivy.splice(0, ivy.length, ...old);
    await badge.evaluate((e) => { e.innerHTML = '<span class="online icon-online"></span>'; });
    await line.filter({ hasText: "Online" }).waitFor();
    await b.set({ "home.pinnedRow": false }); await page.locator("#rx-pinrow").waitFor({ state: "detached" });
  });

  await step("empty boxes at the start are no reason to ask again", async () => {
    // breaks when a box Roblox has not filled yet counts as offline
    const from = log.length, p = await b.page("/home", homePage().replace(/<span data-testid="presence-icon"[^>]*><\/span>/g, ""), routes);
    await until(p, () => [...document.querySelectorAll(".rx-hm-status")].some((e) => e.textContent.startsWith("Playing"))); await p.waitForTimeout(1200);
    assert.equal(log.slice(from).filter((l) => l.startsWith("status")).length, 1); await p.close(); await page.bringToFront();
  });

  await step("sections and Continue", async () => {
    // sections and Continue. Places are read after everything has glided there
    await page.locator('[data-rx="playtime"] .line').waitFor();
    await until(page, () => document.querySelectorAll("[data-rx-cont]").length === 2);
    await page.waitForTimeout(700);
    const sections = await page.evaluate(() => [...document.querySelectorAll(".wrap>*")].filter((e) => e.getBoundingClientRect().height).sort((x, y) => x.getBoundingClientRect().y - y.getBoundingClientRect().y).map((e) => e.dataset.rxHs));
    assert.deepEqual(sections, ["friends", "roxtra", "sort:continue", "sort:favorites", "sort:recommended"], "event banner hidden, Continue and Favorites under the friends");
    const cont = await page.$$eval("#Continue>*", (cs) => ({ all: cs.length, seen: cs.filter((c) => c.offsetWidth).sort((x, y) => x.getBoundingClientRect().x - y.getBoundingClientRect().x).map((c) => c.querySelector(".text-title-medium").textContent) }));
    assert.deepEqual(cont, { all: 6, seen: ["Gamma", "Alpha", "Sevens <b>x</b>", "Test Place"] }, "played order, private game added, Roblox's four tiles still there");
    assert.equal(await page.locator("#Recommended [style*=order]").count(), 0, "the same games elsewhere are left alone");
  });

  await step("the Home with classic cards", async () => {
    const p = await b.page("/home", homePage({ row: classic }), routes);
    await until(p, () => document.querySelectorAll("[data-rx-cont]").length === 2);
    await p.waitForTimeout(700);
    const seen = () => p.$$eval("#Continue>li", (cs) => cs.filter((c) => c.offsetWidth).sort((x, y) => x.getBoundingClientRect().x - y.getBoundingClientRect().x).map((c) => `${c.querySelector(".game-card-name").textContent}|${c.querySelector("a").id}`));
    assert.deepEqual(await seen(), ["Gamma|3", "Alpha|1", "Sevens <b>x</b>|7", "Test Place|8800"], "played order and the private game");
    await b.set({ "home.continueAccurate": false, "home.continuePrivate": false }); await until(p, () => !document.querySelector("[data-rx-cont],[data-rx-cont-off]")); await p.waitForTimeout(700); // they glide back
    assert.deepEqual(await seen(), ["Alpha|1", "Beta|2", "Gamma|3", "Delta|4"], "off: Roblox's own row");
    await until(p, () => /2K/.test(document.querySelector('a[id="2"] .game-card-info .rx-pc')?.textContent)); assert.equal(await p.locator("#Continue .rx-pc").count(), 1, "a count only where the friend took its place");
    await b.set({ "home.continueAccurate": true, "home.continuePrivate": true }); await p.close(); await page.bringToFront();
  });

  await step("player counts", async () => {
    await until(page, () => /^9K$/.test(document.querySelector("#Recommended .rx-pc")?.textContent.trim()));
    await page.evaluate(() => { document.querySelector('#Recommended [data-testid="tile-footer-right"]').innerHTML = '<span class="icon-filled-person-play"></span><span>8K</span>'; });
    await until(page, () => !document.querySelector("#Recommended .rx-pc"));
  });

  await step("playtime", async () => {
    assert.equal(await page.locator('[data-rx="playtime"] .num .sr').first().textContent(), "55m", "today, of this account only");
  });

  await step("pins", async () => {
    // pins: a script can't, a person can
    await page.evaluate(() => document.querySelector('.friends-carousel-tile:has(a[href*="/101/"]) .rx-pin').click());
    await page.waitForTimeout(300);
    assert.deepEqual(await stored(b, PINS), [110], "a script's click pins nobody");
    const zed = page.locator('.friends-carousel-tile:has(a[href*="/101/"])').first();
    await zed.hover(); await whole(zed.locator(".rx-pin")); await zed.locator(".rx-pin").click(); // it fades in, and a press on something half visible does not count
    await until(page, () => document.querySelector('.friends-carousel-tile:has(a[href*="/101/"]) .rx-pin').getAttribute("aria-pressed") === "true");
    assert.deepEqual([await stored(b, PINS), await stored(b, "roxtra.friends.pins@77")], [[110, 101], [101]]);
  });

  await step("a tile becomes another person", async () => {
    // Roblox gives a tile another person: the old name and pin go
    await page.evaluate(() => { for (const a of document.querySelectorAll('a[href*="/users/104/"]')) a.href = a.href.replace("104", "112"); });
    await until(page, () => ![...document.querySelectorAll(".rx-hm-user")].some((n) => n.textContent === "@cy"));
  });

  await step("Customize Home stands beside the heading", async () => {
    // Roblox draws the row again without any mark of ours: the button used to fall below the heading
    const gap = () => page.evaluate(() => {
      const h = document.querySelector("#HomeContainer h1"), t = document.createRange(), b = document.querySelector("#rx-hl-btn")?.getBoundingClientRect();
      t.selectNodeContents(h); const w = t.getBoundingClientRect();
      return b && { right: Math.round(b.left - w.right), middle: Math.round(Math.abs(b.top + b.bottom - w.top - w.bottom) / 2) };
    });
    const beside = (g) => assert.ok(g && g.right >= 0 && g.right <= 16 && g.middle <= 2, JSON.stringify(g));
    beside(await gap());
    await page.evaluate(() => { const row = document.querySelector("#HomeContainer h1").parentElement, fresh = document.createElement("div"); fresh.className = "section"; fresh.innerHTML = "<h1>Home</h1>"; row.replaceWith(fresh); });
    await page.locator("#rx-hl-btn").waitFor();
    beside(await gap());
  });

  await step("privacy is off, and reads nothing before a press", async () => {
    // privacy: off by default; nothing before Yes
    assert.equal(await page.locator('[data-rx="privacy"]').count(), 0);
    await b.set({ "home.privacy": true });
    await page.locator('[data-rx="privacy"]').waitFor();
    assert.equal(log.includes("privacy"), false, "nothing read before a press");
  });

  await step("our own rows are there together with Roblox's", async () => {
    // breaks when the playtime line, the privacy buttons or the pinned friends come only after Roblox has drawn its row: the sections below would jump or glide
    await b.set({ "home.pinnedRow": true });
    const p = await b.page("/home", homePage().replace(/<body[^>]*>/, (m) => `${m}<template>`).replace("</body>", () => "</template></body>"), routes);
    await p.waitForTimeout(2500); // Roblox draws Home itself, some time after the HTML
    await p.evaluate(() => {
      // how far each section stands from the friends row, after every drawn frame: Chrome's own "layout-shift" leaves out what glides
      const t = document.querySelector("template"), far = window.far = new Map(), top = (e) => e.getBoundingClientRect().top;
      const look = () => requestAnimationFrame(() => setTimeout(() => {
        const row = document.querySelector(".friend-carousel-container");
        for (const e of row.parentElement.children) {
          const list = far.get(e) ?? [], y = Math.round(top(e) - top(row));
          if (e.id !== "rx-home" && e.offsetHeight && (!list.length || Math.abs(y - list.at(-1)) >= 3)) far.set(e, [...list, y]);
        }
        look();
      }));
      t.replaceWith(t.content); look();
    });
    for (const ours of ['[data-rx="playtime"] .line', '[data-rx="privacy"]', "#rx-pinrow .one"]) await p.locator(ours).first().waitFor();
    await p.waitForTimeout(1000);
    const ways = await p.evaluate(() => [...window.far].map(([e, y]) => [e.className, ...y]));
    assert.ok(ways.length >= 4, "Roblox's sections were watched");
    assert.deepEqual(ways.filter((w) => w.length > 2), [], "a section moved after it was drawn");
    await p.close(); await b.set({ "home.pinnedRow": false }); await page.bringToFront();
  });

  await step("the friends row comes late: from the second visit on nothing below it jumps", async () => {
    // what Roblox does: the sections first, with an empty box for the friends, and the row a second later
    const visit = async () => {
      const p = await b.page("/home", homePage().replace(/<body[^>]*>/, (m) => `${m}<template>`).replace("</body>", () => "</template></body>"), routes);
      await p.waitForTimeout(800);
      const tops = () => p.evaluate(() => { const row = document.querySelector(".friend-carousel-container"); return [...row.parentElement.children].filter((e) => e !== row && e.offsetHeight).map((e) => Math.round(e.getBoundingClientRect().top)); });
      await p.evaluate(() => {
        const t = document.querySelector("template"), box = t.content.querySelector(".friend-carousel-container");
        window.row = [...box.childNodes]; box.innerHTML = '<div class="friends-carousel-0-friends"></div>'; t.replaceWith(t.content);
      });
      await p.waitForTimeout(400); const before = await tops();
      await p.evaluate(() => document.querySelector(".friend-carousel-container").replaceChildren(...window.row));
      await p.locator(".rx-hm-status").first().waitFor(); await p.waitForTimeout(500); const after = await tops();
      assert.ok(after.length >= 4 && after.length === before.length, "Roblox's sections were watched");
      return { p, moved: Math.max(...after.map((y, i) => Math.abs(y - before[i]))) };
    };
    await page.evaluate(() => localStorage.removeItem("rx.home.row")); // the pages before this one have kept a height already
    const first = await visit(); assert.ok(first.moved > 100, `the stand-in does what Roblox does: ${first.moved}`);
    await first.p.waitForFunction(() => Number(localStorage.getItem("rx.home.row")) > 100, null, { timeout: 5000 }); await first.p.close(); // not only after ten seconds on Home
    const second = await visit(); assert.ok(second.moved < 3, `moved ${second.moved} px`);
    await second.p.close(); await page.bringToFront();
  });

  await step("everything off leaves nothing", async () => {
    // everything off: nothing left
    await b.set(Object.fromEntries(["home.usernames", "home.status", "home.pins", "friends.categorize", "home.order", "home.hideEvent", "home.playtime", "home.playerCounts", "home.continueAccurate", "home.continuePrivate", "home.customizeButton", "home.privacy"].map((k) => [k, false])));
    await page.waitForTimeout(1200);
    assert.deepEqual(await page.evaluate(() => ({ left: document.querySelectorAll(".rx-home-meta,.rx-pin,.rx-hm-title,.rx-hm-best,.rx-pc,[data-rx-cont],[data-rx-cont-off],#rx-home,#rx-hl-btn").length, styled: document.querySelectorAll('.game-home-page-container [style*="order"]').length })), { left: 0, styled: 0 });
    assert.deepEqual([posts, wrong(b)], [[], []]);
  });
  done();
} finally { await b.close(); }
