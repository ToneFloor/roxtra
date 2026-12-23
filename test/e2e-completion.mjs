// Game completion on profiles. Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-completion.mjs
// Everything mocked: no request before Load,
// one scan, totals from the public universe lists, expand shows earned / not earned, Stop, 7-day cache, setting off removes it.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { inParts, choose, press, soon, tick, whole } from "./trades-money/steps.mjs";
import { closeWelcome } from "./discover-chat/world.mjs";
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
const off = { "profileExtras.enabled": false, "tags.profile": false, "profile.wearing": false, "banned.profile": false, "peek.enabled": false, "profile.inventory": false, "profile.friendsRow": false, "profile.rolimons": false, "profile.limiteds": false };

const theme = (t) => `<!doctype html><title>p</title><meta name='user-data' data-userid='10'><body class='${t}-theme' style='font:16px sans-serif;margin:0;background:${t === "dark" ? "#121215" : "#fff"}'>
<div style='max-width:970px;margin:0 auto'><div class='profile-header-overlay'><div style='height:80px;background:#456;color:#fff'>Header (stub)</div></div>
<div class='profile-content'><div class='profile-currently-wearing' style='height:60px'>Currently wearing (stub)</div><div class='profile-carousel'><a id='badges' href='/users/42/inventory/#!/badges' style='display:inline-flex;height:28px'><h2 style='margin:0'>Badges</h2></a><div style='height:120px'>Badges (stub)</div></div></div></div></body>`;
let pageTheme = "light";
const b = (id, place, awarded = 100, rate = 0.3, enabled = true) => ({ id, name: "b" + id, displayName: "Badge " + id, enabled, iconImageId: 1, statistics: { awardedCount: awarded, winRatePercentage: rate }, awarder: { id: place, type: "Place" } });
// player 42 owns: game A (place 10): 1,2,3 of 1..5 (5 has 1 winner); game B (place 20): 11 of 11..12; game C (place 30, many badges -> unknown)
const OWNED = [b(1, 10), b(11, 20), b(2, 10), b(3, 10), b(21, 30)];
const UNI = { 100: [b(1, 10), b(2, 10), b(3, 10), b(4, 10, 50, 0.04), b(5, 10, 1, 0.001)], 200: [b(11, 20), b(12, 20, 9, 0.02)] };
const counts = { owned: 0, uni: 0, places: 0, dates: 0 };
let slowUni = false;

await closeWelcome(ctx); // a covered tab draws one frame a second
const step = inParts(check);
try {
  const page = await ctx.newPage(); const errs = [];
  // since 2026-12 a window behind a button beside the Badges heading
  const box = page.getByRole("dialog", { name: "Game completion", exact: true }), summary = box.locator(".sums"), button = (name) => box.getByRole("button", { name, exact: true }), door = page.getByRole("button", { name: "Game completion", exact: true });
  const rowsNow = () => box.locator("[role=listitem] .g").evaluateAll((l) => l.map((x) => [x.querySelector("b").textContent, x.querySelector(".small").textContent, x.querySelector(".num").textContent].join("|")));
  const says = async () => (await summary.locator("> div:not(.again)").evaluateAll((l) => l.map((x) => `${(x.querySelector(".sr") ?? x.querySelector("b")).textContent} ${x.querySelector(".muted").textContent}`))).join(", ");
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
  await step("the first scan", async () => {

  await setSettings(off);
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "load" });
  await whole(door, 10000);
  await page.waitForTimeout(600);
  check("default ON: a button, no badge request before the press", counts.owned === 0 && counts.uni === 0 && await box.count() === 0);
  const [head, at] = [await page.locator("#badges").boundingBox(), await door.boundingBox()];
  check("the button is on the line of the Badges heading, behind it", at.x >= head.x + head.width && Math.abs(at.y + at.height / 2 - head.y - head.height / 2) < 3, JSON.stringify([head, at]));
  await page.screenshot({ path: path.join(OUT, "completion-idle.png") });

  await press(door);
  await whole(summary, 20000);
  check("one scan: both owned pages, one place call", counts.owned === 2 && counts.places === 1, JSON.stringify(counts));
  check("game C capped at 10 universe pages", counts.uni === 2 + 10, String(counts.uni));
  const rows = await soon(rowsNow, (r) => r.length === 3);
  check("rows sorted by completion, obtainable-only figures", JSON.stringify(rows) === JSON.stringify(["Alpha Obby|3 of 4 badges|75%", "Beta Tycoon|1 of 2 badges|50%", "Gamma RPG|1 badge, total unknown|?"]), JSON.stringify(rows));
  const sum = await soon(says, (t) => /^3 games/.test(t));
  check("summary: 3 games, 5 badges, overall %", /3\s*games/.test(sum) && /5\s*badges/.test(sum) && /66\.7%\s*overall/.test(sum), sum);
  await tick(box, "Only badges you can still get", false);
  const allRow = await soon(() => box.locator(".g[data-place='10'] .small").textContent(), (t) => /of 5/.test(t));
  check("obtainable switch off counts every badge", /3 of 5 badges/.test(allRow), allRow);
  await tick(box, "Only badges you can still get", true);
  await choose(page, box, /^Sort/, "Name: A to Z");
  const byName = await soon(async () => (await rowsNow()).map((x) => x.split("|")[0]).join(), (t) => t === "Alpha Obby,Beta Tycoon,Gamma RPG");
  check("sort by name", byName === "Alpha Obby,Beta Tycoon,Gamma RPG", byName);
  const search = box.getByRole("searchbox", { name: "Search games" });
  await search.fill("beta");
  const hits = await soon(rowsNow, (r) => r.length === 1);
  check("search filters games", hits?.length === 1 && hits[0].startsWith("Beta Tycoon|"), JSON.stringify(hits));
  await search.fill(""); await soon(rowsNow, (r) => r.length === 3);
  });
  await step("one game", async () => {

  const uniBefore = counts.uni;
  // a game opens in a window of its own, over the list
  await press(box.locator(".g[data-place='10']"));
  const game = page.getByRole("dialog", { name: "Alpha Obby" });
  await whole(game.locator(".bd").first());
  const tiles = await soon(() => game.locator(".bd").evaluateAll((l) => l.map((x) => x.querySelector("b").textContent + "|" + x.querySelector("div > span:last-child").textContent)), (t) => t.length === 5);
  check("open a game: earned first (newest), then rarest; unobtainable marked", tiles[0].startsWith("Badge 3|Earned") && tiles[1].startsWith("Badge 1|Earned") && tiles[2].startsWith("Badge 2|Earned") && tiles[3] === "Badge 5|Not earned, not counted" && tiles[4] === "Badge 4|Not earned", JSON.stringify(tiles));
  const share = await game.locator(".bd div > span:nth-of-type(1)").allTextContents();
  check("each with its share and Roblox's word for it", JSON.stringify(share) === JSON.stringify([...Array(3).fill("30.0% win it · Moderate"), "0.10% win it · Impossible", "4.0% win it · Insane"]), JSON.stringify(share));
  check("opening it reuses the lists read during the scan (no new universe request), one awarded-dates call", counts.uni === uniBefore && counts.dates === 1);
  check("the window is named after the game and says how far it is", await game.getByText("3 of 4 obtainable badges").isVisible());
  await page.screenshot({ path: path.join(OUT, "completion-light.png"), fullPage: true });
  });
  await step("the saved scan", async () => {

  // cache: a reload shows the saved scan without reading badges again
  const before = { ...counts };
  await page.reload({ waitUntil: "load" });
  await press(door); await whole(summary, 10000);
  await page.waitForTimeout(500);
  check("reload: saved scan shown, no badge requests", counts.owned === before.owned && counts.uni === before.uni && /^Read .+\.$/.test(await box.locator(".note").textContent()));
  });
  await step("dark theme", async () => {

  // dark theme
  pageTheme = "dark";
  await page.reload({ waitUntil: "load" });
  await press(door); await whole(summary, 10000);
  // the words must be light, and no part of the window may bring a light surface
  const dark = await box.locator("h2, .g, .g b, .sums b, .k-in, .k-se").evaluateAll((l) => l.map((e) => { const c = getComputedStyle(e), rgb = (s) => (/^rgba?\(([^)]+)\)/.exec(s)?.[1] ?? "").split(",").map(Number); const [r, g, b] = rgb(c.color), [R, G, B, a = 1] = rgb(c.backgroundColor); return { words: r + g + b > 450, light: a > 0.5 && R + G + B > 500, seen: `${e.className || e.tagName} ${c.color} on ${c.backgroundColor}` }; }));
  check("dark theme: light words, no light surface", dark.length >= 8 && dark.every((x) => x.words && !x.light), JSON.stringify(dark.filter((x) => !x.words || x.light)));
  await page.screenshot({ path: path.join(OUT, "completion-dark.png"), fullPage: true });
  });
  await step("Stop", async () => {

  // Read again + Stop: nothing saved over the old scan, old scan stays
  slowUni = true;
  await press(button("Read again"));
  await whole(button("Stop"), 5000);
  await soon(() => box.locator(".go [role=status]").textContent(), (t) => /Counting|Finding|Reading/.test(t));
  await press(button("Stop"));
  await whole(summary, 10000);
  const uniAtStop = counts.uni;
  await page.waitForTimeout(2500);
  check("Stop ends the scan and keeps the earlier result", counts.uni <= uniAtStop + 3 && /^3 games, 5 badges/.test(await says()), await says());
  slowUni = false;
  });
  await step("switched off", async () => {

  // setting off: section removed live, and not added on the next visit
  await setSettings({ "completion.enabled": false });
  await box.waitFor({ state: "detached", timeout: 5000 }); await door.waitFor({ state: "detached", timeout: 5000 });
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(1200);
  check("setting off: no button, Roblox's Badges stay", await door.count() === 0 && await page.locator("#badges").isVisible());
  check("no page errors", errs.length === 0, errs.join(" | "));
  });
} finally {
  await ctx.close();
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
