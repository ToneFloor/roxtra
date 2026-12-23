// ROXTRA restarts under open pages (an update, the reload button). Such a page keeps a dead copy: the next time it is used it has to load again by
// itself, but never over something typed, a trade that is being put together, or a page whose own guard says that something is not saved.
// Breaks if: after an update our parts stop working until the user reloads by hand, or a page throws away what the user typed.
//   node test/core/renew.browser.mjs
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { pages, stored } from "../all-on/pages.mjs";
import { closeWelcome, store } from "../look/page.mjs";

const b = await openBrowser(); b.ctx.setDefaultTimeout(20_000);
try {
  await closeWelcome(b.ctx); await store(b, stored);
  const home = pages.find((p) => p.name === "home"), fields = '<input type="search" id="find"><textarea id="post"></textarea>';
  const open = async (at, type) => {
    const page = await b.page(at, home.html + fields, home.routes);
    await page.waitForFunction(() => document.querySelector("[data-rx-slot],[id^=rx-]") !== null);
    if (type) { await page.focus(type); await page.keyboard.type("hello"); }
    await page.evaluate(() => { window.old = true; });
    return page;
  };
  const searched = await open("/home", "#find"), typed = await open("/home", "#post"), trade = await open("/users/10/trade"), guarded = await open("/home");
  await guarded.evaluate(() => addEventListener("beforeunload", (e) => e.preventDefault())); // a half made theme or avatar
  const settings = await b.ctx.newPage(); await settings.goto("chrome://extensions"); // without the developer mode an unpacked extension does not come back
  await settings.evaluate(() => new Promise((ok) => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }, ok))); await settings.close();
  const fresh = b.ctx.waitForEvent("serviceworker"); void b.worker.evaluate(() => chrome.runtime.reload()).catch(() => {}); await fresh;
  // the user goes on inside the page
  for (const page of [typed, trade, guarded, searched]) { await page.bringToFront(); await page.evaluate(() => history.pushState({}, "", location.pathname + "?tab=2")); }
  await searched.waitForFunction(() => !window.old && document.querySelector("[data-rx-slot],[id^=rx-]") !== null);
  await searched.waitForTimeout(1500);
  assert.deepEqual([await typed.evaluate(() => [window.old, document.getElementById("post").value]), await trade.evaluate(() => window.old), await guarded.evaluate(() => window.old)], [[true, "hello"], true, true], "typed text, the trade window and unsaved work stay");
  console.log("PASS renew");
} finally { await b.close(); }
