// Server browser. Part A: the live public page, logged out (real server list, at most ONE servers request in total, because Roblox
// allows 3 per minute: wait ~45 s between runs). Part B: the same page with a faked sign-in meta tag and MOCKED Roblox answers
// (servers, friends, private servers): quick join, recent servers, friends, health, pin/hide. Nothing touches a real account;
// the join link (games/start) is answered with 204 so the page never leaves.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-prof-")), { channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const store = (key) => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
const setStore = (key, val) => sw.evaluate(async ([k, v]) => { await chrome.storage.local.set({ [k]: v }); }, [key, val]);
const clearStore = (keys) => sw.evaluate(async (k) => { await chrome.storage.local.remove(k); }, keys);
const GAME = "https://www.roblox.com/games/920587237/Adopt-Me", PLACE = "920587237";
const ignorable = (e) => /rbxcdn\.com/.test(e.stack || "");
const joinedId = (u) => new URL(u).searchParams.get("gameInstanceId");
try {
  // ───────────── Part A: live, logged out ─────────────
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", e => { if (!ignorable(e)) errs.push(e.message); });
  let apiCalls = 0, friendCalls = 0, startUrl = ""; page.on("request", r => { const u = r.url(); if (/games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/.test(u)) apiCalls++; if (/servers\/Friend|private-servers/.test(u)) friendCalls++; });
  await page.route(/roblox\.com\/games\/start/, (r) => { startUrl = r.request().url(); r.fulfill({ status: 204 }); });
  await page.goto(GAME, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-servers", { state: "attached", timeout: 20000 });
  await page.waitForTimeout(2500);
  check("panel mounted but NOT fetching before tab is opened", apiCalls === 0, `calls=${apiCalls}`);
  await page.waitForSelector("#rx-quick", { timeout: 15000 });
  check("quick join bar sits right after the Play button", await page.evaluate(() => document.getElementById("game-details-play-button-container")?.nextElementSibling?.id === "rx-quick"));
  check("quick bar has Random, Smallest, Emptiest and Fullest", (await page.locator("#rx-quick button").count()) === 4);
  check("logged out: no private-servers button, no friends request", (await page.locator("#rx-priv-btn").count()) === 0 && friendCalls === 0);
  await page.click('a[href="#game-instances"]');
  await page.waitForSelector("#rx-servers .rx-row, #rx-servers .rx-msg:has-text('Try again')", { timeout: 30000 });
  await page.waitForTimeout(800);
  const rows = await page.locator("#rx-servers .rx-row").count();
  const limited = await page.locator("#rx-servers .rx-msg", { hasText: "Try again" }).count();
  console.log("    rows:", rows, "rateLimited:", limited, "apiCalls:", apiCalls);
  if (rows) {
    check("server rows render", rows > 0);
    const first = await page.evaluate(() => ({ count: document.querySelector("#rx-servers .rx-count").textContent, join: document.querySelector("#rx-servers a.rx-join")?.getAttribute("href") }));
    console.log("   ", JSON.stringify(first));
    check("join link uses games/start deep link", /games\/start\?placeId=920587237&gameInstanceId=[0-9a-f-]{36}/.test(first.join ?? ""));
    check("health chips are drawn on live rows", (await page.locator("#rx-servers .rx-chips .rx-chip").count()) > 0);
    await page.selectOption("#rx-sort", "ping"); // client-side: must not call the API
    await page.waitForTimeout(300);
    const pings = await page.$$eval("#rx-servers .rx-ping", els => els.map(e => parseInt(e.textContent)).filter(Number.isFinite));
    check("sort by ping is ascending, no extra API call", pings.length > 0 && pings.every((p, i) => i === 0 || pings[i - 1] <= p) && apiCalls === 1, `calls=${apiCalls}`);
    await page.selectOption("#rx-sort", "fps");
    const fps = await page.$$eval("#rx-servers .rx-fps", els => els.map(e => parseInt(e.textContent)).filter(Number.isFinite));
    check("sort by fps is descending, no extra API call", fps.length > 0 && fps.every((p, i) => i === 0 || fps[i - 1] >= p) && apiCalls === 1, `calls=${apiCalls}`);
    await page.selectOption("#rx-sort", "fewest");
    await page.check("#rx-hide-full");
    const none = await page.$$eval("#rx-servers .rx-count", els => els.filter(e => { const [a, b] = e.textContent.split("/").map(Number); return a >= b; }).length);
    check("hide full removes full servers", none === 0);
    await page.uncheck("#rx-hide-full");
    const counts = await page.$$eval("#rx-servers .rx-count", els => els.map(e => e.textContent.split("/").map(Number)[0]));
    const mid = counts.length ? [...counts].sort((a, b) => a - b)[Math.floor(counts.length / 2)] : 0;
    await page.fill("#rx-min", String(mid));
    const kept = await page.$$eval("#rx-servers .rx-count", els => els.map(e => e.textContent.split("/").map(Number)[0]));
    check("min players filter keeps only servers at or above it (client side)", kept.length === counts.filter((c) => c >= mid).length && kept.every((c) => c >= mid) && apiCalls === 1, `min=${mid} kept=${kept.length}/${counts.length} calls=${apiCalls}`);
    await page.fill("#rx-min", ""); await page.fill("#rx-max", "abc"); // junk is ignored, not an error
    check("junk in max is ignored", (await page.locator("#rx-servers .rx-row").count()) === counts.length);
    await page.fill("#rx-max", "");
    await page.locator("#rx-servers").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, "servers.png") });
    // Join smallest: answered from the loaded Ascending page, so it makes NO new request, and picks a server with the fewest players
    const joinable = await page.$$eval("#rx-servers .rx-row", (rs) => rs.map((r) => ({ id: r.dataset.id, n: Number(r.querySelector(".rx-count").textContent.split("/")[0]), full: !r.querySelector("a.rx-join") })));
    const minN = Math.min(...joinable.filter((j) => !j.full && j.n >= 1).map((j) => j.n));
    await page.evaluate(() => scrollTo(0, 0));
    await page.click("#rx-q-small");
    await page.waitForFunction(() => /Joining/.test(document.querySelector("#rx-quick .rx-qmsg")?.textContent ?? ""), null, { timeout: 5000 });
    await page.waitForTimeout(600);
    const picked = joinable.find((j) => j.id === (startUrl ? joinedId(startUrl) : ""));
    check("Join smallest opens the games/start link of a server with the fewest players, with zero new requests", !!picked && picked.n === minN && apiCalls === 1, `url=${startUrl} min=${minN} picked=${picked?.n} calls=${apiCalls}`);
    const rec = await store("roxtra.servers.recent");
    check("the joined server is remembered locally", rec?.[PLACE]?.[0]?.id === joinedId(startUrl), JSON.stringify(rec));
  } else check("rate-limit message shown instead of silent failure", limited > 0);
  check("no page errors (part A)", errs.length === 0, errs.join("|"));
  await page.close();
  await clearStore("roxtra.servers.recent");

  // ───────────── Part B: faked sign-in + mocked answers ─────────────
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
    { ...mk("a05", 6), players: [{ id: 11, name: "ann", displayName: "Ann" }, { id: 12, name: "ben" }] },
    { ...mk("f-offpage", 3, 60, 90, 12), players: [{ id: 13, name: "cat" }] },
  ];
  const priv = [
    { vipServerId: 101, name: "Alpha", accessCode: "11111111-aaaa-bbbb-cccc-000000000001", owner: { id: 1, name: "own1", displayName: "Owner One" }, playing: 1, maxPlayers: 10 },
    { vipServerId: 102, name: "Bravo", accessCode: "11111111-aaaa-bbbb-cccc-000000000002", owner: { id: 2, name: "own2" }, playing: 0, maxPlayers: 10 },
    { vipServerId: 103, name: "Charlie", accessCode: "11111111-aaaa-bbbb-cccc-000000000003", owner: { id: 3, name: "own3" }, playing: 4, maxPlayers: 10 },
  ];
  const b = await ctx.newPage(); const errsB = [];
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
  await b.route(/games\.roblox\.com\/v1\/games\/\d+\/private-servers/, (r) => { privN++; r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ nextPageCursor: null, data: priv }) }); });
  await b.route(/roblox\.com\/games\/start/, (r) => { starts.push(r.request().url()); r.fulfill({ status: 204 }); });
  const lastStart = () => starts[starts.length - 1] ?? "";
  const msg = () => b.textContent("#rx-quick .rx-qmsg");
  const ids = (sel = "#rx-list .rx-row") => b.$$eval(sel, (rs) => rs.map((r) => r.dataset.id));

  // seed history: one server that will be in the loaded list, one that will not
  const now = Date.now();
  await setStore("roxtra.servers.recent", { [PLACE]: [{ id: "gone-server", t: now - 5 * 60_000 }, { id: "a09", t: now - 20 * 60_000 }] });
  await b.goto(GAME, { waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.waitForSelector("#rx-quick", { timeout: 30000 });
  check("signed in: Private servers button shown", (await b.locator("#rx-priv-btn").count()) === 1);
  check("lazy: no servers request before the tab is opened", pub.length === 0 && friendN === 0 && privN === 0, JSON.stringify({ pub: pub.length, friendN, privN }));
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-list .rx-row", { timeout: 20000 });
  await b.waitForSelector("#rx-friends .rx-row", { timeout: 10000 });
  check("opening the tab: ONE public request (ascending) and ONE friends request", pub.length === 1 && /sortOrder=Asc/.test(pub[0]) && friendN === 1, `${pub.join(" ")} friends=${friendN}`);
  check("list shows the first Ascending page, fewest players first", (await ids()).slice(0, 3).join() === "a00,a01,a02" && (await ids()).length === 20);

  // friends
  const fl = await b.$$eval("#rx-friends .rx-row", (rs) => rs.map((r) => [r.dataset.id, r.querySelector(".rx-fr")?.textContent]));
  check("Friends' servers section lists both servers, incl. one not on the loaded page", fl.length === 2 && fl.some(([id, t]) => id === "a05" && /Ann, ben/.test(t)) && fl.some(([id, t]) => id === "f-offpage" && /cat/.test(t)), JSON.stringify(fl));
  check("the friend server in the main list is marked", /Friends: Ann, ben/.test((await b.textContent('#rx-list .rx-row[data-id="a05"] .rx-fr')) ?? ""));
  check("only that row is marked in the main list", (await b.locator("#rx-list .rx-row.rx-friend").count()) === 1);
  await b.check("#rx-friends-only");
  check("Friends only filter keeps just the friend server", (await ids()).join() === "a05");
  await b.uncheck("#rx-friends-only");

  // health + filters (client side)
  const chipText = async (id) => b.$$eval(`#rx-list .rx-row[data-id="${id}"] .rx-chip`, (cs) => cs.map((c) => c.textContent));
  check("fps 25 -> Laggy chip + Poor", (await chipText("a01")).join() === "Poor,Laggy,Near empty", (await chipText("a01")).join());
  check("fps 38 + ping 280 -> Laggy", (await chipText("a04")).includes("Laggy"));
  check("ping 300 alone is Poor but not Laggy", (await chipText("a03")).join() === "Poor", (await chipText("a03")).join());
  check("healthy server: Good, no warning", (await chipText("a08")).join() === "Good", (await chipText("a08")).join());
  check("ping 142 with fps 60: OK (amber), not Good", (await chipText("a06")).join() === "OK", (await chipText("a06")).join());
  check("near-empty chip on a 1-player server, none on a 4+ one", (await chipText("a00")).includes("Near empty") && !(await chipText("a03")).includes("Near empty"), `${await chipText("a00")}`);
  await b.check("#rx-hide-laggy");
  check("hide laggy removes exactly a01 and a04", (await ids()).length === 18 && !(await ids()).includes("a01") && !(await ids()).includes("a04"));
  await b.uncheck("#rx-hide-laggy");
  await b.check("#rx-hide-empty");
  check("hide near-empty removes players <= 3 (a00,a01,a02)", (await ids())[0] === "a03" && (await ids()).length === 17);
  await b.uncheck("#rx-hide-empty");
  await b.fill("#rx-min", "10"); await b.fill("#rx-max", "12");
  check("min 10 / max 12 shows exactly 10,11,12 players", (await ids()).join() === "a09,a10,a11");
  await b.fill("#rx-min", "30"); await b.fill("#rx-max", "10");
  check("min above max: nothing listed and the status says why", (await ids()).length === 0 && /Min is above max/.test(await b.textContent("#rx-servers .rx-msg")));
  await b.fill("#rx-min", ""); await b.fill("#rx-max", "");
  await b.selectOption("#rx-sort", "ping");
  const pingOrder = await b.$$eval("#rx-list .rx-ping", (e) => e.map((x) => parseInt(x.textContent)));
  check("sort by ping, client side", pingOrder.every((p, i) => i === 0 || pingOrder[i - 1] <= p) && pub.length === 1, `reqs=${pub.length}`);
  await b.selectOption("#rx-sort", "health");
  check("sort by health puts the three poor servers last, client side", (await ids()).slice(-3).every((id) => ["a01", "a03", "a04"].includes(id)) && pub.length === 1, (await ids()).slice(-4).join());
  await b.selectOption("#rx-sort", "fewest");
  check("all that without a single extra servers request", pub.length === 1 && friendN === 1);

  // recent servers: seeded + live
  const rl = await b.$$eval("#rx-recent .rx-line", (ls) => ls.map((l) => ({ id: l.dataset.id, rejoin: l.querySelector("a.rx-go")?.getAttribute("href") ?? null, text: l.textContent })));
  check("recent: server still in the loaded list gets a Rejoin link with live count", rl.find((l) => l.id === "a09")?.rejoin?.includes("gameInstanceId=a09") && /10 \/ 35 now/.test(rl.find((l) => l.id === "a09").text), JSON.stringify(rl));
  check("recent: server that is not loaded gets NO rejoin link", rl.find((l) => l.id === "gone-server")?.rejoin === null && /not in the loaded servers/.test(rl.find((l) => l.id === "gone-server").text));
  check("recent: shows how long ago", /Joined 5 min ago/.test(rl.find((l) => l.id === "gone-server").text));

  // quick actions
  await b.screenshot({ path: path.join(OUT, "servers-b-top.png"), clip: { x: 0, y: 100, width: 1280, height: 520 } });
  await b.evaluate(() => scrollTo(0, 0));
  const before = pub.length;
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
  check("page 2 is merged into the list: 34 servers, near-full ones carry the Almost full chip", (await ids()).length === 34 && (await chipText("b12")).includes("Almost full") && !(await chipText("b00")).includes("Almost full"), `${(await ids()).length} ${await chipText("b12")}`);
  await b.fill("#rx-quick input.rx-num", "40");
  await b.click("#rx-q-empty"); await b.waitForTimeout(600);
  check("emptiest 40+: nobody has that many, says so, no further request (no more pages)", pub.length === mid && /No loaded server has 40\+/.test(await msg()), await msg());
  await b.click("#rx-q-full"); await b.waitForFunction(() => /34 \/ 35/.test(document.querySelector("#rx-quick .rx-qmsg").textContent), null, { timeout: 5000 }); await b.waitForTimeout(300);
  check("Join fullest: ONE request with room-only servers; ties go to the healthier server (o01, not laggy o00)", pub.length === mid + 1 && /excludeFullGames=true/.test(pub[pub.length - 1]) && joinedId(lastStart()) === "o01", `${pub[pub.length - 1]} -> ${lastStart()}`);
  await b.click("#rx-q-full"); await b.waitForTimeout(500);
  check("second Join fullest: answered from memory", pub.length === mid + 1 && joinedId(lastStart()) === "o01");
  check("quick bar status says what it did", /Joining a 34 \/ 35 server/.test(await msg()), await msg());
  const rec = await store("roxtra.servers.recent");
  const recIds = (rec?.[PLACE] ?? []).map((e) => e.id);
  check("every quick join was recorded (newest first, deduped, capped)", recIds[0] === "o01" && recIds.includes("b04") && recIds.length === new Set(recIds).size && recIds.length <= 15, recIds.join());
  // a plain click on a row's Join link goes through the same path
  await b.click('#rx-list .rx-row[data-id="a12"] a.rx-join'); await b.waitForTimeout(400);
  check("row Join click opens the link and records it", joinedId(lastStart()) === "a12" && (await store("roxtra.servers.recent"))[PLACE][0].id === "a12");

  // rate limit: the shared cooldown locks every button, nothing is sent while it runs
  mode429 = true;
  const beforeRl = pub.length;
  await b.selectOption("#rx-sort", "most");
  await b.waitForSelector("#rx-servers .rx-msg:has-text('Try again')", { timeout: 8000 });
  check("429 -> cooldown message + one request only", pub.length === beforeRl + 1);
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
  check("Most players: the Descending page is fetched once; 30 full servers plus the 3 with room fetched earlier", (await b.locator("#rx-list .rx-row").count()) === 33 && pub.length === beforeRl + 2, `rows=${await b.locator("#rx-list .rx-row").count()} reqs=${pub.length - beforeRl}`);
  await b.check("#rx-hide-full");
  check("hide full leaves only the servers with room, fullest first (34, 34, 33)", (await ids()).join() === "o00,o01,o02", (await ids()).join());
  await b.uncheck("#rx-hide-full"); await b.selectOption("#rx-sort", "fewest");

  // private servers: pin + hide, stored locally
  await b.click("#rx-priv-btn");
  await b.waitForSelector("#rx-private .rx-line", { timeout: 8000 });
  check("private servers listed (one request, after the click)", privN === 1 && (await b.locator("#rx-private .rx-line").count()) === 3);
  check("private join link carries the access code", (await b.getAttribute('#rx-private .rx-line[data-pid="101"] a.rx-go', "href")).includes("accessCode=11111111-aaaa-bbbb-cccc-000000000001"));
  await b.click('#rx-private .rx-line[data-pid="103"] .rx-pin');
  check("Pin moves Charlie to the top and marks it", (await b.$$eval("#rx-private .rx-line", (ls) => ls.map((l) => l.dataset.pid))).join() === "103,101,102" && (await b.locator('#rx-private .rx-line[data-pid="103"] .rx-chip').count()) === 1);
  await b.click('#rx-private .rx-line[data-pid="102"] .rx-hide');
  check("Hide removes Bravo from the list and offers to show it again", (await b.locator("#rx-private .rx-line").count()) === 2 && /1 hidden: show/.test(await b.textContent("#rx-show-hidden")));
  const ps = await store("roxtra.servers.private");
  check("pin/hide are stored locally as ids", JSON.stringify(ps?.pinned) === '["103"]' && JSON.stringify(ps?.hidden) === '["102"]', JSON.stringify(ps));
  await b.screenshot({ path: path.join(OUT, "servers-b-full.png"), clip: { x: 0, y: 100, width: 1280, height: 900 } });
  await b.locator("#rx-servers").screenshot({ path: path.join(OUT, "servers-b-panel.png") });
  await b.reload({ waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.click('a[href="#game-instances"]');
  await b.waitForSelector("#rx-priv-btn", { timeout: 20000 });
  await b.click("#rx-priv-btn");
  await b.waitForSelector("#rx-private .rx-line", { timeout: 8000 });
  check("pin and hide survive a reload", (await b.$$eval("#rx-private .rx-line", (ls) => ls.map((l) => l.dataset.pid))).join() === "103,101" && /1 hidden/.test(await b.textContent("#rx-show-hidden")));
  await b.click("#rx-show-hidden");
  await b.click('#rx-private .rx-line[data-pid="102"] .rx-hide');
  check("Unhide brings Bravo back", (await b.locator("#rx-private .rx-line").count()) === 3 && (await store("roxtra.servers.private")).hidden.length === 0);
  await b.waitForSelector("#rx-recent", { timeout: 5000 });
  await b.click("#rx-recent-clear");
  check("Clear forgets the recent servers of this game", (await b.locator("#rx-recent").count()) === 0 && !(await store("roxtra.servers.recent"))?.[PLACE]);
  check("no page errors (part B)", errsB.length === 0, errsB.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
