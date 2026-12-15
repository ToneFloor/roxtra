// Profile extras ("Roxtra details" card). Phase 1: every Roblox call stubbed (nothing real touched), DOM mimics the real
// profile header chain (.profile-platform-container > .profile-header-overlay ... .user-profile-header). Phase 2 (LIVE=1 or default):
// one public logged-out load of a real profile for the creator-stats row (read-only GETs).
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-pd-")), { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
// Notes are per Roblox account (roxtra.profile.notes@<viewer id>). The mock viewer is 10; account 77 shares the browser and has its own note about user 42.
const getNotes = (who = 10) => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k] ?? null, `roxtra.profile.notes@${who}`);
const clearStore = (keys) => sw.evaluate((k) => chrome.storage.local.remove(k), keys);

const DAY = 86_400_000, now = Date.now();
const insightsResp = { userInsights: [{ targetUser: "42", profileInsights: [
  { insightCase: 1, mutualFriendInsight: { mutualFriends: { 7: { username: "amy", displayName: "Amy A" }, 8: { username: "bo" } } } },
  { insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: Math.floor((now - 400 * DAY) / 1000) } } },
  { insightCase: 5, userAgeVerifiedInsight: { verifiedAgeBandLabel: "18+" } },
  { insightCase: 8, playedTogetherInsight: { havePlayedTogether: true, mostFrequentUniverseId: 9001 } },
] }] };
let authed = 10; const calls = { insights: 0, about: 0, userGames: 0, universes: 0, groups: 0, authed: 0 }; const posts = [];
const state = { csrfSeen: 0 };
const stubHtml = "<!doctype html><title>profile</title><body style='font:16px sans-serif;margin:0'><div id='wrap'><div class='profile-platform-container'><div>" +
  "<div class='profile-header-overlay'><div id='user-profile-header-bg' style='background:#456;height:140px;color:#fff'><div class='user-profile-header'>Header (stub) <button id='user-profile-header-contextual-menu-button'>...</button></div></div></div>" +
  "<div class='profile-currently-wearing' style='height:120px;background:#dde'>Currently Wearing (stub)</div></div></div></div></body>";

try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  await page.route(/^https:\/\/www\.roblox\.com\/users\/\d+\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: stubHtml }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => { calls.authed++; authed ? json(r, { id: authed, name: "me" }) : json(r, { errors: [] }, 401); });
  await page.route(/users\.roblox\.com\/v1\/users\/42$/, (r) => json(r, { id: 42, name: "target", displayName: "Target", hasVerifiedBadge: false, created: new Date(now - 3000 * DAY).toISOString() }));
  await page.route(/apis\.roblox\.com\/profile-insights-api\/v1\/multiProfileInsights/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    if (!r.request().headers()["x-csrf-token"]) { state.csrfSeen++; return json(r, {}, 403, { "x-csrf-token": "tok", "access-control-expose-headers": "x-csrf-token" }); }
    const b = JSON.parse(r.request().postData() ?? "{}"); posts.push(b); calls.insights++;
    json(r, insightsResp);
  });
  await page.route(/apis\.roblox\.com\/profile-platform-api\/v1\/profiles\/get/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    calls.about++;
    json(r, { components: { About: { socialLinks: { youtube: { url: "https://youtube.com/@target", target: "@target" }, discord: { url: "javascript:alert(1)", target: "evil" }, twitch: { url: "https://twitch.tv/target", target: "target" } } } } });
  });
  await page.route(/games\.roblox\.com\/v2\/users\/42\/games/, (r) => { calls.userGames++; json(r, { nextPageCursor: null, data: [{ id: 9001 }, { id: 9002 }] }); });
  await page.route(/games\.roblox\.com\/v1\/games\?universeIds=/, (r) => {
    calls.universes++;
    json(r, { data: [{ id: 9001, name: "Obby Fun", rootPlaceId: 777, playing: 1500, visits: 3_000_000 }, { id: 9002, name: "Tycoon", rootPlaceId: 778, playing: 250, visits: 1_234_567 }] });
  });
  await page.route(/groups\.roblox\.com\/v1\/users\/42\/groups\/roles/, (r) => { calls.groups++; json(r, { data: [
    { group: { id: 1, memberCount: 12000, owner: { userId: 42 } }, role: { rank: 255 } },
    { group: { id: 2, memberCount: 999999, owner: { userId: 5 } }, role: { rank: 100 } }] }); });
  const rowText = async (k) => (await page.textContent(`#rx-pd [data-rx="${k}"]`).catch(() => null)) ?? "";
  const visible = async (k) => page.$eval(`#rx-pd [data-rx="${k}"]`, (e) => !e.hidden && e.offsetHeight > 0).catch(() => false);

  // 1. all rows, logged in as 10 viewing 42
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-pd [data-rx=creator]:not([hidden])", { timeout: 10000 });
  await page.waitForSelector("#rx-pd [data-rx=together]:not([hidden])", { timeout: 10000 });
  const prev = await page.$eval("#rx-pd", (e) => e.previousElementSibling?.className);
  check("card mounted right after .profile-header-overlay", prev === "profile-header-overlay", String(prev));
  const facts = await rowText("facts");
  check("friends since = 1y 1m with date", /Friends\s*1y 1m \(since /.test(facts), facts);
  check("joined date + age (3000d = 8y 2m)", /Joined/.test(facts) && /8y 2m/.test(facts), facts);
  check("age band chip", /Age\s*18\+ verified/.test(facts), facts);
  check("mutual chip count", /2 mutual friends/.test(facts), facts);
  check("mutual list hidden until click", await page.$eval("#rx-pd .rx-list", (e) => { const co = e.closest(".rx-co"); return co.offsetHeight === 0 && getComputedStyle(e).visibility === "hidden"; }));
  await page.click("#rx-pd button.rx-chip");
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#rx-pd .rx-list a")).visibility === "visible", null, { timeout: 3000 }); // the list slides open
  const mut = await page.$$eval("#rx-pd .rx-list a", (as) => as.map((a) => `${a.textContent}|${a.getAttribute("href")}`));
  check("mutual list shows names + profile links", mut.join(",") === "Amy A|/users/7/profile,bo|/users/8/profile", mut.join(","));
  const tog = await rowText("together"); const tl = await page.$eval("#rx-pd [data-rx=together] a", (a) => a.getAttribute("href"));
  check("most-played-together game link", /Obby Fun/.test(tog) && tl === "/games/777/-", tog + " " + tl);
  const soc = await page.$$eval("#rx-pd [data-rx=social] a", (as) => as.map((a) => `${a.textContent}|${a.href}|${a.rel}|${a.target}`));
  check("social links: javascript: dropped, rel/target safe", soc.length === 2 && soc.every((s) => !s.includes("javascript")) && /noopener/.test(soc[0]) && /_blank/.test(soc[0]), soc.join(" ; "));
  const cr = await rowText("creator");
  check("creator: playing/visits/experiences", /1\.8K playing now/.test(cr) && /4\.2M visits/.test(cr) && /2 experiences/.test(cr), cr);
  check("creator: owned community only (12K, not the 999999 one)", /Owns 1 community \(12K members\)/.test(cr), cr);
  check("insights POST bodies", posts.length === 2 && posts[0].userIds[0] === "42" && posts[0].rankingStrategy === "tc_info_boost" && posts[1].rankingStrategy === "profile_info_boost", JSON.stringify(posts));
  check("CSRF handshake worked (insight retried after 403)", state.csrfSeen >= 1 && calls.insights >= 2);
  await page.screenshot({ path: path.join(OUT, "profileextras-full.png") });
  await page.locator("#rx-pd").screenshot({ path: path.join(OUT, "profileextras-card.png") });

  // 2. notes: add, persist, reload, other user untouched, clear
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.profile.notes@77": { 42: "secret note by 77" } }); });
  await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-pd .rx-note");
  check("note row shows placeholder (account 77's note about the same user is not shown)", /Add a private note/.test(await rowText("note")) && !/secret note by 77/.test(await page.$eval("#rx-pd", (e) => e.textContent)));
  await page.click("#rx-pd .rx-note"); await page.fill("#rx-pd textarea", "  met in Obby Fun  "); await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => /met in Obby Fun/.test(document.querySelector("#rx-pd .rx-note")?.textContent ?? ""));
  let notes = await getNotes();
  check("note stored trimmed under id 42", notes?.["42"] === "met in Obby Fun", JSON.stringify(notes));
  await sw.evaluate(async () => { const g = (await chrome.storage.local.get("roxtra.profile.notes@10"))["roxtra.profile.notes@10"]; await chrome.storage.local.set({ "roxtra.profile.notes@10": { ...g, 43: "other user" } }); });
  await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-pd .rx-note");
  check("note persists after reload", /met in Obby Fun/.test(await rowText("note")));
  await page.click("#rx-pd .rx-note"); await page.fill("#rx-pd textarea", "x".repeat(400)); await page.keyboard.press("Escape");
  check("Escape cancels the edit", /met in Obby Fun/.test(await rowText("note")) && (await getNotes())["42"] === "met in Obby Fun");
  await page.click("#rx-pd .rx-note"); await page.fill("#rx-pd textarea", "   "); await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => /Add a private note/.test(document.querySelector("#rx-pd .rx-note")?.textContent ?? ""));
  notes = await getNotes();
  check("empty note deletes only this user's note", notes?.["42"] === undefined && notes?.["43"] === "other user", JSON.stringify(notes));
  const html = await page.$eval("#rx-pd", (e) => e.innerHTML);
  check("note text is text, not HTML", !/<img|<script/.test(html));
  check("account 77's notes are untouched and no unscoped key was written", (await getNotes(77))?.["42"] === "secret note by 77" && !(await sw.evaluate(async () => "roxtra.profile.notes" in (await chrome.storage.local.get("roxtra.profile.notes")))));

  // 3. collapse persists
  await page.click("#rx-pd .rx-tg");
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#rx-pd .rx-bd")).visibility === "hidden", null, { timeout: 3000 }); // the body slides shut, then turns visibility:hidden
  check("collapse hides body", await page.$eval("#rx-pd .rx-bd", (e) => getComputedStyle(e).visibility === "hidden" && e.closest(".rx-co").offsetHeight === 0));
  await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-pd");
  check("collapsed state persists", await page.$eval("#rx-pd", (e) => e.classList.contains("rx-min")));
  await page.click("#rx-pd .rx-tg");

  // 4. own profile: no notes, no friends rows, no insights call
  authed = 42; const before = calls.insights;
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-pd [data-rx=creator]:not([hidden])", { timeout: 10000 });
  check("own profile: no note row", !(await page.$("#rx-pd [data-rx=note]")));
  check("own profile: no mutual/friends chip, no insights call", !/mutual|Friends\s/.test(await rowText("facts")) && calls.insights === before, await rowText("facts"));
  check("own profile: creator stats still shown", /playing now/.test(await rowText("creator")));

  // 5. logged out: no insights, no notes crash, creator + joined still work
  authed = 0; const b2 = calls.insights;
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-pd [data-rx=creator]:not([hidden])", { timeout: 10000 });
  check("logged out: no insights call, no friends chips", calls.insights === b2 && !/mutual|Friends\s/.test(await rowText("facts")));
  check("logged out: no note row (notes belong to an account)", !(await page.$("#rx-pd [data-rx=note]")));
  check("logged out: joined + creator rows present", /Joined/.test(await rowText("facts")) && /playing now/.test(await rowText("creator")));

  // 6. settings off
  authed = 10; await setSettings({ "profileExtras.creator": false, "profileExtras.social": false, "profileExtras.notes": false, "profileExtras.friends": false, "profileExtras.extras": true });
  const g0 = calls.userGames, a0 = calls.about, i0 = calls.insights;
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-pd [data-rx=facts]:not([hidden])", { timeout: 10000 });
  await page.waitForTimeout(500);
  check("sub-toggles off: no creator/about calls, no creator/social/note rows", calls.userGames === g0 && calls.about === a0 && !(await page.$("#rx-pd [data-rx=note]")) && !(await visible("creator")));
  check("friends off but extras on: age chip yes, friends-since no", /Age/.test(await rowText("facts")) && !/Friends\s/.test(await rowText("facts")) && !/mutual/.test(await rowText("facts")) && calls.insights > i0);
  await setSettings({ "profileExtras.enabled": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  check("master toggle off: no card", !(await page.$("#rx-pd")));
  await setSettings({ "profileExtras.enabled": true, "profileExtras.creator": true, "profileExtras.social": true, "profileExtras.notes": true, "profileExtras.friends": true });

  // 7. fallback when the header layout is missing (Roblox redesign): floating card, still works
  await page.route(/^https:\/\/www\.roblox\.com\/users\/77\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><body><h1>unknown layout</h1></body>" }));
  authed = 10;
  await page.goto("https://www.roblox.com/users/77/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-pd.rx-float", { timeout: 15000 }).catch(() => {});
  check("fallback: floating card when header not found", !!(await page.$("#rx-pd.rx-float")));
  check("no page errors", errs.length === 0, errs.join("|"));

  // Phase 2: live, logged out, public read-only
  if (process.env.LIVE !== "0") {
    await clearStore(["roxtra.profile.cardMin"]);
    const live = await ctx.newPage(); const lerrs = [];
    live.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack ?? "")) lerrs.push(e.message); });
    const liveUid = process.env.LIVE_UID ?? "1";
    await live.goto(`https://www.roblox.com/users/${liveUid}/profile`, { waitUntil: "domcontentloaded" });
    await live.waitForSelector("#rx-pd [data-rx=creator]:not([hidden])", { timeout: 40000 }).catch(() => {});
    const lc = (await live.textContent('#rx-pd [data-rx="creator"]').catch(() => "")) ?? "";
    const lf = (await live.textContent('#rx-pd [data-rx="facts"]').catch(() => "")) ?? "";
    const where = await live.$eval("#rx-pd", (e) => ({ prev: e.previousElementSibling?.className, float: e.classList.contains("rx-float"), top: Math.round(e.getBoundingClientRect().top) })).catch(() => null);
    console.log("LIVE creator row:", lc.trim().replace(/\s+/g, " "), "| facts:", lf.trim().replace(/\s+/g, " "), "| mount:", JSON.stringify(where));
    check("LIVE logged-out: creator stats row rendered from real APIs", /playing now/.test(lc) && /visits/.test(lc), lc);
    check("LIVE logged-out: joined chip", /Joined/.test(lf), lf);
    check("LIVE: card mounted under real header (not floating)", where && !where.float && /profile-header-overlay/.test(where.prev ?? ""), JSON.stringify(where));
    check("LIVE: no page errors from the extension", lerrs.length === 0, lerrs.join("|"));
    await live.screenshot({ path: path.join(OUT, "profileextras-live.png") });
  }
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
