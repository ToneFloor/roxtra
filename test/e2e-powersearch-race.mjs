// Power Search ordering, fully mocked (no Roblox traffic): the window is a lazily imported module, opened on a fresh
// page by the header button, and the user pauses mid-word so two experience searches overlap. Whatever order the two
// responses arrive in (stale first or stale last, fast or slow), the list must end on the LAST query's results, never
// on "Nothing matches" and never on the stale query's rows. Also: results that arrive while the module is still loading.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-powersearch-race.mjs
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, deepQuery, searchBox } from "./catalog-buying/world.mjs";
import path from "node:path";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const ctx = await launchTempContext("rx-psr-", {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 860 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const CORS = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const html = "<!doctype html><html><head><meta name='user-data' data-userid='10'></head><body><div id='right-navigation-header'><div class='navbar-search'><input id='navbar-search-input'></div></div><main style='height:1500px'>stub</main></body></html>";
const games = (tag) => ({ searchResults: [{ contentGroupType: "Game", contents: [1, 2, 3, 4].map((i) => ({ contentType: "Game", rootPlaceId: 100 + i, universeId: 200 + i, name: `${tag} ${i}`, playerCount: 5, totalUpVotes: 9, totalDownVotes: 1, creatorName: "c" })) }] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await closeWelcome(ctx);
  await ctx.addInitScript(deepQuery);
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
  await sw.evaluate(async () => { const k = "roxtra.settings", g = await chrome.storage.local.get(k); await chrome.storage.local.set({ [k]: { ...g[k], "search.button": true } }); }); // the button is off by default
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.searchHistory@10": [{ q: "builderman", at: Date.now() }] }));
  await ctx.route(/www\.roblox\.com\/charts/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
  await ctx.route(/thumbnails\.roblox\.com/, (r) => r.fulfill({ status: 200, headers: CORS, body: '{"data":[]}' }));
  let delays = {}; const asked = [];
  await ctx.route(/omni-search/, async (r) => {
    const q = new URL(r.request().url()).searchParams.get("searchQuery"); asked.push(q);
    await sleep(delays[q] ?? 0);
    await r.fulfill({ status: 200, headers: CORS, body: JSON.stringify(games(q === "adopt me" ? "Final" : "Stale")) }).catch(() => {}); // aborted requests cannot be fulfilled
  });
  const cases = [
    ["single query, instant", { "adopt me": 0 }, false],
    ["single query, slow (1.2 s)", { "adopt me": 1200 }, false],
    ["overlap: stale slow, final fast", { adop: 900, "adopt me": 50 }, true],
    ["overlap: stale fast, final slow", { adop: 50, "adopt me": 900 }, true],
    ["overlap: both slow, stale last", { adop: 1500, "adopt me": 700 }, true],
  ];
  for (const [name, d, pause] of cases) {
    delays = d; asked.length = 0;
    const page = await ctx.newPage();
    await page.goto("https://www.roblox.com/charts");
    await page.waitForSelector("#rx-ps-btn");
    const box = searchBox(page), byButton = () => page.click("#rx-ps-btn");
    await box.open(byButton); // first open on this page: loads the window
    await page.waitForFunction(() => __qa("#rx-ps-list [role=option]").length >= 1);
    if (pause) { await page.keyboard.type("#adop", { delay: 30 }); await page.waitForTimeout(450); await page.keyboard.type("t me", { delay: 30 }); }
    else await page.keyboard.type("#adopt me", { delay: 30 });
    const ok = await page.waitForFunction(() => [...__qa("#rx-ps-list [role=option] .rx-ps-t")].filter((e) => /^Final \d/.test(e.textContent)).length === 4, null, { timeout: 5000 }).then(() => true, () => false);
    await page.waitForTimeout(1700); // let any stale response land
    const st = await page.evaluate(() => ({ titles: [...__qa("#rx-ps-list [role=option] .rx-ps-t")].map((e) => e.textContent), msg: __q("#rx-ps-list .rx-ps-msg")?.textContent ?? "" }));
    check(`${name}: ends on the last query's 4 rows`, ok && st.titles.length === 4 && st.titles.every((t) => /^Final/.test(t)) && !st.msg, JSON.stringify({ asked, ...st }));
    const first = await page.locator(".rx-ps-t").first().elementHandle();
    await page.keyboard.press("ArrowDown");
    check("arrow keys keep the result DOM", await first.evaluate((el) => el.isConnected));
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await box.gone();
    await box.open(byButton);
    check("empty search drops the previous results", !(await page.innerText("#rx-ps-list")).includes("Final 1"));
    await page.close();
  }
} finally { await ctx.close(); }
const fail = results.filter((x) => !x).length;
console.log(`\n${results.length - fail}/${results.length} passed`);
process.exit(fail ? 1 : 0);
