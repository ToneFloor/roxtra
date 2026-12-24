// Every page twice: with good answers, then with the first request to every address failing (500). All parts of ours, their number, controls and pictures that can be seen must be there both times, also after a press or a hover,
// without an error box. `long`: every request fails for the first 12 seconds instead (`busy`: is refused with "too many requests"), so the core's own second try is not enough and each part must come back by itself.
// `late`: no request fails, but Roblox's content comes only half a minute after the page, as on a very busy computer: nothing of ours may have given up by then. `all`: with every switch on, not only those on as shipped.
// node test/core/first-fail.browser.mjs [part of a page's name,another] [long|busy|late] [all], about four minutes (long, busy, late: eight): two browsers side by side (a third often fails to start on a busy computer).
// must-have.json says which parts each page has with good answers: one that never comes would be missing both times. A part more or less on purpose: run it once with `write`.
// Breaks if: a part shows up only when its first request works, so that the user has to reload (14 of 17 pages lost parts in version 1.0.0).
import assert from "node:assert/strict";
import fs from "node:fs";
import { openBrowser } from "../browser.mjs";
import { HIDES, pages, stored } from "../all-on/pages.mjs";
import { closeWelcome, store } from "../look/page.mjs";
import { SETTINGS } from "../settings-ui/page.mjs";

const LIST = new URL("./must-have.json", import.meta.url), write = process.argv.includes("write"), must = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, "utf8")) : {};
const busy = process.argv.includes("busy"), late = process.argv.includes("late"), all = process.argv.includes("all"), long = busy || late || process.argv.includes("long"), only = (process.argv.slice(2).find((a) => !/^(long|busy|late|all|write)$/.test(a)) ?? "").split(","), wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** What of ours is on the page, how often, and which things to press each has: an id, a slot, or the first class of ours. Numbers and names in a label can differ from load to load. */
const parts = () => {
  const n = {}, add = (k, by = 1) => { n[k] = (n[k] ?? 0) + by; };
  for (const e of document.querySelectorAll("[class^='rx'],[class*=' rx-'],[id^='rx-'],[id^='roxtra'],[data-rx-slot]")) {
    if (e.hasAttribute("data-native") || !e.checkVisibility({ visibilityProperty: true })) continue; // what is behind a closed tab loads when the tab is opened
    const name = /^(rx-|roxtra)/.test(e.id) ? `#${e.id}` : e.dataset.rxSlot ? `slot ${e.dataset.rxSlot}` : `.${[...e.classList].find((c) => c.startsWith("rx"))}`;
    add(name);
    const all = [...e.shadowRoot?.querySelectorAll("button,a[href],input,.k-fa") ?? []].filter((x) => x.checkVisibility({ visibilityProperty: true })), wrong = all.filter((x) => x.matches(".k-fa")).length;
    for (const x of all) if (!x.matches(".k-fa")) add(`${name} "${(x.getAttribute("aria-label") ?? x.textContent).trim().replace(/[\d.,]+[KMB]?/g, "#").slice(0, 24)}"`);
    if (wrong) add(`${name} error`, wrong);
    const drawn = (e.shadowRoot ?? e).querySelectorAll("img"), ready = [...drawn].filter((x) => x.naturalWidth && x.checkVisibility()).length;
    if (ready) add(`${name} pictures`, ready);
  }
  if (document.documentElement.hasAttribute("data-rx-avapp")) for (const k of Object.keys(n)) if (k.startsWith("slot avatar/grid")) delete n[k]; // our own editor is there instead
  delete n["#rx-avapp"]; // that editor asks from its own frame, which nothing answers here: after 30 s Roblox's is back. test/avatar-editor/review.test.mjs has its lost answers
  return n;
};
const less = (good, now) => [...Object.keys(good).filter((k) => !/ error$/.test(k) && (now[k] ?? 0) < good[k]), ...Object.keys(now).filter((k) => / error$/.test(k) && now[k] > (good[k] ?? 0))].map((k) => `${k} ${now[k] ?? 0}/${good[k] ?? 0}`);

/** The same page, but what is in its body comes half a minute later (RX_LATE_S: that many seconds). */
const LATE = 1000 * (process.env.RX_LATE_S || 30), lateDoc = (html) => html.replace(/(<body[^>]*>)([^]*)<\/body>/, (_, tag, inner) => `${tag}<template id="late">${inner}</template><script>setTimeout(() => { const t = document.getElementById("late"); document.body.append(t.content); t.remove(); }, ${LATE})</script></body>`);

const OFF = "badges"; // the one tab that is off as shipped
const missing = {}, todo = pages.filter((p) => only.some((n) => p.name.includes(n)));
await Promise.all([1, 2].map(async () => {
  const b = await openBrowser(); await closeWelcome(b.ctx); await store(b, stored);
  if (all) await b.set(Object.fromEntries(SETTINGS.filter((s) => s.type === "toggle").map((s) => [s.id, !HIDES.test(s.id) && s.id !== "presence.offline"])));
  for (let p; (p = todo.shift());) {
    const skip = new Set(), stuck = [], see = async (fails) => {
      const hits = new Set(); let from = Date.now(); const routes = Object.fromEntries(Object.entries(p.routes).map(([glob, a]) => [glob, /svg|image|rbxcdn/.test(glob) ? a : async (q) => {
        const u = new URL(q.url()), key = q.method() + u.host + u.pathname, first = long ? Date.now() - from < 12_000 : !hits.has(key);
        hits.add(key);
        return fails && first && !late ? { status: busy ? 429 : 500, headers: busy ? { "retry-after": "5" } : {}, json: { errors: [{ code: 0, message: busy ? "TooManyRequests" : "InternalServerError" }] } } : typeof a === "function" ? a(q) : { json: a };
      }]));
      await b.worker.evaluate(() => chrome.storage.local.remove("rx.verified")); // kept from the page before, whose user may be another one
      const page = await b.page(p.at, fails && late ? lateDoc(p.html) : p.html, routes), seen = {}; page.setDefaultTimeout(fails ? 30_000 : 5000);
      for (const [state, go] of p.states ?? [["", null]]) {
        if (skip.has(state)) continue;
        from = Date.now(); // what a press or a hover asks for fails too
        if (go && !await go(page).then(() => true, () => false)) { if (fails || state !== OFF) stuck.push(`${state} can't be opened${fails ? "" : ", not even with good answers"}`); if (!fails) skip.add(state); continue; }
        let now = {}, turn = 0;
        const absent = () => fails || write || all ? [] : (must[p.name]?.[state] ?? []).filter((k) => !now[k]);
        // the second time: until all of them are there
        for (const end = Date.now() + (fails ? long ? 30_000 + LATE : 25_000 : write ? 9000 : state ? 2500 : 3500); (Date.now() < end || (absent().length && Date.now() < end + 15_000)) && (!fails || !Object.keys(now).length || less(good[state], now).length); now = await page.evaluate(parts)) {
          if (!state) await page.evaluate((part) => scrollTo(0, document.documentElement.scrollHeight * part), turn++ % 6 / 5); // parts far down load when they are scrolled to
          await wait(250);
        }
        seen[state] = now;
        stuck.push(...absent().map((k) => `${state}: ${k}, not even with good answers`));
      }
      await page.close();
      return seen;
    };
    let good = {}; good = await see(false);
    assert.ok(Object.keys(good[""]).length, `${p.name}: nothing of ours is there`);
    if (write) { must[p.name] = Object.fromEntries(Object.entries(good).map(([s, n]) => [s, Object.keys(n).filter((k) => !/"| (error|pictures)$/.test(k)).sort()])); continue; }
    const after = await see(true), lost = [...stuck, ...Object.keys(good).filter((s) => after[s]).flatMap((s) => less(good[s], after[s]).map((x) => (s ? `${s}: ` : "") + x))];
    if (lost.length) missing[p.name] = lost;
    console.log(`${lost.length ? "FAIL" : "PASS"} ${p.name}: ${Object.keys(good[""]).length} kinds of parts, ${Object.keys(good).length} states${skip.size ? ` (not ${[...skip].join(", ")}: off as shipped)` : ""}${lost.length ? `, missing ${lost.join(", ")}` : ""}`);
  }
  await b.close();
}));
if (write) fs.writeFileSync(LIST, JSON.stringify(Object.fromEntries(Object.entries(must).sort()), null, 1) + "\n");
assert.deepEqual(missing, {});
