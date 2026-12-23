// Power Search e2e, logged out, against the real www.roblox.com public pages and public APIs (users, experiences, items,
// communities). Only read-only requests are made. Section "mock" stubs 429s and local storage.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-powersearch.mjs
import { openLive, launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, confirmOf, deepQuery, searchBox, settled, until, partsOf } from "./catalog-buying/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-ps-", {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 860 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
// Search history and bookmarks are per Roblox account (key@<id>), recently viewed items one object keyed by id. The page is the public logged-out
// /charts with a stand-in <meta name="user-data" data-userid="10"> (added below); account 77 shares the browser with data that must never show.
const ME = 10, OTHER = 77;
const getKey = (k, who = ME) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key], `${k}@${who}`);
const setKey = (k, v, who = ME) => sw.evaluate(async ([key, val]) => { await chrome.storage.local.set({ [key]: val }); }, [`${k}@${who}`, v]);
const setRaw = (k, v) => sw.evaluate(async ([key, val]) => { await chrome.storage.local.set({ [key]: val }); }, [k, v]);
const SRC = (u) => /usernames\/users/.test(u) ? "exact" : /verticalType=user/.test(u) ? "users" : /verticalType=game/.test(u) ? "games" : /search\/items\/details/.test(u) ? "items" : /groups\.roblox\.com\/v1\/groups\/search/.test(u) ? "groups" : null;
const reqs = []; const writes = []; const byRequest = new Map();
const part = partsOf(results); // one part that stops does not end the others
try {
  await closeWelcome(ctx);
  await ctx.addInitScript(deepQuery);
  const page = await ctx.newPage(); const errs = [];
  const box = searchBox(page), shut = async () => { await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await box.gone().catch(() => {}); }; // the first empties the box. It fades out: wait for that before the next look
  const clip = async (want) => { let t = ""; await until("the copied text", async () => (t = await page.evaluate(() => navigator.clipboard.readText())) === want, 2000).catch(() => {}); return t; };
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const m = document.createElement("meta"); m.setAttribute("name", "user-data"); m.dataset.userid = "10"; document.head.append(m); }));
  page.on("pageerror", (e) => { if (!/^Response from https:\/\/apis\.roblox\.com\/rotating-client-service\//.test(e.message)) errs.push(e.message); }); // that one is Roblox's own page being told "too many" by Roblox
  page.on("request", (r) => {
    const s = SRC(r.url()); if (s) { const e = { s, t: Date.now(), m: r.method(), u: r.url(), end: 0, failed: false }; reqs.push(e); byRequest.set(r, e); }
    if (/roblox\.com/.test(r.url()) && !["GET", "POST", "OPTIONS", "HEAD"].includes(r.method())) writes.push(r.method() + " " + r.url());
  });
  page.on("requestfinished", (r) => { const e = byRequest.get(r); if (e) e.end = Date.now(); });
  page.on("requestfailed", (r) => { const e = byRequest.get(r); if (e) { e.end = Date.now(); e.failed = true; } });
  // Asked again because no answer came at all for 6 s (search/sources.ts): that try is not counted, and is printed. Only that: a request dropped sooner
  // (typing on), or the same one sent while the first still runs, counts in full.
  const lost = (e) => e.failed && e.end - e.t >= 5500 && reqs.some((x) => x !== e && x.u === e.u && x.t >= e.end - 100);
  const countSince = (from) => reqs.slice(from).filter((e) => !lost(e)).reduce((a, r) => (a[r.s] = (a[r.s] ?? 0) + 1, a), {});
  const shot = (n) => page.screenshot({ path: path.join(OUT, `powersearch-${n}.png`) });
  const rows = () => page.$$eval("#rx-ps-list [role=option]", (els) => els.map((e) => ({ id: e.id, sel: e.getAttribute("aria-selected"), t: e.querySelector(".rx-ps-t")?.textContent ?? "", s: e.querySelector(".rx-ps-s")?.textContent ?? "", img: !!e.querySelector("img") })));
  const headers = () => page.$$eval("#rx-ps-list .rx-ps-hd span", (els) => els.map((e) => e.textContent));
  const waitRows = (fn, ms = 20000) => page.waitForFunction(fn, null, { timeout: ms });
  // real answers of the real site: when they stay away, say what Roblox said and what the window shows
  const said = []; page.on("response", (r) => { if (SRC(r.url())) said.push(`${r.status()} ${SRC(r.url())}`); }); page.on("requestfailed", (r) => { if (SRC(r.url())) said.push(`${r.failure()?.errorText} ${SRC(r.url())} after ${Date.now() - (reqs.findLast((x) => x.u === r.url())?.t ?? 0)} ms`); });
  const found = (fn, ms) => waitRows(fn, ms).catch(async () => { const last = reqs.slice(from).at(-1), t0 = Date.now(), alone = last?.m === "GET" ? await ctx.request.get(last.u, { timeout: 30000 }).then(async (x) => `${x.status()} after ${Date.now() - t0} ms, ${(await x.text()).length} characters`, (e) => `nothing after ${Date.now() - t0} ms: ${String(e.message).slice(0, 60)}`) : "-";
    throw new Error("No results: " + JSON.stringify({ status: await page.locator(".rx-ps-status").allInnerTexts(), sinceAsked: last ? t0 - last.t : null, sameRequestWithoutUs: alone, asked: reqs.slice(from).map((x) => x.u.slice(0, 140)), said: said.slice(-6), box: await page.inputValue(".rx-ps-in", { timeout: 1000 }).catch(() => null), focused: await page.evaluate(() => { const i = __q(".rx-ps-in"); return !!i && i.getRootNode().activeElement === i; }), hidden: await page.evaluate(() => document.visibilityState), rows: (await rows()).slice(0, 4).map((x) => x.t) })); });

  // Did a request leave the browser (Chrome says so with "ExtraInfo"), and when did Roblox start to answer? Printed at the end for every slow or lost one.
  const wire = new Map(), cdp = await ctx.newCDPSession(page); await cdp.send("Network.enable");
  const on = (what, f) => cdp.on(`Network.${what}`, (e) => { const w = wire.get(e.requestId) ?? wire.set(e.requestId, {}).get(e.requestId); f(w, e); });
  on("requestWillBeSent", (w, e) => { w.url = e.request.url; w.t = Date.now(); }); on("requestWillBeSentExtraInfo", (w) => { w.left = Date.now(); });
  on("responseReceived", (w, e) => { w.answered = Date.now(); w.status = e.response.status; w.protocol = e.response.protocol; w.reused = e.response.connectionReused; });
  on("loadingFinished", (w) => { w.end = Date.now(); }); on("loadingFailed", (w, e) => { w.end = Date.now(); w.error = e.errorText; w.blocked = e.blockedReason; });
  const slowOnes = () => { for (const w of wire.values()) { const src = w.url && SRC(w.url), ms = (x) => x ? `${x - w.t} ms` : "never"; if (src && (!w.end || w.end - w.t > 3000)) console.log(`    slow or lost: ${src} ${new URL(w.url).searchParams.get("searchQuery") ?? ""} left the browser: ${ms(w.left)}, first answer: ${ms(w.answered)}, end: ${ms(w.end)} ${w.status ?? ""} ${w.error ?? ""} ${w.blocked ?? ""} ${w.protocol ?? ""}${w.reused ? " (old connection)" : ""}`); } };

  // ── idle cost ───────────────────────────────────────────────────────────────
  await openLive(page, "https://www.roblox.com/charts");
  await page.waitForSelector(".navbar-search", { timeout: 15000 }); await page.waitForTimeout(1500);
  check("our second magnifier is off by default", await page.locator("#rx-ps-btn").count() === 0);
  await setSettings({ "search.button": true });
  await page.waitForSelector("#rx-ps-btn", { timeout: 15000 });
  await page.waitForTimeout(1200);
  check("header button mounted, right of Roblox's search box", await page.evaluate(() => document.querySelector("#rx-ps-btn")?.previousElementSibling?.classList.contains("navbar-search") === true));
  check("idle: no dialog, no dialog stylesheet, no search request", await page.locator(".rx-ps-in, #rx-ps-list").count() === 0 && await page.locator("#rx-ps-css").count() === 0 && reqs.length === 0);
  check("idle: the button has an accessible name and the shortcut hint", /Power Search/.test(await page.getAttribute("#rx-ps-btn", "aria-label") ?? "") && /Ctrl\+K/.test(await page.getAttribute("#rx-ps-btn", "title") ?? ""));

  // typing in a page input never opens it (plain keys)
  await page.focus("#navbar-search-input").catch(() => {});
  await page.keyboard.type("k/>@");
  check("plain keys typed in Roblox's own search box do not open Power Search", await box.count() === 0);
  await page.fill("#navbar-search-input", "").catch(() => {});
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(600); // that box has suggestions of its own (discover-chat): on a slow PC they were asked for before the text was gone

  let from, c, r, hd; // shared by the parts below
  // each part stands on its own: its own text in the open window
  const ready = async () => { if (!/\/charts/.test(page.url())) await openLive(page, "https://www.roblox.com/charts"); if (!await box.count()) { await page.waitForSelector("#rx-ps-btn", { timeout: 15000 }); await box.open(); } await page.fill(".rx-ps-in", ""); await page.focus(".rx-ps-in"); };
  const ask = async (text, fn) => { await ready(); from = reqs.length; await page.keyboard.type(text, { delay: 30 }); await found(fn, 45000); };
  // Roblox lets a shared build machine ask very little: an answer of 429, and only that, is replaced by a stored one of the same shape, and printed.
  const ASKS = /omni-search|search\/items\/details|groups\/search|usernames\/users/, three = (f) => [1, 2, 3].map(f);
  const STORED = { exact: () => ({ data: [{ requestedUsername: "builderman", hasVerifiedBadge: false, id: 156, name: "builderman", displayName: "builderman" }] }), users: () => ({ searchResults: [] }),
    games: (q) => ({ searchResults: three((n) => ({ contentGroupType: "Game", contents: [{ contentType: "Game", contentId: 383310974 + n, universeId: 383310974 + n, rootPlaceId: 920587237 + n, name: `${q} ${n}`, playerCount: 340, totalUpVotes: 900, totalDownVotes: 100, creatorName: "Builders", isSponsored: false, canonicalUrlPath: `/games/${920587237 + n}/x` }] })) }),
    items: (q) => ({ data: three((n) => ({ id: 1028605 + n, itemType: "Asset", name: `${q} ${n}`, creatorName: "Roblox", price: 5 })) }), groups: (q) => ({ data: three((n) => ({ id: 4 + n, name: `${q} ${n}`, memberCount: 1080275, hasVerifiedBadge: false })) }) };
  await page.route(ASKS, async (route) => { try {
    const u = new URL(route.request().url()), res = await route.fetch(), src = SRC(u.href);
    if (res.status() !== 429) return await route.fulfill({ response: res });
    console.log(`    Roblox answered 429 to ${src}: a stored answer instead`);
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true" }, body: JSON.stringify(STORED[src](u.searchParams.get("searchQuery") ?? u.searchParams.get("Keyword") ?? u.searchParams.get("keyword"))) });
  } catch { await route.abort().catch(() => {}); } });
  await part("open and empty", async () => {
  // ── open, empty state ───────────────────────────────────────────────────────
  from = reqs.length;
  await box.open();
  const win = page.getByRole("dialog", { name: "Power Search" }); // a real <dialog>: role and modality come from the browser, the name from its title
  const dlg = { role: await win.count() === 1 ? "dialog" : "", modal: String(await win.evaluate((e) => (e.closest("dialog") ?? e).matches(":modal")).catch(() => false)), label: "Power Search" };
  check("role=dialog, aria-modal, labelled", dlg.role === "dialog" && dlg.modal === "true" && !!dlg.label);
  check("input focused, combobox wired to the listbox", await page.evaluate(() => { const i = __q(".rx-ps-in"), root = i.getRootNode(); return root.activeElement === i && i.getAttribute("role") === "combobox" && i.getAttribute("aria-controls") === "rx-ps-list" && root.getElementById("rx-ps-list")?.getAttribute("role") === "listbox"; }));
  check("opening made no search request", reqs.length === from, reqs.slice(from).map((x) => x.u).join(" "));
  await page.waitForTimeout(300); await shot("0-empty");
  await shut();
  check("Esc closes", await box.count() === 0);
  await page.focus("#navbar-search-input"); await box.open(); await shut();
  check("Esc gives focus back to the box you were in", await page.evaluate(() => document.activeElement?.id === "navbar-search-input"));
  await page.evaluate(() => document.activeElement?.blur());

  });
  await part("people", async () => {
  // ── users: exact lookup first, one request per source ───────────────────────
  await ask("builderman", () => ["People", "Games", "Marketplace", "Communities"].every((g) => [...__qa("#rx-ps-list .rx-ps-hd span")].some((e) => e.textContent === g)));
  await page.waitForTimeout(1500); // thumbnails
  c = countSince(from);
  check("typing fast sent each source exactly once (debounced)", c.exact === 1 && c.users === 1 && c.games === 1 && c.items === 1 && c.groups === 1, JSON.stringify(c));
  check("the exact lookup is the only POST", reqs.slice(from).filter((r) => r.m === "POST" && !lost(r)).length === 1 && reqs.slice(from).every((r) => r.m !== "POST" || r.s === "exact"));
  r = await rows(), hd = await headers();
  check("exact user is the first row of the first group (People)", hd[0] === "People" && /^builderman/i.test(r[0].t) && /exact match/.test(r[0].s), JSON.stringify(r[0]));
  check("results grouped: users, experiences, marketplace, communities all present", ["People", "Games", "Marketplace", "Communities"].every((x) => hd.includes(x)), hd.join("|"));
  check("first row selected, aria-activedescendant points at it", r[0].sel === "true" && await page.getAttribute(".rx-ps-in", "aria-activedescendant") === r[0].id);
  check("item rows carry creator and price text", r.some((x) => /R\$|Free|Off sale|Limited/.test(x.s)));
  check("thumbnails painted", r.filter((x) => x.img).length >= 3, `${r.filter((x) => x.img).length}/${r.length}`);
  await shot("1-builderman");

  // keyboard: arrows, wrap, Tab between groups
  await page.keyboard.press("ArrowDown"); r = await rows();
  check("ArrowDown moves the selection and aria-activedescendant", r[1].sel === "true" && r[0].sel === "false" && await page.getAttribute(".rx-ps-in", "aria-activedescendant") === r[1].id);
  await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowUp"); r = await rows();
  check("ArrowUp from the top wraps to the last row", r.at(-1).sel === "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab"); r = await rows();
  const firstOfGroup2 = await page.$$eval("#rx-ps-list [role=group]", (gs) => gs[1].querySelector("[role=option]").id);
  check("Tab jumps to the first row of the next group", r.find((x) => x.sel === "true")?.id === firstOfGroup2);
  await page.keyboard.press("Shift+Tab"); r = await rows();
  check("Shift+Tab goes back to the first group", r[0].sel === "true");
  check("Tab never leaves the dialog", await page.evaluate(() => __q(".rx-ps-in").getRootNode().activeElement === __q(".rx-ps-in")));
  await page.keyboard.press("Tab"); await shot("2-second-group");

  // copy id / copy link
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Alt+C");
  check("Alt+C copies the user id", (await clip("156")) === "156");
  await until("the copy is announced", async () => await page.locator(".k-ts").filter({ hasText: "Copied" }).count() > 0, 2000).catch(() => {});
  check("copy confirmation announced", await page.locator(".k-ts").filter({ hasText: "Copied" }).count() > 0);
  await page.keyboard.press("Alt+L");
  check("Alt+L copies the full link", (await clip("https://www.roblox.com/users/156/profile")) === "https://www.roblox.com/users/156/profile");

  // Ctrl+Enter opens in a new tab and leaves the window open
  const popup = ctx.waitForEvent("page", { timeout: 15000 });
  await page.keyboard.press("Control+Enter");
  const tab = await popup; await tab.waitForLoadState("domcontentloaded").catch(() => {});
  check("Ctrl+Enter opens the user's profile in a new tab", /\/users\/156\/profile/.test(tab.url()), tab.url());
  check("window stays open after opening a tab", await box.count() === 1);
  await tab.close();

  // Enter opens in the same tab, and the search is remembered
  await page.bringToFront();
  await Promise.all([page.waitForURL(/\/users\/156\/profile/, { waitUntil: "commit", timeout: 30000 }), page.keyboard.press("Enter")]);
  check("Enter opens the selected user in this tab", /\/users\/156\/profile/.test(page.url()));
  let hist; await until("the search is saved", async () => (hist = await getKey("roxtra.searchHistory"))?.length > 0, 5000).catch(() => {});
  check("search saved to local history", hist?.[0]?.q === "builderman");

  });
  await part("recent searches", async () => {
  // ── experiences, items, communities by prefix ───────────────────────────────
  await openLive(page, "https://www.roblox.com/charts");
  await page.waitForSelector("#rx-ps-btn", { timeout: 15000 });
  await page.click("#rx-ps-btn");
  // the window is loaded when it is needed: opening is async on the first click of a page
  check("the header button opens it", !!(await page.waitForSelector(".rx-ps-in", { timeout: 3000 }).catch(() => null)));
  check("opened by the button, the box has the focus", !!(await until("focus", () => page.evaluate(() => { const i = __q(".rx-ps-in"); return !!i && i.getRootNode().activeElement === i; }), 2000).catch(() => false)));
  // empty state shows the remembered search
  await waitRows(() => __qa("#rx-ps-list [role=option]").length >= 1);
  r = await rows(); check("empty state lists recent searches", (await headers())[0] === "Recent searches" && r[0].t === "builderman");
  await shot("3-recent");
  });
  await part("experiences", async () => {
  await ask("#adopt me", () => /Games/.test(__q("#rx-ps-list")?.textContent ?? "") && __qa("#rx-ps-list [role=option]").length >= 3);
  await page.waitForTimeout(1500);
  c = countSince(from); r = await rows(); hd = await headers();
  check("# searches experiences only (one request)", JSON.stringify(c) === '{"games":1}' && hd.length === 1 && hd[0] === "Games", JSON.stringify(c) + hd);
  check("experience rows show players, likes, creator", /playing/.test(r[0].s) && /liked/.test(r[0].s), r[0].s);
  const mode = await page.textContent(".rx-ps-mode"); check("mode chip shows Games", mode === "Games");
  await shot("4-experiences");

  });
  await part("items", async () => {
  await ask("$dominus", () => /Marketplace/.test(__q("#rx-ps-list")?.textContent ?? "") && __qa("#rx-ps-list [role=option]").length >= 3);
  await page.waitForTimeout(1200);
  r = await rows(); hd = await headers();
  check("$ searches marketplace items", hd[0] === "Marketplace" && r.some((x) => /Dominus/i.test(x.t)), r.slice(0, 3).map((x) => x.t).join("|"));
  check("item request count for this query is at most one", (countSince(from).items ?? 0) <= 1, JSON.stringify(countSince(from)));
  await shot("5-items");

  });
  await part("communities", async () => {
  await ask("&pinewood", () => /Communities/.test(__q("#rx-ps-list")?.textContent ?? "") && __qa("#rx-ps-list [role=option]").length >= 2);
  r = await rows(); check("& searches communities with member counts", /members/.test(r[0].s) && /pinewood/i.test(r[0].t), r[0].t + " | " + r[0].s);

  });
  await part("local", async () => {
  await ready();
  // ── local: pages, id chooser, link paste ────────────────────────────────────
  await page.fill(".rx-ps-in", ""); from = reqs.length; await page.keyboard.type(">trad", { delay: 20 });
  await page.waitForTimeout(600);
  r = await rows();
  check("> lists pages and commands, no request", (await headers())[0] === "Pages" && r[0].t === "Trades" && reqs.length === from, r[0]?.t);
  await page.fill(".rx-ps-in", ""); await page.keyboard.type("156", { delay: 20 });
  await page.waitForTimeout(500);
  hd = await headers(); r = await rows();
  check("a pasted number offers Open by ID first", hd[0] === "Open by ID" && r.slice(0, 5).map((x) => x.t).join("|") === "Open user 156|Open game 156|Open item 156|Open bundle 156|Open community 156", r.slice(0, 5).map((x) => x.t).join("|"));
  await page.fill(".rx-ps-in", ""); from = reqs.length; await page.keyboard.insertText("https://www.roblox.com/games/920587237/Adopt-Me");
  await page.waitForTimeout(700);
  r = await rows(); check("a pasted roblox.com link needs no request", countSince(from).games === undefined && r[0].t === "Open game 920587237", r[0]?.t);
  await shot("6-id");

  });
  slowOnes(); await page.unroute(ASKS);
  // ── quick actions on the page level: no state-changing request anywhere ─────
  check("no request other than GET/POST/OPTIONS was made", writes.length === 0, writes.join(","));
  check("no page errors", errs.length === 0, errs.join(" | "));

  // ── mock: 429 handling, history off, bookmarks and recently viewed ──────────
  await openLive(page, "https://www.roblox.com/charts");
  await page.waitForSelector("#rx-ps-btn", { timeout: 15000 });
  await setRaw("roxtra.recentItems", { 10: [{ id: 21070012, type: "Asset", name: "Dominus Empyreus", price: 1, at: 5 }], 77: [{ id: 21070013, type: "Asset", name: "ZzSecret Item 77", price: 1, at: 6 }], anon: [{ id: 21070014, type: "Asset", name: "ZzSecret Anon Item", price: 1, at: 7 }] });
  // Bookmarks live in the built-in "Bookmarks" playlist (roxtra.playlists): seed that, like an account whose old bookmarks were already moved.
  // The old-key path (read in memory until the move is written) is covered by test/unit/powersearch.test.mjs and bookmarkmove.test.mjs.
  const bm = (u, place, name) => ({ version: 1, bookmarksMigrated: true, lists: [{ id: "bookmarks", name: "Bookmarks", createdAt: 1, items: [{ universeId: u, rootPlaceId: place, name, note: "", addedAt: 9 }] }] });
  await setKey("roxtra.playlists", bm(10, 920587237, "Adopt Me! (mine)"));
  await setKey("roxtra.playlists", bm(11, 920587238, "ZzSecret Game 77"), OTHER);
  await setKey("roxtra.searchHistory", [{ q: "zzsecret history 77", at: Date.now() }], OTHER);
  let limited = 0;
  await page.route(/omni-search/, (route) => { limited++; route.fulfill({ status: 429, headers: { "retry-after": "20", "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true" }, body: "{}" }); });
  await box.open();
  await page.keyboard.type("zzqq adopt", { delay: 25 });
  await page.waitForFunction(() => /limiting requests/.test(__q(".rx-ps-status")?.textContent ?? ""), null, { timeout: 15000 });
  check("429 shows the quiet slow-down note", true);
  check("the status note is a polite live region", await page.getAttribute(".rx-ps-status", "role") === "status");
  const before = limited; await page.keyboard.type("x", { delay: 25 }); await page.waitForTimeout(1200);
  // people and experiences share one address: after the first 429 the second is not even sent (0.8.0 sent both)
  check("after a 429 that source is not asked again during the cool-down (no retry storm)", limited === before && limited === 1, `omni calls ${limited}`);
  await shot("7-429");
  await page.unroute(/omni-search/);
  await page.fill(".rx-ps-in", ""); await page.keyboard.type("adopt", { delay: 25 });
  await page.waitForTimeout(500);
  hd = await headers();
  check("bookmarked experience matches locally even when Roblox search is limited", hd.includes("Bookmarked games") && (await rows()).some((x) => /Adopt Me! \(mine\)/.test(x.t)));
  await page.fill(".rx-ps-in", ""); await page.keyboard.type("domin", { delay: 25 });
  await page.waitForTimeout(500);
  check("recently viewed item matches locally", (await headers()).includes("Recently viewed") && (await rows()).some((x) => /Dominus Empyreus/.test(x.t)));
  await page.fill(".rx-ps-in", ""); await page.keyboard.type("zzsecret", { delay: 25 });
  await page.waitForTimeout(700);
  check("account 77's bookmark, recently viewed item and search, and the old anonymous entry, never match here", !(await rows()).some((x) => /zzsecret (item|game|anon|history)/i.test(x.t)) && !(await headers()).includes("Recently viewed"), JSON.stringify((await rows()).map((x) => x.t)));
  await shut();

  // history: clearable through the command, which asks first (it can't be had again), and off switch stops saving
  const kept = async () => ((await getKey("roxtra.searchHistory")) ?? []).length, sure = confirmOf(page), had = await kept();
  await box.open(); await page.keyboard.type(">clear", { delay: 20 }); await page.waitForTimeout(400);
  await page.keyboard.press("Enter"); await settled(sure.box);
  check("> clear asks first, and until the answer all is kept", /Clear your recent searches\?/.test(await sure.words()) && had > 0 && await kept() === had, `${had} -> ${await kept()}: ${await sure.words()}`);
  await sure.yes.click(); await sure.gone(); await until("the history is empty", async () => await kept() === 0, 3000).catch(() => {});
  check("> clear empties the history (account 10's only)", await kept() === 0 && (await getKey("roxtra.searchHistory", OTHER))?.[0]?.q === "zzsecret history 77");
  await shut();
  await setSettings({ "search.history": false }); await page.waitForTimeout(400);
  await box.open(); await page.keyboard.type("&nosave", { delay: 20 }); await page.waitForTimeout(300);
  // use a local page result so no network is needed
  await page.fill(".rx-ps-in", ">robux"); await page.waitForFunction(() => __q("#rx-ps-list [role=option][aria-selected=true] .rx-ps-t")?.textContent === "Get Robux", null, { timeout: 15000 });
  await page.route(/roblox\.com\/(?:[a-z-]+\/)?upgrades\/robux/, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Robux</title>" })); // only that Enter goes there is tested; the live page can take over 30 s to answer
  await page.bringToFront(); await page.waitForTimeout(400); // let the switch settle; the earlier Ctrl+Enter left its tab in front; browsers block new tabs from a background tab
  await Promise.all([page.waitForURL(/\/upgrades\/robux/, { waitUntil: "commit", timeout: 30000 }), page.keyboard.press("Enter")]); // same-tab open (a new tab is not needed to reach remember())
  await page.waitForTimeout(1500); // time enough for a save that should not come
  check("history off: nothing saved", await kept() === 0);
  await openLive(page, "https://www.roblox.com/charts"); await page.waitForSelector("#rx-ps-btn", { timeout: 15000 });

  // shortcut setting: disabled / changed
  await setSettings({ "search.history": true, "search.shortcut": "alt+k" }); await page.waitForSelector('#rx-ps-btn[title*="Alt+K"]'); // the page knows the new keys
  await page.keyboard.press("Control+K"); await page.waitForTimeout(300);
  check("shortcut changed: Ctrl+K no longer opens it", await box.count() === 0);
  await box.open(() => page.keyboard.press("Alt+K")).catch(() => {});
  check("shortcut changed: Alt+K opens it", await box.count() === 1);
  await shut();
  await setSettings({ "search.shortcut": "off" }); await page.waitForSelector('#rx-ps-btn[title="Power Search"]'); const before0 = await box.count();
  await page.keyboard.press("Alt+K"); await page.keyboard.press("Control+K"); await page.waitForTimeout(300);
  check("shortcut off: neither opens it, the button still does", await box.count() === 0, `open before the keys: ${before0}`);
  await box.open(() => page.click("#rx-ps-btn")).catch(() => {}); check("button works with shortcut off", await box.count() === 1);
  await shut();
  await setSettings({ "search.enabled": false }); await page.waitForTimeout(500);
  check("feature off: the header button is removed", await page.locator("#rx-ps-btn").count() === 0);
  await setSettings({ "search.enabled": true, "search.shortcut": "ctrl+k", "search.button": false }); await page.waitForTimeout(500);
  await box.open(() => page.keyboard.press("Control+K")).catch(() => {}); check("without the button Ctrl+K still opens it", await box.count() === 1 && await page.locator("#rx-ps-btn").count() === 0);
} catch (e) { console.log("FAIL  exception", e?.message ?? e); results.push(false); }
await ctx.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
