// Headless e2e for playtime. MOCK ONLY for the tracker (mocked presence responses injected through the worker's
// exported runTick); never polls Roblox for real (the profile has no Roblox session and tracking is switched off
// before the first real alarm could fire). The game page for the chip is a mock too (playtime is per Roblox account, so the chip
// needs a signed-in id, which the page's own user-data meta tag provides); the id lookups of the options pages are mocked.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-pt-"));
const ctx = await chromium.launchPersistentContext(userDir, { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  // the account bar asks who is signed in (users/authenticated) and reads public names of other accounts: both mocked, nothing real
  // Worker polls require a stable login mark even when the identity response is mocked.
  await ctx.addCookies([{ name: ".ROBLOSECURITY", value: "mock-only-playtime-42", domain: ".roblox.com", path: "/", secure: true, httpOnly: true, sameSite: "None" }]);
  let authId = 42;
  const cors = { "access-control-allow-origin": `chrome-extension://${id}`, "access-control-allow-credentials": "true" };
  const PEOPLE = { 42: { name: "alice42", displayName: "Alice" }, 7: { name: "bob7", displayName: "Bob" } };
  await ctx.route("https://users.roblox.com/v1/users/authenticated", (r) => (authId ? r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ id: authId, ...PEOPLE[authId] }) }) : r.fulfill({ status: 401, contentType: "application/json", headers: cors, body: "{}" })));
  await ctx.route(/^https:\/\/users\.roblox\.com\/v1\/users\/\d+$/, (r) => { const n = Number(r.request().url().split("/").pop()); r.fulfill({ status: PEOPLE[n] ? 200 : 404, contentType: "application/json", headers: cors, body: JSON.stringify({ id: n, ...(PEOPLE[n] ?? {}) }) }); });
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
  check("manifest has alarms + presence/users host permissions", manifest.permissions.includes("alarms") && manifest.host_permissions.includes("https://presence.roblox.com/*") && manifest.host_permissions.includes("https://users.roblox.com/*"));

  // ── alarm registration via the service worker ──
  const alarmsNow = () => sw.evaluate(async () => (await chrome.alarms.getAll()).filter((a) => a.name !== "roxtra.release").map((a) => ({ n: a.name, p: a.periodInMinutes })));
  check("default OFF: no alarm registered", (await alarmsNow()).length === 0);
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.settings": { "playtime.track": true } }); self.__rxPing?.(["roxtra.settings"]); }); // a real save messages the worker
  await new Promise((r) => setTimeout(r, 600));
  const a1 = await alarmsNow();
  check("turning tracking on registers a 1-minute alarm", a1.length === 1 && a1[0].n === "rx-playtime" && a1[0].p === 1, JSON.stringify(a1));

  // ── aggregation through the worker with a mocked Roblox (tracking is on; fetch is injected, nothing real is called) ──
  const agg = await sw.evaluate(async () => {
    const calls = [];
    const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: h });
    const f = async (url, init = {}) => {
      calls.push(String(url));
      if (String(url).includes("users.roblox.com")) return J({ id: 42 });
      if (!init.headers["x-csrf-token"]) return J({}, 403, { "x-csrf-token": "T" });
      return J({ userPresences: [{ userId: 42, userPresenceType: 2, placeId: 11, rootPlaceId: 10, universeId: 99 }] });
    };
    const t0 = Date.now();
    const st = [];
    for (let i = 0; i < 3; i++) st.push(await self.__rxPlaytime.runTick({ fetch: f, now: t0 + i * 60_000 }));
    const all = await chrome.storage.local.get(null);
    const shard = Object.entries(all).find(([k]) => k.startsWith("rx.pt.m."));
    return { st, calls: calls.length, shard, recent: all["rx.pt.recent@42"], keys: Object.keys(all).filter((k) => k.startsWith("rx.pt.")), real: calls.every((u) => /users|presence/.test(u)) };
  });
  const day = Object.keys(agg.shard[1])[0];
  check("3 mocked in-game ticks -> 3 minutes in the real chrome.storage", JSON.stringify(agg.st) === '["playing","playing","playing"]' && agg.shard[1][day]["99"] === 3, JSON.stringify(agg));
  check("one recent session of 3 min", agg.recent.length === 1 && agg.recent[0].n === 3);
  check("the tracker stored the minutes under the signed-in account (user 42), not an unscoped key", agg.shard[0].endsWith("@42") && !agg.keys.some((k) => /^rx\.pt\.(recent|games|m\.[\d-]+)$/.test(k)), agg.keys.join());
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.settings": { "playtime.track": false } }); self.__rxPing?.(["roxtra.settings"]); });
  await new Promise((r) => setTimeout(r, 600));
  check("turning tracking off clears the alarm", (await alarmsNow()).length === 0);
  await ctx.clearCookies({ name: ".ROBLOSECURITY" });

  // ── seed ~a year of data, mock names/icons ──
  await sw.evaluate(async () => { const all = await chrome.storage.local.get(null); await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("rx.pt."))); });
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const shards = {}; let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const U = ["383310974", "1111", "2222", "3333"];
  let sum365 = 0, sum7 = 0, sum30 = 0, todayMin = 0;
  for (let i = 0; i < 365; i++) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    if (rnd() < 0.45) continue;
    const row = {};
    for (const u of U) if (rnd() < 0.5) row[u] = Math.floor(5 + rnd() * (u === "383310974" ? 200 : 90));
    if (!Object.keys(row).length) continue;
    const t = Object.values(row).reduce((a, b) => a + b, 0);
    (shards["rx.pt.m." + keyOf(d).slice(0, 7) + "@42"] ??= {})[keyOf(d)] = row;
    sum365 += t; if (i < 30) sum30 += t; if (i < 7) sum7 += t; if (i === 0) todayMin += t;
  }
  const nowMs = Date.now();
  await sw.evaluate(async ({ shards, nowMs }) => {
    await chrome.storage.local.set({
      ...shards,
      "rx.pt.recent@42": [{ u: "383310974", rp: 920587237, p: 920587237, s: nowMs - 3600_000, e: nowMs - 600_000, n: 50 }],
      // a second saved account with different, smaller data (and a game user 42 never played)
      [`rx.pt.m.${new Date(nowMs).getFullYear()}-${String(new Date(nowMs).getMonth() + 1).padStart(2, "0")}@7`]: { [new Date(nowMs).toLocaleDateString("sv")]: { 5555: 17 } },
      "rx.pt.recent@7": [{ u: "5555", rp: 5, p: 5, s: nowMs - 7200_000, e: nowMs - 6000_000, n: 17 }, { u: "5555", rp: 5, p: 5, s: nowMs - 900_000, e: nowMs - 800_000, n: 2 }],
      "rx.pt.games@42": { 383310974: { rp: 920587237, p: [920587237], t: nowMs }, 1111: { rp: 1, p: [1], t: nowMs }, 2222: { rp: 2, p: [2], t: nowMs }, 3333: { rp: 3, p: [3], t: nowMs } },
      "rx.pt.meta": { status: "idle", statusAt: nowMs },
    });
  }, { shards, nowMs });
  const hit = [];
  await ctx.route("https://games.roblox.com/v1/games?*", (r) => { hit.push(r.request().url()); r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ data: [{ id: 383310974, name: "Adopt Me!", rootPlaceId: 920587237 }, { id: 1111, name: "Alpha Game", rootPlaceId: 1 }, { id: 2222, name: "Beta <b>Game</b>", rootPlaceId: 2 }, { id: 3333, name: "Gamma", rootPlaceId: 3 }] }) }); });
  await ctx.route("https://thumbnails.roblox.com/v1/games/icons*", (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ data: ["383310974", "1111", "2222", "3333"].map((t) => ({ targetId: Number(t), state: "Completed", imageUrl: "https://mock.invalid/icon.svg" })) }) }));
  await ctx.route("https://mock.invalid/icon.svg", (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="#3a7bd5"/></svg>' }));

  // ── Playtime page ──
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(`chrome-extension://${id}/options/playtime.html`);
  await pg.waitForSelector(".pt-game");
  await pg.waitForSelector(".pt-game img", { timeout: 5000 });
  check("heatmap: 53 weeks x 7 = 371 cells", (await pg.locator(".pt-grid .pt-c").count()) === 371);
  const played = await pg.locator(".pt-grid .pt-c[data-min]:not([data-min='0'])").count();
  check("heatmap: played days are coloured, others are not", played > 100 && (await pg.locator(".pt-grid .pt-c.l1, .pt-grid .pt-c.l2, .pt-grid .pt-c.l3, .pt-grid .pt-c.l4").count()) === played, `played=${played}`);
  check("heatmap: all 4 levels used", (await pg.locator(".pt-grid .pt-c.l4").count()) > 0 && (await pg.locator(".pt-grid .pt-c.l1").count()) > 0);
  const stats = await pg.locator(".pt-stat b").allTextContents();
  const fmt = (m) => (m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`);
  check("totals match seeded data (today/7/30/365)", stats[0] === fmt(todayMin) && stats[1] === fmt(sum7) && stats[2] === fmt(sum30) && stats[3] === fmt(sum365), `${stats} vs ${[todayMin, sum7, sum30, sum365].map(fmt)}`);
  const names30 = await pg.locator(".pt-game a, .pt-game span").allTextContents();
  check("top games show names (not ids) and the HTML in a name is text", names30.length >= 3 && names30.every((n) => !/^Game \d+/.test(n)) && names30.includes("Beta <b>Game</b>"), names30.join("|"));
  check("icons loaded for top games", (await pg.locator(".pt-game img").count()) === names30.length);
  const order30 = await pg.locator(".pt-game .d").allTextContents();
  await pg.locator("button[data-range='7']").click();
  const order7 = await pg.locator(".pt-game .d").allTextContents();
  await pg.locator("button[data-range='365']").click();
  const order365 = await pg.locator(".pt-game .d").allTextContents();
  check("range tabs change the list", JSON.stringify(order30) !== JSON.stringify(order365) && JSON.stringify(order7) !== JSON.stringify(order365), `${order7}|${order30}|${order365}`);
  check("recent session listed", (await pg.locator(".pt-rec").count()) === 1);
  check("status says tracking is off", (await pg.locator("#pt-status b").textContent()) === "Tracking is off");
  await pg.screenshot({ path: path.join(OUT, "playtime-page.png"), fullPage: true });

  // ── whose data: the account bar and the switch scenario (two accounts, separate data) ──
  check("account bar names the signed-in account and lists both accounts with data", (await pg.locator("#vu-select option").allTextContents()).join("|") === "Bob (@bob7)|Alice (@alice42) (signed in now)", (await pg.locator("#vu-select option").allTextContents()).join("|"));
  check("it shows the signed-in account's data by default", (await pg.locator("#vu-select").inputValue()) === "42" && (await pg.locator("#vu-other").count()) === 0);
  await pg.locator("#vu-select").selectOption("7"); await pg.waitForFunction(() => document.querySelector(".pt-stat b")?.textContent === "17m");
  const stats7 = await pg.locator(".pt-stat b").allTextContents();
  check("picking account 7 shows ONLY account 7's data (17 min today, nothing of account 42)", stats7[0] === "17m" && stats7[3] === "17m" && stats7[4] === "1", stats7.join());
  check("account 7's recent sessions are its own (2)", (await pg.locator(".pt-rec").count()) === 2 && /Game 5555/.test(await pg.locator(".pt-rec").first().textContent()));
  check("the page says it is not the signed-in account", (await pg.locator("#vu-other").count()) === 1);
  await pg.screenshot({ path: path.join(OUT, "playtime-account-7.png"), fullPage: true });
  await pg.locator("#vu-select").selectOption("42"); await pg.waitForFunction((t) => document.querySelector(".pt-stat b")?.textContent === t, fmt(todayMin));
  check("switching back restores account 42's totals untouched", (await pg.locator(".pt-stat b").allTextContents())[3] === fmt(sum365));
  // logged out: the bar says so, and the signed-in account's data is not shown as if it were someone else's
  authId = null; const lo = await ctx.newPage(); await lo.goto(`chrome-extension://${id}/options/playtime.html`); await lo.waitForSelector("#vu-bar");
  check("logged out: the bar explains nothing is recorded now", /Not signed in to Roblox/.test(await lo.locator(".vu-note").textContent()), await lo.locator(".vu-note").textContent());
  await lo.close(); authId = 42;

  // toggle tracking from the page
  await pg.locator("#pt-toggle").click(); await pg.waitForTimeout(500);
  check("page toggle turns tracking on", (await pg.locator("#pt-status b").textContent()) === "Tracking is on" && (await alarmsNow()).length === 1);
  await pg.locator("#pt-toggle").click(); await pg.waitForTimeout(500);
  check("page toggle turns it off again (alarm cleared)", (await alarmsNow()).length === 0);

  // export
  const [dl] = await Promise.all([pg.waitForEvent("download"), pg.locator("#pt-export").click()]);
  const exported = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  check("export contains every stored day", exported.format === "roxtra-playtime" && Object.keys(exported.days).length > 150 && exported.recent.length === 1 && !!exported.games["383310974"]);

  // ── chip on a live public game page (one load) ──
  const gp = await ctx.newPage(); const gerrs = [];
  gp.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack ?? "")) gerrs.push(e.message); });
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.chip": true } }));
  // the chip needs a signed-in id, which a logged-out live page cannot give: the game page is a MOCK (synthetic html with the
  // page's own user-data meta tag and the title row the chip attaches to), and the screen-time answer is mocked, so nothing reaches Roblox
  let chipMode = "user42";
  await ctx.route("https://www.roblox.com/games/920587237*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><html><head><meta name="user-data" data-userid="${chipMode === "user7" ? 7 : chipMode === "user42" ? 42 : 0}"></head><body><div class="game-title-container"><div class="game-title-row"><h1>Game</h1></div></div><div id="game-detail-meta-data" data-universe-id="383310974"></div></body></html>` }));
  // Roblox's own 7-day screen time (mocked): first an answer without this game (the tracker is used), later one with it (Roblox's number wins)
  let weekly = { universeWeeklyScreentimes: [{ universeId: 111, weeklyMinutes: 30 }] }, weeklyN = 0;
  await ctx.route(/get-top-weekly-screentime-by-universe/, (r) => { weeklyN++; r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "*" }, body: JSON.stringify(weekly) }); });
  await gp.goto("https://www.roblox.com/games/920587237", { waitUntil: "domcontentloaded" });
  const chip = await gp.waitForSelector("#rx-playtime-chip", { timeout: 25000 }).catch(() => null);
  const adopt = Object.values(shards).flatMap((m) => Object.values(m)).reduce((a, r) => a + (r["383310974"] ?? 0), 0);
  const expectText = `Played ${adopt < 60 ? adopt + " min" : (adopt / 60 < 100 ? Number((adopt / 60).toFixed(1)) : Math.round(adopt / 60)) + " h"}`;
  const text = chip ? (await chip.textContent()).trim() : null;
  check("chip appears on the game page with the tracked total", text === expectText, `${text} vs ${expectText}`);
  if (chip) {
    const prev = await gp.evaluate(() => { const c = document.querySelector("#rx-playtime-chip"); const t = document.querySelector(".game-title-row"); return { sibling: t?.nextElementSibling?.id, title: c.title }; });
    check("chip sits right under the title row", prev.sibling === "rx-playtime-chip", JSON.stringify(prev));
    // The shared chip theme sets weight and line height. The invalid font shorthand used to leave the size at 16px.
    const fnt = await gp.evaluate(() => { const c = document.querySelector("#rx-playtime-chip"), cs = getComputedStyle(c); return { size: cs.fontSize, weight: cs.fontWeight, line: cs.lineHeight, family: cs.fontFamily, parent: getComputedStyle(c.parentElement).fontFamily }; });
    check("chip uses 12px text, the shared chip weight and line height, and the page font", fnt.size === "12px" && fnt.weight === "600" && fnt.line === "12px" && fnt.family === fnt.parent, JSON.stringify(fnt));
    await gp.screenshot({ path: path.join(OUT, "playtime-chip.png"), clip: { x: 0, y: 0, width: 1280, height: 500 } });
    const [np] = await Promise.all([ctx.waitForEvent("page"), chip.click()]);
    await np.waitForLoadState("domcontentloaded");
    check("chip has the class that streamer mode blurs", (await gp.locator("#rx-playtime-chip.rx-playtime-chip").count()) === 1);
    check("clicking the chip opens the Playtime page", np.url().endsWith("/options/playtime.html"), np.url());
    await np.close();
    await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...g["roxtra.settings"], "playtime.chip": false } }); });
    await gp.waitForTimeout(800);
    check("turning the chip off removes it live", (await gp.locator("#rx-playtime-chip").count()) === 0);
  }
  // Roblox lists this game in its 7-day screen time: its number is shown instead of the tracked total, and the source says so
  weekly = { universeWeeklyScreentimes: [{ universeId: 383310974, weeklyMinutes: 95 }] }; chipMode = "user42";
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.chip": true } }));
  // Roblox's 7-day answer is kept for the tab (10 min, also across page loads: the sessionStorage mirror), so the answer from the earlier load would be reused: start from an empty tab store
  await gp.evaluate(() => sessionStorage.clear());
  await gp.goto("https://www.roblox.com/games/920587237", { waitUntil: "domcontentloaded" });
  await gp.waitForSelector("#rx-playtime-chip", { timeout: 25000 });
  check("chip prefers Roblox's 7-day screen time when it has the game", (await gp.textContent("#rx-playtime-chip")).trim() === "Played 1.6 h this week" && (await gp.getAttribute("#rx-playtime-chip", "data-source")) === "roblox" && weeklyN >= 2, `${await gp.textContent("#rx-playtime-chip")} calls=${weeklyN}`);
  // the same game page for account 7 (who never played it): no chip, and no total of account 42 leaks in
  weekly = { universeWeeklyScreentimes: [] }; chipMode = "user7"; await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.chip": true } }));
  await gp.goto("https://www.roblox.com/games/920587237", { waitUntil: "domcontentloaded" }); await gp.waitForSelector(".game-title-row"); await gp.waitForTimeout(1500);
  check("chip for another account: none (that account has no minutes in this game)", (await gp.locator("#rx-playtime-chip").count()) === 0);
  check("no page errors on the game page", gerrs.length === 0, gerrs.join("|"));

  // deleting account 7's data must not touch account 42
  pg.once("dialog", (d) => d.accept());
  await pg.locator("#vu-select").selectOption("7"); await pg.waitForFunction(() => document.querySelector(".pt-stat b")?.textContent === "17m");
  await pg.locator("#pt-delete").click(); await pg.waitForTimeout(700);
  const afterDel7 = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("rx.pt.")).sort());
  check("Delete (viewing account 7) removes only account 7's keys", !afterDel7.some((k) => k.endsWith("@7")) && afterDel7.filter((k) => k.endsWith("@42")).length >= 12 && afterDel7.includes("rx.pt.names"), afterDel7.join(","));
  await pg.locator("#vu-select").selectOption("42"); await pg.waitForFunction((t) => document.querySelector(".pt-stat b")?.textContent === t, fmt(todayMin));


  // ── delete all ──
  pg.on("dialog", (d) => d.accept());
  await pg.locator("#pt-delete").click(); await pg.waitForTimeout(700);
  const left = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("rx.pt.")));
  check("Delete removes every rx.pt.* key of the viewed account (the shared game-name cache and tracker status stay)", left.every((k) => !k.endsWith("@42")), left.join(","));
  check("page shows empty state after delete", (await pg.locator(".pt-game").count()) === 0 && (await pg.locator(".pt-empty").count()) >= 1);
  check("settings survive Delete all", await sw.evaluate(async () => !!(await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"]));
  check("no page errors on the Playtime page", errs.length === 0, errs.join("|"));

  // ── options page link + rows ──
  const op = await ctx.newPage();
  await op.goto(`chrome-extension://${id}/options/options.html#manage-settings`);
  await op.waitForSelector("#shell.ready");
  check("Manage settings links to Playtime", await op.locator('#playtime-link[href="playtime.html"]').isVisible());
  await op.fill("#q", "playtime");
  await op.waitForSelector("#root.results");
  for (const key of ["playtime.track", "playtime.chip"]) {
    check(`search shows the ${key} switch`, await op.locator(`[data-id="${key}"] [role="switch"]`).isVisible());
  }
  const defaults = await op.evaluate(() => chrome.storage.local.get("roxtra.settings"));
  console.log("   note: settings in storage at end:", JSON.stringify(defaults["roxtra.settings"]));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); fs.rmSync(userDir, { recursive: true, force: true }); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
