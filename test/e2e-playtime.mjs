// Headless e2e for playtime. MOCK ONLY for the tracker (mocked presence responses injected through the worker's
// exported runTick); never polls Roblox for real (the profile has no Roblox session and tracking is switched off
// before the first real alarm could fire). One live public game page is loaded for the chip.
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
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
  check("manifest has alarms + presence/users host permissions", manifest.permissions.includes("alarms") && manifest.host_permissions.includes("https://presence.roblox.com/*") && manifest.host_permissions.includes("https://users.roblox.com/*"));

  // ── alarm registration via the service worker ──
  const alarmsNow = () => sw.evaluate(async () => (await chrome.alarms.getAll()).map((a) => ({ n: a.name, p: a.periodInMinutes })));
  check("default OFF: no alarm registered", (await alarmsNow()).length === 0);
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.track": true } }));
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
    return { st, calls: calls.length, shard, recent: all["rx.pt.recent"], real: calls.every((u) => /users|presence/.test(u)) };
  });
  const day = Object.keys(agg.shard[1])[0];
  check("3 mocked in-game ticks -> 3 minutes in the real chrome.storage", JSON.stringify(agg.st) === '["playing","playing","playing"]' && agg.shard[1][day]["99"] === 3, JSON.stringify(agg));
  check("one recent session of 3 min", agg.recent.length === 1 && agg.recent[0].n === 3);
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.track": false } }));
  await new Promise((r) => setTimeout(r, 600));
  check("turning tracking off clears the alarm", (await alarmsNow()).length === 0);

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
    (shards["rx.pt.m." + keyOf(d).slice(0, 7)] ??= {})[keyOf(d)] = row;
    sum365 += t; if (i < 30) sum30 += t; if (i < 7) sum7 += t; if (i === 0) todayMin += t;
  }
  const nowMs = Date.now();
  await sw.evaluate(async ({ shards, nowMs }) => {
    await chrome.storage.local.set({
      ...shards,
      "rx.pt.recent": [{ u: "383310974", rp: 920587237, p: 920587237, s: nowMs - 3600_000, e: nowMs - 600_000, n: 50 }],
      "rx.pt.games": { 383310974: { rp: 920587237, p: [920587237], t: nowMs }, 1111: { rp: 1, p: [1], t: nowMs }, 2222: { rp: 2, p: [2], t: nowMs }, 3333: { rp: 3, p: [3], t: nowMs } },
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
  await gp.goto("https://www.roblox.com/games/920587237", { waitUntil: "domcontentloaded" });
  const chip = await gp.waitForSelector("#rx-playtime-chip", { timeout: 25000 }).catch(() => null);
  const adopt = Object.values(shards).flatMap((m) => Object.values(m)).reduce((a, r) => a + (r["383310974"] ?? 0), 0);
  const expectText = `Played ${adopt < 60 ? adopt + " min" : (adopt / 60 < 100 ? Number((adopt / 60).toFixed(1)) : Math.round(adopt / 60)) + " h"}`;
  const text = chip ? (await chip.textContent()).trim() : null;
  check("chip appears on the game page with the tracked total", text === expectText, `${text} vs ${expectText}`);
  if (chip) {
    const prev = await gp.evaluate(() => { const c = document.querySelector("#rx-playtime-chip"); const t = document.querySelector(".game-title-row"); return { sibling: t?.nextElementSibling?.id, title: c.title }; });
    check("chip sits right under the title row", prev.sibling === "rx-playtime-chip", JSON.stringify(prev));
    await gp.screenshot({ path: path.join(OUT, "playtime-chip.png"), clip: { x: 0, y: 0, width: 1280, height: 500 } });
    const [np] = await Promise.all([ctx.waitForEvent("page"), chip.click()]);
    await np.waitForLoadState("domcontentloaded");
    check("clicking the chip opens the Playtime page", np.url().endsWith("/options/playtime.html"), np.url());
    await np.close();
    await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...g["roxtra.settings"], "playtime.chip": false } }); });
    await gp.waitForTimeout(800);
    check("turning the chip off removes it live", (await gp.locator("#rx-playtime-chip").count()) === 0);
  }
  check("no page errors on the game page", gerrs.length === 0, gerrs.join("|"));

  // ── delete all ──
  pg.on("dialog", (d) => d.accept());
  await pg.locator("#pt-delete").click(); await pg.waitForTimeout(700);
  const left = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("rx.pt.")));
  check("Delete all data removes every rx.pt.* key", left.length === 0, left.join(","));
  check("page shows empty state after delete", (await pg.locator(".pt-game").count()) === 0 && (await pg.locator(".pt-empty").count()) >= 1);
  check("settings survive Delete all", await sw.evaluate(async () => !!(await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"]));
  check("no page errors on the Playtime page", errs.length === 0, errs.join("|"));

  // ── options page link + rows ──
  const op = await ctx.newPage(); await op.goto(`chrome-extension://${id}/options/options.html`); await op.waitForSelector("section .row");
  check("options page has Playtime link and both settings", (await op.locator("#playtime-link").count()) === 1 && (await op.locator(".row", { hasText: "Track my playtime" }).count()) === 1 && (await op.locator(".row", { hasText: "Played X h" }).count()) === 1);
  const defaults = await op.evaluate(() => chrome.storage.local.get("roxtra.settings"));
  console.log("   note: settings in storage at end:", JSON.stringify(defaults["roxtra.settings"]));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); fs.rmSync(userDir, { recursive: true, force: true }); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
