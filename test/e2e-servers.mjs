// Server browser. Part A: the live public page, logged out (real server list, at most ONE servers request in total, because Roblox
// allows 3 per minute: wait ~45 s between runs). Part B: the same page with a faked sign-in meta tag and MOCKED Roblox answers
// (servers, friends, private servers): quick join, recent servers, friends, health, one Private servers block (pin/hide, saved links, own-server renewal, copy link, regenerate). Nothing touches a real account;
// the join link (games/start) is answered with 204 so the page never leaves.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { mockLaunch, parsePlayer, TICKET } from "./launch-mock.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const store = (key) => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
const setStore = (key, val) => sw.evaluate(async ([k, v]) => { await chrome.storage.local.set({ [k]: v }); }, [key, val]);
const clearStore = (keys) => sw.evaluate(async (k) => { await chrome.storage.local.remove(k); }, keys);
const GAME = "https://www.roblox.com/games/920587237/Adopt-Me", PLACE = "920587237";
const ignorable = (e) => /rbxcdn\.com/.test(e.stack || "");
// Force just one health row to wrap, even when the test viewport is wide.
async function checkServerRow(page, friendId) {
  const friend = page.locator("#rx-servers .rx-row[data-id='" + friendId + "'] a.rx-join");
  check("one visible Join per friend server", await friend.count() === 1 && await friend.isVisible());
  const rule = await page.addStyleTag({ content: "#rx-list > li:nth-child(2) .rx-chips{display:flex;flex-wrap:wrap;width:100px}" });
  try {
    const row = await page.locator("#rx-list > li").evaluateAll((cards) => cards.slice(0, 2).map((card) => ({
      gauge: card.querySelector(".server-player-count-gauge").getBoundingClientRect().top,
      join: card.querySelector(".rx-join").getBoundingClientRect().top,
      lines: new Set([...card.querySelectorAll(".rx-chip")].map((el) => el.getBoundingClientRect().top)).size,
    })));
    check("wrapped labels stay visible without shifting gauge or Join", row[1].lines > 1 &&
      Math.abs(row[0].gauge - row[1].gauge) < 1 && Math.abs(row[0].join - row[1].join) < 1, JSON.stringify(row));
  } finally { await rule.evaluate((el) => el.remove()); }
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
const openQuick = async (p) => { if (!(await p.locator("#rx-quick").count())) await p.click("#rx-quick-chev"); await p.waitForSelector("#rx-quick"); };
const replay = (p) => p.route((u) => u.href === GAME, (r) => gameHtml ? r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: gameHtml }) : r.continue());
try {
  // ───────────── Part A: default settings, logged out (live server list) ─────────────
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", e => { if (!ignorable(e)) errs.push(e.message); });
  await replay(page);
  let apiCalls = 0, friendCalls = 0, startUrl = "", joinCallsA = 0; page.on("request", r => { if (/gamejoin\.roblox\.com/.test(r.url())) joinCallsA++; }); page.on("request", r => { const u = r.url(); if (/games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/.test(u)) apiCalls++; if (/servers\/Friend|private-servers/.test(u)) friendCalls++; });
  await page.route(/roblox\.com\/games\/start/, (r) => { startUrl = r.request().url(); r.fulfill({ status: 204 }); });
  await hookLaunch(page, (u) => { startUrl = u; });
  const resp0 = await page.goto(GAME, { waitUntil: "domcontentloaded" });
  if (!gameHtml) { gameHtml = await resp0.text(); if (HTML_FILE) fs.writeFileSync(HTML_FILE, gameHtml); }
  await page.waitForSelector("#rx-servers", { state: "attached", timeout: 20000 });
  await page.waitForTimeout(2500);
  check("panel mounted but NOT fetching before tab is opened", apiCalls === 0, `calls=${apiCalls}`);
  await page.waitForSelector("#rx-quick-chev", { timeout: 15000 });
  const split = await page.evaluate(() => { const c = document.getElementById("rx-quick-chev"), box = document.getElementById("game-details-play-button-container"), a = [...box.querySelectorAll("button")].find((b) => b !== c).getBoundingClientRect(), r = c.getBoundingClientRect();
    return { gap: Math.round(r.left - a.right), top: Math.round(r.top - a.top), h: Math.round(r.height - a.height), w: Math.round(r.width), over: Math.round(r.right - box.getBoundingClientRect().right) }; });
  check("the arrow is flush with Play: same line, same height, narrow, inside the container", split.gap === 0 && split.top === 0 && split.h === 0 && split.w <= 44 && split.over <= 0, JSON.stringify(split));
  check("nothing is shown until the arrow is clicked", (await page.locator("#rx-quick").count()) === 0);
  await openQuick(page);
  check("menu has Random, Smallest, Fullest and Emptiest", (await page.$$eval("#rx-quick button", (b) => b.map((x) => x.textContent).join("|"))) === "Random server|Smallest server|Fullest server|Emptiest with at least");
  await page.keyboard.press("Escape"); await page.waitForSelector("#rx-quick", { state: "detached", timeout: 3000 });
  check("Esc closes the menu and focus goes back to the arrow", await page.evaluate(() => document.activeElement?.id === "rx-quick-chev" && document.activeElement.getAttribute("aria-expanded") === "false"));
  check("logged out: no private-servers button, no friends request", (await page.locator("#rx-priv-btn").count()) === 0 && friendCalls === 0);
  await page.click('a[href="#game-instances"]');
  await page.waitForSelector("#rx-servers .rx-row, #rx-servers .rx-msg:has-text('Try again')", { timeout: 30000 });
  await page.waitForTimeout(800);
  const rows = await page.locator("#rx-servers .rx-row").count();
  const limited = await page.locator("#rx-servers .rx-msg", { hasText: "Try again" }).count();
  console.log("    rows:", rows, "rateLimited:", limited, "apiCalls:", apiCalls);
  if (rows) {
    check("server rows render", rows > 0);
    // breaks if the panel goes back to rows / its own markup: every server must be Roblox's square card with the badges inside it
    const cards = await page.evaluate(() => ({ cards: document.querySelectorAll("#rx-list.card-list > li.rbx-public-game-server-item > .card-item.card-item-public-server").length,
      rows: document.querySelectorAll("#rx-list .rx-row").length, badges: document.querySelectorAll("#rx-list .card-item .rx-chips .rx-chip").length, loose: document.querySelectorAll("#rx-servers .rx-chip:not(.card-item .rx-chip)").length }));
    check("every server is a Roblox card (li.rbx-public-game-server-item > .card-item), badges sit inside the cards", cards.cards > 0 && cards.cards === cards.rows && cards.badges > 0 && cards.loose === 0, JSON.stringify(cards));
    // breaks if the :has() hide rule goes or the panel mounts outside #game-instances: Roblox's own public list would show twice
    const nat = await page.evaluate(() => [...document.querySelectorAll("#game-instances #rbx-public-running-games, #game-instances > .section-content-off")].map((e) => getComputedStyle(e).display));
    check("Roblox's own public list (or its 'no running experiences' line) is hidden while ours is there", nat.length > 0 && nat.every((d) => d === "none") && await page.evaluate(() => document.getElementById("rx-servers")?.parentElement?.id === "game-instances"), JSON.stringify(nat));
    const first = await page.evaluate(() => ({ count: document.querySelector("#rx-servers .rx-count").textContent, join: document.querySelector("#rx-servers a.rx-join")?.getAttribute("href") }));
    console.log("   ", JSON.stringify(first));
    check("join link uses games/start deep link", /games\/start\?placeId=920587237&gameInstanceId=[0-9a-f-]{36}/.test(first.join ?? ""));
    check("health chips are drawn on live rows", (await page.locator("#rx-servers .rx-chips .rx-chip").count()) > 0);
    check("logged out: NO Show region button, no region bar, zero gamejoin requests (live)", (await page.locator(".rx-rg-btn, #rx-region-bar, #rx-rg-all").count()) === 0 && joinCallsA === 0, `joinCalls=${joinCallsA}`);
    await page.selectOption("#rx-sort", "ping"); // client-side: must not call the API
    await page.waitForTimeout(300);
    const pings = await page.$$eval("#rx-servers .rx-ping", els => els.map(e => parseInt(e.textContent)).filter(Number.isFinite));
    check("sort by ping is ascending, no extra API call", pings.length > 0 && pings.every((p, i) => i === 0 || pings[i - 1] <= p) && apiCalls === 1, `calls=${apiCalls}`);
    await page.selectOption("#rx-sort", "fps");
    const fps = await page.$$eval("#rx-servers .rx-fps", els => els.map(e => parseInt(e.textContent)).filter(Number.isFinite));
    check("sort by fps is descending, no extra API call", fps.length > 0 && fps.every((p, i) => i === 0 || fps[i - 1] >= p) && apiCalls === 1, `calls=${apiCalls}`);
    await page.selectOption("#rx-sort", "fewest");
    await page.check("#rx-hide-full");
    const none = await page.$$eval("#rx-servers .rx-count", els => els.filter(e => { const [a, b] = e.textContent.match(/\d+/g).map(Number); return a >= b; }).length);
    check("hide full removes full servers", none === 0);
    await page.uncheck("#rx-hide-full");
    const counts = await page.$$eval("#rx-servers .rx-count", els => els.map(e => parseInt(e.textContent)));
    const mid = [...new Set(counts)].sort((a, b) => a - b)[1] ?? 0; // second distinct count, so some cards fall below it
    await page.fill("#rx-min", String(mid));
    const kept = await page.$$eval("#rx-servers .rx-count", els => els.map(e => parseInt(e.textContent)));
    if (!mid) console.log("SKIP  min players filter (live page has one player count only; Part B covers min/max)");
    else check("min players filter hides the cards below it (client side)", counts.some((c) => c < mid) && kept.length > 0 && kept.every((c) => c >= mid) && apiCalls === 1, `min=${mid} kept=${kept.length}/${counts.length} calls=${apiCalls}`);
    await page.fill("#rx-min", ""); await page.fill("#rx-max", "abc"); // junk is ignored, not an error
    check("junk in max is ignored", (await page.locator("#rx-servers .rx-row").count()) === counts.length);
    await page.fill("#rx-max", "");
    await page.locator("#rx-servers").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, "servers.png") });
    // Join smallest: answered from the loaded Ascending page, so it makes NO new request, and picks a server with the fewest players
    // show every loaded card first (Load More reveals loaded ones without a request), since quick join picks from all of them
    for (let i = 0; i < 6; i++) { const m = /(\d+) of (\d+) shown/.exec(await page.textContent("#rx-servers .rx-msg")); if (!m || +m[1] >= +m[2]) break; await page.click("#rx-more"); }
    const joinable = await page.$$eval("#rx-servers .rx-row", (rs) => rs.map((r) => ({ id: r.dataset.id, n: parseInt(r.querySelector(".rx-count").textContent), full: (([n, max]) => n >= max)(r.querySelector(".rx-count").textContent.match(/\d+/g).map(Number)) })));
    const minN = Math.min(...joinable.filter((j) => !j.full && j.n >= 1).map((j) => j.n));
    await page.evaluate(() => scrollTo(0, 0));
    await openQuick(page);
    await page.click("#rx-q-small");
    await page.waitForFunction(() => /Joining/.test(document.querySelector("#rx-quick .rx-qmsg")?.textContent ?? ""), null, { timeout: 5000 });
    await page.waitForTimeout(600);
    const picked = joinable.find((j) => j.id === (startUrl ? joinedId(startUrl) : ""));
    check("Join smallest opens the games/start link of a server with the fewest players, with zero new requests", !!picked && picked.n === minN && apiCalls === 1, `url=${startUrl} min=${minN} picked=${picked?.n} calls=${apiCalls}`);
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
  const b = await ctx.newPage(); const errsB = []; await replay(b);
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
  const vip = (id) => ({ id, name: "Alpha", joinCode: "x", active: true, link: `https://www.roblox.com/games/920587237?privateServerLinkCode=${id}${linkCode}`, subscription: { active: true, expired: false, expirationDate: "2027-02-01T00:00:00Z", price: 100, hasRecurringProfile: true } });
  const vipAsked = [];
  let owner = 777, failRegen = false;
  await b.route("https://users.roblox.com/v1/users/authenticated", (r) => r.fulfill({ headers: cors, json: { id: owner } }));
  await b.route(/games\.roblox\.com\/v1\/vip-servers\/\d+$/, (r) => {
    const req = r.request(); if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: { ...cors, "access-control-allow-methods": "GET,PATCH,POST,OPTIONS", "access-control-allow-headers": "*" } });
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
  // gamejoin mock: like Roblox, a POST without a CSRF token gets 403 + token first; only token-carrying posts count as processed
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
    if (!q.headers()["x-csrf-token"]) { gjHandshakes++; return r.fulfill({ status: 403, headers: { ...pre, "x-csrf-token": "tok-1", "content-type": "application/json" }, body: "{}" }); }
    const body = JSON.parse(q.postData() ?? "{}"); gj.push({ body, hdr: q.headers(), url: q.url() });
    if (gjOnce429.delete(body.gameId)) return r.fulfill({ status: 429, headers: { ...pre, "retry-after": "3" }, body: "{}" });
    const base = gjAnswer[body.gameId] ?? { status: 2, joinScript: { DataCenterId: 5, MachineAddress: "128.116.5.9" }, queuePosition: 0 };
    r.fulfill({ status: 200, headers: { ...pre, "content-type": "application/json" }, body: JSON.stringify({ jobId: body.gameId, message: "", ...base }) });
  });
  // Copy link / Copy invite link write to the clipboard; the checks read it back, which Chromium only allows once this is granted
  await b.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  const lastStart = () => starts[starts.length - 1] ?? "";
  const msg = () => b.textContent("#rx-quick .rx-qmsg");
  const ids = (sel = "#rx-list .rx-row") => b.$$eval(sel, (rs) => rs.map((r) => r.dataset.id));

  // seed history: one server that will be in the loaded list, one that will not
  const now = Date.now();
  await setStore("roxtra.servers.recent@777", { [PLACE]: [{ id: "gone-server", t: now - 5 * 60_000 }, { id: "a09", t: now - 20 * 60_000 }] });
  // account 888 shares this browser: it joined a07 recently and pinned/hid private servers 101 and 103. None of that may show for 777.
  await setStore("roxtra.servers.recent@888", { [PLACE]: [{ id: "a07", t: now - 60_000 }] });
  await setStore("roxtra.servers.private@888", { pinned: ["101"], hidden: ["103"] });
  await b.goto(GAME, { waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.waitForSelector("#rx-quick-chev", { timeout: 30000 });
  check("signed in: Private servers button shown", (await b.locator("#rx-priv-btn").count()) === 1);
  check("lazy: no servers request before the tab is opened", pub.length === 0 && friendN === 0 && privN === 0, JSON.stringify({ pub: pub.length, friendN, privN }));
  await b.evaluate(() => {
    window.listBuilds = 0;
    new MutationObserver((records) => {
      for (const r of records) if (r.addedNodes.length) window.listBuilds++;
    }).observe(document.querySelector("#rx-list"), { childList: true });
  });
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-list .rx-row", { timeout: 20000 });
  await b.waitForSelector("#rx-friends .rx-row", { timeout: 10000 });
  check("opening the tab: ONE public request (ascending) and ONE friends request", pub.length === 1 && /sortOrder=Asc/.test(pub[0]) && friendN === 1, `${pub.join(" ")} friends=${friendN}`);
  check("list shows the first Ascending page, fewest players first", (await ids()).slice(0, 3).join() === "a00,a01,a02" && (await ids()).length === 20);
  check("one list per data update", await b.evaluate(() => window.listBuilds <= 2));
  check("server ID prefix even for short IDs", await b.locator("#rx-list .server-id-text").first().textContent() === "ID: a00");
  check("friends' servers are Roblox cards too", (await b.locator("#rx-friends.card-list > li.rbx-public-game-server-item .card-item").count()) === 1);
  await checkServerRow(b, "a05");

  // friends
  const fl = await b.$$eval("#rx-friends .rx-row", (rs) => rs.map((r) => [r.dataset.id, r.querySelector(".rx-fr")?.textContent]));
  check("only off-page friends need shortcuts", fl.length === 1 && fl[0][0] === "f-offpage" && /cat/.test(fl[0][1]), JSON.stringify(fl));
  check("the friend server in the main list is marked", /Friends: Ann, ben/.test((await b.textContent('#rx-list .rx-row[data-id="a05"] .rx-fr')) ?? ""));
  check("friend line stays above the aligned count and gauge", await b.locator("#rx-list .rx-fr + .rx-count + .server-player-count-gauge").count() === 1);
  check("only that row is marked in the main list", (await b.locator("#rx-list .rx-row.rx-friend").count()) === 1);
  await b.check("#rx-friends-only");
  check("Friends only filter keeps just the friend server", (await ids()).join() === "a05");
  await b.uncheck("#rx-friends-only");

  // health + filters (client side)
  const chipText = async (id) => b.$$eval(`#rx-list .rx-row[data-id="${id}"] .card-item .rx-chip:not(.info)`, (cs) => cs.map((c) => c.textContent));
  // Headshots: break = tokens not looked up, or the answer never reaches the card's <img> (only "+N" / grey circles left).
  await b.waitForFunction(() => document.querySelectorAll('#rx-list .rx-row[data-id="a05"] img[data-tok]').length === 5 && [...document.querySelectorAll('#rx-list .rx-row[data-id="a05"] img[data-tok]')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).catch(() => {});
  const a05f = await b.$eval('#rx-list .rx-row[data-id="a05"] .player-thumbnails-container', (c) => ({ imgs: [...c.querySelectorAll("img")].filter((i) => i.naturalWidth > 0).length, plus: c.textContent.trim() }));
  check("a card with players shows 5 headshot images, then +N for the rest", a05f.imgs === 5 && a05f.plus === "+1", JSON.stringify(a05f));
  check("headshots come in batches of 100 or fewer", thumbBatches.length > 0 && thumbBatches.every((n) => n <= 100), JSON.stringify(thumbBatches));
  // Break = no tokens (logged out) leaves an empty top area instead of grey circles.
  const a01f = await b.$eval('#rx-list .rx-row[data-id="a01"] .player-thumbnails-container', (c) => ({ circles: c.querySelectorAll(".hidden-players-placeholder").length, imgs: c.querySelectorAll("img").length }));
  check("a card without tokens shows one grey circle per player (2), no images", a01f.circles === 2 && a01f.imgs === 0, JSON.stringify(a01f));
  const badges = await b.$$eval('#rx-list .rx-row[data-id="a01"] .card-item .rx-chip', (cs) => cs.map((c) => c.textContent));
  check("a card carries its health, ping and fps badges", badges.join() === "Laggy,120 ms,25 fps", badges.join());
  check("fps 25 -> Laggy", (await chipText("a01")).join() === "Laggy", (await chipText("a01")).join());
  check("fps 38 + ping 280 -> Laggy", (await chipText("a04")).includes("Laggy"));
  check("ping 300 alone is Poor but not Laggy", (await chipText("a03")).join() === "Poor", (await chipText("a03")).join());
  check("healthy server: Good, no warning", (await chipText("a08")).join() === "Good", (await chipText("a08")).join());
  check("ping 142 with fps 60: OK (amber), not Good", (await chipText("a06")).join() === "OK", (await chipText("a06")).join());
  await b.check("#rx-hide-laggy");
  // breaks if filters stop hiding cards: the cards for a01 and a04 must be gone from the grid
  check("hide laggy removes exactly the a01 and a04 cards", (await ids()).length === 18 && !(await ids()).includes("a01") && !(await ids()).includes("a04"));
  await b.uncheck("#rx-hide-laggy");
  await b.check("#rx-hide-empty");
  check("hide near-empty removes players <= 3 (a00,a01,a02)", (await ids())[0] === "a03" && (await ids()).length === 17);
  await b.uncheck("#rx-hide-empty");
  await b.fill("#rx-min", "10"); await b.fill("#rx-max", "12");
  check("filtered friend is reachable from shortcuts", await b.locator('#rx-friends [data-id="a05"] a.rx-join').isVisible());
  check("min 10 / max 12 shows exactly 10,11,12 players", (await ids()).join() === "a09,a10,a11");
  await b.fill("#rx-min", "30"); await b.fill("#rx-max", "10");
  check("min above max: nothing listed and the status says why", (await ids()).length === 0 && /Min is above max/.test(await b.textContent("#rx-servers .rx-msg")));
  await b.fill("#rx-min", ""); await b.fill("#rx-max", "");
  const fewestOrder = (await ids()).join();
  await b.selectOption("#rx-sort", "ping");
  // breaks if a sort stops reordering the cards (same order as fewest players)
  const pingIds = (await ids()).join();
  check("sort by ping reorders the cards", pingIds !== fewestOrder, `${fewestOrder} -> ${pingIds}`);
  const pingOrder = await b.$$eval("#rx-list .rx-ping", (e) => e.map((x) => parseInt(x.textContent)));
  check("sort by ping, client side", pingOrder.every((p, i) => i === 0 || pingOrder[i - 1] <= p) && pub.length === 1, `reqs=${pub.length}`);
  await b.selectOption("#rx-sort", "health");
  check("sort by health puts the three poor servers last, client side", (await ids()).slice(-3).every((id) => ["a01", "a03", "a04"].includes(id)) && pub.length === 1, (await ids()).slice(-4).join());
  await b.selectOption("#rx-sort", "fewest");
  check("all that without a single extra servers request", pub.length === 1 && friendN === 1);

  // recent servers: seeded + live
  const rl = await b.$$eval("#rx-recent .rx-line", (ls) => ls.map((l) => ({ id: l.dataset.id, rejoin: l.querySelector("a.rx-go")?.getAttribute("href") ?? null, text: l.textContent })));
  check("recent: server still in the loaded list gets a Rejoin link with live count", rl.find((l) => l.id === "a09")?.rejoin?.includes("gameInstanceId=a09") && /10 of 35 people max/.test(rl.find((l) => l.id === "a09").text), JSON.stringify(rl));
  check("recent: server that is not loaded gets NO rejoin link", rl.find((l) => l.id === "gone-server")?.rejoin === null && /not in the loaded servers/i.test(rl.find((l) => l.id === "gone-server").text));
  check("recent: only account 777's two servers (account 888's a07 is not listed)", rl.length === 2 && !rl.some((l) => l.id === "a07"), JSON.stringify(rl.map((l) => l.id)));
  check("recent: shows how long ago", /Joined 5 min ago/.test(rl.find((l) => l.id === "gone-server").text));

  // quick actions
  await b.screenshot({ path: path.join(OUT, "servers-b-top.png"), clip: { x: 0, y: 100, width: 1280, height: 520 } });
  await b.evaluate(() => scrollTo(0, 0));
  const before = pub.length;
  await openQuick(b);
  await b.click("#rx-q-small"); await b.waitForTimeout(500);
  check("Join smallest -> a00 (1 player), no new request", joinedId(lastStart()) === "a00" && pub.length === before, lastStart());
  await b.click("#rx-q-random"); await b.waitForTimeout(500);
  const okRandom = new Set(asc1.concat(friendRows).filter((s) => s.playing < s.maxPlayers && !(s.fps < 30 || s.ping > 350 || (s.fps < 40 && s.ping > 250))).map((s) => s.id));
  check("Random server -> a joinable, not laggy loaded server, no new request", okRandom.has(joinedId(lastStart())) && pub.length === before, lastStart());
  // many random clicks never pick a laggy / full server and never ask Roblox
  const seen = new Set();
  for (let i = 0; i < 25; i++) { await b.click("#rx-q-random"); await b.waitForTimeout(60); seen.add(joinedId(lastStart())); }
  check("25 more random clicks: all joinable and healthy, varied, zero requests", [...seen].every((id) => okRandom.has(id)) && seen.size > 3 && pub.length === before, `distinct=${seen.size}`);
  await b.fill("#rx-quick input.rx-num", "10");
  await b.click("#rx-q-empty"); await b.waitForTimeout(500);
  check("Join emptiest with 10+ players -> a09 (10), no new request", joinedId(lastStart()) === "a09" && pub.length === before, lastStart());
  await b.fill("#rx-quick input.rx-num", "25");
  await b.click("#rx-q-empty"); await b.waitForFunction(() => /25 \/ 35/.test(document.querySelector("#rx-quick .rx-qmsg").textContent), null, { timeout: 5000 }); await b.waitForTimeout(300);
  check("emptiest 25+ is not on page 1: exactly ONE more request (page 2), picks b04 (25)", pub.length === before + 1 && /cursor=p2/.test(pub[pub.length - 1]) && joinedId(lastStart()) === "b04", `${pub[pub.length - 1]} -> ${lastStart()}`);
  const mid = pub.length;
  const shownOf = async () => Number(/of (\d+) shown/.exec(await b.textContent("#rx-servers .rx-msg"))?.[1] ?? -1);
  check("page 2 is merged into the list: 34 servers, the first 24 as cards", (await shownOf()) === 34 && (await ids()).length === 24, `${await shownOf()} ${(await ids()).length}`);
  await b.fill("#rx-quick input.rx-num", "40");
  await b.click("#rx-q-empty"); await b.waitForTimeout(600);
  check("emptiest 40+: nobody has that many, says so, no further request (no more pages)", pub.length === mid && /No loaded server has 40\+/.test(await msg()), await msg());
  await b.click("#rx-q-full"); await b.waitForFunction(() => /34 \/ 35/.test(document.querySelector("#rx-quick .rx-qmsg").textContent), null, { timeout: 5000 }); await b.waitForTimeout(300);
  check("Join fullest: ONE request with room-only servers; ties go to the healthier server (o01, not laggy o00)", pub.length === mid + 1 && /excludeFullGames=true/.test(pub[pub.length - 1]) && joinedId(lastStart()) === "o01", `${pub[pub.length - 1]} -> ${lastStart()}`);
  await b.click("#rx-q-full"); await b.waitForTimeout(500);
  check("second Join fullest: answered from memory", pub.length === mid + 1 && joinedId(lastStart()) === "o01");
  check("quick bar status says what it did", /Joining a 34 \/ 35 server/.test(await msg()), await msg());
  const rec = await store("roxtra.servers.recent@777");
  const recIds = (rec?.[PLACE] ?? []).map((e) => e.id);
  check("every quick join was recorded (newest first, deduped, capped)", recIds[0] === "o01" && recIds.includes("b04") && recIds.length === new Set(recIds).size && recIds.length <= 15, recIds.join());
  // a plain click on a row's Join link goes through the same path
  await b.click('#rx-list .rx-row[data-id="a12"] a.rx-join'); await b.waitForTimeout(400);
  check("row Join click opens the link and records it", joinedId(lastStart()) === "a12" && (await store("roxtra.servers.recent@777"))[PLACE][0].id === "a12");

  // rate limit: the shared cooldown locks every button, nothing is sent while it runs
  mode429 = true;
  const beforeRl = pub.length;
  await b.selectOption("#rx-sort", "most");
  await b.waitForSelector("#rx-servers .rx-msg:has-text('Try again')", { timeout: 8000 });
  check("429 -> cooldown message + one request only", pub.length === beforeRl + 1);
  await openQuick(b);
  check("during cooldown Refresh, Load more and every quick button are disabled", (await b.locator("#rx-refresh").isDisabled()) && (await b.locator("#rx-quick button:disabled").count()) === 4);
  await b.waitForTimeout(1500);
  const secs = await b.textContent("#rx-servers .rx-msg");
  check("the countdown ticks without re-requesting", /Try again in [123]s/.test(secs) && pub.length === beforeRl + 1, secs);
  await b.screenshot({ path: path.join(OUT, "servers-b-cooldown.png"), clip: { x: 0, y: 100, width: 1280, height: 520 } });
  mode429 = false;
  await b.waitForFunction(() => !document.querySelector("#rx-refresh").disabled, null, { timeout: 8000 });
  check("cooldown ends and the buttons come back", (await b.locator("#rx-quick button:disabled").count()) === 0);
  await b.selectOption("#rx-sort", "fewest"); await b.selectOption("#rx-sort", "most");
  await b.waitForFunction(() => document.querySelectorAll("#rx-list .rx-row").length > 5, null, { timeout: 8000 });
  check("Most players: the Descending page is fetched once; 30 full servers plus the 3 with room fetched earlier", (await shownOf()) === 33 && pub.length === beforeRl + 2, `servers=${await shownOf()} reqs=${pub.length - beforeRl}`);
  const fullRow = await b.$eval('#rx-list .rx-row[data-id="d00"]', (r) => { const a = r.querySelector("a.rx-join");
    return { href: a?.getAttribute("href"), text: a?.textContent, label: a?.getAttribute("aria-label"), count: r.querySelector(".rx-count")?.textContent, gauge: !!r.querySelector(".server-player-count-gauge"), disabled: r.querySelectorAll("button:disabled").length }; });
  check("a full server keeps its count and gauge and has the same Join link to that server", fullRow.href === `https://www.roblox.com/games/start?placeId=${PLACE}&gameInstanceId=d00`
    && fullRow.text === "Join" && fullRow.label === "Join server with 35 of 35 players" && fullRow.count === "35 of 35 people max" && fullRow.gauge && !fullRow.disabled, JSON.stringify(fullRow));
  await b.check("#rx-hide-full");
  check("hide full leaves only the servers with room, fullest first (34, 34, 33)", (await ids()).join() === "o00,o01,o02", (await ids()).join());
  await b.uncheck("#rx-hide-full"); await b.selectOption("#rx-sort", "fewest");

  // ── server region: click only, once per server, cached ──
  const startsBefore = starts.length;
  const rgTip = "Asks Roblox for this server's location; does not launch the game";
  const nBtns = await b.locator("#rx-list .rx-rg-btn").count();
  check("signed in: every card has a Show region button, none asked yet (zero gamejoin requests so far)", nBtns === 24 && gj.length === 0 && gjHandshakes === 0, `btns=${nBtns} gj=${gj.length}`);
  check("button tooltip says what it does", (await b.getAttribute("#rx-list .rx-row[data-id='a05'] .rx-rg-btn", "title")) === rgTip);
  await b.selectOption("#rx-sort", "ping"); await b.selectOption("#rx-sort", "fewest"); await b.fill("#rx-min", "2"); await b.fill("#rx-min", "");
  check("sorting and filtering ask nothing", gj.length === 0);
  await b.click("#rx-list .rx-row[data-id='a05'] .rx-rg-btn");
  await b.waitForSelector("#rx-list .rx-row[data-id='a05'] .rx-rg-val", { timeout: 8000 });
  const a05 = await b.textContent("#rx-list .rx-row[data-id='a05'] .rx-rg-val");
  check("one click: exactly ONE processed request, body is {placeId, gameId}, sent to the tagged URL (?rxdc=1) the network rule matches", gj.length === 1 && gj[0].url.endsWith("/v1/join-game-instance?rxdc=1") && JSON.stringify(gj[0].body) === '{"placeId":920587237,"gameId":"a05"}' && gjHandshakes === 1, JSON.stringify(gj.map((g) => g.body)) + " hs=" + gjHandshakes);
  check("answer: location icon named by the country code (was a flag emoji) + city + country from the bundled table", (await b.getAttribute("#rx-list .rx-row[data-id='a05'] .rx-rg-val [data-icon=location][role=img]", "aria-label")) === "US" && /Seattle, United States/.test(a05), a05);
  check("location appears on the single visible friend row", (await b.locator('.rx-row[data-id="a05"] .rx-rg-val').count()) === 1 && !(await b.locator('.rx-row[data-id="a05"] .rx-rg-btn').count()));
  await b.selectOption("#rx-sort", "health"); await b.selectOption("#rx-sort", "fewest"); await b.click("#rx-refresh");
  await b.waitForFunction(() => !document.querySelector("#rx-refresh").disabled, null, { timeout: 8000 }).catch(() => {});
  check("re-render + Refresh keep the answer and ask nothing more", gj.length === 1 && /Seattle/.test(await b.textContent("#rx-list .rx-row[data-id='a05'] .rx-rg-val")), `gj=${gj.length}`);
  check("only the clicked row changed", (await b.locator("#rx-list .rx-rg-val").count()) === 1 && (await b.locator("#rx-list .rx-rg-btn").count()) === (await b.locator("#rx-list .rx-row").count()) - 1);
  await b.click("#rx-more"); await b.waitForSelector("#rx-list .rx-row[data-id='b00']", { timeout: 8000 });
  check("Load more adds page 2; its rows have buttons, a05 keeps its answer, still one gamejoin request", gj.length === 1 && (await b.locator("#rx-list .rx-row").count()) === 34 && /Seattle/.test(await b.textContent("#rx-list .rx-row[data-id='a05'] .rx-rg-val")));
  for (const id of ["a06", "a09", "a10", "a11"]) await b.click(`#rx-list .rx-row[data-id='${id}'] .rx-rg-btn`);
  await b.waitForFunction(() => document.querySelectorAll("#rx-list .rx-rg-val").length === 5, null, { timeout: 8000 });
  const rgText = async (id) => (await b.textContent(`#rx-list .rx-row[data-id='${id}'] .rx-rg-val`)).trim();
  check("unmapped data centre -> Unknown (data centre 99), nothing guessed", (await rgText("a06")) === "Unknown (data centre 99)", await rgText("a06"));
  check("queue position is shown (status 22)", /position 5/.test(await rgText("a09")), await rgText("a09"));
  check("private/reserved answer shows Roblox's message", /reserved server/.test(await rgText("a10")), await rgText("a10"));
  check("non-joinable answer shows what Roblox says", (await rgText("a11")) === "Roblox says: Game is full", await rgText("a11"));
  check("5 clicks = exactly 5 processed requests, each for the clicked server, never an unclicked one", gj.length === 5 && gj.map((g) => g.body.gameId).sort().join() === "a05,a06,a09,a10,a11" && gjHandshakes === 1, gj.map((g) => g.body.gameId).join());
  check("the join ticket never reaches the page text or storage", !(await b.evaluate(() => document.body.innerText + JSON.stringify(sessionStorage) + JSON.stringify(localStorage))).includes("TICKET-MUST-NOT-LEAK"));
  // 429: cool-down message, everything region-related disabled, nothing sent while it runs
  gjOnce429.add("b00");
  await b.click("#rx-list .rx-row[data-id='b00'] .rx-rg-btn");
  await b.waitForSelector("#rx-region-bar .rx-rgmsg:has-text('Try again')", { timeout: 6000 });
  const afterRl = gj.length;
  check("429: cool-down message, buttons and Show regions disabled", /Roblox limits region lookups/.test(await b.textContent("#rx-region-bar .rx-rgmsg")) && (await b.locator("#rx-rg-all").isDisabled()) && (await b.locator("#rx-list .rx-rg-btn:not(:disabled)").count()) === 0, await b.textContent("#rx-region-bar .rx-rgmsg"));
  await b.locator("#rx-servers").screenshot({ path: path.join(OUT, "servers-b-region-cooldown.png") });
  await b.waitForFunction(() => !document.querySelector("#rx-rg-all").disabled, null, { timeout: 8000 });
  check("cool-down ends by itself, with no request sent while it ran", gj.length === afterRl && (await b.locator("#rx-list .rx-rg-btn:not(:disabled)").count()) > 0);
  await b.click("#rx-list .rx-row[data-id='b00'] .rx-rg-btn");
  await b.waitForSelector("#rx-list .rx-row[data-id='b00'] .rx-rg-val", { timeout: 6000 });
  check("after the cool-down b00 can be asked again (the 429 was not remembered)", /Frankfurt, Germany/.test(await rgText("b00")) && gj.length === afterRl + 1);
  // batch: capped at 10 per click, one at a time with a pause, visible Stop
  const base0 = gj.length; const t0 = Date.now();
  await b.click("#rx-rg-all");
  await b.waitForFunction(() => document.querySelector("#rx-rg-stop")?.style.display !== "none", null, { timeout: 4000 });
  check("while a run is going the Stop button is visible and Show regions is disabled", await b.locator("#rx-rg-all").isDisabled());
  await b.waitForFunction((n) => document.querySelectorAll("#rx-list .rx-rg-val").length >= n, 6 + 3, { timeout: 15000 });
  const seen2 = gj.length - base0; const spent = Date.now() - t0;
  check("asks one at a time with a pause (3 answers need at least ~3 s)", spent >= 2800, `${seen2} requests in ${spent} ms`);
  await b.click("#rx-rg-stop");
  await b.waitForFunction(() => /Stopped after/.test(document.querySelector("#rx-region-bar .rx-rgmsg").textContent), null, { timeout: 6000 });
  const atStop = gj.length; await b.waitForTimeout(2600);
  check("Stop ends the run at once: no further request", gj.length === atStop && atStop - base0 < 10, `before=${base0} atStop=${atStop}`);
  await b.click("#rx-rg-all");
  await b.waitForFunction(() => /Done:/.test(document.querySelector("#rx-region-bar .rx-rgmsg").textContent), null, { timeout: 30000 });
  const done = gj.length - atStop;
  check("a second run asks the remaining servers, at most 10 per click, none twice (b00 twice: its 429 and the retry)", done === 10 && gj.every((g, i) => g.body.gameId === "b00" || gj.findIndex((x) => x.body.gameId === g.body.gameId) === i), `run2=${done} total=${gj.length}`);
  check("every batch request was for a not-full, not-yet-answered server (no duplicates in the log)", gj.every((g) => /^(a|b)\d\d$/.test(g.body.gameId)));
  await b.evaluate(() => scrollTo(0, 0));
  await b.locator("#rx-servers").screenshot({ path: path.join(OUT, "servers-b-region.png"), timeout: 15000 });
  check("nothing was launched or joined by any region click or batch", starts.length === startsBefore, `starts ${startsBefore} -> ${starts.length}`);
  const gjFinal = gj.length;

  // private servers: pin + hide, stored locally
  await b.click("#rx-priv-btn");
  await b.waitForSelector("#rx-private .rx-line", { timeout: 8000 });
  check("private servers listed (one request, after the click)", privN === 1 && (await b.locator("#rx-private .rx-line").count()) === 3);
  check("private join link carries the access code", (await b.getAttribute('#rx-private .rx-line[data-pid="101"] a.rx-go', "href")).includes("accessCode=11111111-aaaa-bbbb-cccc-000000000001"));
  { // a plain click on that Join: Roblox's own launch with the access code (RequestPrivateGame), the page stays
    const n0 = starts.length, url0 = b.url();
    await b.click('#rx-private .rx-line[data-pid="101"] a.rx-go'); await b.waitForTimeout(800);
    const pl = parsePlayer(starts[starts.length - 1]);
    check("private Join click launches RequestPrivateGame with the access code, page stays", starts.length === n0 + 1 && pl?.ticket === TICKET && pl.request === "RequestPrivateGame" && pl.placeId === PLACE && pl.accessCode === "11111111-aaaa-bbbb-cccc-000000000001" && b.url() === url0, JSON.stringify(pl && { ...pl, ticket: "-" }));
  }
  await b.click('#rx-private .rx-line[data-pid="103"] .rx-pin');
  check("Pin moves Charlie to the top and marks it", (await b.$$eval("#rx-private .rx-line", (ls) => ls.map((l) => l.dataset.pid))).join() === "103,101,102" && (await b.locator('#rx-private .rx-line[data-pid="103"] .rx-chip').count()) === 1);
  await b.click('#rx-private .rx-line[data-pid="102"] .rx-hide');
  check("Hide removes Bravo from the list and offers to show it again", (await b.locator("#rx-private .rx-line").count()) === 2 && /1 hidden: show/.test(await b.textContent("#rx-show-hidden")));
  // Copy link on a public server card: the same address Join opens, copied on click only, nothing launched
  const startsBeforeShare = starts.length;
  await b.click("#rx-list .rx-row[data-id='a05'] .rx-share");
  await b.waitForFunction(() => /Copied/.test(document.querySelector("#rx-list .rx-row[data-id='a05'] .rx-share")?.textContent ?? ""), null, { timeout: 5000 });
  check("Copy link copies the server's start link and launches nothing", (await b.evaluate(() => navigator.clipboard.readText())) === `https://www.roblox.com/games/start?placeId=${PLACE}&gameInstanceId=a05` && starts.length === startsBeforeShare);
  // one block: my own server shows its renewal date and Copy invite link; Regenerate is off until servers.psRegen is on; the others get none of it
  await b.waitForSelector('#rx-private .rx-line[data-pid="101"] .rx-renew', { timeout: 8000 });
  check("own server: renewal line from the subscription, no details asked for the others", /Renews .*2027 for R\$ 100/.test(await b.textContent('#rx-private .rx-line[data-pid="101"] .rx-renew')) && vipAsked.every((id) => id === 101) && (await b.locator('#rx-private .rx-line[data-pid="103"] .rx-renew, #rx-private .rx-line[data-pid="103"] .rx-copy').count()) === 0, JSON.stringify(vipAsked));
  check("Regenerate is off by default", (await b.locator("#rx-private .rx-regen").count()) === 0);
  await b.click('#rx-private .rx-line[data-pid="101"] .rx-copy');
  await b.waitForFunction(() => /Copied/.test(document.querySelector('#rx-private .rx-line[data-pid="101"]')?.textContent ?? ""), null, { timeout: 5000 });
  check("Copy puts the roblox.com invite link on the clipboard, with no PATCH", (await b.evaluate(() => navigator.clipboard.readText())) === "https://www.roblox.com/games/920587237?privateServerLinkCode=1011" && regenCalls === 0);
  // saved links: pasted, kept on this device, shown after a reload, refused when not a private server link
  const SHARE = "https://www.roblox.com/share?code=abcdef0123456789abcdef0123456789&type=Server";
  await b.fill("#rx-link-in", "https://evil.example/share?code=abcdef0123456789&type=Server"); await b.click("#rx-link-save");
  check("a link that is not roblox.com is refused", /roblox\.com/.test(await b.textContent("#rx-link-err")) && (await b.locator("#rx-saved-links .rx-sl").count()) === 0);
  await b.fill("#rx-link-in", SHARE); await b.fill("#rx-link-name", "Dad's server"); await b.click("#rx-link-save");
  await b.waitForSelector("#rx-saved-links .rx-sl");
  check("saved link is listed with its name and opens roblox.com", /Dad's server/.test(await b.textContent("#rx-saved-links .rx-sl")) && (await b.getAttribute("#rx-saved-links .rx-sl-open", "href")) === SHARE);
  const ps = await store("roxtra.servers.private@777");
  check("saved link is stored locally next to pin and hide", ps?.links?.length === 1 && ps.links[0].url === SHARE && ps.links[0].placeId === Number(PLACE), JSON.stringify(ps?.links));
  check("pin/hide are stored locally as ids", JSON.stringify(ps?.pinned) === '["103"]' && JSON.stringify(ps?.hidden) === '["102"]', JSON.stringify(ps));
  await b.screenshot({ path: path.join(OUT, "servers-b-full.png"), clip: { x: 0, y: 100, width: 1280, height: 900 } });
  await b.locator("#rx-servers").screenshot({ path: path.join(OUT, "servers-b-panel.png") });
  await b.reload({ waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-priv-btn", { timeout: 20000 });
  await b.click("#rx-priv-btn");
  await b.waitForSelector("#rx-private .rx-line", { timeout: 8000 });
  check("the saved link survives the reload", (await b.locator('#rx-saved-links .rx-sl[data-url]').count()) === 1);
  check("pin and hide survive a reload", (await b.$$eval("#rx-private .rx-line", (ls) => ls.map((l) => l.dataset.pid))).join() === "103,101" && /1 hidden/.test(await b.textContent("#rx-show-hidden")));
  // Regenerate (acts on the account): off by default, on with servers.psRegen, always behind a confirm
  await b.click("#rx-saved-links .rx-sl-del");
  check("Remove deletes the saved link", (await b.locator("#rx-saved-links .rx-sl").count()) === 0 && (await store("roxtra.servers.private@777")).links.length === 0);
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "servers.psRegen": true } }); });
  await b.reload({ waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-priv-btn", { timeout: 20000 });
  await b.click("#rx-priv-btn");
  await b.waitForSelector('#rx-private .rx-line[data-pid="101"] .rx-regen', { timeout: 8000 });
  check("Regenerate shows once enabled, on my server only", (await b.locator("#rx-private .rx-regen").count()) === 1);
  await b.click('#rx-private .rx-line[data-pid="101"] .rx-regen');
  await b.waitForSelector("#rx-private .rx-confirm");
  check("clicking Regenerate only opens a confirm (no PATCH yet) that names the server and the consequence", regenCalls === 0 && /Alpha/.test(await b.textContent(".rx-confirm")) && /no longer join/.test(await b.textContent(".rx-confirm")));
  await b.click("#rx-private .rx-regen-no");
  check("Cancel sends nothing", regenCalls === 0 && (await b.locator("#rx-private .rx-confirm").count()) === 0);
  await b.click('#rx-private .rx-line[data-pid="101"] .rx-regen');
  for (owner of [888, 777]) {
    failRegen = owner === 777;
    await b.click("#rx-private .rx-regen-yes");
    await b.waitForSelector("#rx-private .rx-regen");
    check("changed account or network error never reports success", regenCalls === 0 && /Could not create/.test(await b.textContent("#rx-private .rx-ps-msg")));
    await b.click("#rx-private .rx-regen");
  }
  failRegen = false;
  await b.click("#rx-private .rx-regen-yes");
  await b.waitForFunction(() => /New link created/.test(document.querySelector('#rx-private .rx-line[data-pid="101"]')?.textContent ?? ""), null, { timeout: 10000 });
  check("after confirm: exactly one PATCH with {newJoinCode:true}", regenCalls === 1 && JSON.parse(regenBody).newJoinCode === true, regenBody);
  await b.click('#rx-private .rx-line[data-pid="101"] .rx-copy');
  await b.waitForFunction(() => /Copied/.test(document.querySelector('#rx-private .rx-line[data-pid="101"]')?.textContent ?? ""), null, { timeout: 5000 });
  check("Copy now gives the NEW link", (await b.evaluate(() => navigator.clipboard.readText())) === "https://www.roblox.com/games/920587237?privateServerLinkCode=1012");
  await b.click("#rx-show-hidden");
  await b.click('#rx-private .rx-line[data-pid="102"] .rx-hide');
  check("Unhide brings Bravo back", (await b.locator("#rx-private .rx-line").count()) === 3 && (await store("roxtra.servers.private@777")).hidden.length === 0);
  await b.waitForSelector("#rx-recent", { timeout: 5000 });
  await b.click("#rx-recent-clear");
  check("Clear forgets the recent servers of this game", (await b.locator("#rx-recent").count()) === 0 && !(await store("roxtra.servers.recent@777"))?.[PLACE]);
  const other888 = [await store("roxtra.servers.recent@888"), await store("roxtra.servers.private@888")], unscoped = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(["roxtra.servers.recent", "roxtra.servers.private"])));
  check("account 888's recent/pin/hide data is untouched and nothing was stored unscoped", other888[0]?.[PLACE]?.[0]?.id === "a07" && other888[1]?.pinned?.[0] === "101" && other888[1]?.hidden?.[0] === "103" && unscoped.length === 0, JSON.stringify([other888, unscoped]));
  await b.waitForSelector("#rx-list .rx-row[data-id='a05']", { timeout: 15000 }).catch(() => {});
  check("reload of the page: answers come back from the tab's session storage, ZERO new gamejoin requests", gj.length === gjFinal && /Seattle/.test((await b.textContent("#rx-list .rx-row[data-id='a05'] .rx-rg-val").catch(() => "")) ?? "") && (await b.locator("#rx-list .rx-row[data-id='a05'] .rx-rg-btn").count()) === 0, `gj=${gj.length} final=${gjFinal}`);
  // ── lazy lookups (servers.regionAuto) and Join closest ──
  const seenBefore = gj.length, startsBeforeAuto = starts.length;
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "servers.regionAuto": true } }); });
  // the clicks above already answered almost every server, and the tab remembers answers: forget them so the cards are unanswered again
  await b.evaluate(() => sessionStorage.removeItem("rx.servers.region"));
  await b.reload({ waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-list .rx-row", { timeout: 20000 });
  // one request per 1.5 s, only for cards on screen (about 6 fit in this window: off-page friends and the first public servers), at most 12 per page.
  // Wait until the lookups go quiet (no new request for 3.5 s), then judge.
  const quiet = async () => { for (let i = 0; i < 12; i++) { const n = gj.length; await b.waitForTimeout(3500); if (gj.length === n) return; } };
  await quiet();
  const autoNew = gj.slice(seenBefore);
  const onScreen = await b.evaluate(() => [...document.querySelectorAll("#rx-servers .rx-region")].filter((c) => { const r = c.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).map((c) => c.dataset.rid));
  // the page may scroll or re-flow while answers fill in, so "on screen at the end" is not the same set as "on screen when asked": judge by the far end of the list instead
  const far = await b.evaluate(() => [...document.querySelectorAll("#rx-list .rx-row")].slice(-6).map((r) => r.dataset.id));
  check("auto: on-screen servers were asked by themselves, at most 12 for the page, then no more", autoNew.length >= 3 && autoNew.length <= 12, `new=${autoNew.length} ids=${autoNew.map((g) => g.body.gameId).join()} onScreen=${onScreen.join()}`);
  check("auto: lazy - far fewer lookups than cards, and none for the last six cards of the list (far below the window)", autoNew.length < 12 && far.length === 6 && !autoNew.some((g) => far.includes(g.body.gameId)), `far=${far.join()} asked=${autoNew.map((g) => g.body.gameId).join()}`);
  // a09, a10 and a11 answer without a location; if the run got that far it must have stopped and said so
  check("auto: three answers in a row without a location stop the automatic lookups and say so", !autoNew.some((g) => g.body.gameId === "a11") || /automatic lookups stopped/.test((await b.textContent("#rx-region-bar .rx-rgmsg").catch(() => "")) ?? ""));
  const beforeScroll = gj.length;
  await b.evaluate(() => scrollBy(0, 700));
  await quiet();
  check("auto: scrolling more cards into view asks about them too (and only them)", gj.length > beforeScroll || /automatic lookups stopped/.test((await b.textContent("#rx-region-bar .rx-rgmsg").catch(() => "")) ?? ""), `before=${beforeScroll} after=${gj.length}`);
  check("auto: every lookup went to the tagged URL, none was for a full or an already answered server, none twice", autoNew.every((g) => g.url.endsWith("?rxdc=1")) && new Set(autoNew.map((g) => g.body.gameId)).size === autoNew.length, autoNew.map((g) => g.body.gameId).join());
  check("auto: nothing was launched", starts.length === startsBeforeAuto);
  await b.waitForSelector("#rx-closest", { timeout: 5000 });
  const best = await b.evaluate(() => {
    const open = [...document.querySelectorAll("#rx-list .rx-row")].filter((r) => !r.querySelector("button[disabled].game-server-join-btn"));
    const ping = (r) => Number((r.querySelector(".rx-ping")?.textContent ?? "").replace(/\D/g, "")) || Infinity;
    return Math.min(...open.map(ping));
  });
  const startsBeforeJc = starts.length;
  await b.click("#rx-closest");
  await b.waitForTimeout(1500);
  const jcUrl = starts[starts.length - 1] ?? "";
  const jcId = jcUrl ? joinedId(jcUrl) ?? "" : "";
  const jcPing = jcId ? await b.evaluate((id) => Number((document.querySelector(`#rx-list .rx-row[data-id='${id}'] .rx-ping`)?.textContent ?? "").replace(/\D/g, "")) || null, jcId) : null;
  check("Join closest opens exactly one start link, for the open server with the lowest ping", starts.length === startsBeforeJc + 1 && jcPing === best, `id=${jcId} ping=${jcPing} best=${best}`);
  check("no page errors (part B)", errsB.length === 0, errsB.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
