// Headless e2e for playtime. MOCK ONLY for the tracker (mocked presence responses injected through the worker's
// exported runTick); never polls Roblox for real (the profile has no Roblox session and tracking is switched off
// before the first real alarm could fire). The game page for the chip is a mock too (playtime is per Roblox account, so the chip
// needs a signed-in id, which the page's own user-data meta tag provides); the id lookups of the options pages are mocked.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-playtime.mjs
import { launchTempContext } from "./temp-profile.mjs";
import { press, soon, steps } from "./servers/mock.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-pt-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const pages = []; // open windows and menus are closed after a part that stopped
const step = steps(results, async () => { for (const p of pages) if (!p.isClosed()) { await p.keyboard.press("Escape"); await p.waitForTimeout(300); await p.keyboard.press("Escape"); } });
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
try {
  ctx.setDefaultTimeout(10_000);
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  // the account bar asks who is signed in (users/authenticated) and reads public names of other accounts: both mocked, nothing real
  // Worker polls require a stable login mark even when the identity response is mocked.
  await ctx.addCookies([{ name: ".ROBLOSECURITY", value: "mock-only-playtime-42", domain: ".roblox.com", path: "/", secure: true, httpOnly: true, sameSite: "None" }]);
  let authId = 42;
  // whoever asks, a ROXTRA page or roblox.com, may read the answer
  const reply = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": r.request().headers().origin ?? "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" } });
  await ctx.route(/^https?:/, (r) => r.abort()); // nothing real: whatever has no answer below gets none
  const PEOPLE = { 42: { name: "alice42", displayName: "Alice" }, 7: { name: "bob7", displayName: "Bob" } };
  await ctx.route("https://users.roblox.com/v1/users/authenticated", (r) => (authId ? reply(r, { id: authId, ...PEOPLE[authId] }) : reply(r, {}, 401)));
  await ctx.route("https://users.roblox.com/v1/users", (r) => { const ids = JSON.parse(r.request().postData() ?? "{}").userIds ?? []; return reply(r, { data: ids.filter((n) => PEOPLE[n]).map((n) => ({ id: n, ...PEOPLE[n] })) }); });
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
  check("manifest has alarms + presence/users host permissions", manifest.permissions.includes("alarms") && manifest.host_permissions.includes("https://presence.roblox.com/*") && manifest.host_permissions.includes("https://users.roblox.com/*"));

  // ── alarm registration via the service worker ──
  const alarmsNow = () => sw.evaluate(async () => (await chrome.alarms.getAll()).filter((a) => a.name !== "roxtra.release").map((a) => ({ n: a.name, p: a.periodInMinutes })));
  check("default OFF: no alarm registered", (await alarmsNow()).length === 0);
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.settings": { "playtime.track": true } }); self.__rxPing?.(["roxtra.settings"]); }); // a real save messages the worker
  const a1 = await soon(alarmsNow, (a) => a.length > 0);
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
  check("turning tracking off clears the alarm", (await soon(alarmsNow, (a) => a.length === 0)).length === 0);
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
  await ctx.route("https://games.roblox.com/v1/games?*", (r) => { hit.push(r.request().url()); return reply(r, { data: [{ id: 383310974, name: "Adopt Me!", rootPlaceId: 920587237 }, { id: 1111, name: "Alpha Game", rootPlaceId: 1 }, { id: 2222, name: "Beta <b>Game</b>", rootPlaceId: 2 }, { id: 3333, name: "Gamma", rootPlaceId: 3 }] }); });
  await ctx.route("https://thumbnails.roblox.com/v1/games/icons*", (r) => reply(r, { data: U.map((t) => ({ targetId: Number(t), state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/icon.svg" })) }));
  await ctx.route("https://tr.rbxcdn.com/mock/icon.svg", (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="#3a7bd5"/></svg>' }));

  // ── Playtime page ──
  const pg = await ctx.newPage(); pages.push(pg); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  // numbers roll digit by digit; the text a screen reader gets is the whole number
  const said = (sel) => pg.locator(`${sel} .sr`).allTextContents(), firstStat = async (want) => (await soon(async () => (await said(".pt-stat b"))[0], (t) => t === want)) === want;
  const fmt = (m) => (m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`);
  const rowsOf = ".pt-game:not([data-rx-leaving])";
  const tab = async (name) => { await press(pg.getByRole("tab", { name })); };
  const accounts = async () => { await press(pg.locator("#vu-bar button[aria-haspopup=listbox]")); await pg.getByRole("option").first().waitFor(); const all = await pg.getByRole("option").allTextContents(); await press(pg.locator("[role=option][aria-selected=true]")); await pg.getByRole("option").first().waitFor({ state: "detached" }); return all; };
  const show = async (name) => { await press(pg.locator("#vu-bar button[aria-haspopup=listbox]")); await press(pg.getByRole("option", { name })); await pg.getByRole("option").first().waitFor({ state: "detached" }); };
  const other = pg.locator("#vu-bar .k-bg", { hasText: "Not the logged-in account" });
  const menu = async (name) => { await press(pg.locator("#pt-more")); await press(pg.getByRole("menuitem", { name })); };
  /** Delete now asks in a window of ROXTRA's own. Gives what it said. */
  const erase = async () => { await menu(/^Delete/); const ask = pg.getByRole("alertdialog"); await ask.waitFor(); const text = await ask.textContent(); await press(ask.getByRole("button", { name: "Delete", exact: true })); await ask.waitFor({ state: "detached" }); await pg.waitForTimeout(700); return text; };
  await pg.goto(`chrome-extension://${id}/options/playtime.html`);
  await pg.waitForSelector(".pt-game");
  await soon(() => pg.locator(`${rowsOf} img`).count(), (n) => n === 4);
  await step("Playtime page", async () => {
    check("heatmap: 53 weeks x 7 = 371 cells", (await pg.locator(".pt-grid .pt-c").count()) === 371);
    const played = await pg.locator(".pt-grid .pt-c[data-min]:not([data-min='0'])").count();
    check("heatmap: played days are coloured, others are not", played > 100 && (await pg.locator(".pt-grid .pt-c.l1, .pt-grid .pt-c.l2, .pt-grid .pt-c.l3, .pt-grid .pt-c.l4").count()) === played, `played=${played}`);
    check("heatmap: all 4 levels used", (await pg.locator(".pt-grid .pt-c.l4").count()) > 0 && (await pg.locator(".pt-grid .pt-c.l1").count()) > 0);
    const stats = await said(".pt-stat b");
    check("totals match seeded data (today/7/30/365)", stats[0] === fmt(todayMin) && stats[1] === fmt(sum7) && stats[2] === fmt(sum30) && stats[3] === fmt(sum365), `${stats} vs ${[todayMin, sum7, sum30, sum365].map(fmt)}`);
    const names30 = await pg.locator(`${rowsOf} a, ${rowsOf} b:not(.d)`).allTextContents();
    check("top games show names (not ids) and the HTML in a name is text", names30.length >= 3 && names30.every((n) => !/^Game \d+/.test(n)) && names30.includes("Beta <b>Game</b>"), names30.join("|"));
    check("icons loaded for top games", await soon(() => pg.locator(`${rowsOf} img`).evaluateAll((l) => l.filter((i) => i.complete && i.naturalWidth > 0).length), (n) => n === names30.length) === names30.length);
    const order30 = await said(`${rowsOf} .d`);
    await press(pg.getByRole("radio", { name: "7 days" }));
    const order7 = await said(`${rowsOf} .d`);
    await press(pg.getByRole("radio", { name: "1 year" }));
    const order365 = await said(`${rowsOf} .d`);
    check("range tabs change the list", JSON.stringify(order30) !== JSON.stringify(order365) && JSON.stringify(order7) !== JSON.stringify(order365), `${order7}|${order30}|${order365}`);
    await pg.screenshot({ path: path.join(OUT, "playtime-page.png"), fullPage: true });
    await tab("Recent sessions");
    check("recent session listed", await soon(() => pg.locator("#pt-recent > .pt-rec").count(), (n) => n === 1) === 1);
    check("status says tracking is off", (await pg.locator("#pt-status b").first().textContent()) === "Tracking is off");
  });

  // ── whose data: the account bar and the switch scenario (two accounts, separate data) ──
  await step("accounts", async () => {
    await soon(() => pg.locator("#vu-bar button").first().innerText(), (t) => /alice42/.test(t)); // the names come a moment later
    const listed = await accounts();
    check("account bar names the signed-in account and lists both accounts with data", listed.join("|") === "Alice (@alice42) (logged in now)|Bob (@bob7)", listed.join("|"));
    check("it shows the signed-in account's data by default", /Alice \(@alice42\) \(logged in now\)/.test(await pg.locator("#vu-bar button").first().innerText()) && await other.count() === 0);
    await show(/Bob/); await firstStat("17m");
    const stats7 = await said(".pt-stat b"), days7 = await pg.locator("#pt-heat [role=status]").textContent();
    check("picking account 7 shows ONLY account 7's data (17 min today, nothing of account 42)", stats7[0] === "17m" && stats7[3] === "17m" && days7 === "Played on 1 day", `${stats7} ${days7}`);
    check("account 7's recent sessions are its own (2)", await soon(() => pg.locator("#pt-recent > .pt-rec").count(), (n) => n === 2) === 2 && /Game 5555/.test(await pg.locator("#pt-recent > .pt-rec").first().textContent()));
    check("the page says it is not the signed-in account", await other.count() === 1);
    await pg.screenshot({ path: path.join(OUT, "playtime-account-7.png"), fullPage: true });
    await show(/Alice/); await firstStat(fmt(todayMin)); await soon(async () => (await said(".pt-stat b"))[3], (t) => t === fmt(sum365));
    check("switching back restores account 42's totals untouched", (await said(".pt-stat b"))[3] === fmt(sum365));
  });
  // logged out: the bar says so, and the signed-in account's data is not shown as if it were someone else's
  await step("logged out", async () => {
    authId = null; const lo = await ctx.newPage(); await lo.goto(`chrome-extension://${id}/options/playtime.html`); await lo.waitForSelector("#vu-bar");
    check("logged out: the bar explains nothing is recorded now", /Not logged in to Roblox/.test(await lo.locator("#vu-bar p").textContent()), await lo.locator("#vu-bar p").textContent());
    await lo.close();
  });
  authId = 42;

  // toggle tracking from the page
  await step("tracking switch", async () => {
  await press(pg.locator("#pt-toggle"));
  const says = await soon(() => pg.locator("#pt-status b").first().textContent(), (t) => t === "Tracking is on"), ticking = (await soon(alarmsNow, (a) => a.length > 0)).length;
  check("page toggle turns tracking on", says === "Tracking is on" && ticking === 1, `${says} alarms=${ticking}`);
  await press(pg.locator("#pt-toggle"));
  check("page toggle turns it off again (alarm cleared)", ticking === 1 && (await soon(alarmsNow, (a) => a.length === 0)).length === 0);

  });

  // export
  await step("export", async () => {
    const [dl] = await Promise.all([pg.waitForEvent("download"), menu("Export as a file")]);
    const exported = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    check("export contains every stored day", exported.format === "roxtra-playtime" && Object.keys(exported.days).length > 150 && exported.recent.length === 1 && !!exported.games["383310974"]);
  });

  // ── chip on a live public game page (one load) ──
  const gp = await ctx.newPage(); const gerrs = [];
  gp.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack ?? "")) gerrs.push(e.message); });
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.chip": true } }));
  // the chip needs a signed-in id, which a logged-out live page cannot give: the game page is a MOCK (synthetic html with the
  // page's own user-data meta tag and the title row the chip attaches to), and the screen-time answer is mocked, so nothing reaches Roblox
  let chipMode = "user42";
  await ctx.route("https://www.roblox.com/games/920587237*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><html><head><meta name="user-data" data-userid="${chipMode === "user7" ? 7 : chipMode === "user42" ? 42 : 0}"></head><body><div class="game-title-container"><script src="https://www.roblox.com/e2e-rest-of-the-page.js"></script><div class="game-title-row"><h1>Game</h1></div></div><div id="game-detail-meta-data" data-universe-id="383310974"></div></body></html>` }));
  // the page arrives in two pieces, as on a slow connection: the title is not there yet when ROXTRA finds the box around it
  await ctx.route("https://www.roblox.com/e2e-rest-of-the-page.js", async (r) => { await new Promise((go) => setTimeout(go, 700)); await r.fulfill({ status: 200, contentType: "text/javascript", body: "" }); });
  // Roblox's own 7-day screen time (mocked): first an answer without this game (the tracker is used), later one with it (Roblox's number wins)
  let weekly = { universeWeeklyScreentimes: [{ universeId: 111, weeklyMinutes: 30 }] }, weeklyN = 0;
  await ctx.route(/get-top-weekly-screentime-by-universe/, (r) => { if (r.request().method() !== "OPTIONS") weeklyN++; return reply(r, weekly); });
  await gp.goto("https://www.roblox.com/games/920587237", { waitUntil: "domcontentloaded" });
  const chipButton = gp.locator("#rx-playtime-chip button");
  const chip = await chipButton.waitFor({ timeout: 25000 }).then(() => chipButton, () => null);
  const adopt = Object.values(shards).flatMap((m) => Object.values(m)).reduce((a, r) => a + (r["383310974"] ?? 0), 0);
  const expectText = `Played ${fmt(adopt)}`; // written like every time on the Playtime page: "171h 47m"
  const text = chip ? (await chip.textContent()).trim() : null;
  check("chip appears on the game page with the tracked total", text === expectText, `${text} vs ${expectText}`);
  if (chip) await step("the label on a game page", async () => {
    // it stands in the overview strip under the title; without the strip it is right under the title row
    const inStrip = await gp.evaluate(() => { const c = document.querySelector("#rx-playtime-chip"), t = document.querySelector(".game-title-row"), strip = document.querySelector("#rx-ov"); return { spot: c.parentElement?.id, inside: !!strip?.contains(c), below: !!strip && strip.getBoundingClientRect().top >= t.getBoundingClientRect().bottom, title: c.shadowRoot.querySelector("button").title }; });
    check("chip sits in the overview strip under the title row", inStrip.spot === "rx-ov-pt" && inStrip.inside && inStrip.below, JSON.stringify(inStrip));
    await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.chip": true, "games.overview": false } }));
    const under = () => gp.evaluate(() => document.querySelector(".game-title-row")?.nextElementSibling?.id ?? "");
    check("overview strip off: the chip sits right under the title row", await soon(under, (x) => x === "rx-playtime-chip") === "rx-playtime-chip" && await soon(() => chip.isVisible(), Boolean, 3000), await under());
    await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.chip": true } }));
    const back = await soon(() => gp.evaluate(() => document.querySelector("#rx-playtime-chip")?.parentElement?.id), (x) => x === "rx-ov-pt");
    // breaks if the label keeps the hidden mark it got when it left its old place
    check("strip on again: the chip is back in it, and you can see it", back === "rx-ov-pt" && await soon(() => chip.isVisible(), Boolean, 3000), back);
    // The invalid font shorthand of an old version left the size at 16px.
    const fnt = await gp.evaluate(() => { const c = document.querySelector("#rx-playtime-chip").shadowRoot.querySelector("button"), pick = (e) => { const cs = getComputedStyle(e); return { weight: cs.fontWeight, line: cs.lineHeight, family: cs.fontFamily }; }; return { size: getComputedStyle(c).fontSize, chip: pick(c), kit: pick(c.closest(".rx")) }; });
    check("chip uses 12px text, and the weight, line height and font every ROXTRA panel has", fnt.size === "12px" && JSON.stringify(fnt.chip) === JSON.stringify(fnt.kit) && /Builder Sans/.test(fnt.chip.family), JSON.stringify(fnt));
    await gp.screenshot({ path: path.join(OUT, "playtime-chip.png"), clip: { x: 0, y: 0, width: 1280, height: 500 } });
    const [np] = await Promise.all([ctx.waitForEvent("page", { timeout: 15_000 }), press(chip)]);
    await np.waitForLoadState("domcontentloaded");
    check("chip has the mark that streamer mode blurs", (await gp.locator("#rx-playtime-chip button[data-rx-private=roxtra]").count()) === 1);
    check("clicking the chip opens the Playtime page", np.url().endsWith("/options/playtime.html"), np.url());
    await np.close();
    });
    await step("the label goes", async () => {
    await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...g["roxtra.settings"], "playtime.chip": false } }); });
    await gp.waitForTimeout(800);
    check("turning the chip off removes it live", (await gp.locator("#rx-playtime-chip").count()) === 0);
  });
  // Roblox lists this game in its 7-day screen time: its number is shown instead of the tracked total, and the source says so
  weekly = { universeWeeklyScreentimes: [{ universeId: 383310974, weeklyMinutes: 95 }] }; chipMode = "user42";
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.chip": true } }));
  // Roblox's 7-day answer is kept for the tab (10 min, also across page loads: the sessionStorage mirror), so the answer from the earlier load would be reused: start from an empty tab store
  await step("Roblox's own week", async () => {
    await gp.evaluate(() => sessionStorage.clear());
    await gp.goto("https://www.roblox.com/games/920587237", { waitUntil: "domcontentloaded" });
    await chipButton.waitFor({ timeout: 25000 });
    check("chip prefers Roblox's 7-day screen time when it has the game", /^Played 1h 3\dm this week$/.test((await chipButton.textContent()).trim()) && (await gp.getAttribute("#rx-playtime-chip", "data-source")) === "roblox" && weeklyN >= 2, `${await chipButton.textContent()} calls=${weeklyN}`);
  });
  // the same game page for account 7 (who never played it): no chip, and no total of account 42 leaks in
  weekly = { universeWeeklyScreentimes: [] }; chipMode = "user7"; const weeklyBefore = weeklyN; await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "playtime.chip": true } }));
  await gp.goto("https://www.roblox.com/games/920587237", { waitUntil: "domcontentloaded" }); await gp.waitForSelector(".game-title-row");
  await step("label for another account", async () => {
    const askedFor7 = await soon(() => weeklyN, (n) => n > weeklyBefore, 15000) > weeklyBefore; await gp.waitForTimeout(1500);
    check("chip for another account: none (that account has no minutes in this game)", askedFor7 && (await gp.locator("#rx-playtime-chip").count()) === 0);
  });
  check("no page errors on the game page", gerrs.length === 0, gerrs.join("|"));

  // deleting account 7's data must not touch account 42
  await step("delete for account 7", async () => {
    await pg.bringToFront(); await tab("Top games");
    await show(/Bob/); await firstStat("17m");
    const asked7 = await erase();
    const afterDel7 = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("rx.pt.")).sort());
    check("Delete (viewing account 7) names it and removes only account 7's keys", /Bob \(@bob7\)/.test(asked7) && !afterDel7.some((k) => k.endsWith("@7")) && afterDel7.filter((k) => k.endsWith("@42")).length >= 12 && afterDel7.includes("rx.pt.names"), afterDel7.join(","));
  });
  await step("delete for this account", async () => {
  await show(/Alice/); await firstStat(fmt(todayMin)); await soon(async () => (await said(".pt-stat b"))[3], (t) => t === fmt(sum365));

  // ── delete all ──
  await erase();
  const left = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("rx.pt.")));
  check("Delete removes every rx.pt.* key of the viewed account (the shared game-name cache and tracker status stay)", left.every((k) => !k.endsWith("@42")), left.join(","));
  check("page shows empty state after delete", await soon(() => pg.locator(".pt-game").count(), (n) => n === 0) === 0 && await pg.getByText("No play recorded in this time").isVisible());
  });
  check("settings survive Delete all", await sw.evaluate(async () => !!(await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"]));
  check("no page errors on the Playtime page", errs.length === 0, errs.join("|"));

  // ── options page link + rows ──
  const op = await ctx.newPage();
  await step("settings page", async () => {
  await op.goto(`chrome-extension://${id}/options/options.html#manage`);
  await op.waitForSelector("#shell.ready");
  await op.locator("#playtime-link").waitFor({ timeout: 5000 }).catch(() => {});
  check("Presets & backup links to Playtime", await op.locator('#playtime-link[href="playtime.html"]').isVisible());
  await op.fill("#q", "playtime");
  await op.waitForSelector('[data-id="playtime.track"]');
  for (const key of ["playtime.track", "playtime.chip"]) {
    check(`search shows the ${key} switch`, await op.locator(`[data-id="${key}"] [role="switch"]`).isVisible());
  }
  });
  const defaults = await sw.evaluate(() => chrome.storage.local.get("roxtra.settings"));
  console.log("   note: settings in storage at end:", JSON.stringify(defaults["roxtra.settings"]));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
