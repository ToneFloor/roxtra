// J4 Game completion + J3 Queue to join (RX_OUT=dist-portB node test/e2e-completion-queuejoin.mjs).
// Part A: REAL logged-out public profile. Roblox now refuses the user badge list when logged out (403), so Start must stop after ONE request with a clear message.
// Part B: real profile page, the user's badge list MOCKED (it needs a login), everything else REAL (place->universe, universe badge lists); expected numbers are computed here, independently, from the live data.
// Part C: Cancel mid-run (mocked slow universe lists): requests stop, nothing saved.
// Part D: Queue to join, everything mocked: zero gamejoin/play-with-user calls, exactly one roblox:// launch, no repeat, cancel stops polling, default OFF.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };

// ── live facts for the expectation (read-only GETs, once) ──
const live = async (u) => (await fetch(u, { headers: { origin: "https://www.roblox.com" } })).json();
const U_BIG = 383310974, P_BIG = 920587237, U_ONE = 1229831100, P_ONE = 3455641165, B_ONE = 2124476433;
const bigBadges = (await live(`https://badges.roblox.com/v1/universes/${U_BIG}/badges?limit=100&sortOrder=Asc`)).data;
const oneBadges = (await live(`https://badges.roblox.com/v1/universes/${U_ONE}/badges?limit=100&sortOrder=Asc`)).data;
const ownedBig = bigBadges.slice(0, 3).map((b) => b.id);
const obt = (b) => b.enabled && b.statistics.awardedCount > 2;
const expBig = { total: bigBadges.length, att: bigBadges.filter(obt).length, attOwned: bigBadges.filter((b) => obt(b) && ownedBig.includes(b.id)).length };
const expOne = { total: oneBadges.length, att: oneBadges.filter(obt).length };
console.log("live expectation", JSON.stringify({ expBig, expOne }));
const userBadgeRow = (id, placeId, name) => ({ id, name: "b" + id, enabled: true, statistics: { awardedCount: 10, pastDayAwardedCount: 0, winRatePercentage: 1 }, awarder: { id: placeId, type: "Place", name } });

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-portB-")), { channel: "chromium", headless: true, viewport: { width: 1100, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
// Saved completion results are per Roblox account (roxtra.completion.v1@<viewer id>). Parts B and C are signed in as 10 through a stand-in
// <meta name="user-data"> (the pages themselves stay public/stubbed); Part A is genuinely logged out and must store nothing for anyone.
const readCache = (who = 10) => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k] ?? null, `roxtra.completion.v1@${who}`);
const allCacheKeys = () => sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("roxtra.completion")));
const clear = () => sw.evaluate(() => chrome.storage.local.remove("roxtra.completion.v1@10"));
const signIn = (page) => page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const m = document.createElement("meta"); m.setAttribute("name", "user-data"); m.dataset.userid = "10"; document.head.append(m);
  const st = document.createElement("style"); st.textContent = "#navigation-container{display:none!important}"; document.head.append(st); }));
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });

try {
  // ───────────── Part A: real, logged out ─────────────
  {
    const page = await ctx.newPage(); const errs = []; const mine = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("request", (r) => { if (/badges\.roblox\.com|multiget-place|universes\/v1/.test(r.url())) mine.push(r.url()); });
    await page.goto("https://www.roblox.com/users/156/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-gc", { timeout: 20000 });
    await page.waitForTimeout(1500);
    check("A: card mounted, nothing requested before Start", mine.length === 0, mine.join(" | "));
    check("A: Start label, no results, no progress bar shown", (await page.textContent("#rx-gc [data-rx=start]")) === "Start" && await page.$eval("#rx-gc [data-rx=run]", (e) => e.hidden));
    check("A: default OFF for Queue to join: no #rx-qj", !(await page.$("#rx-qj")));
    await page.locator("#rx-gc").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, "completion-A1-idle.png") });
    await page.click("#rx-gc [data-rx=start]");
    await page.waitForFunction(() => !document.querySelector("#rx-gc [data-rx=msg]")?.hidden, null, { timeout: 15000 });
    await page.waitForTimeout(2500);
    const msg = await page.textContent("#rx-gc [data-rx=msg]");
    check("A: real Roblox refuses -> clear message", /did not let Roxtra read this badge list/.test(msg), msg);
    check("A: exactly ONE request after Start (no retry hammering)", mine.length === 1 && /users\/156\/badges\?limit=100/.test(mine[0]), mine.join(" | "));
    check("A: Start is clickable again, run panel hidden, nothing saved", !(await page.$eval("#rx-gc [data-rx=start]", (e) => e.disabled)) && await page.$eval("#rx-gc [data-rx=run]", (e) => e.hidden) && (await allCacheKeys()).length === 0 && (await readCache()) === null);
    await page.locator("#rx-gc").screenshot({ path: path.join(OUT, "completion-A2-refused.png") });
    check("A: no page errors", errs.length === 0, errs.join(";"));
    await page.close();
  }

  // ───────────── Part B: real page + mocked user list, real totals ─────────────
  {
    const page = await ctx.newPage(); const mine = []; const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("request", (r) => { if (/badges\.roblox\.com|multiget-place|universes\/v1/.test(r.url())) mine.push(r.url()); });
    let userCalls = 0;
    await signIn(page);
    // account 77 already walked this very profile: account 10 must not see it (the card would say Refresh and show 77's games)
    await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.completion.v1@77": { 156: { ts: Date.now(), games: [{ placeId: 4242, universeId: 1, name: "Secret77 game", ownedCount: 1, total: 5, owned: 1, attTotal: 5, attOwned: 1 }], badgesFetched: 1, capped: false } } }); });
    await page.route(/badges\.roblox\.com\/v1\/users\/156\/badges\?/, (r) => {
      userCalls++;
      const rows = [...ownedBig.map((id) => userBadgeRow(id, P_BIG, "Big game")), userBadgeRow(B_ONE, P_ONE, "One-badge game")];
      json(r, { previousPageCursor: null, nextPageCursor: null, data: rows });
    });
    await page.goto("https://www.roblox.com/users/156/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-gc [data-rx=start]", { timeout: 20000 });
    await page.waitForTimeout(600);
    check("B: account 77's saved result for this profile is not shown to account 10 (Start, not Refresh; no results)", (await page.textContent("#rx-gc [data-rx=start]")) === "Start" && (await page.locator("#rx-gc [data-rx=games] li").count()) === 0 && !/Secret77/.test(await page.textContent("#rx-gc")));
    await page.click("#rx-gc [data-rx=start]");
    const sawBar = await page.waitForFunction(() => { const r = document.querySelector("#rx-gc [data-rx=run]"); return r && !r.hidden; }, null, { timeout: 5000 }).then(() => true, () => false);
    await page.waitForSelector("#rx-gc [data-rx=overall]", { timeout: 60000 });
    check("B: progress bar was shown while running", sawBar);
    const games = await page.$$eval("#rx-gc [data-rx=games] li", (ls) => ls.map((l) => ({ place: l.dataset.place, text: l.textContent, href: l.querySelector("a")?.getAttribute("href") })));
    const big = games.find((g) => g.place === String(P_BIG)), one = games.find((g) => g.place === String(P_ONE));
    const pct = (a, b) => (b > 0 ? ((a / b) * 100) : null);
    const want = (a, b) => `${a}/${b} ${pct(a, b) === null ? "n/a" : (pct(a, b) >= 99.95 || pct(a, b) === 0 ? Math.round(pct(a, b)) : pct(a, b).toFixed(1)) + "%"}`;
    check(`B: big game ${want(expBig.attOwned, expBig.att)} (real totals)`, !!big && big.text.includes(want(expBig.attOwned, expBig.att)), big?.text);
    check("B: game rows link to /games/<placeId>/-", big?.href === `/games/${P_BIG}/-`, big?.href);
    check("B: one-badge game has no obtainable badge -> 'no obtainable badges', not 0% or NaN", !!one && (expOne.att === 0 ? /no obtainable badges/.test(one.text) : true) && !/NaN/.test(one.text), one?.text);
    const ov = await page.textContent("#rx-gc [data-rx=overall]");
    const ovWant = pct(expBig.attOwned, expBig.att);
    check("B: overall = badge-weighted figure", ovWant !== null && ov.includes(ovWant.toFixed(1)) , `${ov} (want ${ovWant})`);
    const cache = await readCache();
    check("B: result saved for user 156 with both games, under account 10's key; account 77's entry untouched; nothing unscoped", !!cache?.["156"] && cache["156"].games.length === 2 && (await readCache(77))?.["156"]?.games?.[0]?.placeId === 4242 && !(await allCacheKeys()).includes("roxtra.completion.v1"), JSON.stringify(cache)?.slice(0, 200));
    check("B: request count is small and bounded", mine.length <= 8 && userCalls === 1, `${mine.length} requests: ${mine.map((u) => u.replace(/^https:\/\//, "").slice(0, 60)).join(" | ")}`);
    check("B: multiget (login only) was tried once, not retried", mine.filter((u) => /multiget-place/.test(u)).length === 1);
    await page.locator("#rx-gc").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, "completion-B1-results.png") });
    await page.locator("#rx-gc").screenshot({ path: path.join(OUT, "completion-B2-card.png") });
    // filter switch changes numbers
    await page.selectOption("#rx-gc select[aria-label='Which badges count']", "all");
    const all = await page.textContent("#rx-gc [data-rx=overall-detail]");
    check("B: 'Count every badge' counts every badge", all.includes(`of ${expBig.total + expOne.total} badges`), all);
    // reload: saved results appear with no request at all to our endpoints
    mine.length = 0;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-gc [data-rx=overall]", { timeout: 20000 });
    await page.waitForTimeout(1500);
    check("B: after reload saved results show with ZERO badge/place requests", mine.length === 0 && (await page.textContent("#rx-gc [data-rx=start]")) === "Refresh", mine.join(" | "));
    check("B: no page errors", errs.length === 0, errs.join(";"));
    await page.close();
  }

  // ───────────── Part C: cancel (stubbed page, slow mocked lists) ─────────────
  {
    await clear();
    const page = await ctx.newPage(); let uni = 0, atCancel = -1; await signIn(page);
    const stub = "<!doctype html><title>p</title><body style='font:16px sans-serif'><div id='wrap'><div class='profile-header-overlay'><div style='height:60px;background:#456'>stub header</div></div></div></body>";
    await page.route(/^https:\/\/www\.roblox\.com\/users\/77\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub }));
    await page.route(/badges\.roblox\.com\/v1\/users\/77\/badges\?/, (r) => json(r, { nextPageCursor: null, data: Array.from({ length: 12 }, (_, i) => userBadgeRow(1000 + i, 5000 + i, "G" + i)) }));
    await page.route(/games\.roblox\.com\/v1\/games\/multiget-place-details/, (r) => json(r, Array.from({ length: 12 }, (_, i) => ({ placeId: 5000 + i, universeId: 9000 + i, name: "Game " + i }))));
    await page.route(/badges\.roblox\.com\/v1\/universes\/\d+\/badges/, async (r) => { uni++; await new Promise((x) => setTimeout(x, 700)); json(r, { nextPageCursor: null, data: [{ id: 1, enabled: true, statistics: { awardedCount: 50 } }] }); });
    await page.goto("https://www.roblox.com/users/77/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-gc [data-rx=start]");
    await page.click("#rx-gc [data-rx=start]");
    await page.waitForFunction(() => /Counting each game/.test(document.querySelector("#rx-gc [data-rx=status]")?.textContent ?? ""), null, { timeout: 15000 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT, "completion-C1-running.png") });
    const barNow = await page.$eval("#rx-gc [role=progressbar]", (e) => Number(e.getAttribute("aria-valuenow")));
    check("C: progress bar moves past 40% in the totals phase", barNow >= 40, String(barNow));
    await page.click("#rx-gc [data-rx=cancel]");
    await page.waitForFunction(() => /Cancelled/.test(document.querySelector("#rx-gc [data-rx=msg]")?.textContent ?? ""), null, { timeout: 5000 });
    atCancel = uni; await page.waitForTimeout(3000);
    check("C: no further requests after Cancel (at most the one in flight)", uni - atCancel <= 0 && uni < 12, `at cancel ${atCancel}, later ${uni}`);
    check("C: cancelled run saves nothing; Start available again", (await readCache()) === null && !(await page.$eval("#rx-gc [data-rx=start]", (e) => e.disabled)));
    await page.close();
  }

  // ───────────── Part D: Queue to join, all mocked ─────────────
  {
    const page = await ctx.newPage(); const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    const stub = "<!doctype html><title>p</title><meta name='user-data' data-userid='10'><body style='font:16px sans-serif;margin:0'><div id='wrap'><div class='profile-platform-container'><div class='profile-header-overlay'><div style='height:90px;background:#456;color:#fff'>Header (stub) Target</div></div></div></div></body>";
    const JOB = "a1b2c3d4-1111-4222-8333-444455556666";
    const bad = []; let presence = 0, mode = "offline";
    page.on("request", (r) => { if (/gamejoin|play-with-user|join-game-instance|join-game\b/i.test(r.url())) bad.push(r.method() + " " + r.url()); });
    await page.addInitScript(() => { window.__launches = []; document.addEventListener("click", (e) => { const a = e.target?.closest?.("a"); if (a && /^roblox:/.test(a.href)) { window.__launches.push(a.href); e.preventDefault(); } }, true); });
    await page.route(/^https:\/\/www\.roblox\.com\/users\/42\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub }));
    await page.route(/users\.roblox\.com\/v1\/users\/42$/, (r) => json(r, { id: 42, name: "target", displayName: "Target Player", hasVerifiedBadge: false, created: "2015-01-01T00:00:00Z" }));
    await page.route(/gamejoin\.roblox\.com/, (r) => r.fulfill({ status: 200, headers: cors, body: "{}" }));
    await page.route(/presence\.roblox\.com\/v1\/presence\/users/, (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
      if (!r.request().headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok", "access-control-expose-headers": "x-csrf-token" });
      presence++;
      const body = JSON.parse(r.request().postData() ?? "{}");
      const row = mode === "offline" ? { userPresenceType: 0, userId: 42, lastLocation: "Offline" }
        : mode === "nojoin" ? { userPresenceType: 2, userId: 42, lastLocation: "Hidden game", placeId: 111, rootPlaceId: 111, gameId: null }
          : { userPresenceType: 2, userId: 42, lastLocation: "Cool Game", placeId: 111, rootPlaceId: 100, gameId: JOB, universeId: 5 };
      json(r, { userPresences: body.userIds?.[0] === 42 ? [row] : [] });
    });
    const launches = () => page.evaluate(() => window.__launches);

    // default OFF
    await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    check("D: setting default OFF: no Queue card, no presence call", !(await page.$("#rx-qj")) && presence === 0);

    await setSettings({ "queueJoin.enabled": true, "queueJoin.interval": 5, "completion.enabled": false, "profileExtras.enabled": false, "tags.profile": false, "profile.inspector": false, "outfit3d.enabled": false, "banned.profile": false, "peek.enabled": false });
    await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-qj [data-rx=toggle]", { timeout: 10000 });
    await page.waitForTimeout(1200);
    check("D: card shown with one-line explanation, nothing requested before clicking", presence === 0 && /opens Roblox once/.test(await page.textContent("#rx-qj")) && !(await page.$("#rx-gc")));
    await page.screenshot({ path: path.join(OUT, "queuejoin-D1-idle.png") });

    await page.click("#rx-qj [data-rx=toggle]");
    await page.waitForFunction(() => /Target Player is offline/.test(document.querySelector("#rx-qj [data-rx=status]")?.textContent ?? ""), null, { timeout: 8000 });
    check("D: queued: status visible, button says Leave queue", /Leave queue/.test(await page.textContent("#rx-qj [data-rx=toggle]")) && /as soon as they are in an experience you can join/.test(await page.textContent("#rx-qj [data-rx=status]")));
    await page.screenshot({ path: path.join(OUT, "queuejoin-D2-queued.png") });
    mode = "nojoin";
    await page.waitForFunction(() => /can't join/.test(document.querySelector("#rx-qj [data-rx=status]")?.textContent ?? ""), null, { timeout: 12000 });
    check("D: in a hidden/private game (no server id): keeps waiting, no launch", (await launches()).length === 0);
    mode = "joinable";
    await page.waitForFunction(() => window.__launches.length > 0, null, { timeout: 15000 });
    const L = await launches();
    check("D: exactly one launch with the roblox:// link (placeId + server id)", L.length === 1 && L[0] === `roblox://experiences/start?placeId=111&gameInstanceId=${JOB}`, JSON.stringify(L));
    const notice = await page.textContent("#rx-qj [data-rx=notice]");
    check("D: clear notice shown with manual link", /Target Player is in an experience you can join/.test(notice) && !!(await page.$("#rx-qj [data-rx=manual]")));
    await page.screenshot({ path: path.join(OUT, "queuejoin-D3-launched.png") });
    const pAtLaunch = presence;
    await page.waitForTimeout(13000);   // > 2 intervals
    check("D: no repeat: still ONE launch, polling stopped after launch", (await launches()).length === 1 && presence === pAtLaunch, `launches ${(await launches()).length}, presence ${presence} vs ${pAtLaunch}`);
    check("D: ZERO gamejoin / play-with-user requests in the whole run", bad.length === 0, bad.join(" | "));

    // a new queue + cancel
    mode = "offline";
    await page.click("#rx-qj [data-rx=toggle]");
    await page.waitForFunction(() => /is offline/.test(document.querySelector("#rx-qj [data-rx=status]")?.textContent ?? ""), null, { timeout: 8000 });
    const pBefore = presence;
    await page.click("#rx-qj [data-rx=toggle]");
    check("D: Leave queue shows 'Left the queue'", /Left the queue/.test(await page.textContent("#rx-qj [data-rx=status]")));
    mode = "joinable";
    await page.waitForTimeout(12000);
    check("D: after cancel no more presence calls and no launch even though joinable now", presence === pBefore && (await launches()).length === 1, `presence ${presence} vs ${pBefore}, launches ${(await launches()).length}`);
    check("D: still zero join requests", bad.length === 0, bad.join(" | "));
    check("D: no page errors", errs.length === 0, errs.join(";"));
    await page.close();
  }
} finally { await ctx.close(); }
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} checks passed`);
process.exit(bad ? 1 : 0);
