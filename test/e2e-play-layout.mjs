// Offline. The carousel clips overflow, and Roblox can reuse a tile without moving the pointer.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";
import { isLaunch, TICKET } from "./launch-mock.mjs";

export async function testPlayLayout(page, capture = async () => {}) {
  await page.setContent(`<style>
    body{font:14px Arial}ul{overflow:hidden;width:150px;margin:20px;padding:0}
    li{width:150px;height:240px;padding-right:14px;list-style:none}
    a{display:block;height:100%;color:inherit;text-decoration:none}
    .thumb{background:#bbb;height:150px}.game-card-info{margin-top:38px}
    .grid-tile,.featured-game-icon-container{width:347px}.featured-game-icon-container{height:195px;background:#bbb}
  </style><ul><li class="game-card"><a href="/games/11"><div class="thumb"></div>First game
    <div class="game-card-info">92% · 12K</div></a></li></ul>
    <li class="grid-tile"><a href="/games/22"><div class="featured-game-icon-container"></div>Second game<br>Sponsored</a></li>`);
  await page.evaluate(() => {
    window.chrome = window.chrome || {}; // a plain page has no `chrome` object in Playwright's Chromium; the stub below provides what quickplay reads
    // Tile hover buttons (tileHover.ts, default ON with their own Play) take Play over on tiles with a picture, and quick play then
    // steps aside (ownsPlay): this test predates them and covers quick play alone, so their master switch is off here.
    window.chrome.storage = { local: { get: async k => ({ [k]: { "discover.quickPlay": true, "discover.tileButtons": false } }) },
      onChanged: { addListener() {} } };
    window.launches = [];
    document.addEventListener("click", e => {
      const a = e.target.closest("a");
      if (a) { e.preventDefault(); window.launches.push(a.href); }
    }, true);
  });
  const script = await build({ entryPoints: ["src/content/quickplay.ts"], bundle: true, write: false });
  await page.addScriptTag({ content: script.outputFiles[0].text });
  // the lazy modules (content/launch-notice.js and content/roblox-launch.js in the extension) served to launch.ts as data: URLs
  const mod = async (f) => "data:text/javascript;base64," + Buffer.from((await build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64");
  const urls = { "content/launch-notice.js": await mod("src/shared/launchNotice.ts"), "content/roblox-launch.js": await mod("src/shared/robloxLaunch.ts") };
  await page.evaluate((u) => { window.chrome.runtime = { getURL: (p) => u[p] }; }, urls);
  // offline page: auth.roblox.com answers through a fetch stub (the ticket arrives after the CSRF handshake, like Roblox)
  await page.evaluate((T) => { window.__tickets = 0; window.fetch = async (url, init) => {
    if (/client-assertion/.test(url)) return new Response(JSON.stringify({ clientAssertion: "a" }), { status: 200 });
    window.__tickets++;
    return init.headers["X-CSRF-TOKEN"] === "tok" ? new Response("{}", { status: 200, headers: { "rbx-authentication-ticket": T } }) : new Response("{}", { status: 403, headers: { "x-csrf-token": "tok" } });
  }; }, TICKET);
  const play = page.getByRole("button", { name: "Play" });
  for (const [card, column] of [[".game-card", ".thumb"], [".grid-tile", ".featured-game-icon-container"]]) {
    await page.locator(column).hover();
    await play.waitFor({ timeout: 2500 });
    const b = await play.boundingBox(), c = await page.locator(column).boundingBox();
    assert.equal(b.x, c.x);
    assert.equal(b.width, c.width);
    assert.ok(await play.evaluate(btn => {
      const r = btn.getBoundingClientRect();
      return [r.left + 5, r.right - 5].every(x => document.elementFromPoint(x, r.top + r.height / 2) === btn);
    }), "both ends of Play must be clickable inside the carousel");
    if (card === ".grid-tile") assert.equal(b.y + b.height, c.y + c.height, "leave title and disclosure visible");
    await capture(card.slice(1));
    await page.locator(card + " a").evaluate(a => { a.href = "/games/33"; });
    await play.click();
    await page.waitForFunction(() => window.launches.length > 0, null, { timeout: 4000 });
    const got = await page.evaluate(() => window.launches.splice(0));
    assert.equal(got.length, 1, JSON.stringify(got));
    assert.ok(isLaunch(got[0], { request: "RequestGame", placeId: "33" }), "Roblox's own launch: roblox-player: with the ticket, place 33");
    // the "Opening Roblox…" notice: one, automatic server, focus left on Play, Esc closes it
    const notice = page.locator("#rx-launch");
    await notice.waitFor({ timeout: 2500 });
    assert.equal(await notice.count(), 1);
    assert.match(await notice.innerText(), /Opening Roblox…[\s\S]*Automatic server/);
    assert.equal(await page.evaluate(() => !!document.activeElement?.closest("#rx-launch")), false, "the notice never takes focus");
    await page.keyboard.press("Escape");
    await notice.waitFor({ state: "detached", timeout: 2500 });
  }
}

// Prints a result line like the other suites (added 2026-12-19: a passing run printed nothing, so a sweep could not tell it from a crash).
if (import.meta.main) {
  const browser = await chromium.launch({ headless: true });
  let ok = false;
  try { await testPlayLayout(await browser.newPage({ offline: true })); ok = true; }
  catch (e) { console.log("FAIL exception:", e.message); }
  finally { await browser.close(); }
  console.log(ok ? "\nALL PASS" : "\nSOME FAILED"); process.exit(ok ? 0 : 1);
}
