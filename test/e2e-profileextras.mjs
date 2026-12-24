// Profile extras: friendship duration, the Rolimons graph link and Roblox's About dialog.
// Stand-in page (fixtures/profile.mjs), every Roblox call stubbed, nothing real touched.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { fixtureOpts, parts, press, routeProfiles, welcomed } from "./fixtures/profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-pd-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const part = parts(results);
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
  const data = { ...rolPlayer };
  if (rol.mode === "private") data.privacy_enabled = true;
  if (rol.mode === "rap") data.value = 0;
  r.fulfill({ status: 200, headers: h, body: JSON.stringify(data) });
});
const insightsResp = { userInsights: [{ targetUser: "42", profileInsights: [
  { insightCase: 1, mutualFriendInsight: { mutualFriends: {
    7: { username: "amy", displayName: "Amy A" }, 8: { username: "bo" },
    9: { username: "another", displayName: "Amy A" }, 11: { displayName: "LongDisplayNameHere" },
  } } },
  { insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: Math.floor((now - 400 * DAY) / 1000) } } },
  { insightCase: 5, userAgeVerifiedInsight: { verifiedAgeBandLabel: "18+" } },
  { insightCase: 8, playedTogetherInsight: { havePlayedTogether: true, mostFrequentUniverseId: 9001 } },
] }] };
let authed = 10; const calls = { insights: 0, userGames: 0, universes: 0, groups: 0, authed: 0 }; const posts = [];
const state = { csrfSeen: 0, userDetails: 0 };

try {
  await setSettings({ "profile.rolimons": false,
    "profile.status": false, "profile.avatar3d": false, "profile.avatarDownload": false, "profile.passes": false, "profile.hiddenGames": false }); // newer: their own pill and About read, checked in test/profile/plus.browser.mjs
  await welcomed(ctx);
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  await page.route(/^https:\/\/[a-z0-9.-]+\.(roblox|rbxcdn)\.com\//, (r) => r.abort()); // what no line below answers never leaves this computer
  await routeProfiles(page);
  const batches = [];
  const portrait = id => `https://tr.rbxcdn.com/face-${id}.svg`; // pictures come from Roblox's own servers only
  await page.route(/^https:\/\/tr\.rbxcdn\.com\/face-\d+\.svg$/, r => { const id = /face-(\d+)/.exec(r.request().url())[1]; return r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${id}" height="${id}"/>` }); });
  await page.route("https://tr.rbxcdn.com/broken.png", r => r.fulfill({ contentType: "image/png", body: Buffer.from("AA==", "base64") }));
  await page.route("https://thumbnails.roblox.com/v1/users/avatar-headshot?*", r => {
    const ids = new URL(r.request().url()).searchParams.get("userIds").split(",").map(Number);
    batches.push(ids.join());
    return json(r, { data: ids.reverse().filter(id => id !== 8).map(targetId => ({
      targetId, state: "Completed", imageUrl: targetId === 11 ? "https://tr.rbxcdn.com/broken.png" : portrait(targetId),
    })) });
  });
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => { calls.authed++; authed ? json(r, { id: authed, name: "me" }) : json(r, { errors: [] }, 401); });
  await page.route(/users\.roblox\.com\/v1\/users\/42$/, (r) => {
    state.userDetails++;
    return json(r, { id: 42, name: "target", displayName: "Target", hasVerifiedBadge: false, created: new Date(now - 3000 * DAY).toISOString() });
  });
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
  // "Explore" with the quick links (profile.links) is on by default and stands in the same row: counted apart from what this script is about
  const stats = page.locator(".rx-stat:not([data-rx=explore])"), explore = page.locator(".rx-stat[data-rx=explore]"), items = page.locator("[role=menuitem]");
  const menu = async () => { await press(explore); await items.first().waitFor(); const l = (await items.allInnerTexts()).map((t) => t.trim()).join(); await page.keyboard.press("Escape"); await items.first().waitFor({ state: "detached" }); return l; };
  const load = async () => {
    fixtureOpts.me = authed;
    await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('style[data-rx="profile/order"]', { state: "attached", timeout: 10000 }); // our features run
  };
  const about = async () => { await page.click(".more-btn"); await page.waitForSelector("#rx-about", { state: "attached", timeout: 10000 }); };
  const slot = (k) => page.waitForSelector(`#rx-about [data-rx=${k}]:not([hidden])`, { timeout: 10000 });
  // a press on something still fading in does not count, so wait until it stands
  const editNote = async () => { await page.waitForFunction(() => document.querySelector("#rx-about").getAnimations({ subtree: true }).length === 0); await page.click("#rx-about .rx-note"); };

  await part("friendship duration", async () => {
  // 1. Friendship duration, logged in as 10 viewing 42
  await load(); await page.waitForSelector('.rx-stat[data-rx="friends"]', { timeout: 10000 }); await explore.waitFor();
  await page.waitForFunction(() => !document.querySelector(".user-profile-header").getAnimations({ subtree: true }).length); // a pill still sliding in stands a few px lower
  const row = await page.locator(".user-profile-header .flex-nowrap > *").evaluateAll((es) => es.map((e) => [e.getBoundingClientRect(), e.dataset.rx ?? "Roblox"]).sort(([a], [b]) => a.top - b.top || a.left - b.left).map((x) => x[1]).join());
  check("friendship duration follows the native counts, with exact date on hover; after it only Explore",
    row === "Roblox,Roblox,Roblox,friends,explore" && await stats.count() === 1 && await stats.evaluate(e =>
      e.textContent === "Friends for 1y 1m" && /^Friends since .*\d{4}/.test(e.title)), row);
  // the communities are asked for once at the start, for the roles under the community tiles (profile/ask.feature.ts); About uses that answer later
  check("no About requests before opening", !state.userDetails && !calls.userGames && calls.groups === 1 && !batches.length, JSON.stringify({ ...state, ...calls, batches }));

  });
  let ok = await part("the About dialog", async () => {
  // 2. the About dialog
  // R2a (C7): creator stats are fetched when the dialog opens and is on screen, not before (checked above: zero calls before the click)
  await about(); for (const k of ["joined", "online", "mutual", "age", "together", "creator", "note"]) await slot(k);
  check("Joined fallback appears in About with age", /8y 2m/.test(await rowText("joined")));
  check("About titles are level 3 and native labels stay intact", await page.evaluate(() =>
    [...document.querySelectorAll("#rx-about > [data-rx]")].every(s => s.firstElementChild.matches("h3")) &&
    !!document.querySelector(".body > div > span.group-description-dialog-body-header")));
  check("last online", /Last online.*3 hours? ago/i.test(await rowText("online")) || /3h ago/.test(await rowText("online")), await rowText("online"));
  const links = page.locator("#rx-about .rx-list a");
  await page.waitForFunction(() => { const has = [...document.querySelectorAll("#rx-about .rx-list img")].filter((i) => i.hasAttribute("src")); return has.length === 2 && has.every((i) => i.complete); }); // the broken one is gone again
  const mut = await links.evaluateAll(as => as.map(a => `${a.textContent}|${a.getAttribute("href")}`));
  check("mutuals keep distinct links in order, even with identical names",
    mut.join(",") === "Amy A|/users/7/profile,bo|/users/8/profile,Amy A|/users/9/profile,LongDisplayNameHere|/users/11/profile", mut.join(","));
  check("one batch maps reversed headshots by ID and keeps missing or failed images out",
    batches.length === 1 && batches[0] === "7,8,9,11" && await links.evaluateAll(as =>
      as.map(a => { const i = a.querySelector("img"); return i.checkVisibility() ? i.naturalWidth : undefined; }).join() === "7,,9," &&
      as.every(a => a.title === a.textContent && a.querySelector(".rx-face").offsetWidth === as[0].querySelector("img").offsetWidth)));
  await links.first().focus();
  await page.keyboard.press("Tab");
  check("one visible keyboard stop per mutual", await links.nth(1).evaluate(a =>
    a.matches(":focus-visible") && getComputedStyle(a).outlineStyle !== "none"));
  check("verified age", /18\+/.test(await rowText("age")), await rowText("age"));
  const tl = await page.$eval("#rx-about [data-rx=together] a", (a) => a.getAttribute("href"));
  check("most-played-together game link", /Obby Fun/.test(await rowText("together")) && tl === "/games/777/-", tl);
  const cr = await rowText("creator");
  check("creator: playing/visits/games, owned community only", /1\.8K playing now/.test(cr) && /4\.2M visits/.test(cr) && /2 games/.test(cr) && /owns 1 community \(12K members\)/.test(cr), cr);
  check("insights POST bodies", posts.length === 2 && posts[0].userIds[0] === "42" && posts[0].rankingStrategy === "tc_info_boost" && posts[1].rankingStrategy === "profile_info_boost", JSON.stringify(posts));
  check("CSRF handshake worked (insight retried after 403)", state.csrfSeen >= 1 && calls.insights >= 2);
  await page.screenshot({ path: path.join(OUT, "profileextras-about.png") });
  });
  if (!ok) { await load().catch(() => {}); await about().catch(() => {}); }
  await part("closing and opening About again", async () => {
  await page.click("#close");
  await page.evaluate(() => {
    const more = document.querySelector(".more-btn"), open = more.onclick;
    more.onclick = () => {
      open();
      document.querySelector(".body").insertAdjacentHTML("beforeend", '<div><span class="group-description-dialog-body-header">Join Date</span><span>Jan 2020</span></div>');
    };
  });
  await about(); await slot("creator");
  check("native join date suppresses the fallback", !(await visible("joined")));
  check("closing and reopening shows our sections once", await page.$$eval("#rx-about", (e) => e.length) === 1);

  });
  await part("notes", async () => {
  // 3. notes: add, persist, reload, other user untouched, clear
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.profile.notes@77": { 42: "secret note by 77" } }); });
  await load(); await about(); await slot("note");
  check("note shows the placeholder (account 77's note about the same user is not shown)", /Write something about this player/.test(await rowText("note")) && !/secret note by 77/.test(await page.$eval("#rx-about", (e) => e.textContent)));
  await editNote(); await page.fill("#rx-about textarea", "  met in Obby Fun  "); await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => /met in Obby Fun/.test(document.querySelector("#rx-about .rx-note")?.textContent ?? ""));
  await page.waitForTimeout(300);
  let notes = await getNotes();
  check("note stored trimmed under id 42", notes?.["42"] === "met in Obby Fun", JSON.stringify(notes));
  await sw.evaluate(async () => { const g = (await chrome.storage.local.get("roxtra.profile.notes@10"))["roxtra.profile.notes@10"]; await chrome.storage.local.set({ "roxtra.profile.notes@10": { ...g, 43: "other user" } }); });
  await load(); await about(); await slot("note");
  check("note persists after reload", /met in Obby Fun/.test(await rowText("note")));
  await editNote(); await page.fill("#rx-about textarea", "x".repeat(400)); await page.keyboard.press("Escape");
  check("Escape cancels the edit", /met in Obby Fun/.test(await rowText("note")) && (await getNotes())["42"] === "met in Obby Fun");
  await editNote(); await page.fill("#rx-about textarea", "<img src=x onerror=alert(1)>"); await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => /<img/.test(document.querySelector("#rx-about .rx-note")?.textContent ?? ""));
  check("note text is text, not HTML", !(await page.$("#rx-about [data-rx=note] img")));
  await editNote(); await page.fill("#rx-about textarea", "   "); await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => /Write something about this player/.test(document.querySelector("#rx-about .rx-note")?.textContent ?? "")); await page.waitForTimeout(300);
  notes = await getNotes();
  check("empty note deletes only this user's note", notes?.["42"] === undefined && notes?.["43"] === "other user", JSON.stringify(notes));
  check("account 77's notes are untouched and no unscoped key was written", (await getNotes(77))?.["42"] === "secret note by 77" && !(await sw.evaluate(async () => "roxtra.profile.notes" in (await chrome.storage.local.get(null)))));

  });

  // 4. own profile, 5. logged out: no note, no friend data, no insights call; creator stats and Joined stay
  for (const [who, id] of [["own profile", 42], ["logged out", 0]]) {
    await part(who, async () => {
    authed = id; const before = calls.insights;
    await load(); const links = await menu();
    check(`${who}: Explore stands once, with the quick links alone`, links === "Rolimons,Inventory page,Favorites page,Copy ID" && await explore.count() === 1, links);
    await about(); await slot("creator"); await slot("joined");
    check(`${who}: Joined and creator stats in About, no insights call`, await stats.count() === 0 &&
      !(await visible("note")) && !(await visible("mutual")) && !(await visible("online")) && calls.insights === before);
    });
  }

  // The Limiteds section says the same and more, so the line stands only without it (the other side: test/trades-money/profile-end.browser.mjs).
  // 5b. The graph stays below the stats, including a disabled native Friends link.
  authed = fixtureOpts.me = 10;
  insightsResp.userInsights[0].profileInsights[1].friendshipAgeInsight.friendsSinceDateTime.seconds = Math.floor(now / 1000);
  await setSettings({ "profile.rolimons": true, "profile.limiteds": false, "profileExtras.extras": false, "profile.wearing": false, "profile.inventory": false, "tags.profile": false });
  const go = (id) => page.goto(`https://www.roblox.com/users/${id}/profile`, { waitUntil: "domcontentloaded" });
  const graph = page.locator(".user-profile-header > .flex-nowrap + a.rx-stat[data-rx=rolimons]");
  const duration = page.locator(".user-profile-header .flex-nowrap > .rx-stat[data-rx=friends]");
  await part("Rolimons line and a disabled Friends link", async () => {
  await go(42);
  await page.locator(".user-profile-header a.radius-circle").first().evaluate(a => a.setAttribute("aria-disabled", "true"));
  await graph.waitFor(); await duration.waitFor();
  await page.waitForFunction(() => document.querySelector(".rx-stat[data-rx=friends]")?.getAnimations({ subtree: true }).length === 0); // it fades in
  const friend = await duration.evaluate((e) => ({ text: e.textContent, opacity: getComputedStyle(e).opacity, off: e.parentElement.firstElementChild.getAttribute("aria-disabled") }));
  check("disabled native Friends stays disabled without dimming the duration", friend.text === "Friends since today" && friend.opacity === "1" && friend.off === "true", JSON.stringify(friend));
  check("graph between stats and bio has both figures", await graph.evaluate(a =>
    a.textContent === "Rolimons value R$ 1,356,466,797 · RAP R$ 432,413,636" && a.href === "https://www.rolimons.com/player/42" &&
    a.nextElementSibling.matches("p") && /graph/.test(a.title) && !a.classList.contains("radius-circle")));
  await page.locator(".rx-stat").evaluateAll(es => es.forEach(e => e.remove()));
  await graph.waitFor(); await duration.waitFor(); await explore.waitFor();
  check("redraw restores both elements and Explore once", await stats.count() === 2 && await explore.count() === 1);
  const redrawn = await menu();
  check("Explore still works after a redraw, without a second way to Rolimons", redrawn === "Inventory page,Favorites page,Copy ID", redrawn);
  check("one request for the profile view", rol.calls.length === 1 && rol.calls[0] === "/players/v1/playerinfo/42", rol.calls.join());
  await page.locator(".user-profile-header").screenshot({ path: path.join(OUT, "profile-rolimons.png") });
  });
  await part("Rolimons from the cache", async () => {
  await setSettings({ "profileExtras.friends": false });
  await go(42); await graph.waitFor();
  check("opening the profile again uses the cached answer: no second request", rol.calls.length === 1, rol.calls.join());
  });
  await part("Rolimons: private", async () => {
  rol.mode = "private"; await go(43); await page.waitForTimeout(1200);
  check("private inventory hides the graph", rol.calls.length === 2 && await stats.count() === 0, rol.calls.join());
  });
  await part("Rolimons: no answer", async () => {
  rol.mode = "fail"; await go(44); await page.waitForTimeout(1200);
  check("Rolimons fails without breaking the page", rol.calls.length === 3 && await stats.count() === 0 && errs.length === 0, rol.calls.join());
  });
  await part("Rolimons: RAP alone", async () => {
  rol.mode = "rap"; await go(46); await graph.waitFor();
  check("RAP alone is never called value", await graph.textContent() === "Rolimons RAP R$ 432,413,636", await graph.textContent());
  });
  await part("Rolimons off", async () => {
  await setSettings({ "profile.rolimons": false }); rol.mode = "ok"; const r0 = rol.calls.length; await go(45); await page.waitForTimeout(1200);
  check("setting off: no graph, no request", rol.calls.length === r0 && await stats.count() === 0);
  });
  await setSettings({ "profile.rolimons": false, "profile.limiteds": true, "profileExtras.extras": true, "profileExtras.friends": true, "profile.wearing": true, "profile.inventory": true, "tags.profile": true });

  // 6. settings off
  await part("parts of the extras off", async () => {
  authed = 10; await setSettings({ "profileExtras.creator": false, "profileExtras.notes": false, "profileExtras.friends": false });
  const g0 = calls.userGames, batchesBefore = batches.length;
  await load(); await about(); await slot("age"); await page.waitForTimeout(500);
  check("sub-toggles off: no creator call, note, mutuals or Friends pill; age stays", calls.userGames === g0 && batches.length === batchesBefore && !(await visible("creator")) && !(await visible("note")) && !(await visible("mutual")) && await stats.count() === 0);
  });
  await part("the extras off", async () => {
  await setSettings({ "profileExtras.enabled": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1200); await page.click(".more-btn"); await page.waitForTimeout(500);
  check("master toggle off: no pills, no sections", await stats.count() === 0 && !(await page.$("#rx-about")));
  await explore.waitFor(); await setSettings({ "profile.links": false }); await explore.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  check("quick links off too: nothing of ours left beside the counts", !(await page.$(".rx-stat")));
  });
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
