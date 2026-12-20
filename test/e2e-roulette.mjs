// MOCK ONLY: Discovery Roulette (discover.roulette) and Simple Charts (discover.simple) on a stub /charts page (no Roblox request leaves
// the browser; get-sorts and thumbnails are answered here). Checks: banner in the page flow under the filter pills, nothing requested
// until "Open roulette", two get-sorts pages merged, chart + Top N selects, Spin shows a game from the chosen top N, Open game goes to the
// game page, Escape closes, light + dark look (no blue), clear of a stand-in chat box, Simple mode hides the title and the filter pills and
// shrinks the banner to one button, and with both settings off the module is never loaded.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-rl-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const CHARTS = "https://www.roblox.com/charts?device=computer&country=us";
const page = (theme) => `<!doctype html><html><head><title>Charts</title><style>body{margin:0;font:16px Arial,sans-serif}body.dark-theme{background:#121215;color:#eee}
#chat-container{position:fixed;right:0;bottom:0;width:260px;height:48px;background:#888}</style></head>
<body class="${theme}-theme rbx-body"><div id="content" class="content"><div id="game-carousel-web-app"><div class="games-page-container"><div class="section">
<div class="games-list-header"><h1>Charts</h1></div><div><div class="filters-container"><div class="filter-items-container"><button>Computer</button><button>United States</button></div></div>
${[1, 2].map((n) => `<div class="games-list-container"><div class="game-sort-header-container"><h2>Sort ${n}</h2></div><ul class="game-cards">${[1, 2, 3].map((i) => `<li class="game-card"><div class="game-card-container"><a class="game-card-link" id="${n * 10 + i}" href="/games/${n * 100 + i}"><div class="game-card-name">Game ${n}${i}</div></a></div></li>`).join("")}</ul></div>`).join("")}
</div></div></div></div></div><div id="chat-container"></div></body></html>`;
const games = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => ({ universeId: a + i, rootPlaceId: (a + i) * 10, name: "Game " + (a + i), playerCount: 1000 * (a + i), totalUpVotes: 90, totalDownVotes: 10, isSponsored: false }));
const SORTS1 = { sorts: [{ contentType: "Filters", sortId: "filters_v5", filters: [] }, { contentType: "Games", sortId: "top-trending", sortDisplayName: "Top Trending", games: games(1, 40) }], nextSortsPageToken: "p2" };
const SORTS2 = { sorts: [{ contentType: "Games", sortId: "up-and-coming", sortDisplayName: "Up-and-Coming", games: games(101, 105) }] };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const log = { sorts: [], other: [] };
async function open(theme = "light") {
  const p = await ctx.newPage();
  await p.route(/^https:\/\/apis\.roblox\.com\/explore-api\/v1\/get-sorts/, (r) => { const u = new URL(r.request().url()); log.sorts.push(u.search);
    r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true" }, body: JSON.stringify(u.searchParams.get("sortsPageToken") === "p2" ? SORTS2 : SORTS1) }); });
  await p.route(/^https:\/\/thumbnails\.roblox\.com\//, (r) => { const ids = new URL(r.request().url()).searchParams.get("universeIds")?.split(",") ?? [];
    r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true" }, body: JSON.stringify({ data: ids.map((id) => ({ targetId: +id, state: "Completed", imageUrl: "https://tr.rbxcdn.com/x/150/150/Image/Png" })) }) }); });
  await p.route(/^https:\/\/tr\.rbxcdn\.com\//, (r) => r.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await p.route(/^https:\/\/(?!www\.|apis\.|thumbnails\.|tr\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { log.other.push(r.request().url()); r.fulfill({ status: 404, body: "{}" }); });
  await p.route("https://www.roblox.com/**", (r) => { const u = r.request().url();
    if (u.startsWith("https://www.roblox.com/charts")) return r.fulfill({ status: 200, contentType: "text/html", body: page(theme) });
    if (/\/games\/\d+/.test(u)) return r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>game</title><body class='light-theme'>game page</body>" });
    r.fulfill({ status: 404, body: "" }); });
  await p.goto(CHARTS, { waitUntil: "load" });
  return p;
}
const blue = (c) => { const m = /rgba?\((\d+), (\d+), (\d+)/.exec(c); return !!m && +m[3] > +m[1] + 60 && +m[3] > +m[2] + 30; };
const hit = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
try {
  // ── default: roulette on, simple off ──
  let p = await open("light");
  await p.waitForSelector("#rx-roul-banner", { timeout: 8000 });
  const placed = await p.evaluate(() => { const b = document.getElementById("rx-roul-banner"); return b.previousElementSibling?.classList.contains("filters-container") && getComputedStyle(b).position === "static"; });
  check("banner sits in the page flow right under the filter pills", placed);
  check("nothing asked for before Open roulette", log.sorts.length === 0, JSON.stringify(log.sorts));
  const lightLook = await p.evaluate(() => { const b = document.getElementById("rx-roul-banner"); const cs = getComputedStyle(b); return { bg: cs.backgroundColor, color: getComputedStyle(b.querySelector(".rx-roul-t")).color, btn: getComputedStyle(b.querySelector("button")).color }; });
  check("light: banner uses neutral tokens (no blue)", !blue(lightLook.bg) && !blue(lightLook.color) && !blue(lightLook.btn), JSON.stringify(lightLook));
  const [br, cr] = await p.evaluate(() => ["rx-roul-banner", "chat-container"].map((id) => document.getElementById(id).getBoundingClientRect().toJSON()));
  check("banner is clear of the chat box", !hit(br, cr), JSON.stringify({ br, cr }));
  await p.screenshot({ path: path.join(OUT, "roulette-banner-light.png") });

  await p.click("#rx-roul-banner button");
  await p.waitForSelector("#rx-roul select:not([disabled])", { timeout: 8000 });
  check("Open roulette reads both get-sorts pages, once", log.sorts.length === 2 && /device=computer/.test(log.sorts[0]) && /sortsPageToken=p2/.test(log.sorts[1]), JSON.stringify(log.sorts));
  const opts = await p.$$eval("#rx-roul select", (s) => s.map((x) => [...x.options].map((o) => o.textContent)));
  check("chart select lists the game charts", JSON.stringify(opts[0]) === JSON.stringify(["Top Trending", "Up-and-Coming"]), JSON.stringify(opts[0]));
  check("Top N select: steps below the chart length, then All", JSON.stringify(opts[1]) === JSON.stringify(["Top 10", "Top 25", "All 40"]), JSON.stringify(opts[1]));
  await p.selectOption("#rx-roul select >> nth=1", "10");
  const goDisabled = await p.$eval("#rx-roul .rx-roul-go", (b) => b.disabled);
  check("Open game is disabled before a spin", goDisabled);
  await p.click("#rx-roul .rx-roul-act button:not(.rx-roul-go)");
  const rolling = await p.$("#rx-roul .rx-roul-dice.rx-rolling");
  check("Spin rolls the dice first", !!rolling);
  await p.waitForSelector("#rx-roul .rx-roul-name", { timeout: 4000 });
  const res = await p.$eval("#rx-roul .rx-roul-name", (a) => ({ name: a.textContent, href: a.getAttribute("href") }));
  const n = Number(/Game (\d+)/.exec(res.name)?.[1]);
  check("result comes from the Top 10 of the chosen chart", n >= 1 && n <= 10 && res.href === `/games/${n * 10}`, JSON.stringify(res));
  await p.waitForTimeout(300);
  check("result shows the game icon", await p.$eval("#rx-roul .rx-roul-res", (r) => !!r.querySelector("img")));
  const modalLook = await p.evaluate(() => { const go = document.querySelector("#rx-roul .rx-roul-go"); return { go: getComputedStyle(go).backgroundColor, box: getComputedStyle(document.getElementById("rx-roul")).backgroundColor }; });
  check("light: Open game is the neutral primary (not Roblox blue)", !blue(modalLook.go) && !blue(modalLook.box), JSON.stringify(modalLook));
  await p.screenshot({ path: path.join(OUT, "roulette-modal-light.png") });
  const label = await p.$eval("#rx-roul .rx-roul-act button:not(.rx-roul-go)", (b) => b.textContent);
  check("button turns into Spin again", label === "Spin again", label);
  await p.selectOption("#rx-roul select >> nth=0", "up-and-coming");
  check("changing the chart clears the result", !(await p.$("#rx-roul .rx-roul-name")) && await p.$eval("#rx-roul .rx-roul-go", (b) => b.disabled));
  await p.click("#rx-roul .rx-roul-act button:not(.rx-roul-go)");
  await p.waitForSelector("#rx-roul .rx-roul-name", { timeout: 4000 });
  const href2 = await p.$eval("#rx-roul .rx-roul-name", (a) => a.getAttribute("href"));
  await Promise.all([p.waitForURL(/\/games\/\d+/, { timeout: 8000 }), p.click("#rx-roul .rx-roul-go")]);
  check("Open game goes to that game's page", p.url() === "https://www.roblox.com" + href2 && /\/games\/10[1-5]0$/.test(href2), p.url());
  check("get-sorts not asked again in the visit", log.sorts.length === 2);
  await p.close();

  // ── dark + Escape ──
  p = await open("dark");
  await p.waitForSelector("#rx-roul-banner");
  await p.click("#rx-roul-banner button");
  await p.waitForSelector("#rx-roul select:not([disabled])");
  const dark = await p.evaluate(() => { const b = document.getElementById("rx-roul"); return { bg: getComputedStyle(b).backgroundColor, text: getComputedStyle(b.querySelector("h2")).color, banner: getComputedStyle(document.getElementById("rx-roul-banner")).backgroundColor }; });
  const lum = (c) => { const m = /(\d+), (\d+), (\d+)/.exec(c); return m ? (+m[1] + +m[2] + +m[3]) / 3 : -1; };
  check("dark: dark surfaces, light text, no blue", lum(dark.bg) < 80 && lum(dark.text) > 170 && !blue(dark.bg) && !blue(dark.banner), JSON.stringify(dark));
  await p.screenshot({ path: path.join(OUT, "roulette-modal-dark.png") });
  await p.keyboard.press("Escape");
  await p.waitForTimeout(400);
  check("Escape closes the roulette", !(await p.$("#rx-roul-bg")));
  await p.close();

  // ── Simple mode ──
  await setSettings({ "discover.simple": true });
  p = await open("light");
  await p.waitForSelector("#rx-roul-banner.rx-roul-compact", { timeout: 8000 });
  const simple = await p.evaluate(() => ({ head: getComputedStyle(document.querySelector(".games-list-header")).display, filters: getComputedStyle(document.querySelector(".filters-container")).display,
    rows: getComputedStyle(document.querySelector(".games-list-container")).display, txt: getComputedStyle(document.querySelector("#rx-roul-banner .rx-roul-txt")).display, btn: document.querySelector("#rx-roul-banner button").getBoundingClientRect().height }));
  check("Simple: title and filter pills hidden, game rows stay", simple.head === "none" && simple.filters === "none" && simple.rows !== "none", JSON.stringify(simple));
  check("Simple: roulette shrinks to one button", simple.txt === "none" && simple.btn >= 30, JSON.stringify(simple));
  await p.screenshot({ path: path.join(OUT, "roulette-simple.png") });
  await setSettings({ "discover.simple": false });
  await p.waitForTimeout(300);
  check("turning Simple off live restores the page", await p.evaluate(() => getComputedStyle(document.querySelector(".games-list-header")).display !== "none" && !document.getElementById("rx-roul-banner").classList.contains("rx-roul-compact")));
  await setSettings({ "discover.roulette": false });
  await p.waitForTimeout(300);
  check("turning the roulette off live removes the banner", !(await p.$("#rx-roul-banner")));
  await p.close();

  // ── both off: module never loaded ──
  const loads = [];
  p = await ctx.newPage();
  p.on("request", (r) => { if (/roulette-ui\.js/.test(r.url())) loads.push(r.url()); });
  await p.close();
  p = await open("light");
  p.on("request", (r) => { if (/roulette-ui\.js/.test(r.url())) loads.push(r.url()); });
  await p.waitForTimeout(1200);
  check("both off: no banner, no roulette module, no style", !(await p.$("#rx-roul-banner")) && !(await p.$("#rx-roul-style")) && loads.length === 0);
  await p.close();
} finally { await ctx.close(); }
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
