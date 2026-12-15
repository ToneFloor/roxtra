// Headless e2e for the notification features. MOCK ONLY: no Roblox session, every roblox.com request is either
// fulfilled with a mock or aborted. The background logic is driven through the worker's exported test hooks with an
// injected fetch; alarms are only checked for registration and cleared again before the first one could fire.
//   RX_OUT=dist-notify node build.mjs chrome && RX_OUT=dist-notify node test/e2e-notify.mjs
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-nt-"));
const ctx = await chromium.launchPersistentContext(userDir, { channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
  const cfg = (o) => sw.evaluate((o) => chrome.storage.local.set({ "roxtra.settings": o }), o);
  const alarmsNow = () => sw.evaluate(async () => (await chrome.alarms.getAll()).map((a) => ({ n: a.name, p: a.periodInMinutes })));
  const settle = () => new Promise((r) => setTimeout(r, 700));
  // nothing real may ever be requested: abort every roblox.com request not explicitly mocked below
  await ctx.route(/^https:\/\/([a-z0-9-]+\.)?roblox\.com\//, (r) => r.abort());

  // ── manifest ──
  check("manifest: notifications + alarms permissions", manifest.permissions.includes("notifications") && manifest.permissions.includes("alarms"), manifest.permissions.join(","));
  check("manifest: trades/catalog/friends hosts added", ["trades", "catalog", "friends"].every((h) => manifest.host_permissions.includes(`https://${h}.roblox.com/*`)));
  check("manifest: watch bundle only on catalog and bundles pages", manifest.content_scripts.some((c) => c.js.includes("content/watch.js") && c.matches.length === 2 && c.matches.every((m) => /\/(catalog|bundles)\/\*$/.test(m))));
  check("notifications API exists in the worker", await sw.evaluate(() => typeof chrome.notifications?.create === "function"));

  // ── alarm registration ──
  check("default OFF: no alarms at all", (await alarmsNow()).length === 0);
  await cfg({ "notify.trades": true }); await settle();
  let a = await alarmsNow();
  check("trade notifications on -> 5-minute rx-notify alarm", a.length === 1 && a[0].n === "rx-notify" && a[0].p === 5, JSON.stringify(a));
  await cfg({}); await settle();
  check("turned off -> alarm cleared", (await alarmsNow()).length === 0);
  await cfg({ "notify.items": true }); await settle();
  check("item notifier on but nothing watched -> no alarm", (await alarmsNow()).length === 0);
  await sw.evaluate(() => chrome.storage.local.set({ "rx.nt.items": [{ id: 5, type: "Asset", name: "Hat", target: null, added: 1 }] })); await settle();
  a = await alarmsNow();
  check("a watched item starts the alarm", a.length === 1 && a[0].n === "rx-notify", JSON.stringify(a));
  await sw.evaluate(() => chrome.storage.local.remove("rx.nt.items")); await settle();
  check("removing the last watched item stops it", (await alarmsNow()).length === 0);
  await cfg({ "notify.friends": true }); await settle();
  check("friends on but nobody watched -> no alarm", (await alarmsNow()).length === 0);
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.friends.pins": [10, 11] })); await settle();
  a = await alarmsNow();
  check("pinning a friend starts the shared 1-minute presence alarm (no second one)", a.length === 1 && a[0].n === "rx-playtime" && a[0].p === 1, JSON.stringify(a));
  await cfg({ "notify.friends": true, "notify.trades": true }); await settle();
  check("friends + trades: exactly the two alarms", (await alarmsNow()).map((x) => x.n).sort().join() === "rx-notify,rx-playtime");

  // ── friend events through the real worker with a mocked Roblox ──
  const run = await sw.evaluate(async () => {
    const calls = [];
    let phase = 0;
    const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: h });
    const f = async (url, init = {}) => {
      calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
      if (String(url).includes("/v1/users")) return J({ data: [{ id: 10, name: "alice", displayName: "Alice" }] });
      if (!init.headers["x-csrf-token"]) return J({}, 403, { "x-csrf-token": "T" });
      return J({ userPresences: [{ userId: 10, userPresenceType: phase ? 2 : 0, placeId: 1818, rootPlaceId: 1818, lastLocation: "Classic <Crossroads>" }, { userId: 11, userPresenceType: 0 }] });
    };
    const t0 = Date.now();
    await chrome.storage.local.set({ "roxtra.settings": { "notify.friends": true } });
    const s1 = await self.__rxPlaytime.runTick({ fetch: f, now: t0 });
    phase = 1;
    const s2 = await self.__rxPlaytime.runTick({ fetch: f, now: t0 + 60_000 });
    const got = await chrome.storage.local.get(["rx.nt.log", "rx.nt.pres"]);
    const shown = await new Promise((r) => chrome.notifications.getAll(r));
    return { s1, s2, calls: calls.map((c) => c.url + " " + JSON.stringify(c.body)), log: got["rx.nt.log"], shown: Object.keys(shown), real: calls.every((c) => /presence|users/.test(c.url)) };
  });
  check("worker: two mocked polls, friend ids ride in the same presence request", run.s1 === "watching" && run.s2 === "watching" && run.calls.some((c) => c.includes("presence") && c.includes('"userIds":[10,11]')), JSON.stringify(run.calls));
  check("worker: exactly one presence request per poll (plus one CSRF retry on the first)", run.calls.filter((c) => c.includes("presence")).length === 3, String(run.calls.length));
  check("worker: friend event written to the local log with name and game as plain text", run.log?.length === 1 && run.log[0].n === "Alice" && run.log[0].g === "Classic <Crossroads>" && run.log[0].k === "game", JSON.stringify(run.log));
  console.log("   note: real browser notification ids shown:", run.shown.length, run.shown[0] ?? "");
  check("worker: a real chrome notification was created", run.shown.length === 1 && run.shown[0].startsWith("rxn:g:1818:10:"), run.shown.join());
  await cfg({}); await sw.evaluate(() => chrome.storage.local.remove(["roxtra.friends.pins"])); await settle();
  check("everything off again: no alarms", (await alarmsNow()).length === 0);

  // ── Activity page ──
  const T0 = Date.now();
  const rows = [];
  for (let i = 0; i < 60; i++) rows.push({ t: T0 - i * 600_000, id: 100 + (i % 3), n: ["Alice", "Bob", "Cyrus"][i % 3], u: ["alice1", "bob2", "cyrus3"][i % 3], k: i % 5 === 4 ? "online" : "game", g: i % 5 === 4 ? "" : ["Adopt Me!", "Brookhaven", "Doors"][i % 3], rp: i % 5 === 4 ? 0 : 1000 + (i % 3) });
  await sw.evaluate(async ({ rows }) => {
    await chrome.storage.local.set({
      "rx.nt.log": rows, "rx.nt.names": { 7: { n: "Pinned Pete", u: "pete" }, 8: { n: "Chosen Chloe", u: "chloe" } },
      "roxtra.friends.pins": [7], "rx.nt.friends": [8],
      "rx.nt.items": [{ id: 111, type: "Asset", name: "Cool Hat", target: 80, added: 1 }, { id: 222, type: "Bundle", name: "Mega <b>Bundle</b>", target: null, added: 2 }],
      "roxtra.settings": { "notify.friends": true, "notify.items": true, "notify.quiet": true, "notify.quietFrom": 22, "notify.quietTo": 8 },
    });
  }, { rows });
  // the friends picker: mocked own id + friends list (read-only GETs)
  const friendReq = [];
  const cors = { "access-control-allow-origin": `chrome-extension://${id}`, "access-control-allow-credentials": "true" };
  await ctx.route("https://users.roblox.com/v1/users/authenticated", (r) => { friendReq.push(r.request().url()); r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ id: 1 }) }); });
  await ctx.route("https://friends.roblox.com/v1/users/1/friends", (r) => { friendReq.push(r.request().url()); r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ data: [{ id: 7, name: "pete", displayName: "Pinned Pete" }, { id: 8, name: "chloe", displayName: "Chosen Chloe" }, { id: 9, name: "dan", displayName: "Dan the Man" }, { id: 12, name: "eve", displayName: "Eve" }] }) }); });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(`chrome-extension://${id}/options/activity.html`);
  await pg.waitForSelector("#ac-log .ac-row");
  check("log shows rows (newest first, capped at 200 shown)", (await pg.locator("#ac-log .ac-row").count()) === 60);
  check("log heading counts rows", /\(60\)/.test(await pg.locator("#ac-log h2").textContent()));
  const first = await pg.locator("#ac-log .ac-row").first().textContent();
  check("newest row first, with game link", /Alice started Adopt Me!/.test(first), first);
  check("game name links to the game page", (await pg.locator("#ac-log .ac-row a").first().getAttribute("href")) === "https://www.roblox.com/games/1000");
  check("online rows read as came online", (await pg.locator("#ac-log .ac-row", { hasText: "came online" }).count()) === 12);
  await pg.fill("#ac-search", "brook"); await pg.waitForTimeout(150);
  const nB = await pg.locator("#ac-log .ac-row").count();
  check("search filters by game", nB > 10 && nB < 20 && (await pg.locator("#ac-log .ac-row", { hasText: "Brookhaven" }).count()) === nB, String(nB));
  await pg.fill("#ac-search", "CYRUS3"); await pg.waitForTimeout(150);
  check("search matches username, case-insensitive", (await pg.locator("#ac-log .ac-row").count()) === 20 && (await pg.locator("#ac-log .ac-row", { hasText: "Cyrus" }).count()) === 20);
  await pg.fill("#ac-search", "zzzz"); await pg.waitForTimeout(150);
  check("no match shows the empty text", (await pg.locator("#ac-log .ac-empty").textContent()) === "No matches.");
  check("typing keeps focus in the search box", await pg.evaluate(() => document.activeElement?.id === "ac-search"));
  await pg.fill("#ac-search", "");
  check("watched friends: one chosen, one pinned", (await pg.locator("#ac-friends .ac-fr").count()) === 2 && /Chosen Chloe.*chosen/.test(await pg.locator("#ac-friends .ac-fr").first().textContent()) && /Pinned Pete.*pinned/.test(await pg.locator("#ac-friends .ac-fr").nth(1).textContent()));
  check("watched items listed, HTML in a name is text", (await pg.locator("#ac-items .ac-it").count()) === 2 && (await pg.locator("#ac-items .ac-it a").nth(1).textContent()) === "Mega <b>Bundle</b>" && (await pg.locator("#ac-items .ac-it a").nth(1).getAttribute("href")) === "https://www.roblox.com/bundles/222");
  check("state strip shows the settings", /Friend activity: On/.test(await pg.locator("#ac-state").textContent()) && /Trades: Off/.test(await pg.locator("#ac-state").textContent()) && /22:00 to 8:00/.test(await pg.locator("#ac-state").textContent()));
  check("nothing was requested from Roblox just by opening the page", friendReq.length === 0);
  await pg.screenshot({ path: path.join(OUT, "activity-page.png"), fullPage: true });

  // choose friends
  await pg.locator("#ac-choose").click(); await pg.waitForSelector("#ac-picker .ac-fr");
  check("Choose friends: exactly the two read-only requests, only on click", friendReq.length === 2 && friendReq.every((u) => /users\.roblox\.com\/v1\/users\/authenticated|friends\.roblox\.com\/v1\/users\/1\/friends/.test(u)), friendReq.join());
  check("picker lists my friends, sorted", (await pg.locator("#ac-picker .ac-fr").count()) === 4 && /Chosen Chloe/.test(await pg.locator("#ac-picker .ac-fr").first().textContent()));
  await pg.fill("#ac-pq", "dan"); await pg.waitForTimeout(150);
  check("picker search", (await pg.locator("#ac-picker .ac-fr").count()) === 1);
  await pg.locator("#ac-picker .ac-choose").click(); await pg.waitForTimeout(700);
  const chosen = await sw.evaluate(async () => (await chrome.storage.local.get(["rx.nt.friends", "rx.nt.names"])));
  check("Watch adds the friend to the chosen list and remembers the name", JSON.stringify(chosen["rx.nt.friends"]) === "[8,9]" && chosen["rx.nt.names"]["9"].n === "Dan the Man", JSON.stringify(chosen));
  check("watched list updates live", (await pg.locator("#ac-friends > .ac-fr").count()) === 3 && /\(3 of 50\)/.test(await pg.locator("#ac-friends h2").textContent()));
  await pg.locator("#ac-friends > .ac-fr", { hasText: "Dan the Man" }).locator(".ac-unchoose").click(); await pg.waitForTimeout(600);
  check("Stop watching removes a chosen friend (pins untouched)", JSON.stringify((await sw.evaluate(() => chrome.storage.local.get(["rx.nt.friends", "roxtra.friends.pins"])))) === JSON.stringify({ "roxtra.friends.pins": [7], "rx.nt.friends": [8] }));
  // items: edit target + remove
  await pg.locator("#ac-items .ac-it").first().locator("input").fill("60"); await pg.locator("#ac-items .ac-it").first().locator(".ac-save").click(); await pg.waitForTimeout(600);
  check("item target can be edited", (await sw.evaluate(async () => (await chrome.storage.local.get("rx.nt.items"))["rx.nt.items"][0].target)) === 60);
  await pg.locator("#ac-items .ac-it").nth(1).locator(".ac-remove").click(); await pg.waitForTimeout(600);
  check("item can be removed", (await sw.evaluate(async () => (await chrome.storage.local.get("rx.nt.items"))["rx.nt.items"].length)) === 1 && (await pg.locator("#ac-items .ac-it").count()) === 1);
  await pg.screenshot({ path: path.join(OUT, "activity-page-picker.png"), fullPage: true });
  // Delete all
  let dialogMsg = ""; pg.once("dialog", (d) => { dialogMsg = d.message(); d.dismiss(); });
  await pg.locator("#ac-delete").click(); await pg.waitForTimeout(300);
  check("Delete all asks first; cancelling keeps the log", /cannot be undone/.test(dialogMsg) && (await sw.evaluate(async () => (await chrome.storage.local.get("rx.nt.log"))["rx.nt.log"].length)) === 60);
  pg.once("dialog", (d) => d.accept());
  await pg.locator("#ac-delete").click(); await pg.waitForTimeout(700);
  const after = await sw.evaluate(async () => { const a = await chrome.storage.local.get(null); return { log: a["rx.nt.log"], items: a["rx.nt.items"]?.length, ext: a["rx.nt.friends"], pins: a["roxtra.friends.pins"], settings: !!a["roxtra.settings"], names: !!a["rx.nt.names"] }; });
  check("Delete all removes the log only (watch lists, pins, settings stay)", after.log === undefined && after.items === 1 && JSON.stringify(after.ext) === "[8]" && JSON.stringify(after.pins) === "[7]" && after.settings && after.names, JSON.stringify(after));
  check("page shows the empty log", (await pg.locator("#ac-log .ac-row").count()) === 0 && /Nothing logged yet/.test(await pg.locator("#ac-log .ac-empty").textContent()));
  // picker failure message
  await ctx.unroute("https://users.roblox.com/v1/users/authenticated");
  await pg.locator("#ac-choose").click(); await pg.waitForFunction(() => /Could not/.test(document.getElementById("ac-pmsg")?.textContent ?? ""));
  check("friends list failure is explained, nothing breaks", /Could not load your friends/.test(await pg.locator("#ac-pmsg").textContent()) && (await pg.locator("#ac-choose").textContent()) === "Choose friends");
  check("no page errors on the Activity page", errs.length === 0, errs.join("|"));

  // ── "Watch this item" content hook on a mocked item page ──
  await sw.evaluate(() => chrome.storage.local.clear());
  const html = (t) => `<!doctype html><html><head><title>${t} - Roblox</title></head><body><div class="content"><div class="item-details-name-row"><h1>${t}</h1></div><div id="item-details-container">price area</div></div></body></html>`;
  await ctx.route("https://www.roblox.com/catalog/424242/*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html("Test Hat") }));
  await ctx.route("https://www.roblox.com/bundles/777/*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html("Test Bundle") }));
  const ip = await ctx.newPage(); const ierrs = []; ip.on("pageerror", (e) => ierrs.push(e.message));
  await ip.goto("https://www.roblox.com/catalog/424242/Test-Hat"); await ip.waitForTimeout(1200);
  check("setting OFF (default): no Watch button", (await ip.locator("#rx-watch").count()) === 0);
  await cfg({ "notify.items": true });
  await ip.waitForSelector("#rx-watch-btn");
  check("turning the setting on adds the button live", (await ip.locator("#rx-watch-btn").textContent()) === "Watch this item");
  check("button sits right under the title row", await ip.evaluate(() => document.querySelector(".item-details-name-row").nextElementSibling?.id === "rx-watch"));
  await ip.locator("#rx-watch-btn").click(); await ip.waitForSelector("#rx-watch-save");
  const w1 = await sw.evaluate(async () => (await chrome.storage.local.get("rx.nt.items"))["rx.nt.items"]);
  check("watching stores id, type, name (from the page) and no target", w1.length === 1 && w1[0].id === 424242 && w1[0].type === "Asset" && w1[0].name === "Test Hat" && w1[0].target === null, JSON.stringify(w1));
  check("button now says Watching (stop)", (await ip.locator("#rx-watch-btn").textContent()) === "Watching (stop)");
  await ip.locator("#rx-watch input").fill("75"); await ip.locator("#rx-watch-save").click(); await ip.waitForTimeout(400);
  check("target price saved", (await sw.evaluate(async () => (await chrome.storage.local.get("rx.nt.items"))["rx.nt.items"][0].target)) === 75);
  await ip.screenshot({ path: path.join(OUT, "watch-button.png"), clip: { x: 0, y: 0, width: 900, height: 200 } });
  await ip.locator("#rx-watch-btn").click(); await ip.waitForSelector("#rx-watch-btn:not(.rx-on)");
  check("stop watching removes it", (await sw.evaluate(async () => (await chrome.storage.local.get("rx.nt.items"))["rx.nt.items"].length)) === 0);
  // bundles use their own type
  const bp = await ctx.newPage(); await bp.goto("https://www.roblox.com/bundles/777/Test-Bundle"); await bp.waitForSelector("#rx-watch-btn"); await bp.locator("#rx-watch-btn").click(); await bp.waitForSelector("#rx-watch-save");
  const wb = await sw.evaluate(async () => (await chrome.storage.local.get("rx.nt.items"))["rx.nt.items"]);
  check("bundle page watches type Bundle", wb.length === 1 && wb[0].type === "Bundle" && wb[0].id === 777, JSON.stringify(wb)); await bp.close();
  // the cap of 20
  await sw.evaluate(() => chrome.storage.local.set({ "rx.nt.items": Array.from({ length: 20 }, (_, i) => ({ id: 1 + i, type: "Asset", name: "I" + i, target: null, added: 1 })) }));
  await ip.reload(); await ip.waitForSelector("#rx-watch-btn"); await ip.locator("#rx-watch-btn").click(); await ip.waitForTimeout(400);
  check("21st item is refused with a message", /already/.test(await ip.locator("#rx-watch .rx-note").textContent()) && (await sw.evaluate(async () => (await chrome.storage.local.get("rx.nt.items"))["rx.nt.items"].length)) === 20);
  await cfg({}); await ip.waitForTimeout(500);
  check("turning the setting off removes the button live", (await ip.locator("#rx-watch").count()) === 0);
  check("no page errors on the item page", ierrs.length === 0, ierrs.join("|"));

  // ── options page ──
  const op = await ctx.newPage(); await op.goto(`chrome-extension://${id}/options/options.html`); await op.waitForSelector("section .row");
  const rowsN = await op.locator("#g-Notifications .row").count();
  check("options: Notifications group with 8 rows", rowsN === 8, String(rowsN));
  check("options: Activity link", (await op.locator("#activity-link").count()) === 1);
  const on = await op.evaluate(() => [...document.querySelectorAll("#g-Notifications .row")].map((r) => ({ t: r.querySelector(".lbl").textContent, c: r.querySelector("input[type=checkbox]")?.checked })).filter((x) => x.c !== undefined));
  check("options: background toggles default OFF (friends, trades, items, quiet hours); pinned default ON", on.filter((x) => x.c).map((x) => x.t).join() === "Include pinned friends", JSON.stringify(on));
  await op.screenshot({ path: path.join(OUT, "notify-settings.png"), clip: { x: 0, y: 0, width: 1280, height: 500 } });
  await op.locator("#g-Notifications").screenshot({ path: path.join(OUT, "notify-settings-group.png") });
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); fs.rmSync(userDir, { recursive: true, force: true }); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
