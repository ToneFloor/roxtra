// Discovery tools. Everything runs against the LIVE public pages, logged out (no account, no mocks):
//   Part A  /charts : bar, lazy requests, like-ratio tooltip, sort + filter, hide, playlists
//   Part B  /games/<id> : the removed Event reminders section stays gone, Playlist button.
//           Its events are mocked (one live, one upcoming), only to prove nothing asks for them. RX_GAME_HTML=<file> replays a saved copy of the page instead of loading it.
// Nothing here changes a Roblox account; all state is the extension's own chrome.storage.local.
// The pages are public logged-out pages, but every page gets a stand-in <meta name="user-data" data-userid="10"> so the extension sees "account 10":
// hidden games, playlists, bookmarks, reminders and playtime are per account (key@<id>). Account 77 shares the browser; its data must never apply.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-dc-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 }, acceptDownloads: true,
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
  // this file checks Charts' own small + and X buttons: the tile hover buttons (which replace them) have their own test, e2e-tiles.mjs
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "discover.tileButtons": false } }); });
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
  check("bar has playlists, sort, direction, filters, hidden, and no Surprise me button (roulette was cut)", !btns.includes("rx-dc-surprise") && ["rx-dc-playlists", "rx-dc-sort", "rx-dc-dir", "rx-dc-name", "rx-dc-minp", "rx-dc-minr", "rx-dc-hidden"].every((i) => btns.includes(i)), btns.join(","));
  await a.waitForTimeout(2500);
  check("no get-sorts call from ROXTRA any more (roulette cut)", calls.ownSorts === 0, JSON.stringify(calls));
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

  // block list (keyword + creator rules kept next to the hidden games; same key)
  const nm = await first.evaluate((l) => l.querySelector(".game-card-name")?.getAttribute("title") ?? "");
  // the first run of 4+ letters or digits: always a plain substring of the name, even for "Blox-Fruits" or "Pokémon" (stripping punctuation could build a word the name does not contain)
  const blockWord = nm.toLowerCase().match(/[a-z0-9]{4,}/)?.[0];
  if (blockWord) {
    await a.click("#rx-dc-hidden");
    check("Block list opens from the Hidden menu", (await a.locator("#rx-dc-blocklist").count()) === 1);
    await a.click("#rx-dc-blocklist");
    await a.fill("#rx-bl-kw", blockWord); await a.press("#rx-bl-kw", "Enter");
    const kwHid = await a.waitForFunction((u) => [...document.querySelectorAll(`li.game-card[data-rx-u="${u}"]`)].every((l) => getComputedStyle(l).display === "none"), hid, { timeout: 5000 }).then(() => true, () => false);
    check("the card whose name gave the keyword is hidden", kwHid, `word="${blockWord}" name="${nm}" stored=${JSON.stringify((await get("roxtra.hiddenGames"))?.keywords)} hideFlags=${await a.evaluate((u) => [...document.querySelectorAll(`li.game-card[data-rx-u="${u}"]`)].map((l) => l.dataset.rxHide ?? "-").join(","), hid)}`);
    check("a blocked keyword hides every card with it in the name, and is stored as a lower-case word", (await get("roxtra.hiddenGames"))?.keywords?.includes(blockWord));
    await a.fill("#rx-bl-cr", "https://evil.example/users/1/profile"); await a.press("#rx-bl-cr", "Enter");
    check("a creator that is not a roblox.com link or a plain name is refused with a message", /Paste a profile/.test((await a.textContent(".rx-dc-modal .rx-dc-err")) ?? ""));
    await a.fill("#rx-bl-cr", "https://www.roblox.com/users/156/profile"); await a.press("#rx-bl-cr", "Enter");
    await a.waitForSelector("#rx-bl-crs .rx-dc-chip");
    check("a creator link is stored by id", (await get("roxtra.hiddenGames"))?.creators?.some((c) => c.id === 156 && c.type === "User"));
    await a.screenshot({ path: path.join(OUT, "dc-blocklist.png") });
    await a.click(`#rx-bl-kws .rx-dc-chip[aria-label="Remove ${blockWord}"]`);
    await a.waitForFunction((u) => [...document.querySelectorAll(`li.game-card[data-rx-u="${u}"]`)].every((l) => getComputedStyle(l).display !== "none"), hid, { timeout: 5000 });
    check("removing the keyword brings the cards back", !(await get("roxtra.hiddenGames"))?.keywords?.includes(blockWord));
    await a.click('#rx-bl-crs .rx-dc-chip');
    await a.keyboard.press("Escape");
  }

  // playlists from cards. The built-in Bookmarks list is first in every popup and may or may not be stored yet: always address a list by NAME, never by position.
  const named = async (name) => ((await get("roxtra.playlists"))?.lists ?? []).find((l) => l.name === name);
  const cards = a.locator("li.game-card[data-rx-dc]");
  await cards.nth(0).hover();
  await cards.nth(0).locator(".rx-dc-addbtn").click();
  await a.click(".rx-dc-pop[data-rx-add] [data-rx-new]");
  await a.fill(".rx-dc-pop[data-rx-add] input[type=text]", "Weekend");
  await a.press(".rx-dc-pop[data-rx-add] input[type=text]", "Enter");
  await a.waitForSelector(".rx-dc-pop[data-rx-add] input[type=checkbox]:checked");
  check("add popover: new playlist created and the experience put in it", (await named("Weekend"))?.items?.length === 1);
  await a.screenshot({ path: path.join(OUT, "dc-addpop.png") });
  await a.keyboard.press("Escape");
  // smooth motion: a closed popover stays in the DOM (.rx-closing, pointer-events:none) for its ~200 ms fade. Wait for it to go,
  // or the selectors below find the OLD popover first, where Weekend is already ticked, and check() does nothing.
  await a.waitForSelector(".rx-dc-pop[data-rx-add]", { state: "detached", timeout: 5000 });
  await a.mouse.move(5, 5);
  const u1 = await cards.nth(0).getAttribute("data-rx-u");
  const second = a.locator(`li.game-card[data-rx-dc]:not([data-rx-u="${u1}"])`).first();
  await second.hover();
  await second.locator(".rx-dc-addbtn").click();
  await a.waitForSelector(".rx-dc-pop[data-rx-add] input[type=checkbox]");
  await a.check('.rx-dc-pop[data-rx-add] label:has(span[title="Weekend"]) input[type=checkbox]');
  await a.waitForTimeout(400);
  let st = await get("roxtra.playlists");
  let wk = st.lists.find((l) => l.name === "Weekend");
  check("second card added to the same playlist", wk.items.length === 2 && wk.items[0].universeId === Number(u1), JSON.stringify(wk.items.map((i) => i.name)));
  await a.keyboard.press("Escape");
  check("Playlists button counts them", (await a.textContent("#rx-dc-playlists")) === "Playlists (1)");
  await a.click("#rx-dc-playlists");
  await a.click('.rx-dc-modal .rx-dc-chips button:has-text("Weekend")'); // the window opens on the built-in Bookmarks list
  await a.waitForSelector(".rx-dc-modal .rx-dc-li");
  check("overlay lists both experiences", (await a.locator(".rx-dc-modal .rx-dc-li").count()) === 2);
  await a.waitForFunction(() => document.querySelectorAll(".rx-dc-modal .rx-dc-li img[src]").length === 2, null, { timeout: 15000 });
  check("overlay icons loaded", true);
  await a.fill(".rx-dc-modal .rx-dc-li >> nth=0 >> input", "try this one");
  await a.press(".rx-dc-modal .rx-dc-li >> nth=0 >> input", "Tab");
  await a.waitForTimeout(300);
  await a.click(".rx-dc-modal .rx-dc-li >> nth=0 >> button[title='Move down']");
  await a.waitForTimeout(300);
  wk = (await get("roxtra.playlists")).lists.find((l) => l.name === "Weekend");
  check("note saved and move-down reorders the list", wk.items[1].universeId === Number(u1) && wk.items[1].note === "try this one", wk.items.map((i) => i.note).join("|"));
  await a.screenshot({ path: path.join(OUT, "dc-playlists.png") });
  const [dl] = await Promise.all([a.waitForEvent("download"), a.click("text=Export JSON")]);
  const file = path.join(os.tmpdir(), "rx-dc-export.json"); await dl.saveAs(file);
  const exp = JSON.parse(fs.readFileSync(file, "utf8"));
  check("export downloads roxtra-playlists.json with the lists", dl.suggestedFilename() === "roxtra-playlists.json" && exp.kind === "playlists" && exp.lists.find((l) => l.name === "Weekend")?.items.length === 2);
  await a.click("text=Delete playlist");
  await a.waitForTimeout(400);
  check("delete playlist (after confirm) removes it from the store", !(await get("roxtra.playlists")).lists.some((l) => l.name === "Weekend"));
  await a.setInputFiles(".rx-dc-modal input[type=file]", file);
  await a.click('.rx-dc-modal .rx-dc-chips button:has-text("Weekend")');
  await a.waitForSelector(".rx-dc-modal .rx-dc-li");
  wk = (await get("roxtra.playlists")).lists.find((l) => l.name === "Weekend");
  check("import restores the playlist with its notes and order", wk?.items.length === 2 && wk.items[1].note === "try this one");
  fs.writeFileSync(file, "{nope");
  await a.setInputFiles(".rx-dc-modal input[type=file]", file);
  await a.waitForSelector(".rx-dc-modal .rx-dc-err:not(:empty)");
  check("importing a bad file shows an error and keeps the data", /not a JSON/.test(await a.textContent(".rx-dc-modal .rx-dc-err")) && (await get("roxtra.playlists")).lists.filter((l) => l.name === "Weekend").length === 1);
  await a.keyboard.press("Escape");
  await del("roxtra.playlists");
  check("no page errors on Charts", errs.length === 0, errs.join(" | ").slice(0, 300));
  await a.close();

  // ───────────── Part B: game page (events are gone, playlist button) ─────────────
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
  check("Event reminders section is gone: nothing added to About, no events request", (await b.locator("#rx-ev").count()) === 0 && calls2.events === 0, JSON.stringify(calls2));
  // add to playlist from the game page
  await b.click("#rx-gx-pl");
  await b.click(".rx-dc-pop[data-rx-add] [data-rx-new]");
  await b.fill(".rx-dc-pop[data-rx-add] input[type=text]", "From game page");
  await b.press(".rx-dc-pop[data-rx-add] input[type=text]", "Enter");
  await b.waitForSelector(".rx-dc-pop[data-rx-add] input[type=checkbox]:checked");
  st = await get("roxtra.playlists");
  const gp = st.lists.find((l) => l.name === "From game page")?.items?.[0];
  check("game page add: stored with universe and root place", gp?.universeId === 383310974 && gp.rootPlaceId === 920587237, JSON.stringify(gp));
  await b.screenshot({ path: path.join(OUT, "dc-game-add.png") });
  await b.keyboard.press("Escape");
  await del("roxtra.playlists");
  check("no page errors on the game page", errs.length === 0, errs.join(" | ").slice(0, 300));
} finally { await ctx.close(); }
const bad = results.filter((x) => !x).length;
console.log(`${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
