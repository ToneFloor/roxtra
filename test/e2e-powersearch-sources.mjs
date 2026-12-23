// Power Search extra sources (ported from RoGold's Docs / DevForum / My Games tabs): `/` Creator Docs, `?` DevForum, `~` my experiences.
// Real, logged-out, read-only queries for the two public sources (Creator Docs search API, devforum.roblox.com through the
// background worker). "~" is logged-in only, so it is MOCK ONLY here (never run against a real account).
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-powersearch-sources.mjs
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, deepQuery, searchBox, until, partsOf } from "./catalog-buying/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-pss-", {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 860 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
const CORS = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const html = (uid) => `<!doctype html><html><head>${uid ? `<meta name="user-data" data-userid="${uid}">` : ""}</head><body><div id='right-navigation-header'><div class='navbar-search'><input id='navbar-search-input'></div></div><main style='height:1500px'>stub</main></body></html>`;
// the worker's fetches are counted (and optionally answered with a 429) by wrapping its fetch: a real service worker's network is not visible to page.on("request")
await sw.evaluate(() => {
  self.__dev = { n: 0, urls: [], limited: false, creds: [] };
  const real = self.fetch.bind(self);
  self.fetch = (u, init) => {
    if (String(u).includes("devforum.roblox.com/categories.json")) { self.__dev.cats = (self.__dev.cats ?? 0) + 1; self.__dev.creds.push(init?.credentials); }
    else if (String(u).includes("devforum.roblox.com")) { self.__dev.n++; self.__dev.urls.push(String(u)); self.__dev.creds.push(init?.credentials); if (self.__dev.limited) return Promise.resolve(new Response("{}", { status: 429, headers: { "retry-after": "20" } })); }
    return real(u, init);
  };
});
const devStat = () => sw.evaluate(() => self.__dev);
const devLimit = (on) => sw.evaluate((v) => { self.__dev.limited = v; }, on);
const part = partsOf(results); // one part that stops does not end the others
try {
  await closeWelcome(ctx);
  await sw.evaluate(async () => { const k = "roxtra.settings", g = await chrome.storage.local.get(k); await chrome.storage.local.set({ [k]: { ...g[k], "search.button": true } }); }); // the button is off by default
  await ctx.addInitScript(deepQuery);
  const page = await ctx.newPage(); const errs = [];
  const box = searchBox(page), shut = async () => { await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await box.gone().catch(() => {}); };
  page.on("pageerror", (e) => { if (!/^Response from https:\/\/apis\.roblox\.com\/rotating-client-service\//.test(e.message)) errs.push(e.message); }); // that one is Roblox's own page being told "too many" by Roblox
  const reqs = [];
  page.on("request", (r) => {
    const u = r.url(); const s = /creator-resources-search-api/.test(u) ? "docs" : /universes\/v1\/search/.test(u) ? "mygames" : /groups\.roblox\.com\/v2\/users\/\d+\/groups\/roles/.test(u) ? "owned" : /devforum\.roblox\.com/.test(u) ? "devforum-page" : /omni-search|search\/items|groups\/search|usernames\/users/.test(u) ? "other" : null;
    if (s) reqs.push({ s, m: r.method(), u });
  });
  const cnt = (s, from = 0) => reqs.slice(from).filter((r) => r.s === s).length;
  const shot = (n) => page.screenshot({ path: path.join(OUT, `powersearch-src-${n}.png`) });
  const rows = () => page.$$eval("#rx-ps-list [role=option]", (els) => els.map((e) => ({ id: e.id, sel: e.getAttribute("aria-selected"), t: e.querySelector(".rx-ps-t")?.textContent ?? "", s: e.querySelector(".rx-ps-s")?.textContent ?? "", href: e.querySelector("a")?.getAttribute("href") ?? "", acts: [...e.querySelectorAll(".rx-ps-acts button")].map((b) => b.textContent) })));
  const headers = () => page.$$eval("#rx-ps-list .rx-ps-hd span", (els) => els.map((e) => e.textContent));
  const waitRows = (fn, ms = 25000) => page.waitForFunction(fn, null, { timeout: ms });
  const retype = async (q) => { await page.fill(".rx-ps-in", ""); await page.keyboard.type(q, { delay: 30 }); };

  let from, r, hd; // shared by the parts below
  await part("Creator Docs", async () => {
  // ── real, logged out: Creator Docs (/) ───────────────────────────────────────
  await page.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-ps-btn", { timeout: 15000 });
  await page.waitForTimeout(800);
  check("idle: nothing about the new sources is requested or loaded", reqs.length === 0 && (await devStat()).n === 0);
  await box.open();
  await page.keyboard.type("/", { delay: 30 });
  check("`/` alone: mode chip and a hint, no request", await page.textContent(".rx-ps-mode") === "Creator Docs" && /Creator Docs/.test(await page.textContent("#rx-ps-list")) && reqs.length === 0);
  await page.fill(".rx-ps-in", "");
  await page.waitForTimeout(300);
  const help = await page.$$eval("#rx-ps-list .chips button", (b) => b.map((x) => x.textContent));
  check("the empty-state help lists the three new prefixes", ["~my games", "/Creator Docs", "?DevForum"].every((x) => help.includes(x)), help.join("|"));
  await shot("0-help");
  from = reqs.length;
  await page.keyboard.type("/datastore", { delay: 30 });
  await waitRows(() => /Creator Docs/.test(__q("#rx-ps-list")?.textContent ?? "") && __qa("#rx-ps-list [role=option]").length >= 3);
  await page.waitForTimeout(500);
  r = await rows(), hd = await headers();
  check("`/` asks the docs API exactly once for a fast-typed word, with a POST, and nothing else", cnt("docs", from) === 1 && reqs.slice(from).length === 1 && reqs[from].m === "POST", JSON.stringify(reqs.slice(from).map((x) => x.s + x.m)));
  check("one group, Creator Docs, mode chip shows it", hd.length === 1 && hd[0] === "Creator Docs" && await page.textContent(".rx-ps-mode") === "Creator Docs", hd.join("|"));
  check("first row is the DataStore page (exact title lifted)", r[0].t === "DataStore", r.slice(0, 4).map((x) => x.t).join("|"));
  check("rows link to create.roblox.com/docs and carry a type line plus a plain-text summary", r.every((x) => /^https:\/\/create\.roblox\.com\/docs\//.test(x.href)) && /Engine API/.test(r[0].s) && !/[`\[]|Class\./.test(r[0].s), JSON.stringify(r[0]));
  check("no direct page request reached devforum", cnt("devforum-page") === 0);
  await shot("1-docs");

  // keyboard flow inside a one-group list
  await page.keyboard.press("ArrowDown"); r = await rows();
  check("ArrowDown moves the selection", r[1].sel === "true" && r[0].sel === "false");
  await page.keyboard.press("Tab"); r = await rows();
  check("Tab in a single group wraps to its first row", r[0].sel === "true");
  await page.keyboard.press("Alt+L");
  const DOC = /^https:\/\/create\.roblox\.com\/docs\/reference\/engine\/classes\/DataStore$/, copied = () => page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  await until("the copied link", async () => DOC.test(await copied()), 2000).catch(() => {});
  check("Alt+L copies the full docs link", DOC.test(await copied()));
  // cache: the same query again makes no request
  from = reqs.length; await page.fill(".rx-ps-in", ""); await page.keyboard.type("/datastore", { delay: 20 }); await page.waitForTimeout(700);
  check("same query again is served from the cache (no request)", cnt("docs", from) === 0 && (await rows()).length >= 3);

  });
  await part("DevForum", async () => {
  // ── real, logged out: DevForum (?) through the worker ────────────────────────
  // The real DevForum now and then answers "too many" or not at all, and the window says so: then wait and type it again, as a user would. Counted per try.
  let d0;
  for (let n = 1; ; n++) {
    d0 = (await devStat()).n; from = reqs.length; await retype("?datastore");
    const end = Date.now() + 30000, note = () => page.evaluate(() => __q(".rx-ps-status")?.textContent ?? ""), there = () => page.evaluate(() => /DevForum/.test(__q("#rx-ps-list")?.textContent ?? "") && __qa("#rx-ps-list [role=option]").length >= 3);
    while (!await there() && !/limiting requests|did not load/.test(await note()) && Date.now() < end) await page.waitForTimeout(100);
    if (await there()) break;
    console.log(`    no DevForum rows, try ${n}: "${await note()}"`);
    if (n === 4) throw new Error("the DevForum gave no rows in 4 tries: " + await note());
    await page.waitForTimeout(20000);
  }
  await page.waitForTimeout(500);
  r = await rows(); hd = await headers(); const st = await devStat();
  check("`?` asks the background worker exactly once; the page itself requests nothing for it", st.n - d0 === 1 && reqs.slice(from).length === 0 && cnt("devforum-page") === 0, `worker ${st.n - d0}, page ${reqs.slice(from).length}`);
  check("worker request: one search.json URL on devforum.roblox.com, no cookies sent", /^https:\/\/devforum\.roblox\.com\/search\.json\?q=datastore$/.test(st.urls.at(-1)) && st.creds.at(-1) === "omit", st.urls.at(-1) + " " + st.creds.at(-1));
  check("one group, DevForum, rows link to devforum topics", hd.length === 1 && hd[0] === "DevForum" && r.length >= 3 && r.every((x) => /^https:\/\/devforum\.roblox\.com\/t\/[\w%-]+\/\d+$/.test(x.href)), hd.join("|") + " " + (r[0]?.href ?? ""));
  check("rows carry category / age text and a snippet", /ago|just now/.test(r[0].s) && r[0].s.length > 30, r[0].s);
  check("DevForum rows offer no 'Copy ID'", !r[0].acts.includes("Copy ID") && r[0].acts.includes("Copy link"), r[0].acts.join("|"));
  await shot("2-devforum");
  // the browser would refuse a direct page read: this is why the worker route exists
  const direct = await page.evaluate(() => fetch("https://devforum.roblox.com/search.json?q=ab", { credentials: "include" }).then(() => "readable", () => "blocked"));
  check("a direct read from the page is blocked by CORS (the reason for the worker route)", direct === "blocked", direct);
  check("category names came from one categories.json request (once per worker life) and show in the rows", (await devStat()).cats === 1 && r.slice(0, 5).some((x) => !/^\d+ repl|^\d+(m|h|d|w|mo|y) ago|^just now/.test(x.s)), `cats ${(await devStat()).cats} | ${r[0].s}`);

  });
  await part("DevForum 429", async () => {
  // ── DevForum 429: cool-down, no retry storm ──────────────────────────────────
  await devLimit(true); const n1 = (await devStat()).n;
  await retype("?ratelimit test");
  await page.waitForFunction(() => /limiting requests/.test(__q(".rx-ps-status")?.textContent ?? ""), null, { timeout: 15000 });
  check("429 from the DevForum shows the quiet slow-down note", true);
  await page.keyboard.type("s", { delay: 25 }); await page.waitForTimeout(1500);
  check("during the cool-down the DevForum is not asked again", (await devStat()).n - n1 === 1, `calls ${(await devStat()).n - n1}`);
  await shot("3-devforum-429");
  await devLimit(false);
  await shut();

  });
  await part("My games, logged out", async () => {
  // ── My games (~), logged out: a polite note, no request ────────────────
  await box.open(); from = reqs.length;
  await page.keyboard.type("~obby", { delay: 30 });
  await waitRows(() => /Log in to Roblox/.test(__q("#rx-ps-list")?.textContent ?? ""), 8000);
  check("`~` logged out asks to log in and sends no request", cnt("mygames", from) === 0 && cnt("owned", from) === 0);
  await shot("4-mygames-loggedout");
  await shut();
  check("no page errors so far", errs.length === 0, errs.join(" | "));

  });
  // ── My games (~), MOCK ONLY: logged in as user 777 owning one community ─
  const mk = (id, place, name, extra = {}) => ({ id, name, description: null, isArchived: false, rootPlaceId: place, privacyType: "Public", creatorType: "User", creatorTargetId: 777, creatorName: "me", created: "2026-01-01T00:00:00Z", updated: "2026-12-01T00:00:00Z", ...extra });
  await ctx.route(/www\.roblox\.com\/charts/, (rt) => rt.fulfill({ status: 200, contentType: "text/html", body: html(777) }));
  await ctx.route(/thumbnails\.roblox\.com/, (rt) => rt.fulfill({ status: 200, headers: CORS, body: '{"data":[]}' }));
  const asked = [];
  await ctx.route(/apis\.roblox\.com\/universes\/v1\/search/, (rt) => {
    const u = new URL(rt.request().url()); asked.push(`${u.searchParams.get("CreatorType")}:${u.searchParams.get("CreatorTargetId")}:${u.searchParams.get("Search")}`);
    const group = u.searchParams.get("CreatorType") === "Group";
    const data = group ? [mk(30, 300, "Team Obby Showdown", { creatorType: "Group", creatorTargetId: 55, creatorName: "Obby Team", updated: "2026-12-14T10:00:00Z" })]
      : [mk(10, 100, "Obby Tower", { updated: "2026-12-02T00:00:00Z" }), mk(11, 101, "obby", { privacyType: "Private", updated: "2026-12-10T00:00:00Z" }), mk(12, 102, "Old Obby", { isArchived: true })];
    rt.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ data, totalResults: data.length, totalHits: data.length, nextResultIndex: null }) });
  });
  await ctx.route(/groups\.roblox\.com\/v2\/users\/777\/groups\/roles/, (rt) => rt.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ data: [{ group: { id: 55, name: "Obby Team" }, role: { rank: 255 } }, { group: { id: 56, name: "Not mine" }, role: { rank: 1 } }] }) }));
  await ctx.route(/create\.roblox\.com/, (rt) => rt.fulfill({ status: 200, contentType: "text/html", body: "<title>stub create</title>stub" }));
  await page.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-ps-btn", { timeout: 15000 });
  from = reqs.length;
  await box.open();
  await page.keyboard.type("~obby", { delay: 30 });
  await waitRows(() => /My games/.test(__q("#rx-ps-list")?.textContent ?? "") && __qa("#rx-ps-list [role=option]").length >= 3);
  await page.waitForTimeout(400);
  r = await rows(); hd = await headers();
  check("mock: ~ asks owned communities once, then user + owned community, each once", cnt("owned", from) === 1 && cnt("mygames", from) === 2 && JSON.stringify(asked) === '["User:777:obby","Group:55:obby"]', JSON.stringify(asked) + cnt("owned", from));
  check("mock: only the user's own query shape, never other sources", cnt("other", from) === 0);
  check("mock: one group, My games, exact title first then newest first, archived dropped", hd.length === 1 && hd[0] === "My games" && r.map((x) => x.t).join("|") === "obby|Team Obby Showdown|Obby Tower", r.map((x) => x.t).join("|"));
  check("mock: rows show community, privacy and age; links go to the experience", /^Private · updated/.test(r[0].s) && /^Obby Team · updated/.test(r[1].s) && r[0].href === "/games/101/obby", r.map((x) => x.s).join(" ## "));
  check("mock: every row has a Creator Hub button", r.every((x) => x.acts.includes("Creator Hub")), r[0].acts.join("|"));
  await shot("5-mygames-mock");
  await page.evaluate(() => document.querySelector('meta[name="user-data"]').remove());
  await retype("~obby");
  await waitRows(() => __q("#rx-ps-list")?.textContent.includes("Log in to Roblox"), 5000);
  check("signed-out search cannot reuse private games", !(await rows()).length);
  await page.evaluate(() => {
    const meta = document.createElement("meta");
    meta.name = "user-data"; meta.dataset.userid = "777"; document.head.append(meta);
  });
  await retype("~obby");
  await waitRows(() => __qa("#rx-ps-list [role=option]").length === 3, 5000); // signed in again: the rows are back
  // keyboard: Enter opens the game page; the Creator Hub button goes to the dashboard page of that experience
  await page.keyboard.press("ArrowDown");
  await page.locator(".rx-ps-row[aria-selected=true] .rx-ps-acts button", { hasText: "Creator Hub" }).click();
  await page.waitForURL(/create\.roblox\.com/, { waitUntil: "commit", timeout: 15000 });
  check("mock: Creator Hub opens that experience's overview page", page.url() === "https://create.roblox.com/dashboard/creations/experiences/30/overview", page.url());
  // same query again (cache) and the settings switch
  await page.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-ps-btn", { timeout: 15000 });
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "search.mygames": false, "search.docs": false, "search.devforum": false } }); });
  await page.waitForTimeout(500); from = reqs.length; const d1 = (await devStat()).n;
  await box.open();
  await page.keyboard.type("~obby", { delay: 25 }); await page.keyboard.press("Control+a"); await page.keyboard.type("/obby", { delay: 25 }); await page.keyboard.press("Control+a"); await page.keyboard.type("?obby", { delay: 25 });
  await page.waitForTimeout(1500);
  check("switches off: the three prefixes make no request at all", reqs.length === from && (await devStat()).n === d1, `${reqs.length - from} page, ${(await devStat()).n - d1} worker`);
  const help2 = await (async () => { await page.fill(".rx-ps-in", ""); await page.waitForTimeout(200); return page.$$eval("#rx-ps-list .chips button", (b) => b.map((x) => x.textContent)); })();
  check("switches off: the help no longer advertises them", !help2.some((x) => /my games|Creator Docs|DevForum/.test(x)), help2.join("|"));
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e?.stack ?? e); results.push(false); }
await ctx.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
