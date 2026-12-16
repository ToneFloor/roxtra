// Discovery tools. Everything runs against the LIVE public pages, logged out (no account, no mocks):
//   Part A  /charts : bar, lazy requests, like-ratio tooltip, sort + filter, hide, roulette (filters / bookmarks / played / hidden), playlists
//   Part B  /games/<id> : event reminders in About (going counts, local times), .ics download, local reminder, Playlist button.
//           Its events are mocked (one live, one upcoming). RX_GAME_HTML=<file> replays a saved copy of the page instead of loading it.
// Nothing here changes a Roblox account; all state is the extension's own chrome.storage.local.
// The pages are public logged-out pages, but every page gets a stand-in <meta name="user-data" data-userid="10"> so the extension sees "account 10":
// hidden games, playlists, bookmarks, reminders and playtime are per account (key@<id>). Account 77 shares the browser; its data must never apply.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-dc-")), { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const ME = 10, OTHER = 77;
const get = (k, who = ME) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key], `${k}@${who}`);
const put = (o, who = ME) => sw.evaluate(async (v) => { await chrome.storage.local.set(v); }, Object.fromEntries(Object.entries(o).map(([k, v]) => [`${k}@${who}`, v])));
const del = (k, who = ME) => sw.evaluate(async (key) => { await chrome.storage.local.remove(key); }, `${k}@${who}`);
const ignorable = (e) => /rbxcdn\.com/.test(e.stack || "");
const parseCount = (t) => { const m = /^([\d.,]+)\s*([KMB])?/i.exec(t.trim()); if (!m) return null; return Math.round(Number(m[1].replace(/,/g, "")) * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[2] || "").toUpperCase()] || 1)); };
const errs = [];
const go = async (p, url) => { for (let i = 0; ; i++) { try { return await p.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 }); } catch (e) { if (i >= 4) throw e; await new Promise((r) => setTimeout(r, 8000)); } } }; // the network here drops the odd connection
const newPage = async () => { const p = await ctx.newPage();
  await p.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const m = document.createElement("meta"); m.setAttribute("name", "user-data"); m.dataset.userid = "10"; document.head.append(m);
    const st = document.createElement("style"); st.textContent = "#navigation-container{display:none!important}"; document.head.append(st); })); p.on("pageerror", (e) => { if (!ignorable(e)) errs.push(e.message); }); p.on("dialog", (d) => d.accept()); return p; };
try {
  // ───────────── Part A: /charts ─────────────
  const a = await newPage();
  const calls = { ownSorts: 0, nativeSorts: 0, votes: 0, voteIds: 0, icons: 0, events: 0 };
  a.on("request", (r) => { const u = r.url();
    if (/explore-api\/v1\/get-sorts/.test(u)) { /cpuCores=/.test(u) ? calls.nativeSorts++ : calls.ownSorts++; }
    const v = /games\.roblox\.com\/v1\/games\/votes\?universeIds=([\d,]+)/.exec(u); if (v) { calls.votes++; calls.voteIds += v[1].split(",").length; if (v[1].split(",").length > 100) calls.votes += 1000; }
    if (/virtual-events/.test(u)) calls.events++; });
  await go(a, "https://www.roblox.com/discover");
  await a.waitForSelector("#rx-dc", { timeout: 40000 });
  await a.waitForSelector("li.game-card[data-rx-dc]", { timeout: 20000 });
  check("/discover (logged out) lands on /charts and the bar mounts", /\/charts\?/.test(a.url()), a.url());
  check("bar sits right after the Charts header", await a.evaluate(() => document.querySelector(".games-list-header")?.nextElementSibling?.id === "rx-dc"));
  const btns = await a.$$eval("#rx-dc button, #rx-dc select, #rx-dc input", (e) => e.map((x) => x.id));
  check("bar has roulette, playlists, sort, direction, filters, hidden", ["rx-dc-surprise", "rx-dc-playlists", "rx-dc-sort", "rx-dc-dir", "rx-dc-name", "rx-dc-minp", "rx-dc-minr", "rx-dc-hidden"].every((i) => btns.includes(i)), btns.join(","));
  await a.waitForTimeout(2500);
  check("lazy: the roulette's own get-sorts call is NOT made before the click", calls.ownSorts === 0, JSON.stringify(calls));
  check("votes were fetched in batches (<=100 ids each), far fewer calls than cards", calls.votes >= 1 && calls.votes < 20 && calls.voteIds >= 5, `calls=${calls.votes} ids=${calls.voteIds}`);
  const total = await a.locator("li.game-card[data-rx-dc]").count();
  const decorated = await a.locator("li.game-card .rx-dc-hidebtn").count();
  check("only cards near the screen are decorated (lazy)", decorated > 0 && decorated < total, `decorated ${decorated} of ${total}`);
  await a.waitForFunction(() => document.querySelector("li.game-card .vote-percentage-label[title*='liked']"), null, { timeout: 15000 });
  const tip = await a.$eval("li.game-card .vote-percentage-label[title*='liked']", (e) => ({ t: e.title, label: e.textContent }));
  const exact = Number(/([\d.]+)% liked/.exec(tip.t)?.[1]);
  check("like-ratio tooltip: exact one-decimal ratio consistent with Roblox's rounded-down label", Math.floor(exact) === parseInt(tip.label), `${tip.label} -> ${tip.t}`);
  await a.screenshot({ path: path.join(OUT, "dc-charts.png") });

  // sort + filter (first carousel)
  const firstList = () => a.evaluate(() => {
    const ul = document.querySelector("li.game-card").parentElement;
    return [...ul.children].filter((li) => getComputedStyle(li).display !== "none").map((li) => ({
      order: Number(li.style.order || 0), name: li.querySelector(".game-card-name")?.textContent ?? "",
      players: li.querySelector(".playing-counts-label")?.textContent ?? "", rating: li.querySelector(".vote-percentage-label")?.textContent ?? "", u: li.dataset.rxU }))
      .sort((x, y) => x.order - y.order);
  });
  const orig = await firstList();
  await a.selectOption("#rx-dc-sort", "players");
  let L = await firstList();
  let pl = L.map((x) => parseCount(x.players));
  check("sort by players, high to low", pl.length > 5 && pl.every((v, i) => i === 0 || (pl[i - 1] ?? 0) >= (v ?? 0)), pl.slice(0, 8).join(","));
  check("sorting changed the order but not the set of cards", L.map((x) => x.u).sort().join() === orig.map((x) => x.u).sort().join() && L.map((x) => x.u).join() !== orig.map((x) => x.u).join());
  await a.click("#rx-dc-dir");
  L = await firstList(); pl = L.map((x) => parseCount(x.players));
  check("direction toggle: low to high", pl.every((v, i) => i === 0 || (pl[i - 1] ?? 0) <= (v ?? 0)), pl.slice(0, 8).join(","));
  await a.selectOption("#rx-dc-sort", "rating"); await a.click("#rx-dc-dir"); // back to high to low
  await a.waitForTimeout(500);
  L = await firstList(); const rt = L.map((x) => parseInt(x.rating));
  check("sort by rating, high to low", rt.every((v, i) => i === 0 || rt[i - 1] >= v), rt.slice(0, 10).join(","));
  await a.selectOption("#rx-dc-sort", "name"); await a.click("#rx-dc-dir");
  L = await firstList();
  check("sort by name, A to Z", L.every((x, i) => i === 0 || L[i - 1].name.localeCompare(x.name, undefined, { sensitivity: "base" }) <= 0), L.slice(0, 4).map((x) => x.name).join(" | "));
  await a.selectOption("#rx-dc-sort", "default");
  L = await firstList();
  check("default restores Roblox's order and clears CSS order", L.map((x) => x.u).join() === orig.map((x) => x.u).join() && (await a.$$eval("li.game-card", (e) => e.every((x) => x.style.order === ""))));
  await a.fill("#rx-dc-minp", "50000");
  await a.waitForTimeout(400);
  L = await firstList();
  check("min players 50000 hides cards below it (from the label)", L.length > 0 && L.length < orig.length && L.every((x) => (parseCount(x.players) ?? 0) >= 50000), `${L.length}/${orig.length}`);
  check("status line says how many are filtered out", /filtered out/.test(await a.textContent("#rx-dc-status")), await a.textContent("#rx-dc-status"));
  await a.screenshot({ path: path.join(OUT, "dc-filter.png") });
  await a.fill("#rx-dc-minp", "");
  const word = orig[2].name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((w) => w.length > 2)[0] ?? orig[2].name.slice(0, 3);
  await a.fill("#rx-dc-name", word.toUpperCase());
  await a.waitForTimeout(400);
  L = await firstList();
  check("name filter is case-insensitive and keeps only matches", L.length >= 1 && L.every((x) => x.name.toLowerCase().includes(word.toLowerCase())), `"${word}" -> ${L.length}`);
  await a.fill("#rx-dc-name", "");
  await a.waitForTimeout(400);
  check("clearing the filter brings everything back", (await firstList()).length === orig.length);

  // hide
  const first = a.locator("li.game-card[data-rx-dc]").first();
  const hid = await first.getAttribute("data-rx-u");
  await first.hover();
  await first.locator(".rx-dc-hidebtn").click();
  await a.waitForFunction((u) => [...document.querySelectorAll(`li.game-card[data-rx-u="${u}"]`)].every((l) => getComputedStyle(l).display === "none"), hid, { timeout: 5000 });
  check("hide X removes the card from the page (every copy of it)", true);
  const hstore = await get("roxtra.hiddenGames");
  check("hidden list stored locally", !!hstore?.items?.[hid], JSON.stringify(hstore).slice(0, 120));
  check("button counts it", (await a.textContent("#rx-dc-hidden")) === "Hidden (1)");
  await go(a, a.url());
  await a.waitForSelector("li.game-card[data-rx-dc]", { timeout: 40000, state: "attached" });
  await a.waitForTimeout(500);
  const stillHidden = await a.evaluate((u) => { const l = [...document.querySelectorAll(`li.game-card[data-rx-u="${u}"]`)]; return l.length > 0 && l.every((x) => getComputedStyle(x).display === "none"); }, hid);
  check("still hidden after a reload", stillHidden);
  await a.click("#rx-dc-hidden");
  await a.screenshot({ path: path.join(OUT, "dc-hidden.png") });
  await a.click(".rx-dc-pop[data-rx-hid] button:has-text('Unhide')");
  await a.waitForFunction((u) => [...document.querySelectorAll(`li.game-card[data-rx-u="${u}"]`)].every((l) => getComputedStyle(l).display !== "none"), hid, { timeout: 5000 });
  check("Unhide brings it back and empties the stored list", Object.keys((await get("roxtra.hiddenGames"))?.items ?? {}).length === 0);
  await a.keyboard.press("Escape");

  // roulette
  await a.click("#rx-dc-surprise");
  await a.waitForSelector("#rx-dc-rl .rx-dc-rcard", { timeout: 30000 });
  check("roulette loads Roblox's lists once, on click", calls.ownSorts === 1, JSON.stringify(calls));
  const card = async () => a.evaluate(() => { const c = document.querySelector("#rx-dc-rl .rx-dc-rcard"); return c ? { u: c.dataset.u, name: c.querySelector("h4").textContent, meta: c.querySelector(".meta").textContent, href: c.querySelector("#rx-rl-open")?.getAttribute("href"), img: c.querySelector("img")?.getAttribute("src") ?? "" } : null; });
  const note = async () => (await a.textContent("#rx-rl-note")) ?? "";
  const reroll = async () => { const before = (await card()).u; await a.click("#rx-rl-reroll"); await a.waitForFunction((b) => document.querySelector("#rx-dc-rl .rx-dc-rcard")?.dataset.u !== b, before, { timeout: 8000 }).catch(() => {}); return card(); };
  let c0 = await card();
  check("preview shows name, players, rating, genre", !!c0.name && /playing/.test(c0.meta) && /(% liked|no votes)/.test(c0.meta) && c0.meta.split("·").length === 3, c0.meta);
  check("Open is a plain link to the game page (never auto-joins)", /^https:\/\/www\.roblox\.com\/games\/\d+$/.test(c0.href), c0.href);
  await a.waitForFunction(() => /rbxcdn/.test(document.querySelector("#rx-dc-rl .rx-dc-rcard img")?.getAttribute("src") ?? ""), null, { timeout: 15000 });
  check("icon loaded", true);
  await a.screenshot({ path: path.join(OUT, "dc-roulette.png") });
  const seenIds = new Set([c0.u]);
  for (let i = 0; i < 6; i++) seenIds.add((await reroll()).u);
  check("reroll gives different experiences (no repeat until all were shown)", seenIds.size === 7, [...seenIds].join(","));
  // min/max players: every pick must stay inside the range
  await a.fill("#rx-rl-min", "20000"); await a.fill("#rx-rl-max", "200000");
  await a.waitForFunction(() => /^\d+ of \d+/.test(document.querySelector("#rx-rl-note")?.textContent ?? ""), null, { timeout: 8000 });
  await a.waitForTimeout(900);
  let bad = 0, n = 0;
  for (let i = 0; i < 8; i++) { const c = await card(); const p = parseCount(c.meta.split("playing")[0]); n++; if (!(p >= 19950 && p <= 205000)) bad++; await reroll(); }
  check("8 picks with 20K..200K players all stay inside the range", bad === 0 && n === 8, `bad=${bad} note=${await note()}`);
  // narrow to a handful so every match can be enumerated
  await a.fill("#rx-rl-min", "150000"); await a.fill("#rx-rl-max", "");
  await a.waitForTimeout(900);
  let matches = Number(/^(\d+) of/.exec(await note())?.[1]);
  let minP = 150000;
  while ((matches > 6 || matches < 3) && minP < 3_000_000 && minP > 1000) { minP = matches > 6 ? Math.round(minP * 1.5) : Math.round(minP / 1.5); await a.fill("#rx-rl-min", String(minP)); await a.waitForTimeout(900); matches = Number(/^(\d+) of/.exec(await note())?.[1]); }
  check("found a filter with 3..6 matches to enumerate", matches >= 3 && matches <= 6, `min=${minP} matches=${matches}`);
  const all = new Set([(await card()).u]);
  for (let i = 0; i < matches - 1; i++) all.add((await reroll()).u);
  check("rerolling N times shows all N matches exactly once", all.size === matches, [...all].join(","));
  const ids = [...all];
  // skip bookmarked: bookmark all but the last
  const bmState = { version: 1, categories: [{ id: "uncategorized", name: "Uncategorized" }], bookmarks: Object.fromEntries(ids.slice(0, -1).map((u) => [u, { universeId: Number(u), rootPlaceId: 1, name: "x", categoryIds: ["uncategorized"], addedAt: 1 }])) };
  await put({ "roxtra.gameBookmarks": bmState });
  await put({ "roxtra.gameBookmarks": { version: 1, categories: [], bookmarks: { [ids[ids.length - 1]]: { universeId: Number(ids[ids.length - 1]), rootPlaceId: 1, name: "x77", categoryIds: [], addedAt: 1 } } } }, OTHER); // account 77 bookmarked the one that must stay offered
  await a.uncheck("#rx-rl-bm"); await a.waitForTimeout(900);
  check("skip-bookmarked OFF: bookmarked experiences are still offered", Number(/^(\d+) of/.exec(await note())?.[1]) === matches, await note());
  await a.check("#rx-rl-bm"); await a.waitForTimeout(900);
  const only = ids[ids.length - 1];
  check("skip-bookmarked ON: only the un-bookmarked one is left", /^1 of/.test(await note()) && (await card()).u === only, await note());
  let others = 0; for (let i = 0; i < 5; i++) { if ((await reroll()).u !== only) others++; }
  check("5 rerolls never show a bookmarked experience", others === 0);
  await put({ "roxtra.gameBookmarks": { version: 1, categories: [], bookmarks: {} } }); await del("roxtra.gameBookmarks", OTHER);
  // skip played (needs the playtime store; per account: key rx.pt.m.YYYY-MM@<id>). Account 10 played all but the last experience; account 77 played
  // the LAST one: if the other account's minutes counted, skip-played ON would leave nothing.
  const month = new Date().toISOString().slice(0, 7); const day = new Date().toISOString().slice(0, 10);
  const only0 = ids[ids.length - 1];
  await put({ [`rx.pt.m.${month}`]: { [day]: Object.fromEntries(ids.slice(0, -1).map((u) => [u, 30])) } });
  await put({ [`rx.pt.m.${month}`]: { [day]: { [only0]: 99 } } }, OTHER);
  await a.uncheck("#rx-rl-played"); await a.waitForTimeout(900);
  const offN = Number(/^(\d+) of/.exec(await note())?.[1]);
  await a.check("#rx-rl-played"); await a.waitForTimeout(900);
  const onN = /^1 of/.test(await note());
  check("skip-played ON leaves only the experience account 10 has not played (account 77's minutes do not count); OFF offers all", offN === matches && onN && (await card()).u === only0, `off=${offN} on=${await note()}`);
  check("note warns that playtime tracking is off", /Playtime tracking is off/.test(await note()));
  await del(`rx.pt.m.${month}`); await del(`rx.pt.m.${month}`, OTHER);
  // skip hidden: hide all but the last (via the store; the page picks it up through storage.onChanged)
  await put({ "roxtra.hiddenGames": { version: 1, items: Object.fromEntries(ids.slice(0, -1).map((u) => [u, { universeId: Number(u), name: "x", at: 1 }])) } });
  await put({ "roxtra.hiddenGames": { version: 1, items: { [ids[ids.length - 1]]: { universeId: Number(ids[ids.length - 1]), name: "x77", at: 1 } } } }, OTHER); // account 77 hid the last one: not hidden for account 10
  await a.waitForTimeout(400);
  await a.uncheck("#rx-rl-hid"); await a.waitForTimeout(900);
  const offH = Number(/^(\d+) of/.exec(await note())?.[1]);
  await a.check("#rx-rl-hid"); await a.waitForTimeout(900);
  check("skip-hidden ON leaves only the visible one; OFF offers all", offH === matches && /^1 of/.test(await note()) && (await card()).u === only, `off=${offH} on=${await note()}`);
  await del("roxtra.hiddenGames"); await del("roxtra.hiddenGames", OTHER);
  await a.fill("#rx-rl-min", "99999999"); await a.waitForTimeout(900);
  check("impossible filters say so instead of picking", /Nothing matches/.test((await a.textContent("#rx-rl-out")) ?? "") && (await a.locator(".rx-dc-rcard").count()) === 0);
  await a.fill("#rx-rl-min", ""); await a.waitForTimeout(900);
  check("only one Roblox lists request per page was needed (cached pool)", calls.ownSorts <= 3, JSON.stringify(calls));
  // persisted filters
  check("roulette filters are remembered", await a.evaluate(() => JSON.parse(localStorage.getItem("rx.dc.roulette")).skipPlayed === true));
  await a.click("#rx-dc-surprise"); // close

  // playlists from cards
  const cards = a.locator("li.game-card[data-rx-dc]");
  await cards.nth(0).hover();
  await cards.nth(0).locator(".rx-dc-addbtn").click();
  await a.click(".rx-dc-pop[data-rx-add] [data-rx-new]");
  await a.fill(".rx-dc-pop[data-rx-add] input[type=text]", "Weekend");
  await a.press(".rx-dc-pop[data-rx-add] input[type=text]", "Enter");
  await a.waitForSelector(".rx-dc-pop[data-rx-add] input[type=checkbox]:checked");
  check("add popover: new playlist created and the experience put in it", (await get("roxtra.playlists"))?.lists?.[0]?.items?.length === 1);
  await a.screenshot({ path: path.join(OUT, "dc-addpop.png") });
  await a.keyboard.press("Escape");
  await a.mouse.move(5, 5);
  const u1 = await cards.nth(0).getAttribute("data-rx-u");
  const second = a.locator(`li.game-card[data-rx-dc]:not([data-rx-u="${u1}"])`).first();
  await second.hover();
  await second.locator(".rx-dc-addbtn").click();
  await a.waitForSelector(".rx-dc-pop[data-rx-add] input[type=checkbox]");
  await a.check(".rx-dc-pop[data-rx-add] input[type=checkbox]");
  await a.waitForTimeout(400);
  let st = await get("roxtra.playlists");
  check("second card added to the same playlist", st.lists[0].items.length === 2 && st.lists[0].items[0].universeId === Number(u1), JSON.stringify(st.lists[0].items.map((i) => i.name)));
  await a.keyboard.press("Escape");
  check("Playlists button counts them", (await a.textContent("#rx-dc-playlists")) === "Playlists (1)");
  await a.click("#rx-dc-playlists");
  await a.waitForSelector(".rx-dc-modal .rx-dc-li");
  check("overlay lists both experiences", (await a.locator(".rx-dc-modal .rx-dc-li").count()) === 2);
  await a.waitForFunction(() => document.querySelectorAll(".rx-dc-modal .rx-dc-li img[src]").length === 2, null, { timeout: 15000 });
  check("overlay icons loaded", true);
  await a.fill(".rx-dc-modal .rx-dc-li >> nth=0 >> input", "try this one");
  await a.press(".rx-dc-modal .rx-dc-li >> nth=0 >> input", "Tab");
  await a.waitForTimeout(300);
  await a.click(".rx-dc-modal .rx-dc-li >> nth=0 >> button[title='Move down']");
  await a.waitForTimeout(300);
  st = await get("roxtra.playlists");
  check("note saved and move-down reorders the list", st.lists[0].items[1].universeId === Number(u1) && st.lists[0].items[1].note === "try this one", st.lists[0].items.map((i) => i.note).join("|"));
  await a.screenshot({ path: path.join(OUT, "dc-playlists.png") });
  const [dl] = await Promise.all([a.waitForEvent("download"), a.click("text=Export JSON")]);
  const file = path.join(os.tmpdir(), "rx-dc-export.json"); await dl.saveAs(file);
  const exp = JSON.parse(fs.readFileSync(file, "utf8"));
  check("export downloads roxtra-playlists.json with the lists", dl.suggestedFilename() === "roxtra-playlists.json" && exp.kind === "playlists" && exp.lists[0].name === "Weekend" && exp.lists[0].items.length === 2);
  await a.click("text=Delete playlist");
  await a.waitForTimeout(400);
  check("delete playlist (after confirm) empties the store", (await get("roxtra.playlists")).lists.length === 0);
  await a.setInputFiles(".rx-dc-modal input[type=file]", file);
  await a.waitForSelector(".rx-dc-modal .rx-dc-li");
  st = await get("roxtra.playlists");
  check("import restores the playlist with its notes and order", st.lists.length === 1 && st.lists[0].items.length === 2 && st.lists[0].items[1].note === "try this one");
  fs.writeFileSync(file, "{nope");
  await a.setInputFiles(".rx-dc-modal input[type=file]", file);
  await a.waitForSelector(".rx-dc-modal .rx-dc-err:not(:empty)");
  check("importing a bad file shows an error and keeps the data", /not a JSON/.test(await a.textContent(".rx-dc-modal .rx-dc-err")) && (await get("roxtra.playlists")).lists.length === 1);
  await a.keyboard.press("Escape");
  await del("roxtra.playlists");
  check("no page errors on Charts", errs.length === 0, errs.join(" | ").slice(0, 300));
  await a.close();

  // ───────────── Part B: game page events ─────────────
  const b = await newPage();
  const calls2 = { events: 0, counters: 0 };
  // Count only requests started by ROXTRA's own code (CDP initiator stack in a chrome-extension:// script): Roblox's page
  // sometimes makes the same events call itself, which must not count as ours.
  const cdp2 = await b.context().newCDPSession(b); await cdp2.send("Network.enable");
  const fromExt = (e) => JSON.stringify(e.initiator?.stack ?? {}).includes("chrome-extension://");
  cdp2.on("Network.requestWillBeSent", (e) => { if (e.initiator?.type === "preflight" || !fromExt(e)) return; const u = e.request.url; if (/virtual-events\/v1\/universes\/\d+\/virtual-events\?/.test(u)) calls2.events++; if (/rsvps\/counters/.test(u)) calls2.counters++; });
  const GAME = "https://www.roblox.com/games/920587237/Adopt-Me", html = process.env.RX_GAME_HTML;
  if (html) await b.route((u) => u.href === GAME, (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: fs.readFileSync(html, "utf8") }));
  const at = (h) => new Date(Math.floor(Date.now() / 60000) * 60000 + h * 3600e3).toISOString();
  const mock = { events: [{ id: "9001", title: "Winter Festival", eventTime: { startUtc: at(-1), endUtc: at(24) } }, { id: "9002", title: "New Year; Countdown, live", eventTime: { startUtc: at(120), endUtc: at(122) } }].map((e) => ({ ...e, subtitle: "Pets", description: "", eventStatus: "active", universeId: 383310974 })) };
  const api = (r, body) => r.fulfill({ status: r.request().method() === "OPTIONS" ? 204 : 200, headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "content-type": "application/json" }, body: r.request().method() === "OPTIONS" ? "" : JSON.stringify(body) });
  await b.route(/virtual-events\/v1\/universes\/\d+\/virtual-events\?/, (r) => api(r, { data: mock.events }));
  await b.route(/rsvps\/counters/, (r) => api(r, { counters: { going: 1234 } }));
  await b.setViewportSize({ width: 1280, height: 420 }); // Description is below the fold
  await go(b, GAME);
  await b.waitForSelector("#rx-gx-pl", { timeout: 40000 });
  await b.locator(".game-description-container").scrollIntoViewIfNeeded(); await b.waitForTimeout(2500);
  check("off by default: no Event reminders section, no request", (await b.locator("#rx-ev").count()) === 0 && calls2.events === 0, JSON.stringify(calls2));
  await sw.evaluate(async () => { const k = "roxtra.settings", g = await chrome.storage.local.get(k); await chrome.storage.local.set({ [k]: { ...(g[k] ?? {}), "events.panel": true } }); });
  await go(b, GAME);
  await b.waitForSelector("#rx-gx-pl", { timeout: 40000 });
  await b.waitForTimeout(2500);
  check("no events button, and no events request before About is reached", (await b.locator("#rx-ev-bar, #rx-ev-btn, #rx-ev").count()) === 0 && calls2.events === 0 && calls2.counters === 0, JSON.stringify(calls2));
  await b.setViewportSize({ width: 1280, height: 1000 });
  const apiEvents = await b.evaluate(async () => (await (await fetch(`https://apis.roblox.com/virtual-events/v1/universes/383310974/virtual-events?fromUtc=${encodeURIComponent(new Date().toISOString())}&test=1`)).json()).data);
  // account 77 already set a reminder on EVERY listed event; account 10 must see none of them (a leak would turn the click below into a "remove")
  await put({ "roxtra.eventReminders": { version: 1, items: Object.fromEntries(apiEvents.map((e) => [e.id, { id: e.id, universeId: 383310974, placeId: 1, title: "x77", startMs: Date.parse(e.eventTime.startUtc), endMs: null, leadMin: 15, addedAt: 1 }])) } }, OTHER);
  await b.locator(".game-description-container").scrollIntoViewIfNeeded();
  await b.waitForSelector("#rx-ev .rx-ev-row", { timeout: 20000 });
  const rows = await b.locator("#rx-ev .rx-ev-row").count();
  check("one events request; rows match the API's current and upcoming events", calls2.events === 1 && rows >= 1 && rows <= apiEvents.length, `rows=${rows} api=${apiEvents.length} calls=${JSON.stringify(calls2)}`);
  await b.waitForFunction(() => [...document.querySelectorAll("#rx-ev .rx-ev-going")].every((e) => /[\d,]+ going$/.test(e.textContent)), null, { timeout: 20000 });
  const goingTxt = await b.$$eval("#rx-ev .rx-ev-going", (e) => e.map((x) => x.textContent));
  check("every row shows a going count", goingTxt.length === rows && goingTxt.every((t) => /^ · [\d,]+ going$/.test(t)), goingTxt.join(" / "));
  check("one counters request per event", calls2.counters === rows, JSON.stringify(calls2));
  const row0 = await b.$$eval("#rx-ev .rx-ev-row", (r) => r.map((x) => ({ id: x.dataset.event, title: x.querySelector("a").textContent, live: /^Live now/.test(x.querySelector(".when").textContent), when: x.querySelector(".when").textContent, href: x.querySelector("a").getAttribute("href") })));
  const ev0 = apiEvents.find((e) => e.id === row0[0].id), next = row0.find((r) => !r.live);
  const expectLocal = await b.evaluate((iso) => new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)), apiEvents.find((e) => e.id === next.id).eventTime.startUtc);
  check("start time is shown in the browser's local time", next.when.includes(expectLocal), `${next.when}  (expected to contain ${expectLocal})`);
  check("title links to the event page; the live one says Live now", row0[0].href === `https://www.roblox.com/events/${row0[0].id}` && row0.filter((r) => r.live).length === 1, JSON.stringify(row0[0]).slice(0, 200));
  check("the section sits right under Description", await b.evaluate(() => document.querySelector(".game-description-container")?.nextElementSibling?.id === "rx-ev"));
  await b.screenshot({ path: path.join(OUT, "dc-events.png") });
  // .ics
  const [d1] = await Promise.all([b.waitForEvent("download"), b.click(`#rx-ev [data-event="${row0[0].id}"] [data-ics]`)]);
  const ifile = path.join(os.tmpdir(), "rx-dc-event.ics"); await d1.saveAs(ifile);
  const ics = fs.readFileSync(ifile, "utf8");
  const utc = (iso) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  check(".ics has the right UTC start and end", ics.includes(`DTSTART:${utc(ev0.eventTime.startUtc)}\r\n`) && ics.includes(`DTEND:${utc(ev0.eventTime.endUtc)}\r\n`) && ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"), ics.split("\r\n").slice(5, 9).join(" | "));
  const unfolded = ics.replace(/\r\n /g, "");
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  check(".ics summary is the event title, escaped", unfolded.includes(`SUMMARY:${esc(ev0.displayTitle || ev0.title)}\r\n`), (ev0.displayTitle || ev0.title));
  check(".ics file name and alarm", /^roxtra-.+\.ics$/.test(d1.suggestedFilename()) && ics.includes("TRIGGER:-PT15M"), d1.suggestedFilename());
  {
    const [d2] = await Promise.all([b.waitForEvent("download"), b.click("#rx-ev-all")]);
    await d2.saveAs(ifile);
    check("Add all to calendar: one file, one VEVENT per event", fs.readFileSync(ifile, "utf8").split("\r\n").filter((l) => l === "BEGIN:VEVENT").length === rows);
  }
  // reminders: pick an upcoming event
  const up = next;
  {
    const upEv = apiEvents.find((e) => e.id === up.id);
    await b.click(`#rx-ev [data-event="${up.id}"] [data-remind]`);
    await b.waitForFunction((id) => /Reminder on/.test(document.querySelector(`#rx-ev [data-event="${id}"] [data-remind]`)?.textContent ?? ""), up.id);
    const rem = await get("roxtra.eventReminders");
    check("reminders of account 77 are untouched and nothing is stored unscoped", Object.keys((await get("roxtra.eventReminders", OTHER))?.items ?? {}).length === apiEvents.length && (await sw.evaluate(async () => "roxtra.eventReminders" in (await chrome.storage.local.get("roxtra.eventReminders")))) === false);
    check("Remind me stores the event with remindAt = start - 15 min", rem?.items?.[up.id]?.remindAtMs === Date.parse(upEv.eventTime.startUtc) - 15 * 60000 && rem.items[up.id].leadMin === 15, JSON.stringify(rem?.items?.[up.id]));
    await b.screenshot({ path: path.join(OUT, "dc-events-remind.png") });
    await b.click(`#rx-ev [data-event="${up.id}"] [data-remind]`);
    await b.waitForTimeout(300);
    check("clicking again removes it", !(await get("roxtra.eventReminders"))?.items?.[up.id]);
  }
  const liveRow = row0.find((r) => r.live);
  check("a live event has no Remind me button", (await b.locator(`#rx-ev [data-event="${liveRow.id}"] [data-remind]`).count()) === 0);
  // add to playlist from the game page
  await b.click("#rx-gx-pl");
  await b.click(".rx-dc-pop[data-rx-add] [data-rx-new]");
  await b.fill(".rx-dc-pop[data-rx-add] input[type=text]", "From game page");
  await b.press(".rx-dc-pop[data-rx-add] input[type=text]", "Enter");
  await b.waitForSelector(".rx-dc-pop[data-rx-add] input[type=checkbox]:checked");
  st = await get("roxtra.playlists");
  check("game page add: stored with universe and root place", st.lists[0].items[0].universeId === 383310974 && st.lists[0].items[0].rootPlaceId === 920587237, JSON.stringify(st.lists[0].items[0]));
  await b.screenshot({ path: path.join(OUT, "dc-game-add.png") });
  await b.keyboard.press("Escape");
  await del("roxtra.playlists");
  // nothing to show = no section at all
  mock.events = [];
  await go(b, GAME);
  await b.waitForSelector("#rx-gx-pl", { timeout: 40000 });
  await b.locator(".game-description-container").scrollIntoViewIfNeeded(); await b.waitForTimeout(2000);
  check("no events: no section", (await b.locator("#rx-ev").count()) === 0);
  check("no page errors on the game page", errs.length === 0, errs.join(" | ").slice(0, 300));
} finally { await ctx.close(); }
const bad = results.filter((x) => !x).length;
console.log(`${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
