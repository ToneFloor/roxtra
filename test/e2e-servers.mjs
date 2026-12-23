// Server browser. Part A: the live public page, logged out (real server list, at most ONE servers request in total, because Roblox
// allows 3 per minute: wait ~45 s between runs). Part B: the same page with a faked sign-in meta tag and MOCKED Roblox answers
// (servers, friends, private servers): quick join, recent servers, friends, health, one Private servers block (pin/hide, saved links, own-server renewal, copy link, regenerate). Nothing touches a real account;
// the join link (games/start) is answered with 204 so the page never leaves.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-servers.mjs
import { addCss, openLive, launchTempContext } from "./temp-profile.mjs";
import { mockLaunch, parsePlayer, TICKET } from "./launch-mock.mjs";
import { escape, press, pressBeside, soon, steps } from "./servers/mock.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
let tab; // the page that is being tested
/** After a part that stopped: nothing may stay open over the next one. */
const step = steps(results, async () => { await tab.keyboard.press("Escape"); await tab.waitForTimeout(300); await tab.keyboard.press("Escape"); await pressBeside(tab); await tab.waitForTimeout(400); });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const store = (key) => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
const setStore = (key, val) => sw.evaluate(async ([k, v]) => { await chrome.storage.local.set({ [k]: v }); }, [key, val]);
const clearStore = (keys) => sw.evaluate(async (k) => { await chrome.storage.local.remove(k); }, keys);
const GAME = "https://www.roblox.com/games/920587237/Adopt-Me", PLACE = "920587237";
const ignorable = (e) => /rbxcdn\.com/.test(e.stack || "");
// ── the panel lives in a shadow root (open in a test build) and its controls are ROXTRA's kit ──
const ROWS = "#rx-list > li:not([data-rx-leaving])"; // a card that was taken away fades out for a moment
const tap = (p, sel) => press(p.locator(sel).first()); // first: a copy that fades out stands at the end
const gone = (loc) => loc.waitFor({ state: "detached", timeout: 5000 });
const byRole = (p, role, name) => p.getByRole(role, { name, exact: typeof name === "string" });
const SORT = { fewest: "Fewest players", most: "Most players", ping: "Best ping", fps: "Best fps", health: "Best health" };
async function sortBy(p, key) { await tap(p, "#rx-sort"); await press(byRole(p, "option", SORT[key])); await gone(p.getByRole("option").first()); }
/** The filters stand in a popover: open it, do something, close it. */
async function filters(p, run) { await tap(p, "#rx-filters"); await p.locator("#rx-min").waitFor(); await run(); await escape(p, "#rx-min"); }
const tick = (p, id, on) => filters(p, async () => { const box = p.locator(id); if ((await box.getAttribute("aria-checked")) !== String(on)) await press(box); if (await soon(() => box.getAttribute("aria-checked"), (v) => v === String(on), 2000) !== String(on)) throw Error(`${id} did not change`); });
const limits = (p, min, max) => filters(p, async () => { for (const [id, v] of [["#rx-min", min], ["#rx-max", max]]) { await tap(p, id); await p.fill(id, v); } });
const friendsOnly = (p) => tap(p, "#rx-friends-only");
/** "Recent servers" and "Saved links" are closed until you open them. */
async function unfold(p, name) { const b = p.getByRole("button", { name }); await b.waitFor(); if (await b.getAttribute("aria-expanded") !== "true") await press(b); await p.waitForTimeout(400); }
/** The rolling digits are for the eye; the whole number is in the text for screen readers. */
const counts = (p, sel = `${ROWS} .rx-count`) => p.$$eval(sel, (l) => l.map((e) => { const [, of] = /of (\d+)/.exec(e.textContent); return { n: Number(e.querySelector(".sr").textContent), max: Number(of) }; }));
const statusText = (p) => p.textContent("#rx-servers .rx-msg");
// Force just one health row to wrap, even when the test viewport is wide.
async function checkServerRow(page, friendId) {
  const friend = page.locator("#rx-servers .rx-row:not([data-rx-leaving])[data-id='" + friendId + "'] a.rx-join");
  check("one visible Join per friend server", await friend.count() === 1 && await friend.isVisible());
  await page.evaluate(() => { const st = document.createElement("style"); st.id = "narrow"; st.textContent = "#rx-list > li:nth-child(2) .rx-chips{flex-wrap:wrap;width:100px}"; document.getElementById("rx-servers").shadowRoot.append(st); });
  try {
    // a card still coming in is a little smaller than it will be
    await page.waitForFunction((sel) => ![...document.getElementById("rx-servers").shadowRoot.querySelectorAll(sel)].slice(0, 2).some((c) => c.getAnimations().some((a) => a.playState === "running")), ROWS.replace("#rx-servers ", ""));
    const row = await page.locator(ROWS).evaluateAll((cards) => cards.slice(0, 2).map((card) => ({
      gauge: card.querySelector("[role=progressbar]").getBoundingClientRect().top,
      join: card.querySelector(".rx-join").getBoundingClientRect().top,
      lines: new Set([...card.querySelector(".rx-chips").children].map((el) => Math.round(el.getBoundingClientRect().bottom))).size,
    })));
    check("wrapped labels stay visible without shifting gauge or Join", row[1].lines > 1 &&
      Math.abs(row[0].gauge - row[1].gauge) < 1 && Math.abs(row[0].join - row[1].join) < 1, JSON.stringify(row));
  } finally { await page.evaluate(() => document.getElementById("rx-servers").shadowRoot.querySelector("#narrow").remove()); }
}

// a launch is ROXTRA's roblox-player: URI (Roblox's own launch, mocked ticket); a games/start navigation would also count
const joinedId = (u) => { const p = parsePlayer(u); return p ? (p.ticket === TICKET && p.request === "RequestGameJob" ? p.gameId : "bad-launch") : u ? new URL(u).searchParams.get("gameInstanceId") : ""; };
/** The launcher's hidden anchor click, captured page-level (stands in for the protocol prompt) and reported to the test. */
const hookLaunch = async (p, sink) => {
  await mockLaunch(p, { handshake: false });
  await p.exposeBinding("__rxLaunched", (_, u) => sink(u));
  await p.addInitScript(() => document.addEventListener("click", (e) => { const a = e.target?.closest?.("a"), h = a?.getAttribute("href") ?? "";
    if (/^roblox(-player)?:/.test(h)) { e.preventDefault(); window.__rxLaunched(h); } }, true));
};
// Roblox blocks a PC for ~10 min after too many page loads: the game page is loaded live ONCE, later loads replay its HTML.
// RX_GAME_HTML=<file> keeps that copy between runs (read if it exists, written otherwise).
const HTML_FILE = process.env.RX_GAME_HTML;
let gameHtml = HTML_FILE && fs.existsSync(HTML_FILE) ? fs.readFileSync(HTML_FILE, "utf8") : "";
const openQuick = async (p) => {
  if (await p.getAttribute("#rx-quick-chev", "aria-expanded") !== "true") { await gone(p.locator("#rx-quick")); await tap(p, "#rx-quick-chev"); }
  await p.waitForSelector("#rx-quick");
};
const replay = (p) => p.route((u) => u.href === GAME, (r) => gameHtml ? r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: gameHtml }) : r.continue());
try {
  // ───────────── Part A: default settings, logged out (live server list) ─────────────
  const page = tab = await ctx.newPage(); page.setDefaultTimeout(10_000);
  // a fresh install opens the settings in front of this tab, and a tab in the back draws no frames: no fade ever ends there
  await (await soon(() => ctx.pages().find((p) => p.url().startsWith("chrome-extension:")), Boolean, 5000))?.close(); await page.bringToFront();
  const errs = []; page.on("pageerror", e => { if (!ignorable(e)) errs.push(e.message); });
  await replay(page);
  let apiCalls = 0, friendCalls = 0, startUrl = "", joinCallsA = 0; page.on("request", r => { if (/gamejoin\.roblox\.com/.test(r.url())) joinCallsA++; }); page.on("request", r => { const u = r.url(); if (/games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/.test(u)) apiCalls++; if (/servers\/Friend|private-servers/.test(u)) friendCalls++; });
  await page.route(/roblox\.com\/games\/start/, (r) => { startUrl = r.request().url(); r.fulfill({ status: 204 }); });
  await hookLaunch(page, (u) => { startUrl = u; });
  const resp0 = await openLive(page, GAME);
  if (!gameHtml) { gameHtml = await resp0.text(); if (HTML_FILE) fs.writeFileSync(HTML_FILE, gameHtml); }
  await step("A: the buttons beside Play", async () => {
    await page.waitForSelector("#rx-quick-chev", { timeout: 20000 });
    await page.waitForTimeout(2500);
    check("the panel is not there and nothing is fetched before the tab is opened", apiCalls === 0 && (await page.locator("#rx-servers").count()) === 0, `calls=${apiCalls}`);
    // the dice stands between Play and the arrow: all three in one line, each flush with the one before it
    const split = await page.evaluate(() => { const box = document.getElementById("game-details-play-button-container"), play = [...box.querySelectorAll("button")].find((b) => !b.classList.contains("rx-qb"));
      const all = [play, document.getElementById("rx-quick-rand"), document.getElementById("rx-quick-chev")].map((b) => b.getBoundingClientRect()), a = all[0];
      return { gaps: all.slice(1).map((r, i) => Math.round(r.left - all[i].right)), tops: all.map((r) => Math.round(r.top - a.top)), h: all.map((r) => Math.round(r.height - a.height)), w: all.slice(1).map((r) => Math.round(r.width)), over: Math.round(all[2].right - box.getBoundingClientRect().right) }; });
    check("the dice and the arrow are flush with Play: same line, same height, narrow, inside the container", split.gaps.every((g) => g === 0) && split.tops.every((t) => t === 0) && split.h.every((d) => d === 0) && split.w.every((w) => w > 0 && w <= 44) && split.over <= 0, JSON.stringify(split));
    check("nothing is shown until the arrow is clicked", (await page.locator("#rx-quick").count()) === 0);
    await openQuick(page);
    check("menu has Random, Smallest, Fullest and Emptiest", (await page.$$eval("#rx-quick button", (b) => b.map((x) => x.textContent).join("|"))) === "Random server|Smallest server|Fullest server|Emptiest with at least");
    check("Esc closes the menu and focus goes back to the arrow", await escape(page, "#rx-quick") && await page.evaluate(() => document.activeElement?.id === "rx-quick-chev" && document.activeElement.getAttribute("aria-expanded") === "false"));
  });
  let rows = 0, limited = 0, listAt = 0; // a list older than 90 s is asked for again, by design
  await step("A: the Servers tab", async () => {
    await page.click('a[href="#game-instances"]');
    await page.waitForSelector("#rx-servers .rx-row, #rx-servers .rx-msg:has-text('Try again')", { timeout: 30000 }); listAt = Date.now();
    await page.waitForTimeout(800);
    check("logged out: no private-servers button, no friends request", !(await page.locator("#rx-priv-btn").isVisible()) && friendCalls === 0);
    rows = await page.locator("#rx-servers .rx-row").count();
    limited = await page.locator("#rx-servers .rx-msg", { hasText: "Try again" }).count();
    console.log("    rows:", rows, "rateLimited:", limited, "apiCalls:", apiCalls);
  });
  if (rows) {
    await step("A: cards", async () => {
      check("server rows render", rows > 0);
      // breaks if a server is drawn as anything but a whole card: count, gauge, Join and its badges inside it
      const cards = await page.evaluate(() => { const root = document.getElementById("rx-servers").shadowRoot, all = [...root.querySelectorAll("#rx-list > li.rx-row[data-id]")];
        return { cards: all.filter((c) => c.querySelector(".rx-count") && c.querySelector("[role=progressbar]") && c.querySelector("a.rx-join") && c.querySelector(".rx-chips .rx-ping")).length,
          rows: root.querySelectorAll("#rx-list > li").length, badges: root.querySelectorAll("#rx-list .rx-chips .k-bg").length, loose: root.querySelectorAll(".k-bg:not(.rx-row .k-bg)").length }; });
      check("every server is a whole card, badges sit inside the cards", cards.cards > 0 && cards.cards === cards.rows && cards.badges > 0 && cards.loose === 0, JSON.stringify(cards));
      // breaks if the :has() hide rule goes or the panel mounts outside #game-instances: Roblox's own public list would show twice
      const nat = await page.evaluate(() => [...document.querySelectorAll("#game-instances #rbx-public-running-games, #game-instances > .section-content-off")].map((e) => getComputedStyle(e).display));
      check("Roblox's own public list (or its 'no running experiences' line) is hidden while ours is there", nat.length > 0 && nat.every((d) => d === "none") && await page.evaluate(() => document.getElementById("rx-servers")?.parentElement?.id === "game-instances"), JSON.stringify(nat));
      const first = { count: await page.locator("#rx-servers .rx-count").first().textContent(), join: await page.locator("#rx-servers a.rx-join").first().getAttribute("href") };
      console.log("   ", JSON.stringify(first));
      check("join link uses games/start deep link", /games\/start\?placeId=920587237&gameInstanceId=[0-9a-f-]{36}/.test(first.join ?? ""));
      check("health chips are drawn on live rows", (await page.locator("#rx-servers .rx-chips .k-bg").count()) > 0);
      check("logged out: NO Show region button, no region bar, zero gamejoin requests (live)", (await page.locator(".rx-rg-btn, #rx-region-bar, #rx-rg-all").count()) === 0 && joinCallsA === 0, `joinCalls=${joinCallsA}`);
    });
    await step("A: sorting", async () => {
      await sortBy(page, "ping"); // client-side: must not call the API
      await page.waitForTimeout(300);
      const pings = await page.$$eval(`${ROWS} .rx-ping`, els => els.map(e => parseInt(e.textContent)).filter(Number.isFinite));
      check("sort by ping is ascending, no extra API call", pings.length > 0 && pings.every((p, i) => i === 0 || pings[i - 1] <= p) && apiCalls === 1, `calls=${apiCalls}`);
      await sortBy(page, "fps");
      const fps = await page.$$eval(`${ROWS} .rx-fps`, els => els.map(e => parseInt(e.textContent)).filter(Number.isFinite));
      check("sort by fps is descending, no extra API call", fps.length > 0 && fps.every((p, i) => i === 0 || fps[i - 1] >= p) && apiCalls === 1, `calls=${apiCalls}`);
    });
    await step("A: filters", async () => {
      await sortBy(page, "fewest");
      await tick(page, "#rx-hide-full", true);
      const none = (await counts(page)).filter((c) => c.n >= c.max).length;
      check("hide full removes full servers", none === 0);
      await tick(page, "#rx-hide-full", false);
      const all = (await counts(page)).map((c) => c.n);
      const mid = [...new Set(all)].sort((a, b) => a - b)[1] ?? 0; // second distinct count, so some cards fall below it
      await limits(page, String(mid), "");
      const kept = (await counts(page)).map((c) => c.n);
      if (!mid) console.log("SKIP  min players filter (live page has one player count only; Part B covers min/max)");
      else check("min players filter hides the cards below it (client side)", all.some((c) => c < mid) && kept.length > 0 && kept.every((c) => c >= mid) && apiCalls === 1, `min=${mid} kept=${kept.length}/${all.length} calls=${apiCalls}`);
      await limits(page, "", "abc"); // junk is ignored, not an error
      check("junk in max is ignored", (await page.locator(ROWS).count()) === all.length);
      await limits(page, "", "");
      await page.locator("#rx-servers").scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, "servers.png") });
    });
    // Join smallest: answered from the loaded Ascending page, so it makes NO new request, and picks a server with the fewest players
    // show every loaded card first (Load More reveals loaded ones without a request), since quick join picks from all of them
    await step("A: smallest server", async () => {
      for (let i = 0; i < 6; i++) { const m = /(\d+) shown of (\d+) loaded/.exec(await statusText(page)); if (!m || +m[1] >= +m[2]) break; await tap(page, "#rx-more"); await page.waitForTimeout(200); }
      const shownIds = await page.$$eval(ROWS, (l) => l.map((e) => e.dataset.id)), joinable = (await counts(page)).map((c, i) => ({ id: shownIds[i], n: c.n, full: c.n >= c.max }));
      const minN = Math.min(...joinable.filter((j) => !j.full && j.n >= 1).map((j) => j.n));
      await page.evaluate(() => scrollTo(0, 0));
      await openQuick(page);
      await tap(page, "#rx-q-small");
      await page.locator("#rx-quick .rx-qmsg", { hasText: /Joining/ }).waitFor({ timeout: 5000 });
      await page.waitForTimeout(600);
      const picked = joinable.find((j) => j.id === (startUrl ? joinedId(startUrl) : ""));
      check("Join smallest opens the games/start link of a server with the fewest players, with zero new requests", !!picked && picked.n === minN && apiCalls === 1, `min=${minN} picked=${picked?.n} calls=${apiCalls} cards=${joinable.length} seconds since the list came=${Math.round((Date.now() - listAt) / 1000)} server=${joinedId(startUrl)}`);
    });
    const keysA = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("roxtra.servers.")));
    check("logged out: the join is NOT remembered (recent servers are per account, there is none) - nothing stored for anyone", keysA.length === 0, keysA.join());
  } else check("rate-limit message shown instead of silent failure", limited > 0);
  check("no page errors (part A)", errs.length === 0, errs.join("|"));
  await page.close();

  // ───────────── Part B: faked sign-in + mocked answers ─────────────
  // "servers.region" is OFF by default now (settings.ts), but Part B tests the region buttons: switch it on for this run.
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "servers.region": true, "servers.regionAuto": false } }); });
  // regionAuto is off for the click-only checks below; the last block of Part B turns it on and checks the lazy lookups and Join closest
  const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
  const mk = (id, playing, fps = 60, ping = 60, max = 35) => ({ id, maxPlayers: max, playing, fps, ping, playerTokens: [], players: [] });
  const asc1 = Array.from({ length: 20 }, (_, i) => mk("a" + String(i).padStart(2, "0"), i + 1, 60, 40 + ((i * 17) % 120)));
  asc1[1] = mk("a01", 2, 25, 120);       // laggy: fps 25
  asc1[3] = mk("a03", 4, 60, 300);       // poor ping, not laggy
  asc1[4] = mk("a04", 5, 38, 280);       // fps<40 and ping>250: laggy
  asc1[5] = { ...asc1[5], playerTokens: ["t1", "t2", "t3", "t4", "t5"] }; // someone signed in gets the players' tokens in this list too, not only in the friends' one
  const asc2 = Array.from({ length: 14 }, (_, i) => mk("b" + String(i).padStart(2, "0"), 21 + i, 60, 80)); // 21..34 (page 2 of the ascending list)
  const desc = Array.from({ length: 30 }, (_, i) => mk("d" + String(i).padStart(2, "0"), 35, 60, 70));       // all full
  const open = [mk("o00", 34, 15, 380), mk("o01", 34, 60, 50), mk("o02", 33, 60, 60)];                      // tie at 34: the healthy one must win
  const friendRows = [
    { ...mk("a05", 6), playerTokens: ["t1", "t2", "t3", "t4", "t5"], players: [{ id: 11, name: "ann", displayName: "Ann" }, { id: 12, name: "ben" }] },
    { ...mk("f-offpage", 3, 60, 90, 12), players: [{ id: 13, name: "cat" }] },
  ];
  const priv = [
    { vipServerId: 101, name: "Alpha", accessCode: "11111111-aaaa-bbbb-cccc-000000000001", owner: { id: 777, name: "me", displayName: "Me" }, playing: 1, maxPlayers: 10 },
    { vipServerId: 102, name: "Bravo", accessCode: "11111111-aaaa-bbbb-cccc-000000000002", owner: { id: 2, name: "own2" }, playing: 0, maxPlayers: 10 },
    { vipServerId: 103, name: "Charlie", accessCode: "11111111-aaaa-bbbb-cccc-000000000003", owner: { id: 3, name: "own3" }, playing: 4, maxPlayers: 10 },
  ];
  const b = tab = await ctx.newPage(); b.setDefaultTimeout(10_000); const errsB = []; await replay(b);
  // lookups of other ROXTRA parts for the made-up account: empty answers from here, never from Roblox
  await b.route(/^https:\/\/(presence\.roblox\.com\/v1\/presence\/users|users\.roblox\.com\/v1\/users)$/, (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [], userPresences: [] }) }));
  b.on("pageerror", (e) => { if (!ignorable(e)) errsB.push(e.message); });
  await b.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const m = document.createElement("meta"); m.name = "user-data"; m.dataset.userid = "777"; document.head.append(m);
  }));
  const pub = []; let friendN = 0, privN = 0, mode429 = false; const starts = [];
  await b.route(/games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/, (r) => {
    const u = new URL(r.request().url()); pub.push(u.search);
    if (mode429 && u.searchParams.get("sortOrder") === "Desc" && u.searchParams.get("excludeFullGames") === "false") return r.fulfill({ status: 429, headers: { ...cors, "retry-after": "4", "access-control-expose-headers": "retry-after" }, body: "{}" });
    if (u.searchParams.get("excludeFullGames") === "true") return r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ nextPageCursor: null, data: open }) });
    if (u.searchParams.get("sortOrder") === "Desc") return r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ nextPageCursor: null, data: desc }) });
    const second = u.searchParams.get("cursor") === "p2";
    return r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ nextPageCursor: second ? null : "p2", data: second ? asc2 : asc1 }) });
  });
  await b.route(/games\.roblox\.com\/v1\/games\/\d+\/servers\/Friend/, (r) => { friendN++; r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: friendRows }) }); });
  // the viewer's own private server (101, owner 777): subscription details, invite link, regenerate
  let regenCalls = 0, regenBody = "", linkCode = 1;
  const vip = (id) => ({ id, name: "Alpha", joinCode: "x", active: true, link: `https://www.roblox.com/games/920587237?privateServerLinkCode=${id}${linkCode}`, subscription: { active: true, expired: false, expirationDate: "2027-02-01T00:00:00Z", price: 100, hasRecurringProfile: true }, game: { id: 383310974, name: "Adopt Me!", rootPlace: { id: Number(PLACE) } }, permissions: { friendsAllowed: false, users: [] } });
  const vipAsked = [];
  let owner = 777, failRegen = false;
  await b.route("https://users.roblox.com/v1/users/authenticated", (r) => r.fulfill({ headers: cors, json: { id: owner } }));
  await b.route(/games\.roblox\.com\/v1\/vip-servers\/\d+$/, (r) => {
    const req = r.request(); if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: { ...cors, "access-control-allow-methods": "GET,PATCH,POST,OPTIONS", "access-control-allow-headers": "content-type,x-csrf-token" } });
    const id = Number(/vip-servers\/(\d+)/.exec(req.url())[1]); vipAsked.push(id);
    if (req.method() === "PATCH" && failRegen) return r.abort();
    if (req.method() === "PATCH") { regenCalls++; regenBody = req.postData(); linkCode++; return r.fulfill({ status: 200, headers: cors, body: JSON.stringify(vip(id)) }); }
    r.fulfill({ status: 200, headers: cors, body: JSON.stringify(vip(id)) });
  });
  await b.route(/games\.roblox\.com\/v1\/games\/\d+\/private-servers/, (r) => { privN++; r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ nextPageCursor: null, data: priv }) }); });
  const face = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>');
  let thumbBatches = [];
  await b.route(/thumbnails\.roblox\.com\/v1\/batch/, (r) => { const q = r.request().postDataJSON(); thumbBatches.push(q.length); r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: q.map((x) => ({ requestId: x.requestId, state: "Completed", imageUrl: face })) }) }); });
  await b.route(/roblox\.com\/games\/start/, (r) => { starts.push(r.request().url()); r.fulfill({ status: 204 }); });
  await hookLaunch(b, (u) => starts.push(u));
  // gamejoin mock: like Roblox, a POST without the right CSRF token gets 403 + token first (the page carries one of its own, which is not this one);
  // only posts with the right token count as processed
  const gj = []; let gjHandshakes = 0; const gjFail = new Set(); const gjOnce429 = new Set();
  const gjAnswer = {
    a05: { status: 2, joinScript: { DataCenterId: 17, MachineAddress: "128.116.115.40", UdmuxEndpoints: [{ Address: "128.116.115.41", Port: 53 }], ClientTicket: "TICKET-MUST-NOT-LEAK" }, queuePosition: 0 },
    a06: { status: 2, joinScript: { DataCenterId: 99, MachineAddress: "10.9.8.7" }, queuePosition: 0 },
    a09: { status: 22, message: "", joinScript: null, queuePosition: 5 },
    a10: { status: 12, message: "This is a reserved server", joinScript: null, queuePosition: 0 },
    a11: { status: 6, message: "Game is full", joinScript: null, queuePosition: 0 },
  };
  await b.route(/gamejoin\.roblox\.com\/v1\/join-game-instance/, (r) => {
    const q = r.request(); const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "POST,OPTIONS", "access-control-expose-headers": "x-csrf-token,retry-after" };
    if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    if (q.headers()["x-csrf-token"] !== "tok-1") { gjHandshakes++; return r.fulfill({ status: 403, headers: { ...pre, "x-csrf-token": "tok-1", "content-type": "application/json" }, body: "{}" }); }
    const body = JSON.parse(q.postData() ?? "{}"); gj.push({ body, hdr: q.headers(), url: q.url() });
    if (gjOnce429.delete(body.gameId)) return r.fulfill({ status: 429, headers: { ...pre, "retry-after": "3" }, body: "{}" });
    const base = gjAnswer[body.gameId] ?? { status: 2, joinScript: { DataCenterId: 5, MachineAddress: "128.116.5.9" }, queuePosition: 0 };
    r.fulfill({ status: 200, headers: { ...pre, "content-type": "application/json" }, body: JSON.stringify({ jobId: body.gameId, message: "", ...base }) });
  });
  // Copy link / Copy invite link write to the clipboard; the checks read it back, which Chromium only allows once this is granted
  await b.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  const lastStart = () => starts[starts.length - 1] ?? "";
  const msg = () => b.textContent("#rx-quick .rx-qmsg");
  const ids = (sel = ROWS) => b.$$eval(sel, (rs) => rs.map((r) => r.dataset.id));

  // seed history: one server that will be in the loaded list, one that will not
  const now = Date.now();
  await setStore("roxtra.servers.recent@777", { [PLACE]: [{ id: "gone-server", t: now - 5 * 60_000 }, { id: "a09", t: now - 20 * 60_000 }] });
  // account 888 shares this browser: it joined a07 recently and pinned/hid private servers 101 and 103. None of that may show for 777.
  await setStore("roxtra.servers.recent@888", { [PLACE]: [{ id: "a07", t: now - 60_000 }] });
  await setStore("roxtra.servers.private@888", { pinned: ["101"], hidden: ["103"] });
  await openLive(b, GAME);
  await b.evaluate(addCss, "#navigation-container{display:none!important}");
  await b.waitForSelector("#rx-quick-chev", { timeout: 30000 });
  check("lazy: no servers request before the tab is opened", pub.length === 0 && friendN === 0 && privN === 0, JSON.stringify({ pub: pub.length, friendN, privN }));
  // every card that is made, counted from the moment the panel appears (a card that only moves or fades is the same one)
  await b.evaluate(() => {
    const made = window.cardsMade = new Set();
    const wait = new MutationObserver(() => {
      const root = document.getElementById("rx-servers")?.shadowRoot;
      if (!root) return;
      wait.disconnect();
      const take = (n) => { if (n.nodeType === 1) for (const li of [n, ...n.querySelectorAll("li")]) if (li.matches("#rx-list > li")) made.add(li); };
      take(root.firstElementChild ?? document.createElement("i"));
      new MutationObserver((records) => { for (const r of records) r.addedNodes.forEach(take); }).observe(root, { childList: true, subtree: true });
    });
    wait.observe(document.documentElement, { childList: true, subtree: true });
  });
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-list .rx-row", { timeout: 20000 });
  await step("B: the list", async () => {
    await b.waitForSelector("#rx-friends > li", { timeout: 10000 });
    check("signed in: Private servers button shown", await b.locator("#rx-priv-btn").isVisible());
    check("opening the tab: ONE public request (ascending) and ONE friends request", pub.length === 1 && /sortOrder=Asc/.test(pub[0]) && friendN === 1, `${pub.join(" ")} friends=${friendN}`);
    check("list shows the first Ascending page, fewest players first", (await ids()).slice(0, 3).join() === "a00,a01,a02" && (await ids()).length === 20);
    const made = await b.evaluate(() => window.cardsMade.size);
    check("one list per data update: every card is made once, the friends' answer only changes it", made === 20, `made=${made}`);
    check("server ID prefix even for short IDs", await b.locator("#rx-list .rx-sid").first().textContent() === "ID: a00");
    const friendRows = await b.$$eval("#rx-friends > li.rx-line", (l) => l.map((r) => [r.dataset.id, r.hasAttribute("data-rx-leaving"), r.querySelector(".rx-count")?.textContent, r.querySelector("a.rx-join")?.getAttribute("href")]));
    check("a friend's server has its players and one Join link too", friendRows.length === 1 && /^3 of 12 players/.test(friendRows[0][2]) && /gameInstanceId=f-offpage$/.test(friendRows[0][3]), JSON.stringify(friendRows));
    await checkServerRow(b, "a05");
  });

  // friends
  await step("B: friends", async () => {
    const fl = await b.$$eval("#rx-friends > li:not([data-rx-leaving])", (rs) => rs.map((r) => [r.dataset.id, r.querySelector(".rx-fr")?.textContent]));
    check("only off-page friends need shortcuts", fl.length === 1 && fl[0][0] === "f-offpage" && /cat/.test(fl[0][1]), JSON.stringify(fl));
    check("the friend server in the main list is marked", /Friends: Ann, ben/.test((await b.textContent('#rx-list .rx-row:not([data-rx-leaving])[data-id="a05"] .rx-fr')) ?? ""));
    check("friend line stays above the aligned count and gauge", await b.locator("#rx-list > li:not([data-rx-leaving]) .rx-fr:not([hidden]) + div > .rx-count + [role=progressbar]").count() === 1);
    check("only that row is marked in the main list", (await b.locator("#rx-list .rx-row.rx-friend:not([data-rx-leaving])").count()) === 1);
    await friendsOnly(b);
    check("Friends only filter keeps just the friends' servers, also the one that is not among the loaded", (await ids()).join() === "f-offpage,a05", (await ids()).join());
    await friendsOnly(b);
  });

  // health + filters (client side)
  await step("B: faces and badges", async () => {
    const chipText = async (id) => b.$$eval(`#rx-list .rx-row:not([data-rx-leaving])[data-id="${id}"] .rx-chips .k-bg`, (cs) => cs.map((c) => c.textContent));
    // Headshots: break = tokens not looked up, or the answer never reaches the card's <img> (only "+N" / grey circles left).
    // A picture loads once its card is on screen (loading="lazy" in ui/content.ts, content-visibility in the list): go there first.
    await b.locator('#rx-list .rx-row:not([data-rx-leaving])[data-id="a05"]').scrollIntoViewIfNeeded();
    await soon(() => b.locator('#rx-list .rx-row:not([data-rx-leaving])[data-id="a05"] [data-tok] img').evaluateAll((l) => l.filter((i) => i.complete && i.naturalWidth > 0).length), (n) => n === 5, 8000);
    const a05f = await b.$eval('#rx-list .rx-row:not([data-rx-leaving])[data-id="a05"] .faces', (c) => ({ imgs: [...c.querySelectorAll("img")].filter((i) => i.naturalWidth > 0).length, plus: c.textContent.trim() }));
    check("a card with players shows 5 headshot images, then +N for the rest", a05f.imgs === 5 && a05f.plus === "+1", JSON.stringify(a05f));
    check("headshots come in batches of 100 or fewer", thumbBatches.length > 0 && thumbBatches.every((n) => n <= 100), JSON.stringify(thumbBatches));
    // Break = no tokens (logged out) leaves an empty top area instead of grey circles.
    const a01f = await b.$eval('#rx-list .rx-row:not([data-rx-leaving])[data-id="a01"] .faces', (c) => ({ circles: [...c.children].filter((x) => !x.classList.contains("more") && x.getBoundingClientRect().width > 0 && getComputedStyle(x).borderRadius === "50%").length, imgs: c.querySelectorAll("img").length }));
    check("a card without tokens shows one grey circle per player (2), no images", a01f.circles === 2 && a01f.imgs === 0, JSON.stringify(a01f));
    const badges = await b.$$eval('#rx-list .rx-row:not([data-rx-leaving])[data-id="a01"] .rx-chips > *', (cs) => cs.map((c) => c.textContent));
    check("a card carries its health, ping and fps badges", badges.join() === "Laggy,120 ms,25 fps", badges.join());
    check("fps 25 -> Laggy", (await chipText("a01")).join() === "Laggy", (await chipText("a01")).join());
    check("fps 38 + ping 280 -> Laggy", (await chipText("a04")).includes("Laggy"));
    check("ping 300 alone is Poor but not Laggy", (await chipText("a03")).join() === "Poor", (await chipText("a03")).join());
    check("healthy server: Good, no warning", (await chipText("a08")).join() === "Good", (await chipText("a08")).join());
    check("ping 142 with fps 60: OK (amber), not Good", (await chipText("a06")).join() === "OK", (await chipText("a06")).join());
  });
  await step("B: filters", async () => {
    await tick(b, "#rx-hide-laggy", true);
    // breaks if filters stop hiding cards: the cards for a01 and a04 must be gone from the grid
    check("hide laggy removes exactly the a01 and a04 cards", (await ids()).length === 18 && !(await ids()).includes("a01") && !(await ids()).includes("a04"));
    await tick(b, "#rx-hide-laggy", false);
    await tick(b, "#rx-hide-empty", true);
    check("hide near-empty removes players <= 3 (a00,a01,a02)", (await ids())[0] === "a03" && (await ids()).length === 17);
    await tick(b, "#rx-hide-empty", false);
    await limits(b, "10", "12");
    check("filtered friend is reachable from shortcuts", await b.locator('#rx-friends [data-id="a05"] a.rx-join').isVisible());
    check("min 10 / max 12 shows exactly 10,11,12 players", (await ids()).join() === "a09,a10,a11");
    await limits(b, "30", "10");
    check("min above max: nothing listed and the status says why", (await ids()).length === 0 && await b.locator("#rx-servers [role=status]").filter({ hasText: "Min is above max, so nothing can match." }).isVisible());
    await limits(b, "", "");
  });
  await step("B: sorting", async () => {
    const fewestOrder = (await ids()).join();
    await sortBy(b, "ping");
    // breaks if a sort stops reordering the cards (same order as fewest players)
    const pingIds = (await ids()).join();
    check("sort by ping reorders the cards", pingIds !== fewestOrder, `${fewestOrder} -> ${pingIds}`);
    const pingOrder = await b.$$eval(`${ROWS} .rx-ping`, (e) => e.map((x) => parseInt(x.textContent)));
    check("sort by ping, client side", pingOrder.every((p, i) => i === 0 || pingOrder[i - 1] <= p) && pub.length === 1, `reqs=${pub.length}`);
    await sortBy(b, "health");
    check("sort by health puts the three poor servers last, client side", (await ids()).slice(-3).every((id) => ["a01", "a03", "a04"].includes(id)) && pub.length === 1, (await ids()).slice(-4).join());
    await sortBy(b, "fewest");
  });
  check("all that without a single extra servers request", pub.length === 1 && friendN === 1);

  // recent servers: seeded + live
  await step("B: recent servers", async () => {
    await unfold(b, /^Recent servers/);
    const rl = await b.$$eval("#rx-recent .rx-line", (ls) => ls.map((l) => ({ id: l.dataset.id, rejoin: l.querySelector("a.rx-go")?.getAttribute("href") ?? null, text: l.textContent })));
    check("recent: server still in the loaded list gets a Rejoin link with live count", rl.find((l) => l.id === "a09")?.rejoin?.includes("gameInstanceId=a09") && /10 of 35 players/.test(rl.find((l) => l.id === "a09").text), JSON.stringify(rl));
    check("recent: server that is not loaded gets NO rejoin link", rl.find((l) => l.id === "gone-server")?.rejoin === null && /not in the loaded servers/i.test(rl.find((l) => l.id === "gone-server").text));
    check("recent: only account 777's two servers (account 888's a07 is not listed)", rl.length === 2 && !rl.some((l) => l.id === "a07"), JSON.stringify(rl.map((l) => l.id)));
    check("recent: shows how long ago", /Joined 5m ago/.test(rl.find((l) => l.id === "gone-server").text));
  });

  // quick actions
  await b.screenshot({ path: path.join(OUT, "servers-b-top.png"), clip: { x: 0, y: 100, width: 1280, height: 520 } });
  await b.evaluate(() => scrollTo(0, 0));
  const before = pub.length;
  const shownOf = async () => Number(/shown of (\d+) loaded/.exec(await b.textContent("#rx-servers .rx-msg"))?.[1] ?? -1);
  await step("B: quick join from the loaded list", async () => {
  await openQuick(b);
  await tap(b, "#rx-q-small"); await b.waitForTimeout(500);
  check("Join smallest -> a00 (1 player), no new request", joinedId(lastStart()) === "a00" && pub.length === before, lastStart());
  await tap(b, "#rx-q-random"); await b.waitForTimeout(500);
  const okRandom = new Set(asc1.concat(friendRows).filter((s) => s.playing < s.maxPlayers && !(s.fps < 30 || s.ping > 350 || (s.fps < 40 && s.ping > 250))).map((s) => s.id));
  check("Random server -> a joinable, not laggy loaded server, no new request", okRandom.has(joinedId(lastStart())) && pub.length === before, lastStart());
  // many random clicks never pick a laggy / full server and never ask Roblox
  const seen = new Set();
  for (let i = 0; i < 25; i++) { await b.click("#rx-q-random"); await b.waitForTimeout(60); seen.add(joinedId(lastStart())); }
  check("25 more random clicks: all joinable and healthy, varied, zero requests", [...seen].every((id) => okRandom.has(id)) && seen.size > 3 && pub.length === before, `distinct=${seen.size}`);
  await b.fill("#rx-quick input.rx-num", "10");
  await tap(b, "#rx-q-empty"); await b.waitForTimeout(500);
  check("Join emptiest with 10+ players -> a09 (10), no new request", joinedId(lastStart()) === "a09" && pub.length === before, lastStart());
  });
  await step("B: quick join with one request", async () => {
  if (!await b.locator("#rx-quick").count()) await openQuick(b);
  await b.fill("#rx-quick input.rx-num", "25");
  await tap(b, "#rx-q-empty"); await b.locator("#rx-quick .rx-qmsg", { hasText: "25 / 35" }).waitFor({ timeout: 5000 }); await b.waitForTimeout(300);
  check("emptiest 25+ is not on page 1: exactly ONE more request (page 2), picks b04 (25)", pub.length === before + 1 && /cursor=p2/.test(pub[pub.length - 1]) && joinedId(lastStart()) === "b04", `${pub[pub.length - 1]} -> ${lastStart()}`);
  const mid = pub.length;
  check("page 2 is merged into the list: 34 servers, the first 24 as cards", (await shownOf()) === 34 && (await ids()).length === 24, `${await shownOf()} ${(await ids()).length}`);
  await b.fill("#rx-quick input.rx-num", "40");
  await tap(b, "#rx-q-empty"); await b.waitForTimeout(600);
  check("emptiest 40+: nobody has that many, says so, no further request (no more pages)", pub.length === mid && /No loaded server has 40\+/.test(await msg()), await msg());
  await tap(b, "#rx-q-full"); await b.locator("#rx-quick .rx-qmsg", { hasText: "34 / 35" }).waitFor({ timeout: 5000 }); await b.waitForTimeout(300);
  check("Join fullest: ONE request with room-only servers; ties go to the healthier server (o01, not laggy o00)", pub.length === mid + 1 && /excludeFullGames=true/.test(pub[pub.length - 1]) && joinedId(lastStart()) === "o01", `${pub[pub.length - 1]} -> ${lastStart()}`);
  await tap(b, "#rx-q-full"); await b.waitForTimeout(500);
  check("second Join fullest: answered from memory", pub.length === mid + 1 && joinedId(lastStart()) === "o01");
  check("quick bar status says what it did", /Joining a 34 \/ 35 server/.test(await msg()), await msg());
  // 30 joins in a few seconds: on a busy computer the last ones are still being written
  const recIds = await soon(async () => ((await store("roxtra.servers.recent@777"))?.[PLACE] ?? []).map((e) => e.id), (l) => l[0] === "o01");
  check("every quick join was recorded (newest first, deduped, capped)", recIds[0] === "o01" && recIds.includes("b04") && recIds.length === new Set(recIds).size && recIds.length <= 15, recIds.join());
  });
  // a plain click on a row's Join link goes through the same path
  await step("B: Join on a card", async () => {
  if (await b.locator("#rx-quick").count()) check("Esc closes the menu on Play (signed in)", await escape(b, "#rx-quick"));
  await tap(b, '#rx-list .rx-row:not([data-rx-leaving])[data-id="a12"] a.rx-join'); await soon(() => joinedId(lastStart()), (x) => x === "a12"); await b.waitForTimeout(400);
  check("row Join click opens the link and records it", joinedId(lastStart()) === "a12" && (await store("roxtra.servers.recent@777"))[PLACE][0].id === "a12");

  });

  // rate limit: the shared cooldown locks every button, nothing is sent while it runs
  mode429 = true;
  const beforeRl = pub.length;
  await step("B: rate limit", async () => {
  await sortBy(b, "most");
  await b.waitForSelector("#rx-servers .rx-msg:has-text('Try again')", { timeout: 8000 });
  check("429 -> cooldown message + one request only", pub.length === beforeRl + 1);
  await openQuick(b);
  check("during cooldown Refresh, Load more and every quick button are disabled", (await b.locator("#rx-refresh").isDisabled()) && (await b.locator("#rx-quick button:disabled").count()) === 4);
  await b.waitForTimeout(1500);
  const secs = await b.textContent("#rx-servers .rx-msg");
  check("the countdown ticks without re-requesting", /Try again in [123] seconds?\./.test(secs) && pub.length === beforeRl + 1, secs);
  await b.screenshot({ path: path.join(OUT, "servers-b-cooldown.png"), clip: { x: 0, y: 100, width: 1280, height: 520 } });
  });
  mode429 = false;
  await step("B: after the rate limit", async () => {
  await soon(() => b.locator("#rx-refresh").isEnabled(), Boolean, 8000);
  check("cooldown ends and the buttons come back", (await b.locator("#rx-refresh").isEnabled()) && (await b.locator("#rx-quick button").count()) === 4 && (await b.locator("#rx-quick button:disabled").count()) === 0, `buttons=${await b.locator("#rx-quick button").count()} disabled=${await b.locator("#rx-quick button:disabled").count()}`);
  await escape(b, "#rx-quick");
  });
  await step("B: most players", async () => {
  await sortBy(b, "fewest"); await sortBy(b, "most");
  await soon(async () => (await ids()).length, (n) => n > 5, 8000);
  check("Most players: the Descending page is fetched once; 30 full servers plus the 3 with room fetched earlier", (await shownOf()) === 33 && pub.length === beforeRl + 2, `servers=${await shownOf()} reqs=${pub.length - beforeRl}`);
  const fullRow = await b.$eval('#rx-list .rx-row:not([data-rx-leaving])[data-id="d00"]', (r) => { const a = r.querySelector("a.rx-join");
    return { href: a?.getAttribute("href"), text: a?.textContent, label: a?.getAttribute("aria-label"), count: `${r.querySelector(".rx-count .sr")?.textContent} ${r.querySelector(".rx-count .muted")?.textContent}`, gauge: !!r.querySelector("[role=progressbar]"), disabled: r.querySelectorAll("button:disabled").length }; });
  check("a full server keeps its count and gauge and has the same Join link to that server", fullRow.href === `https://www.roblox.com/games/start?placeId=${PLACE}&gameInstanceId=d00`
    && fullRow.text === "Join" && fullRow.label === "Join server with 35 of 35 players" && fullRow.count === "35 of 35 players" && fullRow.gauge && !fullRow.disabled, JSON.stringify(fullRow));
  await tick(b, "#rx-hide-full", true);
  check("hide full leaves only the servers with room, fullest first (34, 34, 33)", (await ids()).join() === "o00,o01,o02", (await ids()).join());
  await tick(b, "#rx-hide-full", false);
  });
  await step("B: back to fewest", () => sortBy(b, "fewest"));

  // ── server region: click only, once per server, cached ──
  const startsBefore = starts.length;
  const rgTip = "Asks Roblox where this server is. It does not start the game.";
  await step("B: region of one server", async () => {
  const nBtns = await b.locator(`${ROWS} .rx-rg-btn`).count();
  check("signed in: every card has a Show region button, none asked yet (zero gamejoin requests so far)", nBtns === 24 && gj.length === 0 && gjHandshakes === 0, `btns=${nBtns} gj=${gj.length}`);
  check("button tooltip says what it does", (await b.getAttribute("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05'] .rx-rg-btn", "title")) === rgTip);
  await sortBy(b, "ping"); await sortBy(b, "fewest"); await limits(b, "2", ""); await limits(b, "", "");
  check("sorting and filtering ask nothing", gj.length === 0);
  await tap(b, "#rx-list .rx-row:not([data-rx-leaving])[data-id='a05'] .rx-rg-btn");
  await b.waitForSelector("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05'] .rx-rg-val", { timeout: 8000 });
  const a05 = await b.textContent("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05'] .rx-rg-val");
  check("one click: exactly ONE processed request, body is {placeId, gameId}, sent to the tagged URL (?rxdc=1) the network rule matches", gj.length === 1 && gj[0].url.endsWith("/v1/join-game-instance?rxdc=1") && JSON.stringify(gj[0].body) === '{"placeId":920587237,"gameId":"a05"}' && gjHandshakes === 1, JSON.stringify(gj.map((g) => g.body)) + " hs=" + gjHandshakes);
  check("answer: country code + city + country from the bundled table", a05.trim() === "US · Seattle, United States", a05);
  await gone(b.locator('.rx-row:not([data-rx-leaving])[data-id="a05"] .rx-rg-btn'));
  check("location appears on the single visible friend row", (await b.locator('.rx-row:not([data-rx-leaving])[data-id="a05"] .rx-rg-val').count()) === 1 && !(await b.locator('.rx-row:not([data-rx-leaving])[data-id="a05"] .rx-rg-btn').count()));
  await sortBy(b, "health"); await sortBy(b, "fewest"); await tap(b, "#rx-refresh");
  await b.waitForTimeout(300); await soon(() => b.locator("#rx-refresh").isEnabled(), Boolean, 8000);
  check("re-render + Refresh keep the answer and ask nothing more", gj.length === 1 && /Seattle/.test(await b.textContent("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05'] .rx-rg-val")), `gj=${gj.length}`);
  check("only the clicked row changed", (await b.locator(`${ROWS} .rx-rg-val`).count()) === 1 && (await b.locator(`${ROWS} .rx-rg-btn`).count()) === (await ids()).length - 1);
  });
  const rgText = async (id) => (await b.textContent(`#rx-list .rx-row:not([data-rx-leaving])[data-id='${id}'] .rx-rg-val`)).trim();
  await step("B: region of more servers", async () => {
  await tap(b, "#rx-more"); await b.waitForSelector("#rx-list .rx-row:not([data-rx-leaving])[data-id='b00']", { timeout: 8000 });
  check("Load more adds page 2; its rows have buttons, a05 keeps its answer, still one gamejoin request", gj.length === 1 && (await ids()).length === 34 && (await b.locator(`${ROWS} .rx-rg-btn`).count()) === 33 && /Seattle/.test(await b.textContent("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05'] .rx-rg-val")));
  for (const id of ["a06", "a09", "a10", "a11"]) await tap(b, `#rx-list .rx-row:not([data-rx-leaving])[data-id='${id}'] .rx-rg-btn`);
  await soon(() => b.locator(`${ROWS} .rx-rg-val`).count(), (n) => n === 5, 8000);
  check("unmapped data center -> Unknown (data center 99), nothing guessed", (await rgText("a06")) === "Unknown (data center 99)", await rgText("a06"));
  check("queue position is shown (status 22)", /place 5/.test(await rgText("a09")), await rgText("a09"));
  check("private/reserved answer shows Roblox's message", /reserved server/.test(await rgText("a10")), await rgText("a10"));
  check("non-joinable answer shows what Roblox says", (await rgText("a11")) === "Roblox says: Game is full", await rgText("a11"));
  check("5 clicks = exactly 5 processed requests, each for the clicked server, never an unclicked one", gj.length === 5 && gj.map((g) => g.body.gameId).sort().join() === "a05,a06,a09,a10,a11" && gjHandshakes === 1, gj.map((g) => g.body.gameId).join());
  check("the join ticket never reaches the page text or storage", !(await b.evaluate(() => document.documentElement.outerHTML + document.getElementById("rx-servers").shadowRoot.innerHTML + JSON.stringify(sessionStorage) + JSON.stringify(localStorage))).includes("TICKET-MUST-NOT-LEAK"));
  });
  // 429: cool-down message, everything region-related disabled, nothing sent while it runs
  await step("B: region rate limit", async () => {
  gjOnce429.add("b00");
  await tap(b, "#rx-list .rx-row:not([data-rx-leaving])[data-id='b00'] .rx-rg-btn");
  await b.waitForSelector("#rx-region-bar .rx-rgmsg:has-text('Try again')", { timeout: 6000 });
  const afterRl = gj.length;
  await soon(() => b.locator(`${ROWS} .rx-rg-btn:not(:disabled)`).count(), (n) => n === 0, 2000);
  check("429: cool-down message, buttons and Show regions disabled", /Roblox is limiting requests/.test(await b.textContent("#rx-region-bar .rx-rgmsg")) && (await b.locator("#rx-rg-all").isDisabled()) && (await b.locator(`${ROWS} .rx-rg-btn:not(:disabled)`).count()) === 0, await b.textContent("#rx-region-bar .rx-rgmsg"));
  await b.locator("#rx-servers").screenshot({ path: path.join(OUT, "servers-b-region-cooldown.png") });
  await soon(() => b.locator("#rx-rg-all").isEnabled(), Boolean, 8000); await b.waitForTimeout(300);
  check("cool-down ends by itself, with no request sent while it ran", gj.length === afterRl && (await b.locator(`${ROWS} .rx-rg-btn:not(:disabled)`).count()) > 0);
  await tap(b, "#rx-list .rx-row:not([data-rx-leaving])[data-id='b00'] .rx-rg-btn");
  await b.waitForSelector("#rx-list .rx-row:not([data-rx-leaving])[data-id='b00'] .rx-rg-val", { timeout: 6000 });
  check("after the cool-down b00 can be asked again (the 429 was not remembered)", /Frankfurt, Germany/.test(await rgText("b00")) && gj.length === afterRl + 1);
  });
  // batch: capped at 10 per click, one at a time with a pause, visible Stop
  await step("B: Show regions", async () => {
  const base0 = gj.length; const t0 = Date.now();
  await tap(b, "#rx-rg-all");
  await b.locator("#rx-rg-stop").waitFor({ timeout: 4000 });
  check("while a run is going the Stop button is visible and Show regions is disabled", await b.locator("#rx-rg-all").isDisabled());
  await soon(() => b.locator(`${ROWS} .rx-rg-val`).count(), (n) => n >= 6 + 3, 15000);
  const seen2 = gj.length - base0; const spent = Date.now() - t0;
  check("asks one at a time with a pause (3 answers need at least ~3 s)", spent >= 2800, `${seen2} requests in ${spent} ms`);
  await tap(b, "#rx-rg-stop");
  await b.locator("#rx-region-bar .rx-rgmsg", { hasText: "Stopped after" }).waitFor({ timeout: 6000 });
  const atStop = gj.length; await b.waitForTimeout(2600);
  check("Stop ends the run at once: no further request", gj.length === atStop && atStop - base0 < 10, `before=${base0} atStop=${atStop}`);
  await tap(b, "#rx-rg-all");
  await b.locator("#rx-region-bar .rx-rgmsg", { hasText: "Done:" }).waitFor({ timeout: 30000 });
  const done = gj.length - atStop;
  check("a second run asks the remaining servers, at most 10 per click, none twice (b00 twice: its 429 and the retry)", done === 10 && gj.every((g, i) => g.body.gameId === "b00" || gj.findIndex((x) => x.body.gameId === g.body.gameId) === i), `run2=${done} total=${gj.length}`);
  check("every batch request was for a not-full, not-yet-answered server (no duplicates in the log)", gj.every((g) => /^(a|b)\d\d$/.test(g.body.gameId)));
  });
  await b.evaluate(() => scrollTo(0, 0));
  await b.locator("#rx-servers").screenshot({ path: path.join(OUT, "servers-b-region.png"), timeout: 15000 }).catch(() => {});
  check("nothing was launched or joined by any region click or batch", starts.length === startsBefore, `starts ${startsBefore} -> ${starts.length}`);
  const gjFinal = gj.length;

  // private servers: pin + hide, stored locally. What you can do with one is in its menu
  const own = (pid) => `#rx-private > li:not([data-rx-leaving])[data-pid="${pid}"]`, lines = "#rx-private > li:not([data-rx-leaving])";
  const openMore = async (pid) => { await press(b.locator(own(pid)).getByRole("button", { name: "More for this server" })); await b.getByRole("menuitem").first().waitFor(); };
  const more = async (pid, item) => { await openMore(pid); await press(byRole(b, "menuitem", item)); await gone(b.getByRole("menuitem").first()); };
  const offers = async (pid) => { await openMore(pid); const all = await b.getByRole("menuitem").allTextContents(); await b.keyboard.press("Escape"); await gone(b.getByRole("menuitem").first()); return all.map((t) => t.trim()).join("|"); };
  const order = async () => (await b.$$eval(lines, (ls) => ls.map((l) => l.dataset.pid))).join();
  const ask = b.getByRole("alertdialog"), answer = async (name) => { await press(ask.getByRole("button", { name, exact: true })); await gone(ask); };
  const toast = (text) => b.locator(".k-ts", { hasText: text });
  const clip = (want) => soon(() => b.evaluate(() => navigator.clipboard.readText()), (t) => t === want);
  await step("B: private servers", async () => {
  await tap(b, "#rx-priv-btn");
  await b.waitForSelector("#rx-private .rx-line", { timeout: 8000 });
  check("private servers listed (one request, after the click)", privN === 1 && (await b.locator("#rx-private .rx-line").count()) === 3);
  check("private join link carries the access code", (await b.getAttribute('#rx-private .rx-line[data-pid="101"] a.rx-go', "href")).includes("accessCode=11111111-aaaa-bbbb-cccc-000000000001"));
  { // a plain click on that Join: Roblox's own launch with the access code (RequestPrivateGame), the page stays
    const n0 = starts.length, url0 = b.url();
    await tap(b, '#rx-private .rx-line[data-pid="101"] a.rx-go'); await b.waitForTimeout(800);
    const pl = parsePlayer(starts[starts.length - 1]);
    check("private Join click launches RequestPrivateGame with the access code, page stays", starts.length === n0 + 1 && pl?.ticket === TICKET && pl.request === "RequestPrivateGame" && pl.placeId === PLACE && pl.accessCode === "11111111-aaaa-bbbb-cccc-000000000001" && b.url() === url0, JSON.stringify(pl && { ...pl, ticket: "-" }));
  }
  });
  await step("B: pin and hide", async () => {
  await more(103, "Pin to top");
  check("Pin moves Charlie to the top and marks it", await soon(order, (o) => o === "103,101,102") === "103,101,102" && (await b.locator(`${own(103)} .k-bg`, { hasText: "Pinned" }).count()) === 1, await order());
  await more(102, "Hide");
  check("Hide removes Bravo from the list and offers to show it again", await soon(order, (o) => o === "103,101") === "103,101" && /Show 1 hidden/.test(await b.textContent("#rx-show-hidden")), await order());
  });
  await step("B: copy a server's link", async () => {
  // Copy link on a public server card: the same address Join opens, copied on click only, nothing launched
  const startsBeforeShare = starts.length;
  await press(b.locator("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05']").getByRole("button", { name: "Copy a link to this server" }));
  await toast("Copied").first().waitFor({ timeout: 5000 });
  const START = `https://www.roblox.com/games/start?placeId=${PLACE}&gameInstanceId=a05`;
  check("Copy link copies the server's start link and launches nothing", (await clip(START)) === START && starts.length === startsBeforeShare);
  });
  await step("B: my own private server", async () => {
  // one block: my own server shows its renewal date and Copy invite link; Regenerate is off until servers.psRegen is on; the others get none of it
  await soon(() => b.textContent(`${own(101)} .rx-renew`), (t) => /Renews/.test(t), 8000);
  const others = await offers(103), mine = await offers(101);
  check("own server: renewal line from the subscription, no details asked for the others", /R\$ 100 a month · Renews on .*2027/.test(await b.textContent('#rx-private .rx-line[data-pid="101"] .rx-renew')) && vipAsked.every((id) => id === 101) && !(await b.locator(`${own(103)} .rx-renew`).isVisible()) && others === "Unpin|Hide", `${JSON.stringify(vipAsked)} ${others}`);
  check("Regenerate is off by default", mine === "Pin to top|Copy invite link|Hide", mine);
  await more(101, "Copy invite link");
  check("Copy puts the roblox.com invite link on the clipboard, with no PATCH", (await clip("https://www.roblox.com/games/920587237?privateServerLinkCode=1011")) === "https://www.roblox.com/games/920587237?privateServerLinkCode=1011" && regenCalls === 0);
  });
  await step("B: saved links", async () => {
  // saved links: pasted, kept on this device, shown after a reload, refused when not a private server link
  const SHARE = "https://www.roblox.com/share?code=abcdef0123456789abcdef0123456789&type=Server";
  await unfold(b, /^Saved links/);
  await b.fill("#rx-link-in", "https://evil.example/share?code=abcdef0123456789&type=Server"); await tap(b, "#rx-link-save");
  check("a link that is not roblox.com is refused", /roblox\.com/.test(await soon(() => b.locator("#rx-saved-links .k-er").first().textContent(), (t) => /roblox/.test(t))) && (await b.locator("#rx-saved-links li[data-url]:not([data-rx-leaving])").count()) === 0);
  await b.fill("#rx-link-in", SHARE); await b.fill("#rx-link-name", "Dad's server"); await tap(b, "#rx-link-save");
  await b.waitForSelector("#rx-saved-links li[data-url]:not([data-rx-leaving])");
  check("saved link is listed with its name and opens roblox.com", /Dad's server/.test(await b.textContent("#rx-saved-links li[data-url]:not([data-rx-leaving])")) && (await b.locator("#rx-saved-links li[data-url]").getByRole("link", { name: "Open" }).getAttribute("href")) === SHARE);
  const ps = await store("roxtra.servers.private@777");
  check("saved link is stored locally next to pin and hide", ps?.links?.length === 1 && ps.links[0].url === SHARE && ps.links[0].placeId === Number(PLACE), JSON.stringify(ps?.links));
  check("pin/hide are stored locally as ids", JSON.stringify(ps?.pinned) === '["103"]' && JSON.stringify(ps?.hidden) === '["102"]', JSON.stringify(ps));
  });
  await b.screenshot({ path: path.join(OUT, "servers-b-full.png"), clip: { x: 0, y: 100, width: 1280, height: 900 } });
  await b.locator("#rx-servers").screenshot({ path: path.join(OUT, "servers-b-panel.png") }).catch(() => {});
  await step("B: after a reload", async () => {
  await openLive(b);
  await b.evaluate(addCss, "#navigation-container{display:none!important}");
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-priv-btn", { timeout: 20000 });
  await tap(b, "#rx-priv-btn");
  await b.waitForSelector("#rx-private .rx-line", { timeout: 8000 });
  await unfold(b, /^Saved links/);
  check("the saved link survives the reload", (await b.locator("#rx-saved-links li[data-url]:not([data-rx-leaving])").count()) === 1);
  check("pin and hide survive a reload", await soon(order, (o) => o === "103,101") === "103,101" && /1 hidden/.test(await b.textContent("#rx-show-hidden")));
  });
  // Regenerate (acts on the account): off by default, on with servers.psRegen, always behind a confirm
  await step("B: remove a saved link", async () => {
  await press(b.getByRole("button", { name: /^Remove this saved link/ })); await ask.waitFor();
  check("Remove asks first, and nothing is gone yet", (await store("roxtra.servers.private@777")).links.length === 1);
  await answer("Remove"); await b.locator("#rx-saved-links li[data-url]").waitFor({ state: "detached", timeout: 5000 });
  check("Remove deletes the saved link", (await b.locator("#rx-saved-links li[data-url]:not([data-rx-leaving])").count()) === 0 && (await store("roxtra.servers.private@777")).links.length === 0);
  });
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "servers.psRegen": true } }); });
  await step("B: new invite link, asked first", async () => {
  await openLive(b);
  await b.evaluate(addCss, "#navigation-container{display:none!important}");
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-priv-btn", { timeout: 20000 });
  await tap(b, "#rx-priv-btn");
  await soon(() => b.textContent(`${own(101)} .rx-renew`), (t) => /Renews/.test(t), 8000);
  const now101 = await offers(101), now103 = await offers(103);
  check("Regenerate shows once enabled, on my server only", now101 === "Pin to top|Copy invite link|New invite link|Hide" && now103 === "Unpin|Hide", `${now101} / ${now103}`);
  await more(101, "New invite link");
  await ask.waitFor();
  const words = await ask.textContent();
  check("clicking Regenerate only opens a confirm (no PATCH yet) that names the server and the consequence", regenCalls === 0 && /Alpha/.test(words) && /no longer join/.test(words), words);
  await answer("Cancel"); await b.waitForTimeout(400);
  check("Cancel sends nothing", regenCalls === 0 && (await ask.count()) === 0);
  });
  for (owner of [888, 777]) await step(`B: new invite link that fails, account ${owner}`, async () => {
    failRegen = owner === 777;
    await more(101, "New invite link"); await answer("Create new link");
    // a refusal says that nothing changed; after a broken connection nobody knows, and it says that
    const said = await toast(failRegen ? "No clear answer from Roblox" : "Your Roblox account changed. Nothing was changed.").first().waitFor({ timeout: 10000 }).then(() => true, () => false);
    check("changed account or network error never reports success", said && regenCalls === 0 && (await toast("New link created").count()) === 0, `owner=${owner}`);
  });
  owner = 777;
  failRegen = false;
  await step("B: new invite link", async () => {
  await more(101, "New invite link"); await answer("Create new link");
  await toast("New link created").first().waitFor({ timeout: 10000 });
  check("after confirm: exactly one PATCH with {newJoinCode:true}", regenCalls === 1 && JSON.parse(regenBody).newJoinCode === true, regenBody);
  await more(101, "Copy invite link");
  check("Copy now gives the NEW link", (await clip("https://www.roblox.com/games/920587237?privateServerLinkCode=1012")) === "https://www.roblox.com/games/920587237?privateServerLinkCode=1012");
  });
  await step("B: unhide", async () => {
  await tap(b, "#rx-show-hidden");
  await more(102, "Unhide");
  check("Unhide brings Bravo back", await soon(() => b.locator(`${lines} a.rx-go:visible`).count(), (n) => n === 3) === 3 && (await store("roxtra.servers.private@777")).hidden.length === 0);
  });
  await step("B: clear the recent servers", async () => {
  await unfold(b, /^Recent servers/);
  await b.locator("#rx-recent .rx-line").first().waitFor({ timeout: 5000 });
  await tap(b, "#rx-recent-clear"); await ask.waitFor();
  check("Clear asks first, and nothing is forgotten yet", (await store("roxtra.servers.recent@777"))?.[PLACE]?.length > 0);
  await answer("Clear");
  check("Clear forgets the recent servers of this game", await soon(() => b.locator("#rx-recent .rx-line:visible").count(), (n) => n === 0) === 0 && !(await store("roxtra.servers.recent@777"))?.[PLACE]);
  });
  const other888 = [await store("roxtra.servers.recent@888"), await store("roxtra.servers.private@888")], unscoped = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(["roxtra.servers.recent", "roxtra.servers.private"])));
  check("account 888's recent/pin/hide data is untouched and nothing was stored unscoped", other888[0]?.[PLACE]?.[0]?.id === "a07" && other888[1]?.pinned?.[0] === "101" && other888[1]?.hidden?.[0] === "103" && unscoped.length === 0, JSON.stringify([other888, unscoped]));
  await b.waitForSelector("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05']", { timeout: 15000 }).catch(() => {});
  check("reload of the page: answers come back from the tab's session storage, ZERO new gamejoin requests", gj.length === gjFinal && /Seattle/.test((await b.textContent("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05'] .rx-rg-val").catch(() => "")) ?? "") && (await b.locator("#rx-list .rx-row:not([data-rx-leaving])[data-id='a05'] .rx-rg-btn").count()) === 0, `gj=${gj.length} final=${gjFinal}`);
  // ── lazy lookups (servers.regionAuto) and Join closest ──
  const startsBeforeAuto = starts.length;
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "servers.regionAuto": true } }); });
  // the clicks above already answered almost every server, and the tab remembers answers: forget them so the cards are unanswered again
  await b.evaluate(() => sessionStorage.removeItem("rx.servers.region"));
  // a low window: with twelve cards on screen, "only those on screen" and "at most twelve for the page" would look the same
  await b.setViewportSize({ width: 1280, height: 700 });
  await openLive(b);
  await b.evaluate(addCss, "#navigation-container{display:none!important}");
  const seenBefore = gj.length; // the page before had the setting on for a moment: it may ask again about an answer that holds only a minute (a09)
  // every region line that was on screen, if only for a moment: rows above the list come late and push it down
  await b.evaluate(() => {
    const seen = window.regionsSeen = new Set(), eyes = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) seen.add(e.target.dataset.rid); });
    const wait = new MutationObserver(() => {
      const root = document.getElementById("rx-servers")?.shadowRoot;
      if (!root) return;
      wait.disconnect();
      const take = () => root.querySelectorAll(".rx-region").forEach((c) => eyes.observe(c));
      take(); new MutationObserver(take).observe(root, { childList: true, subtree: true });
    });
    wait.observe(document.documentElement, { childList: true, subtree: true });
  });
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-list .rx-row", { timeout: 20000 });
  // rows above the list come late and push it down, and a card that has left the window is not asked about any more: the list is brought back into it
  for (let i = 0; i < 3; i++) { await b.evaluate(() => document.getElementById("rx-servers").shadowRoot.querySelector("#rx-list").scrollIntoView()); await b.waitForTimeout(700); }
  // one request per 1.5 s, only for cards on screen (about 6 fit in this window: off-page friends and the first public servers), at most 12 per page.
  // Wait until the lookups go quiet (no new request for 3.5 s), then judge.
  const quiet = async () => { for (let i = 0; i < 12; i++) { const n = gj.length; await b.waitForTimeout(3500); if (gj.length === n) return; } };
  await quiet();
  const autoNew = gj.slice(seenBefore);
  const onScreen = await b.evaluate(() => [...document.getElementById("rx-servers").shadowRoot.querySelectorAll(".rx-region")].filter((c) => { const r = c.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).map((c) => c.dataset.rid));
  // the page may scroll or re-flow while answers fill in, so "on screen at the end" is not the same set as "on screen when asked": judge by what was ever on screen, and by the far end of the list
  const far = (await ids()).slice(-6), everSeen = await b.evaluate(() => [...window.regionsSeen]);
  check("auto: on-screen servers were asked by themselves, at most 12 for the page, then no more", autoNew.length >= 3 && autoNew.length <= 12, `new=${autoNew.length} ids=${autoNew.map((g) => g.body.gameId).join()} onScreen=${onScreen.join()}`);
  check("auto: lazy - only cards that were on screen are asked about, fewer than the page may ask, and none of the last six (far below the window)", autoNew.length < 12 && autoNew.every((g) => everSeen.includes(g.body.gameId)) &&
    far.length === 6 && !far.some((id) => everSeen.includes(id)), `far=${far.join()} asked=${autoNew.map((g) => g.body.gameId).join()} seen=${everSeen.join()}`);
  // a09, a10 and a11 answer without a location; if the run got that far it must have stopped and said so
  check("auto: three answers in a row without a location stop the automatic lookups and say so", !autoNew.some((g) => g.body.gameId === "a11") || /automatic lookups stopped/.test((await b.textContent("#rx-region-bar .rx-rgmsg").catch(() => "")) ?? ""));
  const beforeScroll = gj.length;
  await b.evaluate(() => scrollBy(0, 700));
  await quiet();
  check("auto: scrolling more cards into view asks about them too (and only them)", gj.length > beforeScroll || /automatic lookups stopped/.test((await b.textContent("#rx-region-bar .rx-rgmsg").catch(() => "")) ?? ""), `before=${beforeScroll} after=${gj.length}`);
  check("auto: every lookup went to the tagged URL, none was for a full or an already answered server, none twice", autoNew.every((g) => g.url.endsWith("?rxdc=1")) && new Set(autoNew.map((g) => g.body.gameId)).size === autoNew.length, autoNew.map((g) => g.body.gameId).join());
  check("auto: nothing was launched", starts.length === startsBeforeAuto);
  await step("B: join closest", async () => {
  await b.waitForSelector("#rx-closest", { timeout: 5000 });
  const best = await b.$$eval(ROWS, (l) => Math.min(...l.filter((r) => { const [, max] = /of (\d+)/.exec(r.querySelector(".rx-count").textContent); return Number(r.querySelector(".rx-count .sr").textContent) < Number(max); })
    .map((r) => Number(r.querySelector(".rx-ping").textContent.replace(/\D/g, "")) || Infinity)));
  const startsBeforeJc = starts.length;
  await tap(b, "#rx-closest");
  await b.waitForTimeout(1500);
  const jcUrl = starts[starts.length - 1] ?? "";
  const jcId = jcUrl ? joinedId(jcUrl) ?? "" : "";
  const jcPing = jcId ? Number((await b.locator(`#rx-list .rx-row:not([data-rx-leaving])[data-id='${jcId}'] .rx-ping`).textContent().catch(() => "")).replace(/\D/g, "")) || null : null;
  check("Join closest opens exactly one start link, for the open server with the lowest ping", starts.length === startsBeforeJc + 1 && jcPing === best, `id=${jcId} ping=${jcPing} best=${best}`);
  });
  check("no page errors (part B)", errsB.length === 0, errsB.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
