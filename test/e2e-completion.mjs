// Game completion on profiles (RX_OUT=dist-rogold node test/e2e-completion.mjs). Everything mocked: no request before Load,
// one scan, totals from the public universe lists, expand shows earned / not earned, Stop, 7-day cache, setting off removes it.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });

const ctx = await launchTempContext("rx-gc-", { channel: "chromium", headless: true, viewport: { width: 1200, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const off = { "profileExtras.enabled": false, "tags.profile": false, "profile.wearing": false, "banned.profile": false, "peek.enabled": false, "profile.inventory": false, "profile.friendsRow": false, "profile.rolimons": false };

const theme = (t) => `<!doctype html><title>p</title><meta name='user-data' data-userid='10'><body class='${t}-theme' style='font:16px sans-serif;margin:0;background:${t === "dark" ? "#121215" : "#fff"}'>
<div style='max-width:970px;margin:0 auto'><div class='profile-header-overlay'><div style='height:80px;background:#456;color:#fff'>Header (stub)</div></div>
<div class='profile-content'><div class='profile-currently-wearing' style='height:60px'>Currently wearing (stub)</div></div></div></body>`;
let pageTheme = "light";
const b = (id, place, awarded = 100, rate = 0.3, enabled = true) => ({ id, name: "b" + id, displayName: "Badge " + id, enabled, iconImageId: 1, statistics: { awardedCount: awarded, winRatePercentage: rate }, awarder: { id: place, type: "Place" } });
// player 42 owns: game A (place 10): 1,2,3 of 1..5 (5 has 1 winner); game B (place 20): 11 of 11..12; game C (place 30, many badges -> unknown)
const OWNED = [b(1, 10), b(11, 20), b(2, 10), b(3, 10), b(21, 30)];
const UNI = { 100: [b(1, 10), b(2, 10), b(3, 10), b(4, 10, 50, 0.04), b(5, 10, 1, 0.001)], 200: [b(11, 20), b(12, 20, 9, 0.02)] };
const counts = { owned: 0, uni: 0, places: 0, dates: 0 };
let slowUni = false;

try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/^https:\/\/www\.roblox\.com\/users\/42\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: theme(pageTheme) }));
  await page.route(/badges\.roblox\.com\/v1\/users\/42\/badges\?/, (r) => {
    counts.owned++;
    const cur = new URL(r.request().url()).searchParams.get("cursor");
    return json(r, cur ? { data: OWNED.slice(3), nextPageCursor: null } : { data: OWNED.slice(0, 3), nextPageCursor: "p2" });
  });
  await page.route(/badges\.roblox\.com\/v1\/users\/42\/badges\/awarded-dates/, (r) => { counts.dates++; return json(r, { data: [{ badgeId: 1, awardedDate: "2025-03-01T00:00:00Z" }, { badgeId: 3, awardedDate: "2025-04-01T00:00:00Z" }] }); });
  await page.route(/games\.roblox\.com\/v1\/games\/multiget-place-details/, (r) => {
    counts.places++;
    return json(r, [{ placeId: 10, universeId: 100, name: "Alpha Obby" }, { placeId: 20, universeId: 200, name: "Beta Tycoon" }, { placeId: 30, universeId: 300, name: "Gamma RPG" }]);
  });
  await page.route(/badges\.roblox\.com\/v1\/universes\/(\d+)\/badges/, async (r) => {
    counts.uni++;
    if (slowUni) await new Promise((res) => setTimeout(res, 1500));
    const u = Number(r.request().url().match(/universes\/(\d+)/)[1]);
    if (u === 300) return json(r, { data: [b(21, 30)], nextPageCursor: "more" + counts.uni }); // never ends: capped at 10 pages -> unknown total
    return json(r, { data: UNI[u] ?? [], nextPageCursor: null });
  });
  await page.route(/thumbnails\.roblox\.com/, (r) => json(r, { data: [] }));

  await setSettings(off);
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "load" });
  await page.waitForSelector("#rx-gc [data-rx=load]", { timeout: 10000 });
  await page.waitForTimeout(600);
  check("default ON: section with a Load button, no badge request before the click", counts.owned === 0 && counts.uni === 0);
  check("section sits inside .profile-content, after Roblox's sections", await page.evaluate(() => document.querySelector(".profile-content").lastElementChild.id === "rx-gc"));
  await page.screenshot({ path: path.join(OUT, "completion-idle.png") });

  await page.click("#rx-gc [data-rx=load]");
  await page.waitForSelector("#rx-gc [data-rx=summary]", { timeout: 20000 });
  check("one scan: both owned pages, one place call", counts.owned === 2 && counts.places === 1, JSON.stringify(counts));
  check("game C capped at 10 universe pages", counts.uni === 2 + 10, String(counts.uni));
  const rows = await page.$$eval("#rx-gc .rx-gc-game", (l) => l.map((x) => x.querySelector(".rx-gc-nm b").textContent + "|" + x.querySelector(".rx-gc-nm small").textContent + "|" + x.querySelector(".rx-gc-pc").textContent));
  check("rows sorted by completion, obtainable-only figures", JSON.stringify(rows) === JSON.stringify(["Alpha Obby|3 of 4 badges|75%", "Beta Tycoon|1 of 2 badges|50%", "Gamma RPG|1 badge · total unknown|–"]), JSON.stringify(rows));
  const sum = await page.textContent("#rx-gc [data-rx=summary]");
  check("summary: 3 games, 5 badges, overall %", /3\s*games/.test(sum) && /5\s*badges/.test(sum) && /66\.7%\s*overall/.test(sum), sum);
  await page.uncheck("#rx-gc [data-rx=obtainable]");
  const allRow = await page.textContent("#rx-gc .rx-gc-game[data-place='10'] small");
  check("obtainable switch off counts every badge", /3 of 5 badges/.test(allRow), allRow);
  await page.check("#rx-gc [data-rx=obtainable]");
  await page.selectOption("#rx-gc [data-rx=sort]", "name");
  check("sort by name", (await page.$$eval("#rx-gc .rx-gc-nm b", (l) => l.map((x) => x.textContent))).join() === "Alpha Obby,Beta Tycoon,Gamma RPG");
  await page.fill("#rx-gc [data-rx=search]", "beta");
  check("search filters games", (await page.$$eval("#rx-gc .rx-gc-game", (l) => l.length)) === 1);
  await page.fill("#rx-gc [data-rx=search]", "");

  const uniBefore = counts.uni;
  await page.click("#rx-gc .rx-gc-game[data-place='10'] .rx-gc-row");
  await page.waitForSelector("#rx-gc .rx-gc-game[data-place='10'] .rx-gc-b", { timeout: 8000 });
  const tiles = await page.$$eval("#rx-gc .rx-gc-game[data-place='10'] .rx-gc-b", (l) => l.map((x) => x.querySelector("b").textContent + "|" + x.querySelector(".rx-gc-st").textContent));
  check("expand: earned first (newest), then rarest; unobtainable marked", tiles[0].startsWith("Badge 3|Earned") && tiles[1].startsWith("Badge 1|Earned") && tiles[2].startsWith("Badge 2|Earned") && tiles[3] === "Badge 5|Not earned · not counted" && tiles[4] === "Badge 4|Not earned", JSON.stringify(tiles));
  check("expand reuses the lists read during the scan (no new universe request), one awarded-dates call", counts.uni === uniBefore && counts.dates === 1);
  check("expanded row says aria-expanded=true", await page.getAttribute("#rx-gc .rx-gc-game[data-place='10'] .rx-gc-row", "aria-expanded") === "true");
  await page.screenshot({ path: path.join(OUT, "completion-light.png"), fullPage: true });

  // cache: a reload shows the saved scan without reading badges again
  const before = { ...counts };
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#rx-gc [data-rx=summary]", { timeout: 10000 });
  await page.waitForTimeout(500);
  check("reload: saved scan shown, no badge requests", counts.owned === before.owned && counts.uni === before.uni && /Updated/.test(await page.textContent("#rx-gc [data-rx=summary]")));

  // dark theme
  pageTheme = "dark";
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#rx-gc [data-rx=summary]", { timeout: 10000 });
  const bg = await page.$eval("#rx-gc .rx-gc-box", (e) => getComputedStyle(e).backgroundColor);
  check("dark theme: panel follows the dark surface", bg !== "rgb(247, 247, 248)" && bg !== "rgb(255, 255, 255)", bg);
  await page.screenshot({ path: path.join(OUT, "completion-dark.png"), fullPage: true });

  // Refresh + Stop: nothing saved over the old scan, old scan stays
  slowUni = true;
  await page.click("#rx-gc [data-rx=action]");
  await page.waitForSelector("#rx-gc [data-rx=stop]", { timeout: 5000 });
  await page.waitForFunction(() => /Counting|Finding|Reading/.test(document.querySelector("#rx-gc [data-rx=status]")?.textContent ?? ""), null, { timeout: 8000 });
  await page.click("#rx-gc [data-rx=stop]");
  await page.waitForSelector("#rx-gc [data-rx=summary]", { timeout: 10000 });
  const uniAtStop = counts.uni;
  await page.waitForTimeout(2500);
  check("Stop ends the scan and keeps the earlier result", counts.uni <= uniAtStop + 3);
  slowUni = false;

  // setting off: section removed live, and not added on the next visit
  await setSettings({ "completion.enabled": false });
  await page.waitForFunction(() => !document.getElementById("rx-gc"), null, { timeout: 5000 });
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(1200);
  check("setting off: no section", !(await page.$("#rx-gc")));
  check("no page errors", errs.length === 0, errs.join(" | "));
} finally {
  await ctx.close();
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
