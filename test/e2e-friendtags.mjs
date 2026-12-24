// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-friendtags.mjs
// Mocked-API test for tags + categories in the friend REQUESTS panel (the floating panel only has the Requests view now: its Friends and Categories
// tabs and `tags.panel` were removed in WP3; pins and categories are edited on Roblox's own grid, see e2e-friendcat.mjs). Every Roblox call is stubbed: nothing real is touched.
// (The real-data signals are proven separately in test/e2e-usertags.mjs.)
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, shown as whole, until } from "./discover-chat/world.mjs";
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
const log = { profile: [], roles: [], staffPages: 0, starPages: 0, insights: 0, csrfBounce: 0, asked: [] };
const verifiedOf = (id) => id % 10 === 0;
let failProfiles = false;

try {
  await closeWelcome(ctx);
  await ctx.route(/(roblox|rbxcdn)\.com/, (r) => r.abort()); // what is not answered below never leaves this computer
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack ?? "")) errs.push(e.message); });
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  await page.route("https://www.roblox.com/users/friends**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>f</title><meta name=user-data data-userid=10 data-name=me><body style='font:16px sans-serif'><div id=content><h1>Friends (stub)</h1></div></body>" }));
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
    const ids = JSON.parse(r.request().postData()).userIds.map(Number); log.asked.push(ids.length);
    if (failProfiles) return json(r, { userInsights: [] });
    json(r, { userInsights: ids.map((id) => ({ targetUser: String(id), profileInsights: [{ insightCase: 6, accountCreationDateInsight: { accountCreatedDateTime: { seconds: Math.floor(created(id) / 1000) } } }] })) });
  });

  // a visit = a fresh page load: the same URL again would be a same-document navigation (no new content script run, and the pill is already gone)
  const opener = page.locator("#rx-friends").getByRole("button", { name: "All requests", exact: true }), panel = page.getByRole("dialog", { name: "All requests", exact: true });
  const open = async () => { await page.goto("about:blank"); await page.goto("https://www.roblox.com/users/friends#!/friend-requests", { waitUntil: "domcontentloaded" }); await opener.waitFor({ timeout: 8000 }); await whole(opener); await opener.click(); await panel.locator(".who").nth(5).waitFor(); };
  const reqNames = () => panel.locator("[role=listitem]:not([data-rx-leaving]) .who a").allTextContents();
  /** The rows once they are what we expect, or what they are after three seconds. */
  const reads = async (want) => { await until(want, async () => (await reqNames()).join() === want, 3000).catch(() => {}); return (await reqNames()).join(); };
  const row = (id) => panel.locator(".who").filter({ has: page.locator(`a[href*="/users/${id}/"]`) });
  const rowChips = (id) => row(id).locator(".tags > *").allInnerTexts();
  const tag = (name) => panel.getByRole("group", { name: "Tags" }).getByRole("button", { name }); // a filter: its name and how many
  // The signed-in mock user is 10. Categories / pins / tracking are per account (key@<id>); account 77 has data of its own that must never show up.
  const cleanAll = () => clearStore(["roxtra.tags.cache", "roxtra.tags.roster", "roxtra.tags.cats", "roxtra.friends.pins", "roxtra.friends.track",
    "roxtra.tags.cats@10", "roxtra.friends.pins@10", "roxtra.friends.track@10", "roxtra.tags.cats@77", "roxtra.friends.pins@77"]);
  const OTHER_CATS = { defs: [{ id: "c77", name: "Secret77", color: "#ff0000" }], assign: { 303: ["c77"], 1001: ["c77"] } };
  const seedOther = () => sw.evaluate(async (c) => { await chrome.storage.local.set({ "roxtra.tags.cats@77": c, "roxtra.friends.pins@77": [1002, 1003] }); }, OTHER_CATS);
  const reset = () => { log.profile.length = 0; log.roles.length = 0; log.asked.length = 0; log.staffPages = log.starPages = log.insights = log.csrfBounce = 0; };
  await cleanAll(); await seedOther();

  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
    }
  };
  await step("lazy", async () => {
    // 1. lazy: nothing about tags is requested before the panel opens
    await page.goto("https://www.roblox.com/users/friends#!/friend-requests", { waitUntil: "domcontentloaded" });
    await opener.waitFor(); await page.waitForTimeout(600);
    await page.evaluate(() => { location.hash = "#!/friends"; }); await page.locator("#rx-friends").waitFor({ state: "detached", timeout: 2000 }).catch(() => {});
    check("the panel's button is only for the Requests tab (gone on the Friends tab)", (await page.locator("#rx-friends").count()) === 0);
    await page.evaluate(() => { location.hash = "#!/friend-requests"; }); await opener.waitFor(); await page.waitForTimeout(200);
    check("no tag request before opening the panel", !log.profile.length && !log.roles.length && !log.staffPages && !log.insights);
  });

  await step("requests", async () => {
    // 2. requests: chips, sort, filter, group
    await open();
    check("the panel has no Friends / Categories tabs any more", (await panel.getByRole("tab").count()) === 0 && (await panel.locator('[aria-label*="Pin" i]').count()) === 0);
    await until("the staff tag of 303", async () => (await rowChips(303)).includes("Roblox Staff"), 8000).catch(() => {});
    await page.waitForTimeout(500);
    check("staff chip on 303 (per-user group lookup, 6 users < roster break-even)", (await rowChips(303)).includes("Roblox Staff"), (await rowChips(303)).join());
    check("Video Star chip on 304", (await rowChips(304)).includes("Video Star"));
    check("verified chip on 302 (from the request itself)", (await rowChips(302)).includes("Verified"));
    check("banned chip on 306", (await rowChips(306)).includes("Banned"));
    check("New account chip on 305 (insights, CSRF handshake)", (await rowChips(305)).includes("New account") && log.csrfBounce === 1, `bounce=${log.csrfBounce} chips=${(await rowChips(305)).join()}`);
    check("Veteran chip on 301, mutual friends with count", (await rowChips(301)).includes("Veteran") && /· 2 mutual ·/.test(await row(301).innerText()), await row(301).innerText());
    check("plain person 303 has no verified chip (known false is not tagged)", !(await rowChips(303)).includes("Verified"));
    check("one account lookup for all 6 requests and no get-profiles (the request says who is verified); per-user roles for each, no roster", log.insights === 1 && log.profile.length === 0 && log.roles.length === 6 && new Set(log.roles).size === 6 && !log.staffPages && !log.starPages, `insights=${log.insights}, ${log.profile.length} profile calls, roles=${log.roles.length}, staffPages=${log.staffPages}`);
    check("max batch size sent to the account lookup stays <= 100", log.asked.length === 1 && log.asked.every((n) => n <= 100), log.asked.join());
    const counts = (await panel.getByRole("group", { name: "Tags" }).ariaSnapshot()).match(/button "[^"]+"/g) ?? [];
    check("category counts on requests", ["All 6", "Roblox Staff 1", "Verified 2", "Video Star 1", "New account 1"].every((t) => counts.includes(`button "${t}"`)), counts.join());
    const sort = panel.getByRole("button", { name: /^Sort: / }); await sort.click(); const notable = page.getByRole("option", { name: "Notable first" }); await whole(notable); await notable.click();
    const notableFirst = await reads("staffy,starry,verifiedguy,plain,newbie,banverified");
    check("Notable-first sort: staff, star, verified, then rest newest-first, banned last", notableFirst === "staffy,starry,verifiedguy,plain,newbie,banverified", notableFirst);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, "friendtags-requests.png") });
    await tag(/^Verified/).click(); const onlyVerified = await reads("verifiedguy,banverified");
    check("filter Verified", onlyVerified === "verifiedguy,banverified", onlyVerified);
    await tag(/^Roblox Staff/).click(); const onlyStaff = await reads("staffy");
    check("filter Staff", onlyStaff === "staffy", onlyStaff);
    await tag(/^All/).click(); await reads("staffy,starry,verifiedguy,plain,newbie,banverified");
  });

  await step("own categories", async () => {
    // 3. own categories: the Organize button on a request, filter by it, counts, persistence
    const pop = page.getByRole("dialog", { name: "Organize plain", exact: true }); // the box names the person; the button doesn't: its name is also its hover tip, which streamer mode can't cover
    const edit = row(301).getByRole("button", { name: "Organize", exact: true }); await whole(edit); await edit.click(); await whole(pop); // the row fades back in after the filter, and a press on something half visible does not count
    await pop.getByRole("button", { name: "Manage categories" }).click();
    const field = pop.getByLabel("New category", { exact: true }); await whole(field); await field.fill("Family"); await pop.getByRole("button", { name: "Add", exact: true }).click();
    await pop.getByLabel("Name of Family", { exact: true }).waitFor();
    await pop.getByRole("button", { name: "Back" }).click();
    const family = pop.getByRole("checkbox", { name: "Family" }); await whole(family); await family.click();
    await until("the Family chip on 301", async () => (await rowChips(301)).includes("Family"), 8000).catch(() => {});
    check("request 301 now carries the Family chip", (await rowChips(301)).filter((t) => t === "Family").length === 1, (await rowChips(301)).join());
    await page.keyboard.press("Escape"); await pop.waitFor({ state: "detached" });
    check("Escape closes the box and leaves the panel open", (await panel.count()) === 1);
    await tag("Family 1").waitFor({ timeout: 3000 }).catch(() => {});
    check("Family filter shows count 1", (await tag("Family 1").count()) === 1);
    await tag(/^Family/).click(); const onlyFamily = await reads("plain");
    check("filter by Family", onlyFamily === "plain", onlyFamily);
    check("categories persisted under this account's key", (await getStore("roxtra.tags.cats@10"))?.defs?.[0]?.name === "Family");
    const other = await getStore("roxtra.tags.cats@77"), words = await panel.innerText();
    check("account 77's category is never shown or used here (only Family exists, 303 untagged by it)", (await tag(/^Family/).count()) === 1 && !/Secret77/.test(words) && other?.defs?.length === 1 && other.defs[0].name === "Secret77" && other.assign[303]?.[0] === "c77" && (await getStore("roxtra.tags.cats")) === null, `${words} ${JSON.stringify(other)}`);
  });

  await step("rename / recolour / delete of categories lives in the Organize popover on Roblox's grid", async () => {
    // 4. rename / recolour / delete of categories lives in the Organize popover on Roblox's grid (e2e-friendcat.mjs); the store is the same one
    check("the same per-account store still holds the category made from a request", (await getStore("roxtra.tags.cats@10"))?.defs?.[0]?.name === "Family");
  });

  await step("oversized-batch guard", async () => {
    // 6. oversized-batch guard: reload with a cold cache and a 'silent empty' Roblox: nothing tagged, no false tags, message shown
    await cleanAll(); reset(); failProfiles = true;
    await open(); await page.waitForTimeout(1500);
    // Verified on a request comes from the request row itself (hasVerifiedBadge: 302 and 306), so it stays when Roblox's lookup answers empty; it must not appear for anyone else
    const verifiedIds = []; for (const { id } of reqs) if ((await rowChips(id)).includes("Verified")) verifiedIds.push(id);
    check("silent-empty reply from Roblox: Verified only where the request row says so (302, 306), none invented", verifiedIds.join() === "302,306", verifiedIds.join());
    const note = await panel.getByRole("status").innerText();
    check("...and the user is told that some tags are missing", /Couldn't load some tags/.test(note), note);
    failProfiles = false;
  });

  await step("staff + star toggles off", async () => {
    // 7. staff + star toggles off: no group lookups
    await cleanAll(); reset();
    await setSettings({ "tags.staff": false, "tags.star": false });
    await open(); await page.waitForTimeout(1500);
    check("staff+star toggles off: no group lookups at all (no per-user, no roster)", !log.roles.length && !log.staffPages && !log.starPages);
    check("no page errors", errs.length === 0, errs.join("|"));
  });
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
