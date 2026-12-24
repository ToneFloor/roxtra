// MOCK ONLY: Discovery Roulette (discover.roulette) and Simple Charts (discover.simple) on a stub /charts page (no Roblox request leaves
// the browser; get-sorts and thumbnails are answered here). Checks: banner in the page flow under the filter pills, nothing requested
// until "Open roulette", two get-sorts pages merged, chart + Top N selects, Spin shows a game from the chosen top N, Open game goes to the
// game page, Escape closes, light + dark look (no blue), clear of a stand-in chat box, Simple mode hides the title and the filter pills and
// shrinks the banner to one button, and with both settings off the module is never loaded.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-roulette.mjs
import { launchTempContext } from "./temp-profile.mjs";
import { press, soon, steps } from "./servers/mock.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-rl-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
// every ROXTRA file a page loads
const loads = []; ctx.on("request", (r) => { const u = r.url(); if (u.startsWith("chrome-extension://")) loads.push(u); });
const rouletteFiles = () => loads.filter((u) => /servers-(roulette|window)\.js/.test(u));
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const CHARTS = "https://www.roblox.com/charts?device=computer&country=us";
const page = (theme) => `<!doctype html><html><head><title>Charts</title><style>body{margin:0;font:16px Arial,sans-serif}.filter-items-container{display:flex;gap:4px}.filter-items-container>button{height:32px}body.dark-theme{background:#121215;color:#eee}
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
const picker = (p, n) => p.locator("#rx-roul .pick button[aria-haspopup=listbox]").nth(n);
/** Open one of the two menus, read its choices, take one. */
async function choose(p, n, want) {
  await press(picker(p, n));
  await press(p.getByRole("option", { name: want, exact: true }));
  await p.getByRole("option").first().waitFor({ state: "detached" });
}
async function choices(p, n) {
  await press(picker(p, n));
  await p.getByRole("option").first().waitFor();
  const all = await p.getByRole("option").allTextContents();
  await press(p.locator('[role=option][aria-selected=true]'));
  await p.getByRole("option").first().waitFor({ state: "detached" });
  return all;
}
const openWindow = async (p) => { await press(p.locator("#rx-roul-banner button")); await p.waitForSelector("#rx-roul-spin:not([disabled])", { timeout: 8000 }); };
const hit = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const step = steps(results);
try {
  let p;
  // ── default: roulette on, simple off ──
  await step("roulette, light", async () => {
  p = await open("light");
  await p.waitForSelector("#rx-roul-banner button", { timeout: 8000 });
  const placed = await soon(() => p.evaluate(() => { const b = document.getElementById("rx-roul-banner"), m = (e) => { const r = e.getBoundingClientRect(); return r.y + r.height / 2; }; return b.closest(".filter-items-container") !== null && getComputedStyle(b).position === "static" && Math.abs(m(b) - m(document.querySelector(".filter-items-container > button"))) < 3; }), Boolean);
  check("the button stands in Roblox's own row of filters, on one line with them", placed);
  check("nothing asked for before Open roulette", log.sorts.length === 0, JSON.stringify(log.sorts));
  const lightLook = await p.evaluate(() => { const b = document.getElementById("rx-roul-banner"), r = b.shadowRoot; const btn = getComputedStyle(r.querySelector("button")); return { bg: getComputedStyle(b).backgroundColor, color: btn.color, btn: btn.backgroundColor }; });
  check("light: banner uses neutral tokens (no blue)", !blue(lightLook.bg) && !blue(lightLook.color) && !blue(lightLook.btn), JSON.stringify(lightLook));
  const [br, cr] = await p.evaluate(() => ["rx-roul-banner", "chat-container"].map((id) => document.getElementById(id).getBoundingClientRect().toJSON()));
  check("banner is clear of the chat box", !hit(br, cr), JSON.stringify({ br, cr }));
  await p.screenshot({ path: path.join(OUT, "roulette-banner-light.png") });

  await openWindow(p);
  await soon(() => log.sorts.length, (n) => n >= 2); // Spin works after the first page; the second one follows by itself
  check("Open roulette reads both get-sorts pages, once", log.sorts.length === 2 && /device=computer/.test(log.sorts[0]) && /sortsPageToken=p2/.test(log.sorts[1]), JSON.stringify(log.sorts));
  await p.waitForTimeout(300);
  const opts = [await choices(p, 0), await choices(p, 1)];
  check("chart select lists the game charts", JSON.stringify(opts[0]) === JSON.stringify(["Top Trending", "Up-and-Coming"]), JSON.stringify(opts[0]));
  check("Top N select: steps below the chart length, then All", opts[1][0] === "Top 10" && opts[1].at(-1) === "All 40" && opts[1].slice(0, -1).every((t, i, a) => /^Top \d+$/.test(t) && +t.slice(4) < 40 && (!i || +t.slice(4) > +a[i - 1].slice(4))), JSON.stringify(opts[1]));
  await choose(p, 1, "Top 10");
  const goDisabled = await p.locator("#rx-roul-go").isDisabled();
  check("Open game is disabled before a spin", goDisabled);
  // written down inside the page as it happens: a slow computer may look only after the show is over
  await p.locator("#rx-roul .stage").evaluate((stage) => {
    const seen = window.__roll = { order: [], turned: false }, t0 = performance.now();
    new MutationObserver((list) => { for (const m of list) {
      if (m.type === "attributes") { if (m.target.matches(".roll > .k-ic.on")) seen.turned = true; continue; }
      for (const n of m.addedNodes) if (n.nodeType === 1 && m.target === stage) seen.order.push([n.querySelector(".rx-roul-name") ? "result" : n.querySelector(".roll") ? "dice" : "other", Math.round(performance.now() - t0)]);
    } }).observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  });
  await press(p.locator("#rx-roul-spin"));
  await p.waitForSelector("#rx-roul .rx-roul-name", { timeout: 6000 });
  const rolled = await p.evaluate(() => window.__roll), [d1, r1] = rolled.order;
  // breaks if the result comes at once, or the dice does not turn
  check("Spin rolls the dice first, the result comes after it", rolled.order.length === 2 && d1[0] === "dice" && r1[0] === "result" && r1[1] - d1[1] >= 600 && rolled.turned, JSON.stringify(rolled));
  const res = await p.$eval("#rx-roul .rx-roul-name", (a) => ({ name: a.textContent, href: a.getAttribute("href") }));
  const n = Number(/Game (\d+)/.exec(res.name)?.[1]);
  check("result comes from the Top 10 of the chosen chart", n >= 1 && n <= 10 && res.href === `/games/${n * 10}`, JSON.stringify(res));
  check("result shows the game icon", await soon(() => p.locator("#rx-roul .res img").evaluateAll((l) => l.length === 1 && l[0].naturalWidth > 0), Boolean));
  await soon(() => p.locator("#rx-roul-go").isEnabled(), Boolean);
  const modalLook = { go: await p.$eval("#rx-roul-go", (b) => getComputedStyle(b).backgroundColor), box: await p.$eval(".k-wn:has(#rx-roul) > .k-sheet", (b) => getComputedStyle(b).backgroundColor) };
  check("light: Open game is the neutral primary (not Roblox blue)", !blue(modalLook.go) && !blue(modalLook.box), JSON.stringify(modalLook));
  await p.screenshot({ path: path.join(OUT, "roulette-modal-light.png") });
  const label = await soon(() => p.locator("#rx-roul-spin").innerText(), (t) => t.trim() === "Spin again");
  check("button turns into Spin again", label.trim() === "Spin again", label);
  await choose(p, 0, "Up-and-Coming");
  check("changing the chart clears the result", await soon(() => p.locator("#rx-roul .rx-roul-name").count(), (n) => n === 0) === 0 && await p.locator("#rx-roul-go").isDisabled());
  await press(p.locator("#rx-roul-spin"));
  await p.waitForSelector("#rx-roul .rx-roul-name", { timeout: 4000 });
  const href2 = await p.$eval("#rx-roul .rx-roul-name", (a) => a.getAttribute("href"));
  await Promise.all([p.waitForURL(/\/games\/\d+/, { timeout: 8000 }), press(p.locator("#rx-roul-go"))]);
  check("Open game goes to that game's page", p.url() === "https://www.roblox.com" + href2 && /\/games\/10[1-5]0$/.test(href2), p.url());
  check("get-sorts not asked again in the visit", log.sorts.length === 2);
  });
  await p?.close();

  // ── dark + Escape ──
  await step("roulette, dark", async () => {
  p = await open("dark");
  await p.waitForSelector("#rx-roul-banner button");
  await openWindow(p);
  const dark = { bg: await p.$eval(".k-wn:has(#rx-roul) > .k-sheet", (b) => getComputedStyle(b).backgroundColor), text: await p.$eval(".k-wn:has(#rx-roul) h2", (b) => getComputedStyle(b).color), banner: await p.$eval("#rx-roul-banner", (b) => getComputedStyle(b).backgroundColor) };
  const lum = (c) => { const m = /(\d+), (\d+), (\d+)/.exec(c); return m ? (+m[1] + +m[2] + +m[3]) / 3 : -1; };
  check("dark: dark surfaces, light text, no blue", lum(dark.bg) < 80 && lum(dark.text) > 170 && !blue(dark.bg) && !blue(dark.banner), JSON.stringify(dark));
  await p.screenshot({ path: path.join(OUT, "roulette-modal-dark.png") });
  await p.keyboard.press("Escape");
  check("Escape closes the roulette", await p.locator("#rx-roul").waitFor({ state: "detached", timeout: 2500 }).then(() => true, () => false));
  });
  await p?.close();

  // ── Simple mode ──
  await step("Simple Charts", async () => {
  await setSettings({ "discover.simple": true });
  p = await open("light");
  await p.waitForSelector("#rx-roul-banner button", { timeout: 8000 }); // the title it stood under is hidden from the start
  const simple = await p.evaluate(() => { const css = (sel) => getComputedStyle(document.querySelector(sel)).display, pill = document.querySelector(".filter-items-container > button"), b = document.getElementById("rx-roul-banner").shadowRoot.querySelector("button");
    return { head: css(".games-list-header"), pills: pill.checkVisibility(), rows: css(".games-list-container"), btn: b.checkVisibility() && b.getBoundingClientRect().height }; });
  check("Simple: title and filter pills hidden, game rows stay", simple.head === "none" && !simple.pills && simple.rows !== "none", JSON.stringify(simple));
  check("Simple: the roulette button stays, in full size", simple.btn >= 30, JSON.stringify(simple));
  await p.screenshot({ path: path.join(OUT, "roulette-simple.png") });
  await setSettings({ "discover.simple": false });
  await p.waitForTimeout(300);
  check("turning Simple off live restores the page", await p.locator(".games-list-header").isVisible() && await p.locator(".filter-items-container > button").first().isVisible() && await p.locator("#rx-roul-banner button").isVisible());
  await setSettings({ "discover.roulette": false });
  await p.waitForTimeout(300);
  check("turning the roulette off live removes the banner", !(await p.$("#rx-roul-banner")));
  });
  await p?.close();

  // ── both off: module never loaded ──
  await setSettings({ "discover.simple": false, "discover.roulette": false }); // also when a part above stopped
  check("the watcher sees the roulette files while it is on", rouletteFiles().length > 0, loads.slice(0, 5).join(" "));
  loads.length = 0;
  p = await open("light");
  await p.waitForTimeout(1200);
  check("both off: no banner, no roulette module, page as Roblox made it", !(await p.$("#rx-roul-banner")) && rouletteFiles().length === 0 && await p.locator(".games-list-header").isVisible() && await p.locator(".filters-container").isVisible(), rouletteFiles().join(" "));
  await p.close();
} catch (e) { check("the script ran to its end", false, e.message); }
finally { await ctx.close(); }
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
