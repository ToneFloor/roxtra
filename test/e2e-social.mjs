// Reused cards and late responses across social pages. All requests are intercepted, including writes.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import assert from "node:assert/strict";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const ctx = await launchTempContext("rx-social-", {
  channel: "chromium", headless: true, args: [
    "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=127.0.0.1:9",
    "--proxy-bypass-list=<-loopback>", "--disable-quic", `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`
  ] });

// The suite never printed a result line, so a full sweep could not tell pass from crash or hang. Every run now ends with
// ALL PASS / SOME FAILED and the exit code; a thrown error or the watchdog below counts as a failure.
const failures = [];
function check(name, ok) {
  console.log(ok ? "PASS" : "FAIL", name);
  if (!ok) failures.push(name);
}
const watchdog = setTimeout(() => {
  console.log("FAIL watchdog: suite still running after 180 s\n\nSOME FAILED");
  process.exit(1);
}, 180000);
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
  // A fresh install opens the options page (onInstalled). Brave can put it in the tab this suite just created, which then
  // interrupts the first page.goto: let that tab appear first (at most 3 s) so ours is a different one.
  for (let i = 0; i < 30 && !ctx.pages().some(p => p.url().includes("/options/options.html")); i++) await new Promise(r => setTimeout(r, 100));
  const page = await ctx.newPage();
  const users = [101, 102].map(id => ({ id, name: "friend" + id, displayName: "Player " + id }));
  const friend = '<div class="friends-carousel-tile"><a class="avatar-card-link" href="/users/101/profile"><div data-testid="friends-carousel-tile-labels">Player</div></a></div>';
  const home = `<div id="HomeContainer"><div class="game-home-page-container">
    <div class="react-friends-carousel-container">${friend}</div>
    <div class="sdui-game-tile"><a href="/games/10?universeId=11">Garden</a>
      <div class="sdui-game-tile-footer"><span data-testid="tile-footer-right"></span></div></div>
    <li class="hover-game-tile" id="22">Track<div class="wide-game-tile-metadata"></div></li></div></div>`;
  const settings = { "home.privacy": true, "home.playtime": false, "home.continuePrivate": false,
    "home.continueAccurate": false, "peek.outfits": false, "friends.unfriendNotice": false, "groups.placeVisits": false };
  const calls = [];
  let viewer = 10, writes = 0, body, hold, switchAfterWrite = false;
  const option = (currentValue, ...values) => ({ currentValue, options: values.map(optionValue => ({ option: { optionValue } })) });
  const headers = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true",
    "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
  await ctx.route(/^https?:/, async r => {
    const req = r.request(), url = new URL(req.url()), p = url.pathname;
    if (req.isNavigationRequest()) return r.fulfill({ contentType: "text/html", body });
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    calls.push(p);
    const json = data => r.fulfill({ headers, json: data });
    if (p.endsWith("/authenticated")) return json({ id: viewer });
    if (p.endsWith("/friends/statuses")) return json({ data: [{ id: 101, status: "RequestSent" }] });
    if (p.endsWith("/roles")) return json({ data: [{ group: { id: 33, name: "Test" }, role: { rank: 1, name: "Member" } }] });
    if (p.endsWith("/unfriend") || req.method() === "DELETE") { writes++; return json({}); }
    if (p.endsWith("/friends")) return json({ data: users });
    if (p.endsWith("/presence/users")) return json({ userPresences: users.map(({ id }) =>
      ({ userId: id, userPresenceType: 2, lastLocation: "Garden", placeId: 10, rootPlaceId: 10 })) });
    if (p.startsWith("/v2/groups/")) return json({ data: [] });
    if (p.endsWith("/games")) return json({ data: url.searchParams.get("universeIds").split(",").map(id => ({ id: +id, playing: +id })) });
    if (p.endsWith("/settings-and-options")) {
      await hold;
      return json({ whoCanJoinMeInExperiences: option("All", "All", "Friends", "NoOne"), whoCanSeeMyOnlineStatus: option("AllUsers", "AllUsers", "Friends") });
    }
    if (p.endsWith("/user-settings")) { writes++; if (switchAfterWrite) viewer = 77; return json({}); }
    if (url.hostname === "thumbnails.roblox.com") return json({ data: [] });
    if (p.endsWith("/avatar")) return json({ assets: [], playerAvatarType: "R15", bodyColors: {} });
    if (p.includes("/88/membership")) return json({});
    if (p.endsWith("/membership")) return json({ permissions: { groupEconomyPermissions: { spendGroupFunds: true } } });
    if (p.endsWith("/currency")) { await hold; return json({ robux: 1234 }); }
    if (url.searchParams.get("groupIds") === "88") return json({ data: [] });
    if (p.endsWith("/groups")) { await hold; return json({ data: [{ id: 77, created: "2015-01-02" }] }); }
    if (p.endsWith("/settings")) return json({ areGroupFundsVisible: false });
    if (p.endsWith("/requests")) return json({ data: users.map(u => ({ ...u, friendRequest: { sentAt: "2026-01-01" } })) });
    return json(users.find(u => p.endsWith("/" + u.id)) ?? { data: [] });
  });
  page.setDefaultTimeout(6000);
  const $ = selector => page.locator(selector);
  const visit = async (route, html, extra = {}) => {
    body = `<!doctype html><html><head><meta name="user-data" data-userid="10"><style>
      body{font:16px Arial;padding:22px;background:#fff;color:#282930}body.dark-theme{background:#191a1d;color:#eee;--color-surface-0:#121215;--color-surface-100:#202227;--color-surface-200:#272930;
        --color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-action-sub-emphasis-background:#f7f7f8;
        --color-action-sub-emphasis-foreground:#202227;color-scheme:dark}
      .avatar{width:100px;height:100px;background:#81889755;border-radius:50%}.avatar-cards{padding:0}
      li,.sdui-game-tile,.friends-carousel-tile{display:block;padding:14px;width:220px;position:relative}
      a{color:inherit}.friends-carousel-tile{height:80px}.profile-insights-container{display:flex;gap:10px;flex-wrap:wrap}
    </style></head><body class="light-theme"><div id="content">${html}</div></body></html>`;
    await sw.evaluate(s => chrome.storage.local.set({ "roxtra.settings": s }), { ...settings, ...extra });
    calls.length = 0;
    await page.goto("https://www.roblox.com/" + route, { waitUntil: "domcontentloaded" });
  };
  async function shots(name) {
    if (!process.env.SHOTS) return;
    for (const [width, theme] of [[390, "dark"], [1100, "light"]]) {
      await page.setViewportSize({ width, height: 650 });
      await page.evaluate(t => document.body.className = t + "-theme", theme);
      await page.waitForTimeout(200);
      console.log("AUDIT", name, theme, await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        load: performance.getEntriesByType("navigation")[0]?.loadEventEnd,
        focus: document.activeElement.className
      })));
      await page.screenshot({ path: path.join(process.env.SHOTS, name + "-" + theme + ".png") });
    }
  }
  // Pause parsing until the test hooks run in the content scripts' isolated world, before document_idle.
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Runtime.enable");
  async function instrument(route, html, setup) {
    const ready = new Promise(resolve => {
      const world = ({ context }) => {
        // only the content scripts' isolated world: navigating away from about:blank first reports a DEFAULT (main-world) context
        // with the extension's origin, and the hooks used to land there, where no content script runs
        if (context.origin !== "chrome-extension://" + new URL(sw.url()).host || context.auxData?.type !== "isolated" || context.name.startsWith("__playwright")) return;
        cdp.off("Runtime.executionContextCreated", world);
        resolve(cdp.send("Runtime.evaluate", { contextId: context.id, expression: "(" + setup + ")()" }));
      };
      cdp.on("Runtime.executionContextCreated", world);
    });
    await page.route("**/pause.js", async r => {
      await ready;
      await r.fulfill({ contentType: "text/javascript", body: "" });
    }, { times: 1 });
    await visit(route, '<script src="/pause.js"></script>' + html);
    assert.equal((await ready).result?.value, true);
  }
  const batches = [];
  const games = "**/v1/games?universeIds=*";
  let finish;
  const delayed = new Promise(resolve => finish = resolve);
  await page.route(games, async r => {
    const ids = new URL(r.request().url()).searchParams.get("universeIds").split(",").map(Number);
    batches.push(ids);
    if (ids.includes(77)) await delayed;
    if (ids.includes(73)) return r.fulfill({ status: 429, headers, json: {} });
    return r.fulfill({ headers, json: { data: ids.filter(id => id !== 71).map(id => ({ id, playing: id })) } });
  });
  const tile = id => '<li class="hover-game-tile" id="' + id + '">Test game<div class="wide-game-tile-metadata"></div></li>';
  await instrument("home", '<div id="HomeContainer"><div class="game-home-page-container">' +
    tile(71) + tile(72) + '<div style="margin-top:3000px">' + tile(74) + '</div></div></div>', () => {
    const observe = IntersectionObserver.prototype.observe;
    IntersectionObserver.prototype.observe = function(el) {
      if (el.id === "74" && this.rootMargin.startsWith("200px")) el.dataset.observed = String(1 + Number(el.dataset.observed || 0));
      return observe.call(this, el);
    };
    return true;
  });
  const gridGames = $(".game-home-page-container");
  await $(".rx-pc").waitFor();
  const limited = page.waitForResponse(r => r.status() === 429);
  await gridGames.evaluate((box, html) => box.insertAdjacentHTML("afterbegin", html), tile(73));
  await limited;
  for (const extra of [75, 76]) {
    await gridGames.evaluate((box, html) => {
      box.querySelector('li[id="72"] .rx-pc')?.remove();
      for (const card of box.querySelectorAll("li")) card.append(document.createElement("button"));
      box.insertAdjacentHTML("afterbegin", html);
    }, tile(extra));
    await page.waitForTimeout(450);
  }
  console.log("Home batches", JSON.stringify(batches), "offscreen observations", await $('li[id="74"]').getAttribute("data-observed"));
  check("no retries for omitted or rate-limited IDs", [71, 73].every(id => batches.filter(ids => ids.includes(id)).length === 1));
  check("offscreen card observed once", await $('li[id="74"]').getAttribute("data-observed") === "1");
  check("removed successful count restored", await $('li[id="72"] .rx-pc').count() === 1);
  const inFlight = page.waitForRequest(r => r.url().endsWith("universeIds=77"));
  await $('li[id="73"]').evaluate(el => el.id = "77");
  await inFlight;
  await $('li[id="77"]').evaluate(el => el.id = "78");
  finish();
  await $('li[id="78"] .rx-pc').waitFor();
  check("recycled ID ignores the old response", await $('li[id="78"] .rx-pc').textContent() === "78 playing");
  await $('li[id="78"] .wide-game-tile-metadata').evaluate(el => el.prepend("80 playing"));
  await $('li[id="78"] .rx-pc').waitFor({ state: "detached" });
  await page.unroute(games);

  const community = '<div class="profile-header-details-owner-name">Owner</div><div class="profile-insights-container">Members</div>';
  await instrument("communities/77/First", community, () => {
    Object.defineProperty(window, "navigation", { value: undefined });
    return !window.navigation;
  });
  await $(".rx-gx-created").waitFor();
  await page.evaluate(() => {
    history.pushState(null, "", "/communities/88/Second");
    document.querySelector(".profile-insights-container").replaceChildren("New members");
  });
  await page.waitForTimeout(450);
  const actions = async () => await $(".rx-gx-hidden").count() === 1 && await $(".rx-gx-check").count() === 1;
  check("without Navigation API, pushState and redraw replace community controls", await actions() && !await $(".rx-gx-created").count());
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, "community-push.png") });
  await page.goBack();
  await page.waitForTimeout(450);
  check("back restores the original community once", await actions() && await $(".rx-gx-created").count() === 1);
  await page.goForward();
  await page.waitForTimeout(450);
  if (await actions()) await $(".rx-gx-hidden").click();
  await page.waitForTimeout(250);
  check("forward binds only the new community", await actions() && !await $(".rx-gx-created").count() &&
    calls.includes("/v2/groups/88/gamesV2") && !calls.includes("/v2/groups/77/gamesV2"));
  await cdp.detach();

  await visit("home", home, { "home.status": false });
  await $(".rx-hm-user").waitFor();
  await page.waitForTimeout(400);
  console.log("names only", calls);
  check("usernames alone skip presence", !calls.includes("/v1/presence/users"));
  await visit("home", home, { "home.usernames": false });
  await $(".rx-hm-status").waitFor();
  console.log("status only", calls);
  check("status alone skips friends", !calls.some(p => p.endsWith("/friends")));
  await visit("home", home);
  await $(".rx-hm-user").waitFor();
  await $(".rx-pc").first().waitFor();
  check("game link is keyboard reachable", await $(".rx-hm-glink").evaluateAll(ls => ls[0]?.tabIndex === 0));
  await $(".avatar-card-link").evaluate(a => a.href = "/users/102/profile");
  await $(".sdui-game-tile a").evaluate(a => a.href = "/games/10?universeId=33");
  await $("li").evaluate(li => li.id = "44");
  await page.waitForTimeout(900);
  check("reused friend updates", await $(".rx-hm-user").textContent() === "@friend102");
  check("reused games update", (await $(".rx-pc").allTextContents()).join() === "33 playing,44 playing");
  check("pin hit area at least 24px", (await $(".rx-pin").boundingBox()).width >= 24);
  await $(".rx-pin").evaluate(b => b.click());
  await page.waitForTimeout(200);
  check("pin follows displayed friend", await sw.evaluate(async () => (await chrome.storage.local.get("roxtra.friends.pins@10"))["roxtra.friends.pins@10"]?.[0] === 102));
  await $("[data-testid=tile-footer-right]").evaluate(el => el.textContent = "55 playing");
  await $(".wide-game-tile-metadata").evaluate(el => el.prepend("66 playing"));
  await page.waitForTimeout(450);
  check("late native counts win", !await $(".rx-pc").count());
  await shots("home");

  let release;
  hold = new Promise(resolve => release = resolve);
  const join = $(".rx-hm-bar button").first();
  const pending = page.waitForRequest(r => r.url().endsWith("/settings-and-options") && r.method() === "GET");
  await join.click();
  await pending;
  await join.click();
  release();
  await page.waitForTimeout(350);
  check("closing privacy ignores late reads", !await $(".rx-hm-opts").count());
  await join.click();
  const noOne = $(".rx-hm-opts button").filter({ hasText: "No one" });
  await noOne.click();
  check("Cancel has default focus", await page.evaluate(() => document.activeElement.textContent === "Cancel"));
  await shots("privacy");
  await page.setViewportSize({ width: 390, height: 650 });
  check("no isolated settings icon on narrow privacy card", await $(".rx-hm-bar").evaluate(bar => bar.nextElementSibling.getBoundingClientRect().top < bar.getBoundingClientRect().bottom));
  await page.setViewportSize({ width: 1100, height: 650 });
  viewer = 77;
  await $(".rx-hm-danger").click();
  await page.waitForTimeout(400);
  check("changed account prevents write", writes === 0);
  viewer = 10;

  await visit("home", home);
  switchAfterWrite = true;
  writes = 0;
  await $(".rx-hm-bar button").last().click();
  await $(".rx-hm-opts button").filter({ hasText: "Friends" }).first().click();
  check("two settings need changes", await $(".rx-hm-confirm li").count() === 2);
  await $(".rx-hm-danger").click();
  await page.waitForTimeout(450);
  check("changed account stops second write", writes === 1);
  viewer = 10;
  const grid = '<ul class="hlist avatar-cards"><li class="avatar-card" id="101"><div class="avatar"></div><a class="avatar-name" href="/users/101/profile">Player</a></li></ul>';
  await visit("users/friends", '<div class="friends-content">' + grid + '</div>');
  await $(".rx-fc-btn").waitFor();
  await $("li").evaluate(li => li.id = "102");
  await page.waitForTimeout(250);
  check("Organize follows reused card", await $(".rx-fc-btn").getAttribute("data-id") === "102");
  await shots("friends");
  await page.evaluate(() => location.hash = "!/friend-requests");
  await $(".rx-rq-sent").waitFor();
  await $("ul").evaluate((ul, html) => ul.outerHTML = html, grid);
  await page.waitForTimeout(400);
  check("request dates follow replaced grid", await $(".rx-rq-sent").count() === 1);
  await shots("requests");
  await $(".avatar-name").hover();
  await $("#rx-peek .rx-dn").waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, "preview.png") });
  await $(".avatar-name").evaluate(a => a.href = "/users/102/profile");
  await page.waitForTimeout(650);
  check("hover never shows an old player", !await $("#rx-peek.rx-show a[href$='/101/profile']").count());
  await shots("peek");

  hold = new Promise(resolve => release = resolve);
  const currency = page.waitForRequest(r => r.url().endsWith("/currency"));
  await visit("communities/77/First", '<div class="profile-header-details-owner-name">Owner</div><div class="profile-insights-container">Members</div>');
  await currency;
  await page.evaluate(() => history.pushState(null, "", "/communities/88/Second"));
  release();
  await page.waitForTimeout(400);
  check("previous community details discarded", !await $(".rx-gx-funds,.rx-gx-created").count());
  await $(".rx-gx-hidden").click();
  await page.waitForTimeout(200);
  check("community actions use current route", calls.includes("/v2/groups/88/gamesV2") && !calls.includes("/v2/groups/77/gamesV2"));
  await shots("community");
  async function changedAccount(button, name) {
    writes = 0;
    viewer = 77;
    await $(button).click();
    await page.waitForTimeout(550);
    if (name) check("account switch prevents " + name, writes === 0);
    viewer = 10;
  }
  await visit("users/friends", '<div class="friends-content">' + grid + '</div>', { "friends.bulkUnfriend": true });
  await $(".rx-fc-selbtn").click();
  check("selection hit area at least 24px", (await $(".rx-fc-sel").boundingBox()).width >= 24);
  await $(".avatar-name").click();
  await $(".rx-fc-go").click();
  await changedAccount(".rx-cf-yes", "bulk unfriend");
  await shots("bulk");

  await visit("users/101/profile", '<div class="user-profile-header"><h1>Player</h1><button>Pending</button><button id="native" onclick="this.dataset.ran=1">Unfriend</button></div>', { "friends.cancelRequest": true });
  await $(".rx-cancelreq").click();
  await changedAccount(".rx-cf-yes", "withdrawal");
  await shots("pending");
  await $("#native").click();
  await changedAccount(".rx-cf-yes", "");
  check("account switch prevents native replay", !await $("#native").getAttribute("data-ran"));

  await visit("communities", "<h1>Communities</h1>", { "groups.bulkLeave": true });
  await $("#rx-gx-leave button").click();
  await $(".rx-gx-pick input").check();
  await $(".rx-gx-go").click();
  check("Cancel focused before leaving", await $(".rx-gx-no").evaluate(b => document.activeElement === b));
  await shots("leave-confirm");
  await $(".rx-gx-yes").evaluate(b => b.click());
  await page.waitForTimeout(350);
  check("scripted leave ignored", !writes && await $(".rx-gx-yes").count() === 1);
  if (!await $(".rx-gx-yes").count()) {
    await page.reload();
    await $("#rx-gx-leave button").click();
    await $(".rx-gx-pick input").check();
    await $(".rx-gx-go").click();
  }
  await changedAccount(".rx-gx-yes", "bulk leave");
  await shots("leave");
} catch (error) {
  check("suite ran to the end (" + (error?.message ?? error).split("\n")[0] + ")", false);
  console.error(error);
} finally {
  clearTimeout(watchdog);
  await ctx.close().catch(() => {});
}
console.log(failures.length ? "\nSOME FAILED" : "\nALL PASS");
process.exit(failures.length ? 1 : 0);
