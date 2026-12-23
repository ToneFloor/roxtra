// Group tools on a stand-in community page (test/fixtures/community.mjs) with every Roblox API stubbed: no live page load,
// no live call (Roblox rate-limits this PC). Part A: logged-out pills, hidden games, layout. Part B: member check, funds, bulk leave.
// Part C: the Communities list (pending join requests, folders and drag order; the list must stay beside the header).
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-groupextras.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { routeCommunities, listOverlapsHeader } from "./fixtures/community.mjs";
import { closeWelcome, flip, noWindow, pick, picked, press, steps, until, win } from "./communities/kit.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-gx-", { channel: "chromium", headless: true, viewport: { width: 1200, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); }; // details only for a failure: long ones pushed the FAIL line out of the report
const ORIGIN = "https://www.roblox.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after,x-csrf-token", "content-type": "application/json" };
const pre = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS" };
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx); // a covered tab draws no frames
// Rows glide and answers come late: wait for what is wanted, then the check below reads it once more.
const settle = (what, run, ms = 5000) => until(what, run, ms).catch(() => {});
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const ignorable = (m) => /rbxcdn\.com|Maximum call stack/.test(m);
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => { if (!ignorable(e.stack ?? e.message)) errs.push(e.message); });

  // Everything runs on the stand-in community page; any request not stubbed below is aborted (no live roblox.com load).
  await ctx.route(u => u.protocol !== "chrome-extension:", r => r.abort());   // the extension's own lazy modules (content/grouplist-ui.js ...) must still load
  await routeCommunities(ctx);
  let pendingCalls = 0, pendingRows = [{ id: 555, name: "Waiting Club" }];
  const rowsInOrder = () => page.$$eval(".groups-list-item:not([data-rx-row])", els => els.sort((a, b) => Number(a.style.order || 0) - Number(b.style.order || 0)).map(e => Number(/communities\/(\d+)/.exec(e.getAttribute("href"))[1])));
  const listUrl = `${ORIGIN}/communities/1200769/x`;
  const openList = async () => { await page.goto(listUrl, { waitUntil: "domcontentloaded" }); await page.waitForSelector(".groups-list-sidebar .groups-list-item", { timeout: 25000 }); };
  const href = (n) => `.groups-list-item[href^="/communities/${n}/"]`;
  const stage = steps(check, () => page); // a part that stops is a failure, and the parts after it still run
  // ── A1. stubbed APIs: created date, visits, hidden games, and the Communities list beside (not over) the header ──
  await stage("facts and hidden games", async () => {
    const game = (id, name, visits) => ({ id, name, placeVisits: visits, rootPlace: { id: id * 10 } });
    const pub = [game(1, "Zulu Obby", 1000), game(2, "alpha Tycoon", 234), game(3, "Mid Sim", 5)];
    const hid = [game(4, "Secret B", 7), game(5, "secret a", 0), game(6, "Hidden C", 9)];
    await ctx.route(/groups\.roblox\.com\/v2\/groups\?groupIds=1200769/, r => json(r, { data: [{ id: 1200769, created: "2014-10-31T12:00:00Z" }] }));
    await ctx.route(/games\.roblox\.com\/v2\/groups\/1200769\/gamesV2/, r => json(r, { data: /accessFilter=2/.test(r.request().url()) ? pub : [...hid.slice(0, 2), ...pub, hid[2]], nextPageCursor: null }));
    await page.goto(`${ORIGIN}/communities/1200769/Roblox`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".rx-gx-created", { timeout: 25000 });
    check("Communities list sits beside the group header, not on top of it", !(await listOverlapsHeader(page)));
    const created = await page.textContent(".rx-gx-created");
    check("created date from the API (Oct 31, 2014)", created.trim() === "Created Oct 31, 2014", created);
    await page.waitForSelector(".rx-gx-visits", { timeout: 25000 });
    const visitsText = await page.textContent(".rx-gx-visits");
    check("visits pill sums the public games", visitsText === "1,239 Place Visits", visitsText);
    check("no funds pill when logged out", !(await page.$(".rx-gx-funds")));
    check("folders are OFF by default and nothing Roxtra is added to the list when logged out", !(await page.$(".rx-gx-folder, .rx-gx-add, .rx-gx-pend, [data-rx-flex]")));
    check("pills and buttons sit inside Roblox's pill row", !!(await page.$(".profile-insights-container .rx-gx-visits")) && !!(await page.$(".profile-insights-container .rx-gx-hidden")) && !!(await page.$(".profile-insights-container .rx-gx-check")));
    await page.screenshot({ path: path.join(OUT, "groups-header.png") });

    await press(page.locator(".rx-gx-hidden"));
    const games = win(page);
    await games.locator("a.game").first().waitFor({ timeout: 30000 });
    const hiddenInfo = await games.locator("p.say").textContent();
    check("hidden-games count = all minus public", hiddenInfo.startsWith("3 hidden games"), hiddenInfo);
    const gameNames = () => games.locator("a.game b").allTextContents();
    check("cards shown", (await gameNames()).length === 3);
    await pick(page, games, "Sort", "Name"); await games.getByRole("button", { name: "A to Z", exact: true }).waitFor(); // names start at A without another press, and the arrow says so
    await settle("sorted by name", async () => (await gameNames())[0] === "Hidden C");
    const names = await gameNames();
    check("sort by name ascending is alphabetical, case-insensitive", JSON.stringify(names) === JSON.stringify(["Hidden C", "secret a", "Secret B"]), names.join("|"));
    await page.screenshot({ path: path.join(OUT, "groups-hidden.png") });
    await page.keyboard.press("Escape");
    await settle("the window closes", async () => (await page.locator("dialog").count()) === 0, 3000); // it fades out before it is removed
    check("Escape closes the overlay", (await page.locator("dialog").count()) === 0);
  });

  // ── B1. mocked: member check finds a clearly seeded bot ring ──────────────────────────────────
  await stage("member check", async () => {
    const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48">${inner}</svg>`;
    const IMG = {
      bot: svg(`<defs><linearGradient id="g"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="48" height="48" fill="url(#g)"/>`),
      a: svg(`<defs><linearGradient id="g" x1="1" x2="0"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="48" height="48" fill="url(#g)"/>`),
      b: svg(`<rect width="48" height="48" fill="#888"/><rect x="0" y="0" width="48" height="12" fill="#000"/><rect x="0" y="12" width="12" height="36" fill="#fff"/>`),
      c: svg(`<rect width="48" height="48" fill="#fff"/><rect x="5" y="0" width="5" height="48" fill="#000"/><rect x="16" y="0" width="5" height="48" fill="#000"/><rect x="27" y="0" width="5" height="48" fill="#000"/><rect x="38" y="0" width="5" height="48" fill="#000"/>`),
    };
    const roles = { groupId: 77, roles: [{ id: 1, name: "Guest", rank: 0 }, { id: 2, name: "Member", rank: 1 }, { id: 4, name: "Member B", rank: 1 }, { id: 3, name: "Admin", rank: 250 }] };
    const mem = (id, dn, role = 2) => ({ user: { userId: id, username: "user" + id, displayName: dn }, role: { id: role, name: role === 2 ? "Member" : "Admin", rank: role === 2 ? 1 : 250 } });
    const members = [mem(1, "xXbotXx"), mem(2, "xXbotXx"), mem(3, "xXbotXx"), mem(4, "xXbotXx"), mem(5, "xXbotXx"), mem(6, "xXbotXx"), mem(7, "Alice"), mem(8, "Bob"), mem(9, "Cara"), mem(10, "Boss", 3), { ...mem(11, "xXbotXx"), role: { id: 4, name: "Member B", rank: 1 } }];
    const imgFor = { 1: "bot", 2: "bot", 3: "bot", 4: "bot", 5: "bot", 6: "bot", 7: "a", 8: "b", 9: "c", 10: "bot", 11: "bot" };
    let memberCalls = 0;
    await page.route("https://groups.roblox.com/v1/groups/2794513/roles**", r => json(r, roles));
    await page.route("https://groups.roblox.com/v1/groups/2794513/users**", r => { memberCalls++; json(r, { previousPageCursor: null, nextPageCursor: null, data: members }); });
    await page.route("https://thumbnails.roblox.com/v1/users/avatar-headshot**", r => {
      const ids = new URL(r.request().url()).searchParams.get("userIds").split(",").map(Number);
      json(r, { data: ids.map(id => ({ targetId: id, state: "Completed", imageUrl: `https://tr.rbxcdn.com/mock/${imgFor[id]}/${id}.svg` })) });
    });
    await page.route("https://tr.rbxcdn.com/mock/**", r => { const k = /mock\/(\w+)\//.exec(r.request().url())[1]; r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/svg+xml" }, body: IMG[k] }); });
    await page.goto(`${ORIGIN}/communities/2794513/x`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".rx-gx-check", { timeout: 25000 });
    await page.waitForTimeout(500);
    check("member list not fetched before the click", memberCalls === 0);
    const writes = []; const onReq = (r) => { if ((/^(DELETE|PUT|PATCH)$/.test(r.method()) || (r.method() === "POST" && /groups\.roblox\.com/.test(r.url()) && !/\/realtime\/token/.test(r.url()))) && /roblox\.com/.test(r.url())) writes.push(r.method() + " " + r.url()); }; page.on("request", onReq);
    await press(page.locator(".rx-gx-check"));
    const members2 = win(page);
    await press(members2.getByRole("radio", { name: "Newest 100" })); await press(members2.getByRole("button", { name: "Scan", exact: true }));
    await until("the scan ends", async () => /Scanned/.test((await members2.locator("p[role=status]").textContent()) ?? ""), 20000);
    await members2.locator("[data-uid]").first().waitFor();
    const rows = await members2.locator("[data-uid]").evaluateAll(els => els.map(e => ({ uid: e.dataset.uid, score: /Score \d+/.exec(e.textContent)?.[0], why: e.textContent })));
    check("exactly the 7 seeded bots are flagged, incl. one in a second rank-1 role (not Alice/Bob/Cara, not the Admin)", rows.length === 7 && rows.every(r => [1,2,3,4,5,6,11].includes(Number(r.uid))), JSON.stringify(rows.map(r => r.uid)));
    check("score = name 7x (28) + 7 identical avatars (28) = 56", rows.every(r => r.score === "Score 56"), rows[0]?.score);
    check("reason text names both signals", /display name used by 7/.test(rows[0].why) && /near-identical to 6 others/.test(rows[0].why), rows[0].why);
    page.off("request", onReq);
    check("scan is read-only (no DELETE/PUT/PATCH, no POST to the groups API)", writes.length === 0, writes.join(","));
    await page.screenshot({ path: path.join(OUT, "groups-members-mock.png") });
    await page.keyboard.press("Escape"); await noWindow(page);
  });

  // ── B2. mocked: funds pill ───────────────────────────────────────────
  await stage("funds", async () => {
    let membership = { userRole: { role: { name: "Admin", rank: 250 } }, permissions: { groupEconomyPermissions: { spendGroupFunds: true, viewGroupPayouts: false } } };
    let fundsCalls = 0;
    await routeCommunities(page, 10); // a role needs a signed-in page: logged out, money is not even asked for
    await page.route(/groups\.roblox\.com\/v1\/groups\/1200769\/membership/, r => json(r, membership));
    await page.route(/economy\.roblox\.com\/v1\/groups\/1200769\/currency/, r => { fundsCalls++; json(r, { robux: 12345 }); });
    await page.route(/groups\.roblox\.com\/v1\/groups\/1200769\/settings/, r => json(r, { areGroupFundsVisible: false }));
    await page.goto(`${ORIGIN}/communities/1200769/x`, { waitUntil: "domcontentloaded" });
    await page.locator(".rx-gx-funds", { hasText: "(private)" }).waitFor({ timeout: 25000 }); // the balance is there first
    check("no role pill (Roblox shows the rank itself)", !(await page.$(".rx-gx-role")));
    const funds = await page.textContent(".rx-gx-funds");
    check("funds pill shows balance, marked private", funds === "R$ 12,345 (private)", funds);
    check("funds pill links to the revenue page", (await page.getAttribute(".rx-gx-funds", "href")) === "/communities/configure?id=1200769#!/revenue/summary");
    await page.screenshot({ path: path.join(OUT, "groups-role-funds.png") });
    // member without funds permission: no funds pill and no currency call
    membership = { userRole: { role: { name: "Member", rank: 1 } }, permissions: { groupEconomyPermissions: { spendGroupFunds: false, viewGroupPayouts: false } } };
    fundsCalls = 0;
    await page.goto(`${ORIGIN}/communities/1200769/x`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".rx-gx-visits", { timeout: 25000 }); await page.waitForTimeout(1200);
    check("no funds pill and no currency request without permission", !(await page.$(".rx-gx-funds")) && fundsCalls === 0);
    // settings off -> nothing injected
    await setSettings({ "groups.fundsPill": false, "groups.createdDate": false, "groups.placeVisits": false, "groups.hiddenGames": false, "groups.memberCheck": false });
    await page.goto(`${ORIGIN}/communities/1200769/x`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".profile-insights-container", { timeout: 25000 }); await page.waitForTimeout(1500);
    check("all toggles off -> no Roxtra group UI", !(await page.$(".rx-gx-funds, .rx-gx-created, .rx-gx-visits, .rx-gx-hidden, .rx-gx-check")));
    await setSettings({ "groups.fundsPill": true, "groups.createdDate": true, "groups.placeVisits": true, "groups.hiddenGames": true, "groups.memberCheck": true });
  });

  // ── C. mocked: the Communities list. Rows of the stand-in are links to /communities/101..106; account 10 is signed in ──────────
  await stage("pending and folders", async () => {
    const PEND = "https://groups.roblox.com/v1/user/groups/pending";
    await page.route(PEND, r => { pendingCalls++; json(r, { data: pendingRows }); });
    await routeCommunities(page, 10);

    // C1. pending requests only (folders still OFF)
    await setSettings({ "groups.pendingRequests": true, "groups.folders": false });
    await openList();
    await page.waitForSelector(".rx-gx-pend.groups-list-item", { timeout: 8000 });
    const pend = await page.$$eval(".rx-gx-pend", els => els.map(e => e.textContent.trim()));
    check("pending section: heading + one row naming the community, marked as pending", pend.length === 2 && pend[0] === "Pending requests" && /Waiting Club/.test(pend[1]) && !/Request pending/.test(pend[1]), pend.join("|"));
    const sep = await page.$eval(".rx-gx-pendh", e => { const c = getComputedStyle(e); return [c.marginTop, c.borderTopWidth, c.borderTopStyle, c.paddingTop].join(" "); });
    check("pending section is set apart from the list above (16px gap, 1px rule, 12px padding)", sep === "16px 1px solid 12px", sep);
    check("pending row links to the community", (await page.getAttribute(".rx-gx-pend.groups-list-item", "href")) === "/communities/555/");
    check("pending needs one call", pendingCalls === 1, String(pendingCalls));
    check("pending section is the last thing in the list", await page.$$eval(".groups-list-items-container > *", els => els.slice(-2).every(e => e.classList.contains("rx-gx-pend"))));
    check("folders OFF: no folder row, list not turned into a flex column, rows untouched", !(await page.$(".rx-gx-folder, .rx-gx-add, [data-rx-flex]")) && (await page.$$eval(".groups-list-item:not([data-rx-row])", e => e.every(x => !x.style.order && !x.hasAttribute("draggable") && !x.style.display))));
    check("Communities list still sits beside the header with the pending rows in it", !(await listOverlapsHeader(page)));
    await page.screenshot({ path: path.join(OUT, "groups-pending.png") });
    // Roblox replaces the flat rows with a nested list, leaving our fallback block behind.
    const list = page.locator(".groups-list-items-container");
    const nestRows = () => list.evaluate(el => {
      const wrap = document.createElement("div"), inner = document.createElement("div");
      wrap.className = "padding-bottom-small";
      inner.append(...el.querySelectorAll(".groups-list-item:not([data-rx-row])"));
      wrap.append(inner);
      el.append(wrap);
    });
    const inner = list.locator(".padding-bottom-small > div");
    await nestRows();
    await inner.locator("a.rx-gx-pend:last-child").waitFor();
    await list.screenshot({ path: path.join(OUT, "pending-nested.png") });
    check("only one Pending heading and link after rows move inside", await list.locator(".rx-gx-pend").count() === 2);
    await inner.evaluate(el => el.insertAdjacentHTML("beforeend", '<a class="groups-list-item" href="/communities/107/">Community 7</a>'));
    await inner.locator("a.rx-gx-pend:last-child").waitFor();
    check("Pending stays last without reordering or fetching again", await list.locator(".rx-gx-pend").count() === 2
      && (await rowsInOrder()).join() === "101,102,103,104,105,106,107" && pendingCalls === 1);
    pendingRows = [];
    await openList(); await page.waitForTimeout(1200);
    check("no pending requests -> no section at all", !(await page.$(".rx-gx-pend")));

    // C2. folders: create, drag in, collapse, reorder, saved per account
    await setSettings({ "groups.pendingRequests": false, "groups.folders": true });
    await openList();
    await page.waitForSelector(".rx-gx-add", { timeout: 8000 });
    check("folders ON: the original order is untouched until the user changes it", JSON.stringify(await rowsInOrder()) === JSON.stringify([101, 102, 103, 104, 105, 106]));
    check("the pending section is off when its option is off", !(await page.$(".rx-gx-pend")));
    await page.click(".rx-gx-add");
    await page.fill(".rx-gx-edit", "Fun"); await page.keyboard.press("Enter");
    await page.waitForSelector(".rx-gx-folder", { timeout: 4000 });
    check("new folder row shows its name and 0 communities", (await page.textContent(".rx-gx-folder .rx-gx-fname")) === "Fun" && (await page.textContent(".rx-gx-folder .rx-gx-count")) === "0");
    check("the add row comes back after creating a folder", (await page.textContent(".rx-gx-add")).trim() === "New folder" && (await page.locator(".rx-gx-add svg").count()) === 1); // the plus is an icon now
    await page.dragAndDrop(href(103), ".rx-gx-folder");
    await page.waitForFunction(() => document.querySelector(".rx-gx-folder .rx-gx-count")?.textContent === "1", null, { timeout: 4000 });
    check("dragging a community onto the folder puts it inside (indented, listed right after the folder)", await page.$eval(href(103), e => e.dataset.rxFold !== undefined));
    await settle("the row has moved to the right", () => page.evaluate(({ m, o }) => document.querySelector(m).getBoundingClientRect().left - document.querySelector(o).getBoundingClientRect().left >= 12, { m: href(103), o: href(101) }));
    const lefts = await page.evaluate(({ m, o }) => [document.querySelector(m).getBoundingClientRect().left, document.querySelector(o).getBoundingClientRect().left, getComputedStyle(document.querySelector(m)).borderLeftWidth], { m: href(103), o: href(101) });
    check("folder member row sits visibly further right (>= 12px) than a loose row, with a 2px line on its left", lefts[0] - lefts[1] >= 12 && lefts[2] === "2px", lefts.join(" "));
    const xBox = await page.$eval(".rx-gx-more", e => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
    check("the folder's own button (its menu has Delete) has a real target (>= 24px wide and tall)", xBox[0] >= 24 && xBox[1] >= 24, xBox.join("x"));
    const order1 = await page.$$eval(".groups-list-sidebar .groups-list-items-container > *:not(.rx-gx-add)", els => els.sort((a, b) => Number(a.style.order) - Number(b.style.order)).map(e => e.classList.contains("rx-gx-folder") ? "F" : Number(/communities\/(\d+)/.exec(e.getAttribute("href"))[1])));
    check("folder row, then its community, then the rest in Roblox's order", JSON.stringify(order1) === JSON.stringify([101, 102, 104, 105, 106, "F", 103]) || JSON.stringify(order1) === JSON.stringify(["F", 103, 101, 102, 104, 105, 106]), JSON.stringify(order1));
    // reorder: 106 dropped on the upper half of 101 goes right before it
    await page.dragAndDrop(href(106), href(101), { targetPosition: { x: 20, y: 2 } });
    await settle("106 is before 101", async () => { const o = await rowsInOrder(); return o.indexOf(106) === o.indexOf(101) - 1; });
    const order2 = (await rowsInOrder()).filter(id => id !== 103);
    check("drag order: 106 dropped on the top of 101 sits just before it, nothing lost", order2.indexOf(106) === order2.indexOf(101) - 1 && order2.length === 5 && new Set(order2).size === 5, order2.join(","));
    await page.click(".rx-gx-folder");
    await page.waitForFunction(sel => getComputedStyle(document.querySelector(sel)).display === "none", href(103), { timeout: 4000 });
    check("clicking the folder hides its community; the folder row stays", !!(await page.$(".rx-gx-folder:not([data-open])")));
    check("Communities list still beside the header with folders on", !(await listOverlapsHeader(page)));
    await page.screenshot({ path: path.join(OUT, "groups-folders.png") });
    // saved: a reload keeps folder, membership, order and the collapsed state
    const saved = JSON.stringify(await rowsInOrder());
    await openList(); await page.waitForSelector(".rx-gx-folder", { timeout: 8000 });
    check("reload: folder, its community, the order and the collapsed state are back", JSON.stringify(await rowsInOrder()) === saved && (await page.$eval(href(103), e => e.dataset.rxFold !== undefined && e.style.display === "none")) && (await page.textContent(".rx-gx-folder .rx-gx-count")) === "1");
    await nestRows();
    await inner.locator(".rx-gx-add").waitFor();
    check("one New folder after the move, collapsed folder and order preserved", await list.locator(".rx-gx-add").count() === 1
      && await inner.locator(".rx-gx-folder").count() === 1 && JSON.stringify(await rowsInOrder()) === saved && await page.locator(href(103)).isHidden());
    // another account on the same browser sees none of it (breaks if the saved folders are not keyed per account)
    await routeCommunities(page, 11);
    await openList(); await page.waitForSelector(".rx-gx-add", { timeout: 8000 });
    check("another account: no folders, Roblox's own order", !(await page.$(".rx-gx-folder")) && JSON.stringify(await rowsInOrder()) === JSON.stringify([101, 102, 103, 104, 105, 106]));
    await routeCommunities(page, 10);
    await openList(); await page.waitForSelector(".rx-gx-folder", { timeout: 8000 });
    // delete the folder: every community stays
    await page.hover(".rx-gx-more"); await press(page.locator(".rx-gx-more")); // it is paler until the mouse is on it
    const del = page.getByRole("menuitem", { name: /^Delete folder/ });
    await del.waitFor(); const delBox = await del.boundingBox();
    check("Delete folder in the menu has a real target (>= 24px wide and tall)", delBox.width >= 24 && delBox.height >= 24, `${delBox.width}x${delBox.height}`);
    await press(del);
    await page.waitForSelector(".rx-gx-folder", { state: "detached", timeout: 4000 });
    const left = await rowsInOrder();
    check("deleting a folder keeps all 6 communities, each once, and shows them", left.length === 6 && new Set(left).size === 6 && (await page.$$eval(".groups-list-item:not([data-rx-row])", e => e.every(x => x.style.display !== "none" && x.dataset.rxFold === undefined))), left.join(","));
    await setSettings({ "groups.folders": false, "groups.pendingRequests": true });
  });

  // ── C3. mocked: list tools (search, sort, owned first, pins, badges, funds, quick links, compact); pending requests default OFF ──
  await stage("list tools", async () => {
    await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); const v = { ...(g["roxtra.settings"] ?? {}) }; delete v["groups.pendingRequests"]; delete v["groups.listTools"]; await chrome.storage.local.set({ "roxtra.settings": v }); });
    pendingRows = [{ id: 555, name: "Waiting Club" }]; pendingCalls = 0;
    const myRoles = { data: [
      { group: { id: 101, name: "Community 1", memberCount: 7, owner: { userId: 10 } }, role: { name: "Owner", rank: 255 } },
      { group: { id: 102, name: "Community 2", memberCount: 9000 }, role: { name: "Member", rank: 1 } },
      { group: { id: 103, name: "Community 3", memberCount: 21 }, role: { name: "Admin", rank: 200 } },
      { group: { id: 104, name: "Community 4", memberCount: 28, owner: { userId: 10 } }, role: { name: "Owner", rank: 255 } },
      { group: { id: 105, name: "Community 5", memberCount: 50000 }, role: { name: "Fan", rank: 5 } },
      { group: { id: 106, name: "Community 6", memberCount: 42 }, role: { name: "Member", rank: 1 } }] };
    const fundsCalled = [];
    await page.route(/groups\.roblox\.com\/v1\/users\/10\/groups\/roles/, r => json(r, myRoles));
    await page.route(/economy\.roblox\.com\/v1\/groups\/(\d+)\/currency/, r => { const id = Number(/groups\/(\d+)\//.exec(r.request().url())[1]); fundsCalled.push(id); json(r, { robux: id === 101 ? 4321 : 7 }); });
    const tools = page.locator("#rx-gl-bar");
    const writes3 = []; const onReq3 = (r) => { if (r.method() !== "GET" && r.method() !== "OPTIONS" && /roblox\.com/.test(r.url())) writes3.push(r.method() + " " + r.url()); }; page.on("request", onReq3);
    await openList();
    await page.waitForSelector("#rx-gl-bar input", { timeout: 8000 });
    await page.waitForSelector(".rx-gl-funds", { timeout: 8000 });
    await page.waitForTimeout(500);
    check("pending requests are OFF by default: no section and no request", !(await page.$(".rx-gx-pend")) && pendingCalls === 0, String(pendingCalls));
    const meta = await page.$$eval(".groups-list-item[data-rx-gl]", els => Object.fromEntries(els.map(e => [/communities\/(\d+)/.exec(e.getAttribute("href"))[1], e.querySelector(".rx-gl-meta")?.textContent ?? ""])));
    check("rows show Owner or the role; Roblox's own member count is not repeated", /^Owner/.test(meta[101]) && meta[102] === "Member" && meta[103] === "Admin" && !/members/.test(meta[102]), JSON.stringify(meta));
    check("no duplicate owner chip where Roblox already prints '• Owned' (row 104)", !/Owner/.test(meta[104]) && /R\$ 7/.test(meta[104]), JSON.stringify(meta[104]));
    check("funds only for owned communities, on their row", JSON.stringify(fundsCalled.sort()) === "[101,104]" && /R\$ 4,321/.test(meta[101]) && !/R\$/.test(meta[102]), fundsCalled.join(","));
    check("default view keeps Roblox's order and does not touch the rows' order", JSON.stringify(await rowsInOrder()) === "[101,102,103,104,105,106]" && !(await page.$("[data-rx-flex]")));
    await page.fill("#rx-gl-bar input", "community 3");
    const vis = () => page.$$eval(".groups-list-item:not([data-rx-row])", els => els.filter(e => e.style.display !== "none").map(e => Number(/communities\/(\d+)/.exec(e.getAttribute("href"))[1])));
    await settle("one row is left", async () => JSON.stringify(await vis()) === "[103]");
    check("search matches as you type", JSON.stringify(await vis()) === "[103]" && /1 of 6 match/.test(await tools.locator("[role=status]").textContent()), JSON.stringify(await vis()));
    await page.fill("#rx-gl-bar input", "");
    await settle("every row is back", async () => (await vis()).length === 6);
    check("clearing the search shows every row again", (await vis()).length === 6);
    const ordered = (want) => settle(`order ${want}`, async () => JSON.stringify(await rowsInOrder()) === want);
    await pick(page, tools, "Sort", "Members");
    await ordered("[105,102,106,104,103,101]");
    check("sort by members: biggest first", JSON.stringify(await rowsInOrder()) === "[105,102,106,104,103,101]", JSON.stringify(await rowsInOrder()));
    await press(tools.getByRole("button", { name: "Owned first", exact: true }));
    await ordered("[104,101,105,102,106,103]");
    check("owned first, then by members", JSON.stringify(await rowsInOrder()) === "[104,101,105,102,106,103]", JSON.stringify(await rowsInOrder()));
    await page.hover(href(106)); await page.waitForTimeout(250); await page.click(`${href(106)} .rx-gl-pin`);
    await settle("106 is on top", async () => (await rowsInOrder())[0] === 106);
    check("a pinned community goes to the very top and is marked", (await rowsInOrder())[0] === 106 && await page.$eval(href(106), e => e.hasAttribute("data-rx-pin") && e.querySelector(".rx-gl-pin").getAttribute("aria-pressed") === "true"));
    const links = await page.$$eval(`${href(101)} .rx-gl-links span`, els => els.map(e => e.textContent + "=" + e.dataset.href));
    check("owned row has the four quick links", JSON.stringify(links) === JSON.stringify(["Configure=/communities/configure?id=101", "Revenue=/communities/configure?id=101#!/revenue/summary", "Members=/communities/configure?id=101#!/members", "Audit log=/communities/configure?id=101#!/auditLog"]), links.join(" "));
    check("no quick links on a community you do not own", !(await page.$(`${href(102)} .rx-gl-links`)));
    await page.hover(href(101)); await page.waitForTimeout(300);
    check("quick links show on hover", await page.$eval(`${href(101)} .rx-gl-links`, e => getComputedStyle(e).opacity === "1"));
    await press(tools.getByRole("button", { name: "Compact", exact: true }));
    await settle("compact", () => page.$eval(".groups-list-sidebar", e => e.hasAttribute("data-rx-compact")));
    check("compact mode marks the list", await page.$eval(".groups-list-sidebar", e => e.hasAttribute("data-rx-compact")));
    check("Communities list still beside the header with the tools on", !(await listOverlapsHeader(page)));
    await page.screenshot({ path: path.join(OUT, "groups-list-tools.png") });
    await openList(); await page.waitForSelector("#rx-gl-bar", { timeout: 8000 }); await page.waitForTimeout(600);
    check("reload keeps the pin, sort, owned-first and compact choices", (await rowsInOrder())[0] === 106 && (await picked(tools, "Sort")) === "Members" && (await tools.getByRole("button", { name: "Owned first", exact: true }).getAttribute("aria-pressed")) === "true" && await page.$eval(".groups-list-sidebar", e => e.hasAttribute("data-rx-compact")));
    page.off("request", onReq3);
    check("list tools send no write request", writes3.length === 0, writes3.join(","));
    await setSettings({ "groups.listTools": false });
    await openList(); await page.waitForTimeout(1500);
    check("list tools off -> no bar, no badges", !(await page.$("#rx-gl-bar, .rx-gl-meta, .rx-gl-pin")));
    await setSettings({ "groups.listTools": true });
  });

  // ── B3. mocked: bulk leave ──────────────────────────────────────────────────────────────────────
  // signed in, with the Communities list the button stands in, as on the real page
  await stage("leaving several", async () => {
    const stub = "<!doctype html><title>c</title><meta name='user-data' data-userid='10'><body class='rbx-body dark-theme' style='font:16px sans-serif'><h1>My communities (stub)</h1><div class='groups-list-sidebar' style='width:327px'><div class='groups-list-items-container'></div></div></body>";
    await page.route(`${ORIGIN}/communities`, r => r.fulfill({ status: 200, contentType: "text/html", body: stub }));
    await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
    const row = (id, name, rank, rn) => ({ group: { id, name }, role: { rank, name: rn } });
    await page.route(/groups\.roblox\.com\/v1\/users\/10\/groups\/roles/, r => json(r, { data: [row(101, "Zeta Club", 1, "Member"), row(102, "Mine", 255, "Owner"), row(103, "Beta Fans", 5, "Mod"), row(104, "Gamma Guild", 1, "Member"), row(105, "Alpha Crew", 1, "Member")] }));
    const deletes = []; let haveToken = false, tried103 = 0;
    await page.route(/groups\.roblox\.com\/v1\/groups\/(\d+)\/users\/10$/, r => {
      const req = r.request();
      if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
      if (!haveToken) { haveToken = true; return json(r, { errors: [] }, 403, { "x-csrf-token": "tok123" }); }   // csrf handshake
      const id = Number(/groups\/(\d+)\/users/.exec(req.url())[1]);
      deletes.push({ id, method: req.method(), t: Date.now(), tok: req.headers()["x-csrf-token"] });
      if (id === 103 && tried103++ === 0) return json(r, {}, 429, { "retry-after": "1" });
      if (id === 104) return json(r, { errors: [{ code: 500 }] }, 500);
      json(r, {});
    });
    // default OFF
    await page.goto(`${ORIGIN}/communities`, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
    check("bulk leave is OFF by default (no button)", !(await page.$("#rx-gx-leave")));
    await setSettings({ "groups.bulkLeave": true });
    await page.goto(`${ORIGIN}/communities`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-gx-leave button", { timeout: 8000 });
    await page.waitForTimeout(400);
    check("nothing requested before click", deletes.length === 0);
    await press(page.locator("#rx-gx-leave button"));
    const leave = page.locator("dialog[open]").first(), boxes = leave.getByRole("checkbox"), go = leave.getByRole("button", { name: "Leave selected" });
    await boxes.first().waitFor();
    const listed = await boxes.allTextContents();
    check("owned community is not listed; others A-Z", JSON.stringify(listed) === JSON.stringify(["Alpha Crew", "Beta Fans", "Gamma Guild", "Zeta Club"]), listed.join("|"));
    check("Leave button disabled with nothing selected", await go.isDisabled());
    await page.screenshot({ path: path.join(OUT, "groups-leave-list.png") });
    // pick Alpha(105), Beta(103), Gamma(104); leave Zeta(101) unselected
    for (const name of ["Alpha Crew", "Beta Fans", "Gamma Guild"]) await flip(leave, name, true, "checkbox");
    check("counter updates", (await leave.locator("span[role=status]").textContent()) === "3 of 4 selected");
    const ask = page.locator("dialog[open][role=alertdialog]"), yes = ask.getByRole("button", { name: "Leave 3 communities" });
    await press(go);
    await yes.waitFor();
    const conf = await ask.locator("li").allTextContents();
    check("confirm lists exactly the 3 chosen", JSON.stringify(conf) === JSON.stringify(["Alpha Crew (ID 105)", "Beta Fans (ID 103)", "Gamma Guild (ID 104)"]), conf.join("|"));
    await page.screenshot({ path: path.join(OUT, "groups-leave-confirm.png") });
    await press(ask.getByRole("button", { name: "Cancel" })); await page.waitForTimeout(300);
    check("Cancel -> still nothing sent, and the selection is kept", deletes.length === 0 && (await ask.count()) === 0 && (await leave.locator("[role=checkbox][aria-checked=true]").count()) === 3);
    await press(go); await press(yes); // asleep for its first half second: the click waits for it
    await leave.getByRole("button", { name: "Reload the page" }).waitFor({ timeout: 30000 });
    const res = await leave.locator("p[role=status]").textContent();
    const order = deletes.map(d => d.id);
    check("only the confirmed groups are DELETEd, in list order, 103 retried after 429", JSON.stringify(order) === JSON.stringify([105, 103, 103, 104]), order.join(","));
    check("never touched unselected 101 or owned 102", !order.includes(101) && !order.includes(102));
    check("DELETE verb with the csrf token from the handshake", deletes.every(d => d.method === "DELETE" && d.tok === "tok123"));
    const gaps = deletes.slice(1).map((d, i) => d.t - deletes[i].t);
    check("calls spaced: >=1.3s between different groups, >= retry-after (1s) between a 429 and its retry", gaps.every((g, i) => deletes[i + 1].id === deletes[i].id ? g >= 950 : g >= 1300), gaps.join(","));
    // plan decision 24: an error 500 may still have worked, so it is not called a failure, and it is never sent again (the list of calls above)
    // the sentence names nobody: the list below it does, where streamer mode can hide a name (communities/outcome.ts `afterRun`)
    check("summary: 2 of 3 left, 1 unclear, and it sends you to Roblox", res === "Left 2 of 3. 1 may or may not have worked, check them on Roblox.", res);
    const lis = await leave.locator("li").evaluateAll(e => e.map(x => `${x.lastElementChild.textContent}: ${x.firstElementChild.textContent}`));
    check("result names who left and who did not for sure", lis.length === 3 && lis.includes("Left: Alpha Crew") && lis.includes("Left: Beta Fans") && lis.includes("May have worked: Gamma Guild"), lis.join("|"));
    await page.screenshot({ path: path.join(OUT, "groups-leave-result.png") });
  });

  check("no page errors from the extension", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e.message); results.push(false); }
await ctx.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
