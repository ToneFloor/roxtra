// ROXTRA's own pages: node build.mjs --test && RX_OUT=dist-test node test/settings-ui/pages.browser.mjs
// Breaks if: a setting can't be reached, the settings page jumps while it fills, a reload loses the section, Back does not go back, a clip does not play, a file can switch on something risky or
// apply its CSS, reset can't be undone, the activity page loses a change, shows another account's or says a name in streamer mode, the popup saves nothing,
// or a page does not load Roblox's font, or tells its server the extension's id.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openBrowser } from "../browser.mjs";
import { go, SECTIONS, SETTINGS, still } from "./page.mjs";

const b = await openBrowser(), base = await b.worker.evaluate(() => chrome.runtime.getURL("options/"));
// a new install opens the settings in a tab of its own, over ours: a covered tab draws no frames
for (let i = 0, t; i < 80 && !t; i++) { t = b.ctx.pages().find((x) => /options\.html/.test(x.url())); await (t ? t.close() : new Promise((r) => setTimeout(r, 100))); }
const get = (k) => b.worker.evaluate(async (key) => (await chrome.storage.local.get(key))[key], k), put = (o) => b.worker.evaluate((x) => chrome.storage.local.set(x), o);
const leaks = [], fonts = []; let tmp = "";
async function open(page) {
  const p = await b.ctx.newPage(); p.on("pageerror", (e) => b.errors.push(String(e)));
  await p.route(/^https?:/, async (r) => {
    if (r.request().url().startsWith("https://cdn.foundation.roblox.com/current/fonts/builder-sans/")) { fonts.push((await r.request().allHeaders()).origin ?? ""); return r.fulfill({ headers: { "access-control-allow-origin": "*" }, path: "test/ui/demo/Inter.woff2" }); } // any font will do
    const u = r.request().url(), json = (x) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": base.slice(0, -9), "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token" }, contentType: "application/json", body: JSON.stringify(x) });
    if (r.request().method() === "OPTIONS" || /authenticated/.test(u)) return json({ id: 1, name: "tester", displayName: "Tester" });
    if (/users\/1\/friends/.test(u)) return json({ data: [{ id: 7, name: "", displayName: "" }, { id: 8, name: "", displayName: "" }] });
    if (/v1\/users$/.test(u)) return json({ data: [{ id: 1, name: "tester", displayName: "Tester" }, { id: 2, name: "zed", displayName: "Zed" }, { id: 7, name: "amy_b", displayName: "Amy" }, { id: 8, name: "dan", displayName: "Dan the Man" }] });
    leaks.push(u); return r.abort();
  });
  await p.goto(base + page);
  await p.waitForFunction(() => document.fonts.size === 4); assert.deepEqual(await p.evaluate(() => [...document.fonts].map((f) => `${f.family} ${f.weight} ${f.status}`)), ["400", "500", "600", "700"].map((w) => `Builder Sans ${w} loaded`), page);
  return p;
}
try {
  // ── settings ──
  let p = await open("options.html"); await p.locator("#shell.ready").waitFor();
  const moved = async () => { const n = await p.evaluate(() => new Promise((done) => { let n = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) n += e.value; }).observe({ type: "layout-shift", buffered: true }); setTimeout(() => done(n), 300); })); assert.ok(n < 0.02, `the page moved: ${n}`); };
  await moved();
  for (const width of [1280, 1000]) { await p.setViewportSize({ width, height: 800 }); assert.deepEqual(await p.locator("#nav > .k-btn").evaluateAll((l) => l.filter((b) => b.offsetWidth && [b, ...b.children].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline")).map((b) => b.textContent)), [], `names in the left list are whole at ${width}`); }
  await p.setViewportSize({ width: 1280, height: 720 }); await p.locator("#nav-games").click(); const hash = await p.evaluate(() => location.hash);
  await p.reload(); await p.locator("#shell.ready").waitFor(); assert.equal(await p.evaluate(() => location.hash), hash); assert.equal(await p.locator("#nav-games").getAttribute("aria-current"), "page");
  await p.locator("#nav-changed").click(); await p.goBack(); assert.equal(await p.evaluate(() => location.hash), hash);
  await p.keyboard.press("/"); await p.keyboard.type("night"); await p.waitForTimeout(400);
  assert.ok(await p.locator('[data-id="theme.amoled"]').isVisible()); assert.match(await p.locator("#status").textContent(), /match/);
  await p.keyboard.press("Escape"); assert.equal(await p.locator("#q").inputValue(), "");
  const asked = await open("options.html?q=night"); await asked.locator('[data-id="theme.amoled"]').waitFor(); assert.equal(await asked.locator("#q").inputValue(), "night", "a search in the address is there when the page opens"); await asked.close();

  // what is folded away is still there: every setting has its row in one of the sections
  const ids = new Set(), here = () => p.locator(".row").evaluateAll((l) => l.filter((r) => r.checkVisibility()).map((r) => r.dataset.id));
  for (const { key } of SECTIONS) {
    await go(p, key);
    for (const closed of [".rest-b", ".fold"]) for (let l; await (l = p.locator(`${closed}[aria-expanded=false]`).filter({ visible: true }).first()).count();) { await l.click(); await still(p); }
    for (const id of await here()) ids.add(id);
  }
  assert.deepEqual(SETTINGS.map((x) => x.id).filter((id) => !ids.has(id)), [], "every setting can be reached");

  // the parts that load on their own: the clips and the theme packs, in place without moving the rows
  await p.locator("#nav-profiles").click(); await p.locator('.row[data-id="peek.enabled"]').hover();
  assert.ok(await p.locator(".stage video").evaluate((v) => new Promise((done) => { const t = setInterval(() => { if (v.currentTime > 0.2) { clearInterval(t); done(v.videoWidth); } }, 50); setTimeout(() => done(0), 8000); })) > 600, "the clip beside the list plays");
  await p.locator("#nav-look").click(); await p.locator("#rx-themepacks").getByText("Midnight Red").waitFor({ timeout: 5000 });
  await moved();

  // a hostile file
  await p.locator("#nav-manage").click(); await p.locator("#import").waitFor();
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rx-import-")); const evil = path.join(tmp, "s.json");
  fs.writeFileSync(evil, JSON.stringify({ "trades.live": true, "games.psConfirm": false, "peek.delay": 700, "adv.customCss": "body{display:none}" }));
  await p.locator("#file").setInputFiles(evil); // by path: a file put in by script is refused, as it should be
  await p.locator("#imp-body").waitFor();
  let s = await get("roxtra.settings"); assert.equal(s["peek.delay"], 700); assert.ok(s["trades.live"] !== true && s["games.psConfirm"] !== false && !("adv.customCss" in s));
  assert.match(await p.locator("#imp-body").textContent(), /NOT been applied/);
  await p.waitForTimeout(400); await p.locator("#imp-close").click(); await p.waitForTimeout(400);
  await p.locator("#reset").click(); await p.waitForTimeout(400); await p.getByRole("button", { name: "Reset", exact: true }).click(); await p.waitForTimeout(500);
  assert.equal((await get("roxtra.settings"))?.["peek.delay"], undefined);
  await p.getByRole("button", { name: "Undo" }).click(); await p.waitForTimeout(400); assert.equal((await get("roxtra.settings"))["peek.delay"], 700);
  const [file] = await Promise.all([p.waitForEvent("download"), p.locator("#export").click()]); assert.equal(file.suggestedFilename(), "roxtra-settings.json");

  // ── activity ──
  const now = Date.now(), item = (id, name) => ({ id, type: "Asset", name, target: null, added: 1 });
  await put({ "rx.us.names": { 1: { n: "Tester", u: "tester" }, 2: { n: "Zed", u: "zed" } }, "rx.nt.log@1": Array.from({ length: 60 }, (_, i) => ({ t: now - i * 60_000, id: 7, n: i % 3 ? "Amy" : "Cyrus", u: "u", k: i % 5 ? "game" : "online", g: i % 5 ? "Brookhaven" : "", rp: 1000 })), "rx.nt.log@2": [{ t: now, id: 9, n: "Zoe", u: "zoe", k: "game", g: "Bloxburg", rp: 5 }], "rx.nt.items@1": [item(1, "Red cap"), item(2, "Mega <b>Bundle</b>"), item(3, "Third")], "rx.nt.friends@1": [], "roxtra.friends.pins@1": [7] });
  p = await open("activity.html"); await p.locator("#ac-log .ac-row").first().waitFor();
  assert.match(await p.locator("#ac-log").textContent(), /60 entries/);
  await p.locator("#ac-search").fill("CYRUS"); await p.waitForTimeout(400); assert.match(await p.locator("#ac-log").textContent(), /20 of 60/);
  await p.getByRole("tab", { name: "Items" }).click(); assert.equal(await p.locator(".ac-it a").nth(1).textContent(), "Mega <b>Bundle</b>");
  await p.locator(".ac-it input").nth(2).fill("4");
  const drop = (id) => p.locator(`.ac-it[data-id="${id}"]`).getByRole("button", { name: "Remove" }).click(), left = async () => (await get("rx.nt.items@1")).map((x) => x.id);
  await drop(1); await p.waitForTimeout(700); assert.deepEqual(await left(), [2, 3], "off the list at once");
  await p.getByRole("button", { name: "Undo" }).click(); await p.waitForTimeout(700); assert.deepEqual((await left()).sort(), [1, 2, 3], "and Undo brings it back");
  await drop(1); await drop(2); await p.waitForTimeout(700);
  assert.deepEqual(await left(), [3], "both removals stick"); assert.equal(await p.locator(".ac-it input").inputValue(), "4", "a price being typed stays");
  await p.locator(".ac-it input").fill("abc"); await p.locator(".ac-save").click(); await p.waitForTimeout(200); assert.equal((await get("rx.nt.items@1"))[0].target, null); assert.match(await p.locator("#ac-items").textContent(), /whole number/);
  await p.getByRole("tab", { name: "Friends" }).click(); await p.locator("#ac-choose").click(); await p.locator("#ac-picker .ac-fr").first().waitFor();
  await p.locator("#ac-pq").fill("dan"); for (let i = 0; i < 50 && await p.locator("#ac-picker .ac-fr").count() !== 1; i++) await p.waitForTimeout(100); assert.equal(await p.locator("#ac-picker .ac-fr").count(), 1);
  await p.locator("#ac-picker").getByRole("button", { name: "Watch" }).click(); await p.waitForTimeout(400);
  assert.deepEqual(await get("rx.nt.friends@1"), [8]); assert.equal((await get("rx.nt.names"))[8].n, "Dan the Man");
  await p.getByRole("tab", { name: "Friend activity" }).click(); await p.locator("#ac-delete").waitFor(); await p.evaluate(() => { const a = chrome.storage.local, get = a.get.bind(a); a.get = async (k) => { await new Promise((r) => setTimeout(r, 1200)); a.get = get; return get(k); }; });
  await p.locator("#vu-select").click(); await p.waitForTimeout(300); await p.getByRole("option", { name: /Zed/ }).or(p.getByRole("menuitemradio", { name: /Zed/ })).click(); await p.waitForTimeout(100);
  assert.deepEqual([await p.locator("#ac-delete").count(), await p.locator(".ac-row").count()], [0, 0], "while the other account is read, nothing of the one before can be seen or deleted");
  await p.locator("#ac-delete").waitFor(); await p.getByRole("tab", { name: "Friends" }).click(); await p.waitForTimeout(500);
  assert.match(await p.locator("#vu-bar").textContent(), /Not the logged-in account/); assert.ok(await p.locator("#ac-choose").isDisabled(), "another account's friends can't be chosen");
  await p.getByRole("tab", { name: "Friend activity" }).click(); await p.waitForTimeout(500); const was = await get("roxtra.settings"); await put({ "roxtra.settings": { ...was, "streamer.preset": "streaming" } }); await p.waitForTimeout(500);
  await p.locator("#ac-delete").click(); await p.locator("dialog").waitFor(); assert.match(await p.locator("dialog").textContent(), /log of this account on/, "streamer mode switched on later: the question says no name");
  await p.locator("dialog").getByRole("button", { name: "Cancel" }).click(); await p.locator("dialog").waitFor({ state: "detached" }); await put({ "roxtra.settings": was }); await p.waitForTimeout(300);

  // ── popup ──
  p = await open("popup.html"); await p.locator("#streamer").click(); await p.waitForTimeout(400); assert.equal((await get("roxtra.settings"))["streamer.preset"], "streaming");
  assert.match(await get("rx.streamer.css"), /--rx-mask-robux/, "no Roblox page is open: the first one finds its masks here");
  await p.locator("#streamer").click(); await p.waitForTimeout(400); s = await get("roxtra.settings"); assert.deepEqual([s["streamer.preset"], s["streamer.last"]], ["off", "streaming"]); assert.equal(await get("rx.streamer.css"), undefined);
  assert.equal(await p.locator("#mcp").count(), 0, "remote control stays closed and asks nothing until it is opened");
  await put({ "mcp.log": [{ t: new Date().toISOString(), tool: "roxtra_status", target: "x", result: "ok", ms: 5 }] });
  await p.getByRole("button", { name: /Remote control/ }).click(); await p.locator("#mcp-log-clear").click(); await p.waitForTimeout(700);
  assert.equal((await get("mcp.log")).length, 1, "the first press only asks"); if (process.env.SHOT) { await p.setViewportSize({ width: 340, height: 480 }); await p.waitForTimeout(300); await p.screenshot({ path: process.env.SHOT }); }
  await p.locator("dialog").getByRole("button", { name: "Clear", exact: true }).click(); for (let i = 0; i < 50 && ((await get("mcp.log")) ?? []).length; i++) await p.waitForTimeout(100);
  assert.equal(((await get("mcp.log")) ?? []).length, 0);
  assert.ok(fonts.length && fonts.every((o) => !o), "the font's server is not told who asks");
  assert.deepEqual([leaks, b.errors.filter((e) => !/net::ERR/.test(e))], [[], []]);
  console.log("PASS pages");
} finally { await b.close(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); }
