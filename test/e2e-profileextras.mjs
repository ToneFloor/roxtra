// Profile extras: the Joined / Friends pills in Roblox's stats row and our sections in Roblox's About dialog (its "more" button).
// Stand-in page (fixtures/profile.mjs), every Roblox call stubbed, nothing real touched.
import { chromium } from "playwright";
import { routeProfiles } from "./fixtures/profile.mjs";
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

const DAY = 86_400_000, now = Date.now();
// Rolimons player lookup: the background worker asks api.rolimons.com; answered here from a recorded response (fixtures/rolimons-player.json).
const rolPlayer = JSON.parse(fs.readFileSync("test/fixtures/rolimons-player.json", "utf8"));
const rol = { calls: [], mode: "ok" };
await ctx.route("https://api.rolimons.com/**", (r) => {
  rol.calls.push(new URL(r.request().url()).pathname);
  const h = { "access-control-allow-origin": "*", "content-type": "application/json" };
  if (rol.mode === "fail") return r.fulfill({ status: 500, headers: h, body: "{}" });
  r.fulfill({ status: 200, headers: h, body: JSON.stringify(rol.mode === "private" ? { ...rolPlayer, privacy_enabled: true, value: 0, rap: 0 } : rolPlayer) });
});
const insightsResp = { userInsights: [{ targetUser: "42", profileInsights: [
  { insightCase: 1, mutualFriendInsight: { mutualFriends: { 7: { username: "amy", displayName: "Amy A" }, 8: { username: "bo" } } } },
  { insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: Math.floor((now - 400 * DAY) / 1000) } } },
  { insightCase: 5, userAgeVerifiedInsight: { verifiedAgeBandLabel: "18+" } },
  { insightCase: 8, playedTogetherInsight: { havePlayedTogether: true, mostFrequentUniverseId: 9001 } },
] }] };
let authed = 10; const calls = { insights: 0, userGames: 0, universes: 0, groups: 0, authed: 0 }; const posts = [];
const state = { csrfSeen: 0 };

try {
  await setSettings({ "profile.rolimons": false }); // its pill has its own section below; the pill counts in the sections before it are Joined / Friends only
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  await routeProfiles(page);
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => { calls.authed++; authed ? json(r, { id: authed, name: "me" }) : json(r, { errors: [] }, 401); });
  await page.route(/users\.roblox\.com\/v1\/users\/42$/, (r) => json(r, { id: 42, name: "target", displayName: "Target", hasVerifiedBadge: false, created: new Date(now - 3000 * DAY).toISOString() }));
  await page.route(/apis\.roblox\.com\/profile-insights-api\/v1\/multiProfileInsights/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    if (!r.request().headers()["x-csrf-token"]) { state.csrfSeen++; return json(r, {}, 403, { "x-csrf-token": "tok", "access-control-expose-headers": "x-csrf-token" }); }
    const b = JSON.parse(r.request().postData() ?? "{}"); posts.push(b); calls.insights++;
    json(r, insightsResp);
  });
  await page.route(/presence\.roblox\.com/, (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : json(r, { userPresences: [{ userId: 42, userPresenceType: 0, lastOnline: new Date(now - 3 * 3600e3).toISOString() }] }));
  await page.route(/games\.roblox\.com\/v2\/users\/42\/games/, (r) => { calls.userGames++; json(r, { nextPageCursor: null, data: [{ id: 9001 }, { id: 9002 }] }); });
  await page.route(/games\.roblox\.com\/v1\/games\?universeIds=/, (r) => {
    calls.universes++;
    json(r, { data: [{ id: 9001, name: "Obby Fun", rootPlaceId: 777, playing: 1500, visits: 3_000_000 }, { id: 9002, name: "Tycoon", rootPlaceId: 778, playing: 250, visits: 1_234_567 }] });
  });
  await page.route(/groups\.roblox\.com\/v1\/users\/42\/groups\/roles/, (r) => { calls.groups++; json(r, { data: [
    { group: { id: 1, memberCount: 12000, owner: { userId: 42 } }, role: { rank: 255 } },
    { group: { id: 2, memberCount: 999999, owner: { userId: 5 } }, role: { rank: 100 } }] }); });
  const rowText = async (k) => (await page.textContent(`#rx-about [data-rx="${k}"]`).catch(() => null)) ?? "";
  const visible = async (k) => page.$eval(`#rx-about [data-rx="${k}"]`, (e) => !e.hidden && e.offsetHeight > 0).catch(() => false);
  const pills = () => page.$$eval(".rx-stat", (es) => es.map((e) => e.textContent));
  const load = async () => { await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" }); await page.waitForSelector('.rx-stat[data-rx="joined"]', { timeout: 10000 }); };
  const about = async () => { await page.click(".more-btn"); await page.waitForSelector("#rx-about", { state: "attached", timeout: 10000 }); };
  const slot = (k) => page.waitForSelector(`#rx-about [data-rx=${k}]:not([hidden])`, { timeout: 10000 });

  // 1. pills, logged in as 10 viewing 42
  await load(); await page.waitForSelector('.rx-stat[data-rx="friends"]', { timeout: 10000 });
  check("pills sit at the end of Roblox's stats row, Joined first", await page.$eval(".user-profile-header a.radius-circle", (a) => [...a.parentElement.children].slice(-2).map((e) => e.dataset.rx).join() === "joined,friends"));
  check("Joined and Friends for 1y 1m", /^Joined \w+/.test((await pills())[0]) && (await pills())[1] === "Friends for 1y 1m", JSON.stringify(await pills()));
  check("exact dates on hover", await page.$$eval(".rx-stat", (es) => /8y 2m/.test(es[0].title) && /^Friends since .*\d{4}/.test(es[1].title)));
  check("no details card, and nothing for the dialog is fetched before it opens", !(await page.$("#rx-pd")) && calls.userGames === 0 && calls.groups === 0);
  await page.evaluate(() => document.querySelectorAll(".rx-stat").forEach((e) => e.remove()));
  await page.waitForTimeout(200); check("pills come back when React redraws the row", (await pills()).length === 2);

  // 2. the About dialog
  // R2a (C7): the creator stats (games pages, universe details, group roles) wait until our block is on screen. Push it far below the fold first.
  const far = await page.addStyleTag({ content: "#rx-about{margin-top:6000px!important}" });
  await page.click(".more-btn"); await page.waitForSelector("#rx-about", { state: "attached", timeout: 10000 });
  await page.waitForTimeout(1000);
  check("creator stats: zero requests while the About block is off screen", calls.userGames === 0 && calls.universes === 0 && calls.groups === 0 && !(await visible("creator")), JSON.stringify(calls));
  await page.evaluate(() => document.getElementById("rx-about")?.scrollIntoView());
  await slot("creator");
  check("creator stats: loaded once the block scrolls into view", calls.userGames === 1 && calls.groups === 1, JSON.stringify(calls));
  await far.evaluate((e) => e.remove()); await page.click("#close");
  await about(); for (const k of ["online", "mutual", "age", "together", "creator", "note"]) await slot(k);
  check("last online", /Last online.*3 hours? ago/i.test(await rowText("online")) || /3h ago/.test(await rowText("online")), await rowText("online"));
  const mut = await page.$$eval("#rx-about .rx-list a", (as) => as.map((a) => `${a.textContent}|${a.getAttribute("href")}`));
  check("mutual friends: names + profile links", mut.join(",") === "Amy A|/users/7/profile,bo|/users/8/profile", mut.join(","));
  check("verified age", /18\+/.test(await rowText("age")), await rowText("age"));
  const tl = await page.$eval("#rx-about [data-rx=together] a", (a) => a.getAttribute("href"));
  check("most-played-together game link", /Obby Fun/.test(await rowText("together")) && tl === "/games/777/-", tl);
  const cr = await rowText("creator");
  check("creator: playing/visits/experiences, owned community only", /1\.8K playing now/.test(cr) && /4\.2M visits/.test(cr) && /2 experiences/.test(cr) && /owns 1 community \(12K members\)/.test(cr), cr);
  check("insights POST bodies", posts.length === 2 && posts[0].userIds[0] === "42" && posts[0].rankingStrategy === "tc_info_boost" && posts[1].rankingStrategy === "profile_info_boost", JSON.stringify(posts));
  check("CSRF handshake worked (insight retried after 403)", state.csrfSeen >= 1 && calls.insights >= 2);
  await page.screenshot({ path: path.join(OUT, "profileextras-about.png") });
  await page.click("#close"); await about();
  check("closing and reopening shows our sections once", await page.$$eval("#rx-about", (e) => e.length) === 1);

  // 3. notes: add, persist, reload, other user untouched, clear
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.profile.notes@77": { 42: "secret note by 77" } }); });
  await load(); await about(); await slot("note");
  check("note shows the placeholder (account 77's note about the same user is not shown)", /Add a private note/.test(await rowText("note")) && !/secret note by 77/.test(await page.$eval("#rx-about", (e) => e.textContent)));
  await page.click("#rx-about .rx-note"); await page.fill("#rx-about textarea", "  met in Obby Fun  "); await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => /met in Obby Fun/.test(document.querySelector("#rx-about .rx-note")?.textContent ?? ""));
  await page.waitForTimeout(300);
  let notes = await getNotes();
  check("note stored trimmed under id 42", notes?.["42"] === "met in Obby Fun", JSON.stringify(notes));
  await sw.evaluate(async () => { const g = (await chrome.storage.local.get("roxtra.profile.notes@10"))["roxtra.profile.notes@10"]; await chrome.storage.local.set({ "roxtra.profile.notes@10": { ...g, 43: "other user" } }); });
  await load(); await about(); await slot("note");
  check("note persists after reload", /met in Obby Fun/.test(await rowText("note")));
  await page.click("#rx-about .rx-note"); await page.fill("#rx-about textarea", "x".repeat(400)); await page.keyboard.press("Escape");
  check("Escape cancels the edit", /met in Obby Fun/.test(await rowText("note")) && (await getNotes())["42"] === "met in Obby Fun");
  await page.click("#rx-about .rx-note"); await page.fill("#rx-about textarea", "<img src=x onerror=alert(1)>"); await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => /<img/.test(document.querySelector("#rx-about .rx-note")?.textContent ?? ""));
  check("note text is text, not HTML", !(await page.$("#rx-about img")));
  await page.click("#rx-about .rx-note"); await page.fill("#rx-about textarea", "   "); await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => /Add a private note/.test(document.querySelector("#rx-about .rx-note")?.textContent ?? "")); await page.waitForTimeout(300);
  notes = await getNotes();
  check("empty note deletes only this user's note", notes?.["42"] === undefined && notes?.["43"] === "other user", JSON.stringify(notes));
  check("account 77's notes are untouched and no unscoped key was written", (await getNotes(77))?.["42"] === "secret note by 77" && !(await sw.evaluate(async () => "roxtra.profile.notes" in (await chrome.storage.local.get(null)))));

  // 4. own profile, 5. logged out: no note, no friend data, no insights call; creator stats and Joined stay
  for (const [who, id] of [["own profile", 42], ["logged out", 0]]) {
    authed = id; const before = calls.insights;
    await load(); await about(); await slot("creator");
    check(`${who}: only Joined and creator stats, no insights call`, (await pills()).length === 1 && !(await visible("note")) && !(await visible("mutual")) && !(await visible("online")) && calls.insights === before, JSON.stringify(await pills()));
  }

  // 5b. Rolimons pill: one cached request per player, a link to their Rolimons page, hidden when there is nothing to show
  authed = 10;
  await setSettings({ "profile.rolimons": true, "profileExtras.extras": false, "profileExtras.friends": false, "profile.wearing": false, "profile.inventory": false, "tags.profile": false });
  const go = (id) => page.goto(`https://www.roblox.com/users/${id}/profile`, { waitUntil: "domcontentloaded" });
  await go(42); await page.waitForSelector('.rx-stat[data-rx="rolimons"]', { timeout: 10000 });
  const rp = await page.$eval('.rx-stat[data-rx="rolimons"]', (e) => ({ t: e.textContent, href: e.getAttribute("href"), tag: e.tagName, last: e === e.parentElement.lastElementChild, title: e.title }));
  check("Rolimons pill: value and RAP, a link to their Rolimons page", rp.t === "Rolimons value 1,356,466,797 · RAP 432,413,636" && rp.href === "https://www.rolimons.com/player/42" && rp.tag === "A" && /graph/.test(rp.title), JSON.stringify(rp));
  check("it sits in Roblox's stats row, in the same pill style", await page.$eval('.rx-stat[data-rx="rolimons"]', (e) => e.parentElement.contains(document.querySelector(".user-profile-header a.radius-circle")) && e.className.includes("radius-circle")));
  check("one request for the profile view", rol.calls.length === 1 && rol.calls[0] === "/players/v1/playerinfo/42", rol.calls.join());
  await page.locator(".user-profile-header").screenshot({ path: path.join(OUT, "profile-rolimons.png") });
  await go(42); await page.waitForSelector('.rx-stat[data-rx="rolimons"]', { timeout: 10000 });
  check("opening the profile again uses the cached answer: no second request", rol.calls.length === 1, rol.calls.join());
  rol.mode = "private"; await go(43); await page.waitForTimeout(1200);
  check("private inventory / no value: no pill", rol.calls.length === 2 && !(await page.$(".rx-stat")), rol.calls.join());
  rol.mode = "fail"; await go(44); await page.waitForTimeout(1200);
  check("Rolimons fails: no pill, nothing else breaks", rol.calls.length === 3 && !(await page.$(".rx-stat")) && errs.length === 0, rol.calls.join());
  await setSettings({ "profile.rolimons": false }); rol.mode = "ok"; const r0 = rol.calls.length; await go(45); await page.waitForTimeout(1200);
  check("setting off: no pill, no request", rol.calls.length === r0 && !(await page.$(".rx-stat")));
  await setSettings({ "profileExtras.extras": true, "profileExtras.friends": true, "profile.wearing": true, "profile.inventory": true, "tags.profile": true });

  // 6. settings off
  authed = 10; await setSettings({ "profileExtras.creator": false, "profileExtras.notes": false, "profileExtras.friends": false });
  const g0 = calls.userGames;
  await load(); await about(); await slot("age"); await page.waitForTimeout(500);
  check("sub-toggles off: no creator call, note, mutuals or Friends pill; age stays", calls.userGames === g0 && !(await visible("creator")) && !(await visible("note")) && !(await visible("mutual")) && (await pills()).length === 1);
  await setSettings({ "profileExtras.enabled": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1200); await page.click(".more-btn"); await page.waitForTimeout(500);
  check("master toggle off: no pills, no sections", !(await page.$(".rx-stat, #rx-about")));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
