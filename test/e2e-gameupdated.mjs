// MOCK ONLY: live "Updated" time on game pages (games.updatedAgo). The game page and every Roblox API are stubbed (nothing reaches Roblox).
// Stat markup copied from the live page (2026-12-18): ul.game-stat-container > li.game-stat > p.text-label + p.text-lead.
// The games API says the experience was updated 59 min 35 s ago: the stat reads "59 minutes ago", and the ONE timer (30 s cadence under an
// hour) turns it into "1 hour ago" without a reload. Content scripts live in their own JS world, so Playwright's page.clock (main world only)
// cannot move their clock: the test waits for the real 30 s tick instead. Setting off: Roblox's value untouched, no request.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-upd-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };

const GAME = "https://www.roblox.com/games/1818/Mock-Game";
const stat = (label, value) => `<li class="game-stat"><p class="text-label text-overflow font-caption-header">${label}</p><p class="text-lead font-caption-body">${value}</p></li>`;
const PAGE = `<!doctype html><html><head><title>Mock game</title><style>
body{margin:0;font:16px/1.3 Arial,sans-serif;background:#fff;color:#393b3d}#content{width:970px;margin:0 auto;padding:12px}
.game-stat-container{display:flex;list-style:none;padding:12px 0;margin:0;border-top:1px solid #ddd;border-bottom:1px solid #ddd}
.game-stat{width:20%;text-align:center}.text-label{margin:0;color:#777;font-size:14px}.text-lead{margin:4px 0 0;font-size:16px}
</style></head><body class="light-theme rbx-body"><div id="content">
<div id="game-detail-meta-data" data-universe-id="4242" data-root-place-id="1818" data-place-name="Mock Game"></div>
<div class="game-title-container"><h1>Mock Game</h1><div class="game-creator">By someone</div></div>
<ul class="border-top border-bottom game-stat-container">${stat("Active", "1,234")}${stat("Favorites", "5,678")}${stat("Visits", "9.1M+")}${stat("Updated", "12/18/2026")}${stat("Server Size", "12")}</ul>
</div></body></html>`;

let gamesCalls = 0, updatedIso = "";
const leaks = [];
async function setup(page) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => {
    const u = r.request().url();
    if (/^https:\/\/games\.roblox\.com\/v1\/games\?universeIds=4242$/.test(u)) { gamesCalls++; return r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [{ id: 4242, rootPlaceId: 1818, name: "Mock Game", created: "2020-01-01T00:00:00Z", updated: updatedIso }] }) }); }
    leaks.push(u); r.fulfill({ status: 404, headers: cors, body: "{}" });
  });
  await page.route("https://www.roblox.com/**", (r) => r.request().url() === GAME ? r.fulfill({ status: 200, contentType: "text/html", body: PAGE }) : r.fulfill({ status: 404, body: "" }));
}
const read = (page) => page.evaluate(() => {
  const li = [...document.querySelectorAll(".game-stat")].find((s) => s.querySelector(".text-label").textContent === "Updated");
  const ours = li.querySelectorAll(".rx-upd"), roblox = li.querySelector(".text-lead:not(.rx-upd)");
  return { n: ours.length, text: ours[0]?.textContent ?? "", tip: ours[0]?.title ?? "", time: ours[0]?.dataset.rxTime ?? "", robloxShown: getComputedStyle(roblox).display !== "none", robloxText: roblox.textContent,
    sameClass: ours[0] ? ours[0].classList.contains("text-lead") && ours[0].classList.contains("font-caption-body") : false };
});

try {
  // ── setting off: nothing changes, nothing is asked ──
  await setSettings({ "games.updatedAgo": false, "games.overview": false, "games.liveStats": false }); // the overview strip reads the same URL: keep it out of this count
  let page = await ctx.newPage(); await setup(page);
  updatedIso = new Date(Date.now() - (60 * 60_000 - 25_000)).toISOString();
  await page.goto(GAME, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(3000);
  let R = await read(page);
  check("off: Roblox's Updated value untouched, no ROXTRA value, no games API call", R.n === 0 && R.robloxShown && R.robloxText === "12/18/2026" && gamesCalls === 0, JSON.stringify({ R, gamesCalls }));
  await page.close();

  // ── setting on (default) ──
  await setSettings({ "games.updatedAgo": true });
  page = await ctx.newPage(); await setup(page);
  updatedIso = new Date(Date.now() - (60 * 60_000 - 25_000)).toISOString(); // 59 min 35 s ago
  await page.goto(GAME, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".game-stat .rx-upd", { timeout: 15000 });
  R = await read(page);
  check("on: the Updated stat reads '59 minutes ago' (Roblox's date hidden, same classes, one element)", R.n === 1 && R.text === "59 minutes ago" && !R.robloxShown && R.sameClass, JSON.stringify(R));
  check("on: exact time in the tooltip", /^Updated .*2026/.test(R.tip) && R.time === updatedIso, JSON.stringify(R));
  check("on: one games API read at load", gamesCalls === 1, String(gamesCalls));
  await page.screenshot({ path: path.join(OUT, "gameupdated-before.png"), clip: { x: 0, y: 0, width: 1000, height: 200 } });
  const t0 = Date.now();
  await page.waitForFunction(() => document.querySelector(".game-stat .rx-upd")?.textContent === "1 hour ago", null, { timeout: 45000 }).catch(() => {});
  R = await read(page);
  check("live: turns into '1 hour ago' on the next tick, no reload", R.text === "1 hour ago" && R.n === 1, `${R.text} after ${Date.now() - t0} ms`);
  check("live: still one games API read (the re-check is every 5 minutes)", gamesCalls === 1, String(gamesCalls));
  await page.screenshot({ path: path.join(OUT, "gameupdated-after.png"), clip: { x: 0, y: 0, width: 1000, height: 200 } });
  await page.close();
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
