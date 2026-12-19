// Offline. The carousel clips overflow, and Roblox can reuse a tile without moving the pointer.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";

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
  // the notice module (content/launch-notice.js in the extension) served to launch.ts as a data: URL
  const notice = await build({ entryPoints: ["src/shared/launchNotice.ts"], bundle: true, format: "esm", write: false });
  const noticeUrl = "data:text/javascript;base64," + Buffer.from(notice.outputFiles[0].text).toString("base64");
  await page.evaluate((u) => { window.chrome.runtime = { getURL: () => u }; }, noticeUrl);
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
    assert.deepEqual(await page.evaluate(() => window.launches.splice(0)), ["roblox://experiences/start?placeId=33"]);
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
