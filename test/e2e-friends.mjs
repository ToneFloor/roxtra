// Mocked-API test for the friend tools. Every Roblox call is stubbed: nothing real is touched.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-fr-")), { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const F = (id, name, dn) => ({ id, name, displayName: dn ?? name });
const all = [F(101, "zed"), F(102, "amy", "Amy A"), F(103, "bo"), F(104, "cy"), F(105, "dee")];
let friendsNow = all; let listCalls = 0, reqCalls = 0;
const unfriendPosts = []; const unfriendOk = []; let tried103 = 0;
const rq = (id, name, sentAt, mutual, extra = {}) => ({ id, name, displayName: name, mutualFriendsList: mutual, friendRequest: { sentAt }, ...extra });
const requests = [rq(201, "newbie", "2026-12-01T00:00:00Z", []), rq(202, "popular", "2026-11-01T00:00:00Z", ["a", "b", "c"]), rq(203, "banhammer", "2026-12-05T00:00:00Z", ["a"], { isBanned: true })];
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  await page.route("https://www.roblox.com/users/friends**", r => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>f</title><body style='font:16px sans-serif'><h1>Friends (stub)</h1><p>native page content</p></body>" }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
  // tag lookups (see e2e-friendtags.mjs for their own tests): stubbed so this test never touches the real network
  await page.route(/apis\.roblox\.com\/user-profile-api/, r => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : json(r, { profileDetails: [], errors: [] }));
  await page.route(/groups\.roblox\.com\//, r => json(r, { data: [] }));
  await page.route(/profile-insights-api/, r => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : json(r, { userInsights: [] }));
  await page.route(/friends\.roblox\.com\/v1\/users\/10\/friends$/, r => { listCalls++; json(r, { data: friendsNow }); });
  await page.route(/friends\.roblox\.com\/v1\/my\/friends\/requests/, r => { reqCalls++; json(r, { previousPageCursor: null, nextPageCursor: null, data: requests }); });
  await page.route(/friends\.roblox\.com\/v1\/users\/(\d+)\/unfriend/, r => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const id = Number(/users\/(\d+)\/unfriend/.exec(r.request().url())[1]); unfriendPosts.push(id);
    if (id === 103 && tried103++ === 0) return json(r, {}, 429, { "retry-after": "1" });
    unfriendOk.push(id); json(r, {});
  });
  await setSettings({ "friends.bulkUnfriend": true });   // acts on the account: default OFF, so the test opts in
  // Pins and the unfriend-notice tracking are per account (key@<id>). The signed-in mock user is 10; account 77 shares this browser and has its own pins.
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.friends.pins@77": [102, 103], "roxtra.friends.track@77": { snapshot: [{ id: 9999, name: "ghost77" }], gone: [{ id: 9998, name: "ghost77gone", at: 1 }] } }); });
  const names = () => page.$$eval("#rx-friends .rx-fr a", els => els.map(e => e.textContent));
  const open = async () => { await page.goto("https://www.roblox.com/users/friends", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-friends .rx-pill", { timeout: 8000 }); await page.click("#rx-friends .rx-pill"); };

  // 1. lazy: nothing fetched before the pill is clicked
  await page.goto("https://www.roblox.com/users/friends", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-friends .rx-pill", { timeout: 8000 });
  await page.waitForTimeout(500);
  check("no friend API call before opening", listCalls === 0 && reqCalls === 0);
  await page.click("#rx-friends .rx-pill");
  await page.waitForSelector("#rx-friends .rx-fr", { timeout: 8000 });
  check("friends listed A-Z", (await names()).join(",") === "@amy,@bo,@cy,@dee,@zed".replace("@amy", "Amy A (@amy)"), (await names()).join(","));

  // 2. pins: pin zed then cy -> pinned first in pin order, survive reload
  await page.click('.rx-fr[data-id="101"] .rx-pin'); await page.click('.rx-fr[data-id="104"] .rx-pin');
  check("pinned first, in pin order", (await names()).slice(0, 2).join(",") === "@zed,@cy", (await names()).join(","));
  await open(); await page.waitForSelector("#rx-friends .rx-fr");
  check("pins persist after reload", (await names()).slice(0, 2).join(",") === "@zed,@cy", (await names()).join(","));
  const pinStore = await sw.evaluate(async () => chrome.storage.local.get(["roxtra.friends.pins", "roxtra.friends.pins@10", "roxtra.friends.pins@77"]));
  check("pins saved under this account only; account 77's pins (amy, bo) never applied or changed; no unscoped key", JSON.stringify(pinStore["roxtra.friends.pins@10"]) === "[101,104]" && JSON.stringify(pinStore["roxtra.friends.pins@77"]) === "[102,103]" && !("roxtra.friends.pins" in pinStore), JSON.stringify(pinStore));

  // 3. unfriend notice: amy disappears between two loads
  friendsNow = all.filter(f => f.id !== 102);
  await open(); await page.waitForSelector("#rx-friends .rx-gone");
  const gone = await page.textContent("#rx-friends .rx-gone");
  check("'no longer friends' names amy (and not account 77's ghost)", /No longer friends/.test(gone) && /amy/.test(gone) && !/ghost77/.test(gone), gone);
  check("amy not in list", !(await names()).some(n => /amy/.test(n)));
  await open(); await page.waitForSelector("#rx-friends .rx-gone");
  check("notice persists on next open", /amy/.test(await page.textContent("#rx-friends .rx-gone")));

  // 4. requests tab: sort + filter
  await page.click('#rx-friends .rx-tab[data-tab="requests"]'); await page.waitForSelector("#rx-friends .rx-req");
  const reqNames = () => page.$$eval("#rx-friends .rx-req a", els => els.map(e => e.textContent));
  check("requests newest first", (await reqNames()).join() === "banhammer,newbie,popular", (await reqNames()).join());
  await page.selectOption("#rx-friends select", "mutual");
  check("sort by mutual", (await reqNames())[0] === "popular", (await reqNames()).join());
  await page.selectOption("#rx-friends select", "oldest");
  check("sort oldest", (await reqNames()).join() === "popular,newbie,banhammer", (await reqNames()).join());
  await page.check("#rx-friends .rx-bar input[type=checkbox] >> nth=1");
  check("hide banned", (await reqNames()).join() === "popular,newbie", (await reqNames()).join());
  await page.fill('#rx-friends input[type=text]', "pop");
  check("search filter", (await reqNames()).join() === "popular", (await reqNames()).join());
  await page.screenshot({ path: path.join(OUT, "friends-requests.png") });

  // 5. bulk unfriend: needs confirmation, then exactly the selected ids
  await page.click('#rx-friends .rx-tab[data-tab="friends"]'); await page.waitForSelector("#rx-friends .rx-fr");
  check("bulk button disabled with nothing selected", await page.isDisabled("#rx-friends .rx-bulk"));
  await page.check('.rx-fr[data-id="103"] .rx-sel'); await page.check('.rx-fr[data-id="105"] .rx-sel');
  await page.click("#rx-friends .rx-bulk");
  await page.waitForSelector("#rx-friends .rx-confirm");
  const li = await page.$$eval("#rx-friends .rx-confirm li", els => els.map(e => e.textContent));
  check("confirmation lists exactly the selected people", li.join() === "@bo,@dee", li.join());
  await page.screenshot({ path: path.join(OUT, "friends-confirm.png") });
  check("no unfriend POST before confirming", unfriendPosts.length === 0);
  await page.click("#rx-friends .rx-confirm-no");
  await page.waitForSelector("#rx-friends .rx-fr");
  check("cancel sends nothing", unfriendPosts.length === 0);
  check("selection kept after cancel", await page.isChecked('.rx-fr[data-id="103"] .rx-sel'));
  await page.click("#rx-friends .rx-bulk"); await page.waitForSelector("#rx-friends .rx-confirm");
  await page.click("#rx-friends .rx-confirm-yes");
  await page.waitForSelector("#rx-friends .rx-result", { timeout: 20000 });
  check("exactly the selected ids were removed", unfriendOk.join() === "103,105", unfriendOk.join());
  check("429 on 103 was retried (2 attempts), nothing else touched", unfriendPosts.join() === "103,103,105", unfriendPosts.join());
  check("result summary", /Removed 2/.test(await page.textContent("#rx-friends .rx-result")));
  check("removed friends gone from list, others stay", (await names()).join() === "@zed,@cy", (await names()).join());
  await page.screenshot({ path: path.join(OUT, "friends-done.png") });
  friendsNow = all.filter(f => ![102, 103, 105].includes(f.id));
  await open(); await page.waitForSelector("#rx-friends .rx-fr");
  const g2 = await page.textContent("#rx-friends .rx-gone");
  check("self-removed friends are not reported as 'no longer friends'", !/bo|dee/.test(g2.replace(/No longer friends/, "")) , g2);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
