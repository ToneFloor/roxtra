// ui.noVideoAutoplay in the built extension: node build.mjs && node test/foundation/autoplay.browser.mjs
// Breaks if: a video on a game page plays by itself, the file is loaded while the setting is off, switching live needs a reload, or a page can
// reach ROXTRA's files by the extension's fixed id.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";

// A video that plays without a file: a canvas stream.
const HTML = `<div id="content"></div><canvas id="c" width="8" height="8"></canvas><script>
  setInterval(() => { const x = document.getElementById("c").getContext("2d"); x.fillStyle = "#" + (Math.random() * 1e6 | 0); x.fillRect(0, 0, 8, 8); }, 30);
  window.add = async () => { const v = document.createElement("video"); v.muted = true; v.srcObject = document.getElementById("c").captureStream(); document.body.append(v); await v.play().catch(() => {}); await new Promise((r) => setTimeout(r, 200)); return v.paused; };
</script>`;
const b = await openBrowser({ settings: { "ui.noVideoAutoplay": false } });
try {
  const seen = []; b.ctx.on("request", (r) => { if (r.url().startsWith("chrome-extension:")) seen.push(r.url().split(/\/f[\d.]+\//)[1]); });
  const page = await b.page("/games/1818/Mock", HTML, { "https://users.roblox.com/v1/users/authenticated": { id: 10 } }), cdp = await b.ctx.newCDPSession(page);
  // page.evaluate counts as a user gesture, and a gesture is exactly what lets a video play: run the page's code without one
  const run = async (expression) => { const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); return r.result.value; };
  const add = () => run("window.add()");
  assert.equal(await add(), false, "off: plays");
  await b.set({ "ui.noVideoAutoplay": true }); await page.waitForTimeout(300);
  assert.equal(await add(), true, "switched on live: paused");
  await run(`history.pushState({}, "", "/home")`); await page.waitForTimeout(800);
  assert.equal(await add(), false, "another page: plays");
  await run(`history.pushState({}, "", "/de/games/5/x")`); await page.waitForTimeout(800);
  assert.equal(await add(), true, "a game page again, without a reload: paused");
  await b.set({ "ui.noVideoAutoplay": false }); await page.waitForTimeout(300);
  assert.equal(await add(), false, "switched off live: plays");
  const [id, file] = await b.worker.evaluate(() => [chrome.runtime.id, chrome.runtime.getManifest().web_accessible_resources[0].resources.find((f) => f.endsWith("/foundation-autoplay.js"))]);
  const probe = await page.evaluate(async (u) => { try { await import(u); return "loaded"; } catch { return "blocked"; } }, `chrome-extension://${id}/${file}`);
  assert.equal(probe, "blocked", "the fixed id reveals nothing");
  assert.deepEqual([b.leaks, await page.evaluate(() => typeof globalThis.__rx)], [[], "undefined"]);
  console.log("PASS autoplay", seen);
} finally { await b.close(); }
