// Every page twice: with good answers, then with the first request to every address failing (500). All parts of ours must be there both times.
// node test/core/first-fail.browser.mjs [part of a page's name,another], about two minutes: two browsers side by side (a third often fails to start on a busy computer).
// Breaks if: a part shows up only when its first request works, so that the user has to reload (14 of 17 pages lost parts in version 1.0.0).
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { pages, stored } from "../all-on/pages.mjs";
import { closeWelcome, store } from "../look/page.mjs";

const only = (process.argv[2] ?? "").split(","), wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** What of ours is on the page, each once: an id, a slot, or the first class of ours. */
const parts = () => [...new Set([...document.querySelectorAll("[class^='rx'],[class*=' rx-'],[id^='rx-'],[id^='roxtra'],[data-rx-slot]")].filter((e) => !e.hasAttribute("data-native") && !/^(STYLE|SCRIPT|LINK)$/.test(e.tagName))
  .map((e) => /^(rx-|roxtra)/.test(e.id) ? `#${e.id}` : e.dataset.rxSlot ? `slot ${e.dataset.rxSlot}` : `.${[...e.classList].find((c) => c.startsWith("rx"))}`))];

const missing = {}, todo = pages.filter((p) => only.some((n) => p.name.includes(n)));
await Promise.all([1, 2].map(async () => {
  const b = await openBrowser(); await closeWelcome(b.ctx); await store(b, stored);
  for (let p; (p = todo.shift());) {
    const see = async (fails) => {
      const hits = new Set(), routes = Object.fromEntries(Object.entries(p.routes).map(([glob, a]) => [glob, /svg|image/.test(glob) ? a : async (q) => {
        const u = new URL(q.url()), key = q.method() + u.host + u.pathname, first = !hits.has(key);
        hits.add(key);
        return fails && first ? { status: 500, json: { errors: [{ code: 0, message: "InternalServerError" }] } } : typeof a === "function" ? a(q) : { json: a };
      }]));
      await b.worker.evaluate(() => chrome.storage.local.remove("rx.verified")); // kept from the page before, whose user may be another one
      const page = await b.page(p.at, p.html, routes), want = fails ? good : [];
      let seen = await page.evaluate(parts);
      // the second time: until all of them are there
      for (const end = Date.now() + (fails ? 20_000 : 3500); Date.now() < end && (!fails || want.some((x) => !seen.includes(x))); seen = await page.evaluate(parts)) await wait(250);
      await page.close();
      return seen;
    };
    let good = []; good = await see(false);
    assert.ok(good.length, `${p.name}: nothing of ours is there`);
    const after = await see(true), lost = good.filter((x) => !after.includes(x));
    if (lost.length) missing[p.name] = lost;
    console.log(`${lost.length ? "FAIL" : "PASS"} ${p.name}: ${good.length} parts${lost.length ? `, missing ${lost.join(" ")}` : ""}`);
  }
  await b.close();
}));
assert.deepEqual(missing, {});
