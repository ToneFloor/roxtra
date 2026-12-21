// LIVE, logged out: the game overview strip on a real game page (roblox.com). Checks it renders inside the details column, above Play,
// with nothing overlapping, and that the page made no public server-list request on load. Screenshots in light theme (logged out
// Roblox is light), then with the smaller thumbnail on. Two page loads, about 30 s apart.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const GAME = process.env.GAME ?? "https://www.roblox.com/games/920587237/Adopt-Me";
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-ovl-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

async function run(label) {
  const page = await ctx.newPage();
  const serverCalls = [], errors = [];
  page.on("request", (r) => { if (/games\.roblox\.com\/v1\/games\/\d+\/servers\//.test(r.url())) serverCalls.push(r.url()); });
  page.on("pageerror", (e) => { if (!/rbxcdn|Maximum call stack/.test(String(e.stack ?? e))) errors.push(String(e.message)); });
  await page.goto(GAME, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => { const v = [...document.querySelectorAll("#rx-ov .rx-ov-c b")]; return v.length === 3 && v.every((b) => /\d/.test(b.textContent)) && document.querySelector("#rx-ov .rx-ov-like:not([hidden])"); }, null, { timeout: 30000 }).catch(() => {}); // "–" until the numbers are in
  await page.waitForTimeout(2500);
  const R = await page.evaluate(() => {
    const box = (s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right) } : null; };
    const strip = box("#rx-ov"), cta = box(".game-calls-to-action"), play = box("#game-details-play-button-container"), title = box(".game-title-row"), tabs = box("#horizontal-tabs");
    const vals = [...document.querySelectorAll("#rx-ov .rx-ov-c b")].map((b) => b.textContent);
    const over = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    return { strip, cta, play, title, tabs, vals, meta: document.querySelector("#rx-ov .rx-ov-meta")?.textContent ?? "", like: document.querySelector("#rx-ov .rx-ov-like span")?.textContent ?? "",
      overPlay: over(strip, play), overTabs: over(strip, tabs), overTitle: over(strip, title), dice: !!document.getElementById("rx-quick-rand") };
  });
  check(`${label}: strip rendered with numbers`, !!R.strip && R.vals.length === 3 && R.vals.every((v) => /\d/.test(v)), JSON.stringify(R.vals));
  check(`${label}: like ratio and meta line`, /% liked$/.test(R.like) && /per server/.test(R.meta), R.like + " | " + R.meta);
  check(`${label}: inside the details column, no overlap with title, Play or tabs`, R.strip && R.strip.l >= R.cta.l - 1 && R.strip.r <= R.cta.r + 1 && !R.overPlay && !R.overTabs && !R.overTitle, JSON.stringify(R));
  check(`${label}: no public server list request on load`, serverCalls.length === 0, serverCalls.join(" "));
  check(`${label}: no page errors from Roxtra`, errors.length === 0, errors.join(" | "));
  await page.screenshot({ path: path.join(OUT, `gameoverview-live-${label}.png`), clip: { x: 130, y: 40, width: 1010, height: 520 } });
  await page.close();
}

try {
  await run("default");
  await new Promise((r) => setTimeout(r, 30_000));
  await setSettings({ "games.smallThumb": true });
  await run("smallthumb");
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
