// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-social.mjs
// Reused cards and late responses across social pages. All requests are intercepted, including writes.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { answer, closeWelcome, shown as whole, until } from "./discover-chat/world.mjs";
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
function check(name, ok, x = "") {
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : x);
  if (!ok) failures.push(name);
}
const watchdog = setTimeout(() => {
  console.log("FAIL watchdog: suite still running after 180 s\n\nSOME FAILED");
  process.exit(1);
}, 180000);
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
  await closeWelcome(ctx); // a fresh install opens the options page: a tab over ours draws no frames
  const page = await ctx.newPage();
  const users = [101, 102].map(id => ({ id, name: "friend" + id, displayName: "Player " + id }));
  // Roblox's own nesting (docs/port/specs/live-selectors.md): section > row > list > plain wrapper > tile > button > picture link and name link
  const friend = '<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><a class="avatar-card-link" href="/users/101/profile">Picture</a><a data-testid="friends-carousel-tile-labels" href="/users/101/profile"><div><span class="text-truncate-end">Player</span></div></a></div></button></div></div></div>';
  const home = `<div id="HomeContainer"><div class="game-home-page-container">
    <div class="friend-carousel-container"><div class="react-friends-carousel-container"><div class="friends-carousel-list-container-not-full">${friend}</div></div></div>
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
    if (p === "/v1/users") return json({ data: users.filter(u => JSON.parse(req.postData()).userIds.includes(u.id)) }); // names come by id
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
  async function changedAccount(button, name) {
    writes = 0;
    viewer = 77;
    await answer(ask, button); // asleep for its first half second, and on a busy computer it may forget a press that came late
    await page.waitForTimeout(550);
    if (name) check("account switch prevents " + name, writes === 0);
    viewer = 10;
  }
  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      console.log(e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
      viewer = 10; hold = undefined; switchAfterWrite = false;
    }
  };
  let alone, release, privacy, join, online, menu, option1, ask, focused, grid; // set in one step, used in another
  await step("player counts on Home", async () => {
    const batches = [];
    const games = "**/v1/games?universeIds=*";
    let finish;
    const delayed = new Promise(resolve => finish = resolve);
    await page.route(games, async r => {
      const ids = new URL(r.request().url()).searchParams.get("universeIds").split(",").map(Number);
      batches.push(Object.assign(ids, { at: Date.now() }));
      if (ids.includes(77)) await delayed;
      if (ids.includes(73)) return r.fulfill({ status: 429, headers, json: {} });
      return r.fulfill({ headers, json: { data: ids.filter(id => id !== 71).map(id => ({ id, playing: id })) } });
    });
    const tile = id => '<li class="hover-game-tile" id="' + id + '">Test game<div class="wide-game-tile-metadata"></div></li>';
    await instrument("home", '<div id="HomeContainer"><div class="game-home-page-container">' +
      tile(71) + tile(72) + '<div style="margin-top:3000px">' + tile(74) + '</div></div></div>', () => {
      const observe = IntersectionObserver.prototype.observe;
      IntersectionObserver.prototype.observe = function(el) {
        if (el.id === "74" && this.rootMargin.startsWith("300px")) el.dataset.observed = String(1 + Number(el.dataset.observed || 0));
        return observe.call(this, el);
      };
      return true;
    });
    const gridGames = $(".game-home-page-container");
    await $(".rx-pc").waitFor();
    // twice at the start: once by what waits for the first tile near the screen, once by the feature that this started. Both on the one shared observer
    const observed = () => $('li[id="74"]').getAttribute("data-observed"), first = await observed();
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
    await until("the pause Roblox asked for is over", () => batches.some(ids => ids.includes(76)));
    await page.waitForTimeout(300);
    console.log("Home batches", JSON.stringify(batches), "offscreen observations", first, "->", await observed());
    check("no retries for omitted IDs", batches.filter(ids => ids.includes(71)).length === 1);
    const no = batches.find(ids => ids.includes(73)).at; // the core sends it again itself, after the 2 s it waits when a 429 names no time
    check("nothing is sent in the pause after a 429", batches.every(ids => ids.at <= no || ids.at > no + 1900));
    check("offscreen card: watched from the start, and no redraw watches it again", (first === "1" || first === "2") && await observed() === first, `${first} -> ${await observed()}`);
    check("removed successful count restored", await $('li[id="72"] .rx-pc').count() === 1);
    const inFlight = page.waitForRequest(r => r.url().endsWith("universeIds=77"));
    await $('li[id="73"]').evaluate(el => el.id = "77");
    await inFlight;
    await $('li[id="77"]').evaluate(el => el.id = "78");
    finish();
    await $('li[id="78"] .rx-pc').waitFor();
    check("recycled ID ignores the old response", await $('li[id="78"] .rx-pc').textContent() === "78" && await $('li[id="78"] .rx-pc').getAttribute("title") === "78 playing now");
    await $('li[id="78"] .wide-game-tile-metadata').evaluate(el => el.prepend("80 playing"));
    await $('li[id="78"] .rx-pc').waitFor({ state: "detached" });
    await page.unroute(games);
  });

  // Once this ran without the Navigation API. The core needs it now, and every browser it is for has it (core/runtime.ts; Firefox from 147, build/manifest.mjs).
  await step("communities: pushState, back and forward", async () => {
    const community = '<div class="profile-header-details-owner-name">Owner</div><div class="profile-insights-container">Members</div>';
    await visit("communities/77/First", community);
    await $(".rx-gx-created").waitFor();
    alone = selector => until("only one " + selector, async () => await $(selector).count() === 1, 5000).catch(() => {}); // the old one fades out first
    await page.evaluate(() => {
      history.pushState(null, "", "/communities/88/Second");
      document.querySelector(".profile-insights-container").replaceChildren("New members");
    });
    await page.waitForTimeout(450);
    await alone(".rx-gx-hidden"); await alone(".rx-gx-check");
    const actions = async () => await $(".rx-gx-hidden").count() === 1 && await $(".rx-gx-check").count() === 1;
    check("pushState and redraw replace community controls", await actions() && !await $(".rx-gx-created").count());
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, "community-push.png") });
    await page.goBack();
    await page.waitForTimeout(450); await alone(".rx-gx-hidden"); await alone(".rx-gx-check"); await alone(".rx-gx-created");
    check("back restores the original community once", await actions() && await $(".rx-gx-created").count() === 1);
    await page.goForward();
    await page.waitForTimeout(450); await alone(".rx-gx-hidden"); await alone(".rx-gx-check");
    if (await actions()) { await whole($(".rx-gx-hidden")); await $(".rx-gx-hidden").click(); }
    await until("the games of a community are asked for", () => calls.some(p => p.endsWith("/gamesV2")), 5000).catch(() => {});
    check("forward binds only the new community", await actions() && !await $(".rx-gx-created").count() &&
      calls.includes("/v2/groups/88/gamesV2") && !calls.includes("/v2/groups/77/gamesV2"),
      JSON.stringify({ actions: await actions(), created: await $(".rx-gx-created").count(), calls: calls.filter(p => /gamesV2/.test(p)) }));
    await cdp.detach();
  });

  await step("usernames alone", async () => {
    await visit("home", home, { "home.status": false });
    await $(".rx-hm-user").waitFor();
    await page.waitForTimeout(400);
    console.log("names only", calls);
    check("usernames alone skip presence", !calls.includes("/v1/presence/users"));
  });
  await step("status alone", async () => {
    await visit("home", home, { "home.usernames": false });
    await $(".rx-hm-status").waitFor();
    console.log("status only", calls);
    check("status alone skips friends and names", !calls.some(p => p.endsWith("/friends") || p === "/v1/users"));
  });
  await step("reused tiles on Home, and pins", async () => {
    await visit("home", home);
    await $(".rx-hm-user").waitFor();
    await $(".rx-pc").first().waitFor();
    check("game link is keyboard reachable", await $(".rx-hm-glink").evaluateAll(ls => ls[0]?.tabIndex === 0));
    await $(".avatar-card-link").evaluate(a => a.href = "/users/102/profile");
    await $(".sdui-game-tile a").evaluate(a => a.href = "/games/10?universeId=33");
    await $("li").evaluate(li => li.id = "44");
    await page.waitForTimeout(900);
    check("reused friend updates", await $(".rx-hm-user").textContent() === "@friend102");
    check("reused games update", (await $(".rx-pc").evaluateAll(l => l.map(e => `${e.textContent}|${e.title}`))).join() === "33|33 playing now,44|44 playing now");
    check("pin hit area at least 24px", (await $(".rx-pin").boundingBox()).width >= 24);
    await $(".rx-pin").evaluate(b => b.click());
    await page.waitForTimeout(200);
    check("a script's press pins nobody", !(await sw.evaluate(async () => (await chrome.storage.local.get("roxtra.friends.pins@10"))["roxtra.friends.pins@10"]?.length)));
    await $(".friends-carousel-tile").hover(); await whole($(".rx-pin")); await $(".rx-pin").click();
    await page.waitForTimeout(200);
    check("pin follows displayed friend", await sw.evaluate(async () => (await chrome.storage.local.get("roxtra.friends.pins@10"))["roxtra.friends.pins@10"]?.[0] === 102));
    await $("[data-testid=tile-footer-right]").evaluate(el => el.textContent = "55 playing");
    await $(".wide-game-tile-metadata").evaluate(el => el.prepend("66 playing"));
    await page.waitForTimeout(450);
    check("late native counts win", !await $(".rx-pc").count());
    await shots("home");
  });

  await step("privacy on Home", async () => {
    release = undefined;
    hold = new Promise(resolve => release = resolve);
    privacy = $("[data-rx=privacy]"), join = privacy.getByRole("button").first(), online = privacy.getByRole("button").last();
    menu = page.getByRole("menu"), option1 = name => menu.getByRole("menuitemcheckbox", { name, exact: true }), ask = page.getByRole("alertdialog");
    const ready = b => until("the button is free again", async () => await b.getAttribute("aria-busy") !== "true");
    focused = b => b.evaluate(el => el.getRootNode().activeElement === el);
    await whole(join);
    const pending = page.waitForRequest(r => r.url().endsWith("/settings-and-options") && r.method() === "GET");
    await join.click();
    await pending;
    await join.click({ force: true }); // busy: the second press takes the first one back
    release();
    await page.waitForTimeout(350);
    check("closing privacy ignores late reads", !await menu.count());
    await ready(join);
    await join.click(); await whole(menu);
    await option1("No one").click();
    await ask.waitFor();
    check("Cancel has default focus", await focused(ask.getByRole("button", { name: "Cancel", exact: true })));
    await shots("privacy");
    await page.setViewportSize({ width: 390, height: 650 });
    // 0.8.0 had a loose gear icon in this card; now there are two buttons and nothing else
    check("no isolated settings icon on narrow privacy card", await privacy.evaluate(host => {
      const line = host.shadowRoot.querySelector(".line"), all = [...line.children];
      return all.length === 2 && all.every(b => { const r = b.getBoundingClientRect(); return b.textContent.trim().length > 5 && r.left >= 0 && r.right <= innerWidth; });
    }));
    await page.setViewportSize({ width: 1100, height: 650 });
    viewer = 77;
    await answer(ask, "Change");
    await page.waitForTimeout(400);
    check("changed account prevents write", writes === 0);
    viewer = 10;
  });

  await step("two privacy settings at once", async () => {
    await visit("home", home);
    switchAfterWrite = true;
    writes = 0;
    await whole(online); await online.click(); await whole(menu);
    await option1("Friends").click();
    await ask.waitFor();
    check("two settings need changes", await ask.locator("li").count() === 2);
    await answer(ask, "Change");
    await page.waitForTimeout(450);
    check("changed account stops second write", writes === 1);
    viewer = 10;
  });
  await step("the Friends page", async () => {
    grid = '<ul class="hlist avatar-cards"><li class="avatar-card" id="101"><div class="avatar"></div><a class="avatar-name" href="/users/101/profile">Player</a></li></ul>';
    await visit("users/friends", '<div class="friends-content">' + grid + '</div>');
    await $(".rx-fc-btn").waitFor({ state: "attached" });
    check("the pin from Home is not on another friend's card", !await $(".rx-fc-star").count());
    await $("li.avatar-card").evaluate(li => li.id = "102");
    await $(".rx-fc-star").waitFor({ timeout: 3000 }).catch(() => {});
    // 102 is pinned (above), 101 is not: whose box opens shows on the card and on the tick
    await $("li.avatar-card").hover(); await whole($(".rx-fc-btn")); await $(".rx-fc-btn").click();
    const organize = $('[role=dialog][aria-label^="Organize "]'); await whole(organize);
    check("Organize follows reused card", await $(".rx-fc-btn").count() === 1 && await $(".rx-fc-star").count() === 1 &&
      await organize.getByRole("checkbox", { name: "Pin to top", exact: true }).getAttribute("aria-checked") === "true");
    await page.keyboard.press("Escape"); await organize.waitFor({ state: "detached" });
    await shots("friends");
  });
  await step("requests and the hover card", async () => {
    await page.evaluate(() => location.hash = "!/friend-requests");
    await $(".rx-rq-sent").waitFor();
    await $("ul.avatar-cards").evaluate((ul, html) => ul.outerHTML = html, grid);
    await page.waitForTimeout(400);
    check("request dates follow replaced grid", await $(".rx-rq-sent").count() === 1);
    await shots("requests");
    await $(".avatar-name").hover();
    await $("#rx-peek:popover-open .name").filter({ hasText: "Player 101" }).waitFor();
    check("the card shows the player under the pointer", await $("#rx-peek:popover-open a[href$='/101/profile']").count() === 1);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, "preview.png") });
    await $(".avatar-name").evaluate(a => a.href = "/users/102/profile");
    await page.waitForTimeout(650);
    check("hover never shows an old player", !await $("#rx-peek:popover-open a[href$='/101/profile']").count());
    await shots("peek");
  });

  await step("a community left while it loads", async () => {
    hold = new Promise(resolve => release = resolve);
    const currency = page.waitForRequest(r => r.url().endsWith("/currency"));
    await visit("communities/77/First", '<div class="profile-header-details-owner-name">Owner</div><div class="profile-insights-container">Members</div>');
    await currency;
    await page.evaluate(() => history.pushState(null, "", "/communities/88/Second"));
    release();
    await page.waitForTimeout(400); await alone(".rx-gx-hidden");
    check("previous community details discarded", !await $(".rx-gx-funds,.rx-gx-created").count());
    await whole($(".rx-gx-hidden")); await $(".rx-gx-hidden").click();
    await until("the games of a community are asked for", () => calls.some(p => p.endsWith("/gamesV2")), 5000).catch(() => {});
    check("community actions use current route", calls.includes("/v2/groups/88/gamesV2") && !calls.includes("/v2/groups/77/gamesV2"));
    await shots("community");
  });
  await step("bulk unfriend", async () => {
    await visit("users/friends", '<div class="friends-content">' + grid + '</div>', { "friends.bulkUnfriend": true });
    const select = $("#rx-fc-bar").getByRole("button", { name: "Select friends", exact: true }); await whole(select); await select.click();
    check("selection hit area at least 24px", (await $(".rx-fc-sel").boundingBox()).width >= 24);
    await $(".avatar-name").click();
    const go = page.getByRole("group", { name: "Selected friends" }).getByRole("button", { name: "Unfriend", exact: true }); await whole(go); await go.click();
    await changedAccount("Unfriend 1", "bulk unfriend");
    await shots("bulk");
  });

  await step("a profile", async () => {
    await visit("users/101/profile", '<div class="user-profile-header"><h1>Player</h1><button>Pending</button><button id="native" onclick="this.dataset.ran=1">Unfriend</button></div>', { "friends.cancelRequest": true });
    const cancel = $("[data-rx=cancel-request]").getByRole("button", { name: "Cancel request" }); await whole(cancel); await cancel.click();
    await changedAccount("Cancel request", "withdrawal");
    await shots("pending");
    await $("#native").click();
    await changedAccount("Unfriend", "unfriend on a profile");
    check("account switch prevents native replay", !await $("#native").getAttribute("data-ran"));
  });

  await step("bulk leave", async () => {
    await visit("communities", '<div class="groups-list-sidebar" style="width:300px;min-height:200px"></div><h1>Communities</h1>', { "groups.bulkLeave": true });
    const leave = $("#rx-gx-leave").getByRole("button"); await whole(leave); await leave.click();
    const list = $("dialog[open]").first(), tick = list.getByRole("checkbox", { name: "Test", exact: true }), leaveGo = list.getByRole("button", { name: "Leave selected" });
    await tick.waitFor(); await whole(tick); await tick.click();
    await until("one community is ticked", async () => await tick.getAttribute("aria-checked") === "true" && await leaveGo.isEnabled());
    await whole(leaveGo); await leaveGo.click();
    const yes = ask.getByRole("button", { name: "Leave 1 community", exact: true }); await yes.waitFor();
    check("Cancel focused before leaving", await focused(ask.getByRole("button", { name: "Cancel", exact: true })));
    await shots("leave-confirm");
    await until("the button is awake", () => yes.isEnabled()); // else a script's press would fail for the wrong reason
    await yes.evaluate(b => b.click());
    await page.waitForTimeout(350);
    check("scripted leave ignored", !writes && await yes.count() === 1);
    await changedAccount("Leave 1 community", "bulk leave");
    await shots("leave");
  });
} catch (error) {
  check("suite ran to the end (" + (error?.message ?? error).split("\n")[0] + ")", false);
  console.error(error);
} finally {
  clearTimeout(watchdog);
  await ctx.close().catch(() => {});
}
console.log(failures.length ? "\nSOME FAILED" : "\nALL PASS");
process.exit(failures.length ? 1 : 0);
