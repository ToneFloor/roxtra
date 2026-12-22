// Every page twice: with good answers, then with the first request to every address failing (500). All parts of ours, their number and their controls must be there both times, also after a press or a hover.
// node test/core/first-fail.browser.mjs [part of a page's name,another], about four minutes: two browsers side by side (a third often fails to start on a busy computer).
// Breaks if: a part shows up only when its first request works, so that the user has to reload (14 of 17 pages lost parts in version 1.0.0).
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { pages, stored } from "../all-on/pages.mjs";
import { closeWelcome, store } from "../look/page.mjs";

const only = (process.argv[2] ?? "").split(","), wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** What of ours is on the page, how often, and how many things to press each has: an id, a slot, or the first class of ours. */
const parts = () => {
  const n = {}, add = (k, by = 1) => { n[k] = (n[k] ?? 0) + by; };
  for (const e of document.querySelectorAll("[class^='rx'],[class*=' rx-'],[id^='rx-'],[id^='roxtra'],[data-rx-slot]")) {
    if (e.hasAttribute("data-native") || /^(STYLE|SCRIPT|LINK)$/.test(e.tagName)) continue;
    const name = /^(rx-|roxtra)/.test(e.id) ? `#${e.id}` : e.dataset.rxSlot ? `slot ${e.dataset.rxSlot}` : `.${[...e.classList].find((c) => c.startsWith("rx"))}`;
    add(name);
    const inside = e.shadowRoot?.querySelectorAll("button,a[href],input").length;
    if (inside) add(`${name} controls`, inside);
  }
  return n;
};
const less = (good, now) => Object.keys(good).filter((k) => (now[k] ?? 0) < good[k]).map((k) => `${k} ${now[k] ?? 0}/${good[k]}`);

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
      const page = await b.page(p.at, p.html, routes), seen = {};
      for (const [state, go] of p.states ?? [["", null]]) {
        if (go) await go(page).catch(() => {});
        let now = {};
        // the second time: until all of them are there
        for (const end = Date.now() + (fails ? 25_000 : state ? 2500 : 3500); Date.now() < end && (!fails || !Object.keys(now).length || less(good[state], now).length); now = await page.evaluate(parts)) await wait(250);
        seen[state] = now;
      }
      await page.close();
      return seen;
    };
    let good = {}; good = await see(false);
    assert.ok(Object.keys(good[""]).length, `${p.name}: nothing of ours is there`);
    const after = await see(true), lost = Object.keys(good).flatMap((s) => less(good[s], after[s]).map((x) => (s ? `${s}: ` : "") + x));
    if (lost.length) missing[p.name] = lost;
    console.log(`${lost.length ? "FAIL" : "PASS"} ${p.name}: ${Object.keys(good[""]).length} kinds of parts, ${Object.keys(good).length} states${lost.length ? `, missing ${lost.join(", ")}` : ""}`);
  }
  await b.close();
}));
assert.deepEqual(missing, {});
