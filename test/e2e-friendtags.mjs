// Mocked-API test for tags + categories in the friend REQUESTS panel (the floating panel only has the Requests view now: its Friends and Categories
// tabs and `tags.panel` were removed in WP3; pins and categories are edited on Roblox's own grid, see e2e-friendcat.mjs). Every Roblox call is stubbed: nothing real is touched.
// (The real-data signals are proven separately in test/e2e-usertags.mjs.)
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-ft-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after,x-csrf-token", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const clearStore = (keys) => sw.evaluate((k) => chrome.storage.local.remove(k), keys);
const getStore = (k) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key] ?? null, k);
const DAY = 86_400_000, now = Date.now();

// ── mock world ──
const F = (id) => ({ id, name: "f" + id, displayName: "f" + id });
const friendsAll = Array.from({ length: 130 }, (_, i) => F(1001 + i));
const STAFF_PAGES = { "": { rows: [[1005, "Team Member", 20], [1001, "Guest", 0], [1077, "Intern", 25]], next: "p2" }, p2: { rows: [[1120, "Group Lead", 200]], next: null } };
const STAR_PAGES = { "": { rows: [[1010, "Video Star", 1], [1100, "Video Star", 1]], next: null } };
const reqs = [
  { id: 301, name: "plain", sentAt: "2026-12-06T00:00:00Z", mutual: ["a", "b"] },
  { id: 302, name: "verifiedguy", sentAt: "2026-12-01T00:00:00Z", mutual: [], verified: true },
  { id: 303, name: "staffy", sentAt: "2026-11-30T00:00:00Z", mutual: [] },
  { id: 304, name: "starry", sentAt: "2026-12-02T00:00:00Z", mutual: ["a"] },
  { id: 305, name: "newbie", sentAt: "2026-12-05T00:00:00Z", mutual: [] },
  { id: 306, name: "banverified", sentAt: "2026-12-07T00:00:00Z", mutual: [], verified: true, banned: true },
].map((r) => ({ id: r.id, name: r.name, displayName: r.name, hasVerifiedBadge: !!r.verified, isBanned: !!r.banned, mutualFriendsList: r.mutual, friendRequest: { sentAt: r.sentAt } }));
const created = (id) => (id === 305 ? now - 3 * DAY : id === 301 ? now - 12 * 365.25 * DAY : now - 3 * 365.25 * DAY);
const log = { profile: [], roles: [], staffPages: 0, starPages: 0, insights: 0, csrfBounce: 0 };
const verifiedOf = (id) => id % 10 === 0;
let failProfiles = false;

try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack ?? "")) errs.push(e.message); });
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  await page.route("https://www.roblox.com/users/friends**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>f</title><body style='font:16px sans-serif'><h1>Friends (stub)</h1></body>" }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await page.route(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => json(r, { data: friendsAll }));
  await page.route(/friends\.roblox\.com\/v1\/my\/friends\/requests/, (r) => json(r, { previousPageCursor: null, nextPageCursor: null, data: reqs }));
  await page.route(/user-profile-api\/v1\/user\/profiles\/get-profiles/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const ids = JSON.parse(r.request().postData()).userIds; log.profile.push(ids);
    // Real Roblox answers 200 + [] when a batch is too big: mimic that, so oversized batches would show up as missing tags
    if (failProfiles || ids.length > 200) return json(r, { profileDetails: [], errors: [] });
    json(r, { profileDetails: ids.map((id) => ({ userId: id, names: { combinedName: "x" }, isVerified: verifiedOf(id) })), errors: [] });
  });
  await page.route(/groups\.roblox\.com\/v[12]\/users\/(\d+)\/groups\/roles/, (r) => {
    const id = Number(/users\/(\d+)\//.exec(r.request().url())[1]); log.roles.push(id);
    const data = [{ group: { id: 127081, name: "Wiki" }, role: { id: 1, name: "Member", rank: 1 } }];
    if (id === 303) data.push({ group: { id: 1200769, name: "Official Group of Roblox" }, role: { id: 2, name: "Intern", rank: 25 } });
    if (id === 304) data.push({ group: { id: 4199740, name: "Roblox Video Stars" }, role: { id: 3, name: "Video Star", rank: 1 } });
    json(r, { data });
  });
  const roster = (pages, countKey) => (r) => {
    log[countKey]++;
    const cur = new URL(r.request().url()).searchParams.get("cursor") ?? "";
    const pg = pages[cur]; if (!pg) return json(r, { errors: [] }, 400);
    json(r, { previousPageCursor: null, nextPageCursor: pg.next, data: pg.rows.map(([id, name, rank]) => ({ user: { userId: id, username: "f" + id }, role: { id: rank, name, rank } })) });
  };
  await page.route(/groups\.roblox\.com\/v1\/groups\/1200769\/users/, roster(STAFF_PAGES, "staffPages"));
  await page.route(/groups\.roblox\.com\/v1\/groups\/4199740\/users/, roster(STAR_PAGES, "starPages"));
  await page.route(/profile-insights-api\/v1\/multiProfileInsights/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    if (!r.request().headers()["x-csrf-token"]) { log.csrfBounce++; return json(r, {}, 403, { "x-csrf-token": "tok" }); }
    log.insights++;
    const ids = JSON.parse(r.request().postData()).userIds.map(Number);
    json(r, { userInsights: ids.map((id) => ({ targetUser: String(id), profileInsights: [{ insightCase: 6, accountCreationDateInsight: { accountCreatedDateTime: { seconds: Math.floor(created(id) / 1000) } } }] })) });
  });

  // a visit = a fresh page load: the same URL again would be a same-document navigation (no new content script run, and the pill is already gone)
  const open = async () => { await page.goto("about:blank"); await page.goto("https://www.roblox.com/users/friends#!/friend-requests", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-friends .rx-pill", { timeout: 8000 }); await page.click("#rx-friends .rx-pill"); };
  const reqNames = () => page.$$eval("#rx-friends .rx-req a", (els) => els.map((e) => e.textContent));
  const rowChips = (sel) => page.$$eval(`${sel} .rx-tags .rx-utag`, (els) => els.map((e) => e.dataset.tag));
  // The signed-in mock user is 10. Categories / pins / tracking are per account (key@<id>); account 77 has data of its own that must never show up.
  const cleanAll = () => clearStore(["roxtra.tags.cache", "roxtra.tags.roster", "roxtra.tags.cats", "roxtra.friends.pins", "roxtra.friends.track",
    "roxtra.tags.cats@10", "roxtra.friends.pins@10", "roxtra.friends.track@10", "roxtra.tags.cats@77", "roxtra.friends.pins@77"]);
  const OTHER_CATS = { defs: [{ id: "c77", name: "Secret77", color: "#ff0000" }], assign: { 303: ["c77"], 1001: ["c77"] } };
  const seedOther = () => sw.evaluate(async (c) => { await chrome.storage.local.set({ "roxtra.tags.cats@77": c, "roxtra.friends.pins@77": [1002, 1003] }); }, OTHER_CATS);
  const reset = () => { log.profile.length = 0; log.roles.length = 0; log.staffPages = log.starPages = log.insights = log.csrfBounce = 0; };
  await cleanAll(); await seedOther();

  // 1. lazy: nothing about tags is requested before the panel opens
  await page.goto("https://www.roblox.com/users/friends#!/friend-requests", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-friends .rx-pill"); await page.waitForTimeout(600);
  check("the panel pill is only for the Requests tab (hidden on the Friends tab)", await page.evaluate(() => { location.hash = "#!/friends"; return new Promise((r) => setTimeout(() => r(document.getElementById("rx-friends").hidden), 200)); }));
  await page.evaluate(() => { location.hash = "#!/friend-requests"; }); await page.waitForTimeout(200);
  check("no tag request before opening the panel", !log.profile.length && !log.roles.length && !log.staffPages && !log.insights);

  // 2. requests: chips, sort, filter, group
  await open(); await page.waitForSelector("#rx-friends .rx-req");
  check("the panel has no Friends / Categories tabs any more", (await page.$$("#rx-friends .rx-tab")).length === 0 && (await page.$$("#rx-friends .rx-pin")).length === 0 && (await page.$$("#rx-friends .rx-group")).length === 0);
  await page.waitForFunction(() => document.querySelectorAll('#rx-friends [data-id="303"] .rx-utag[data-tag="staff"]').length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
  check("staff chip on 303 (per-user group lookup, 6 users < roster break-even)", (await rowChips('.rx-req:has([data-id="303"])')).includes("staff"), (await rowChips('.rx-req:has([data-id="303"])')).join());
  check("Video Star chip on 304", (await rowChips('.rx-req:has([data-id="304"])')).includes("star"));
  check("verified chip on 302 (from the request itself)", (await rowChips('.rx-req:has([data-id="302"])')).includes("verified"));
  check("banned chip on 306", (await rowChips('.rx-req:has([data-id="306"])')).includes("banned"));
  check("New account chip on 305 (insights, CSRF handshake)", (await rowChips('.rx-req:has([data-id="305"])')).includes("new") && log.csrfBounce === 1, `bounce=${log.csrfBounce} chips=${(await rowChips('.rx-req:has([data-id="305"])')).join()}`);
  check("Veteran chip on 301, mutual chip with count", (await rowChips('.rx-req:has([data-id="301"])')).includes("veteran") && (await rowChips('.rx-req:has([data-id="301"])')).includes("mutual"));
  check("plain person 303 has no verified chip (known false is not tagged)", !(await rowChips('.rx-req:has([data-id="303"])')).includes("verified"));
  check("one get-profiles call for all 6 requests; per-user roles for each, no roster", log.profile.length === 1 && log.profile[0].length === 6 && log.roles.length === 6 && !log.staffPages, `${log.profile.length} profile calls, roles=${log.roles.length}, staffPages=${log.staffPages}`);
  check("max batch size sent to get-profiles stays <= 100", log.profile.every((b) => b.length <= 100));
  const counts = await page.$$eval("#rx-friends .rx-catbar .rx-cat", (b) => Object.fromEntries(b.map((x) => [x.dataset.key, x.textContent.trim()])));
  check("category counts on requests", /All 6/.test(counts.all) && /Staff 1/.test(counts.staff) && /Verified 2/.test(counts.verified) && /Video Star 1/.test(counts.star) && /New account 1/.test(counts.new), JSON.stringify(counts));
  await page.selectOption("#rx-friends select", "priority");
  check("Notable-first sort: staff, star, verified, then rest newest-first, banned last", (await reqNames()).join() === "staffy,starry,verifiedguy,plain,newbie,banverified", (await reqNames()).join());
  await page.screenshot({ path: path.join(OUT, "friendtags-requests.png") });
  await page.click('#rx-friends .rx-cat[data-key="verified"]');
  check("filter Verified", (await reqNames()).join() === "verifiedguy,banverified", (await reqNames()).join());
  await page.click('#rx-friends .rx-cat[data-key="staff"]');
  check("filter Staff", (await reqNames()).join() === "staffy", (await reqNames()).join());
  await page.click('#rx-friends .rx-cat[data-key="all"]');

  // 3. own categories: Tag button on a request, filter by it, counts, persistence
  await page.click('.rx-req:has([data-id="301"]) .rx-tagbtn');
  await page.fill('.rx-utag-menu input[type="text"]', "Family"); await page.click(".rx-utag-menu .rx-add");
  await page.waitForSelector('.rx-req:has([data-id="301"]) .rx-utag[data-tag^="cat:"]');
  check("request 301 now carries the Family chip", (await page.textContent('.rx-req:has([data-id="301"]) .rx-utag[data-tag^="cat:"]')) === "Family");
  await page.click('.rx-utag-menu input[type="text"]', { force: true }).catch(() => {});
  await page.mouse.click(5, 5);
  const famBtn = '#rx-friends .rx-cat[data-key^="cat:"]';
  await page.waitForSelector(famBtn);
  check("Family filter shows count 1", /Family 1/.test(await page.textContent(famBtn)));
  await page.click(famBtn);
  check("filter by Family", (await reqNames()).join() === "plain", (await reqNames()).join());
  check("categories persisted under this account's key", (await getStore("roxtra.tags.cats@10"))?.defs?.[0]?.name === "Family");
  check("account 77's category is never shown or used here (only Family exists, 303 untagged by it)", (await page.locator('#rx-friends .rx-cat[data-key^="cat:"]').count()) === 1 && !/Secret77/.test(await page.textContent("#rx-friends")) && (await getStore("roxtra.tags.cats@77"))?.defs?.length === 1 && (await getStore("roxtra.tags.cats@77")).defs[0].name === "Secret77" && (await getStore("roxtra.tags.cats@77")).assign[303]?.[0] === "c77" && (await getStore("roxtra.tags.cats")) === null, `${await page.locator('#rx-friends .rx-cat[data-key^="cat:"]').count()} ${/Secret77/.test(await page.textContent("#rx-friends"))} ${JSON.stringify(await getStore("roxtra.tags.cats@77"))}`);

  // 4. rename / recolour / delete of categories lives in the Organize popover on Roblox's grid (e2e-friendcat.mjs); the store is the same one
  check("the same per-account store still holds the category made from a request", (await getStore("roxtra.tags.cats@10"))?.defs?.[0]?.name === "Family");

  // 6. oversized-batch guard: reload with a cold cache and a 'silent empty' Roblox: nothing tagged, no false tags, message shown
  await cleanAll(); reset(); failProfiles = true;
  await open(); await page.waitForSelector("#rx-friends .rx-req"); await page.waitForTimeout(1500);
  // Verified on a request comes from the request row itself (hasVerifiedBadge: 302 and 306), so it stays when get-profiles answers empty; it must not appear for anyone else
  const verifiedIds = await page.$$eval("#rx-friends .rx-req", (rows) => rows.filter((r) => r.querySelector(".rx-utag[data-tag='verified']")).map((r) => r.querySelector(".rx-tags").dataset.id).sort());
  check("silent-empty reply from Roblox: Verified only where the request row says so (302, 306), none invented", verifiedIds.join() === "302,306", verifiedIds.join());
  check("...and the user is told some lookups failed", /failed/i.test(await page.textContent("#rx-friends .rx-note")), await page.textContent("#rx-friends .rx-note"));
  failProfiles = false;

  // 7. staff + star toggles off: no group lookups
  await cleanAll(); reset();
  await setSettings({ "tags.staff": false, "tags.star": false });
  await open(); await page.waitForSelector("#rx-friends .rx-req"); await page.waitForTimeout(1500);
  check("staff+star toggles off: no group lookups at all (no per-user, no roster)", !log.roles.length && !log.staffPages && !log.starPages);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
