// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-friends.mjs
// Mocked-API test for the friend tools that live on Roblox's own Friends page (WP3): "Select friends to remove" (confirmed bulk unfriend),
// the "No longer friends" notice, "Seen 3 h ago", and on the Requests tab the "Sent <date>" lines plus the slim sort/filter panel.
// The floating panel's Friends and Categories tabs are gone (pins and categories: see e2e-friendcat.mjs). Every Roblox call is stubbed: nothing real is touched.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, shown as whole, until } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-fr-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const getStore = (k) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key] ?? null, k);
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const F = (id, name, dn) => ({ id, name, displayName: dn ?? name });
const all = [F(101, "zed"), F(102, "amy", "Amy A"), F(103, "bo"), F(104, "cy"), F(105, "dee")];
let friendsNow = all; let listCalls = 0, reqCalls = 0;
const unfriendPosts = []; const unfriendOk = []; let tried103 = 0;
const rq = (id, name, sentAt, mutual, extra = {}) => ({ id, name, displayName: name, mutualFriendsList: mutual, friendRequest: { sentAt }, ...extra });
const requests = [rq(201, "newbie", "2026-12-01T00:00:00Z", []), rq(202, "popular", "2026-11-01T00:00:00Z", ["a", "b", "c"]), rq(203, "banhammer", "2026-12-05T00:00:00Z", ["a"], { isBanned: true })];

// Roblox's real grid markup (docs/port/specs/live-selectors.md "/users/friends"): ul.hlist.avatar-cards > li#<id>.avatar-card. The Requests tab is UNVERIFIED
// (the owner had 0 requests), so it is modelled with the same card markup.
const card = (id, dn) => `<li id="${id}" class="list-item avatar-card"><div class="avatar-card-container"><div class="avatar-card-content"><div class="avatar avatar-card-fullbody"><a class="avatar-card-link" href="/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"><img alt="" width="150" height="150" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></span></a></div><div class="avatar-card-caption"><span><div class="avatar-name-container"><a class="text-overflow avatar-name" href="/users/${id}/profile">${dn}</a></div></span></div></div></div></li>`;
const FRIEND_LIS = all.map((f) => card(f.id, f.displayName)).join("");
const REQ_LIS = requests.map((r) => card(r.id, r.displayName)).join("");
const PAGE = (friendsHtml) => `<!doctype html><html><head><meta charset="utf-8"><title>Friends (mock)</title><meta name="user-data" data-userid="10" data-name="me"><style>body{margin:0;font:16px/1.4 Arial,sans-serif}#content{max-width:1000px;margin:0 auto;padding:16px 24px}ul.hlist{list-style:none;margin:0;padding:0}.avatar-cards .list-item{float:left;width:150px;margin:0 12px 20px 0}.avatar-name{display:block;font-weight:600;text-decoration:none;color:inherit}</style></head><body class="rbx-body light-theme"><div id="content"><h1>My Friends</h1><div class="friends-content section"><ul class="hlist avatar-cards" id="g"></ul></div></div><script>
const F=${JSON.stringify(friendsHtml)}, R=${JSON.stringify(REQ_LIS)};
const draw=()=>{document.getElementById("g").innerHTML=location.hash.includes("friend-requests")?R:F};draw();addEventListener("hashchange",draw);</script></body></html>`;

try {
  await closeWelcome(ctx);
  await ctx.route(/(roblox|rbxcdn)\.com/, (r) => r.abort()); // what is not answered below never leaves this computer
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  await page.route("https://www.roblox.com/users/friends**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: PAGE(FRIEND_LIS) }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await page.route(/users\.roblox\.com\/v1\/users$/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre }); const ids = JSON.parse(r.request().postData()).userIds; json(r, { data: [...all, ...requests].filter((f) => ids.includes(f.id)).map((f) => ({ id: f.id, name: f.name, displayName: f.displayName, hasVerifiedBadge: false })) }); });
  await page.route(/apis\.roblox\.com\/user-profile-api/, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : json(r, { profileDetails: [], errors: [] })));
  await page.route(/groups\.roblox\.com\//, (r) => json(r, { data: [] }));
  await page.route(/profile-insights-api/, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : json(r, { userInsights: [] })));
  await page.route(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => { listCalls++; json(r, { data: friendsNow }); });
  await page.route(/friends\.roblox\.com\/v1\/my\/friends\/requests/, (r) => { reqCalls++; json(r, { previousPageCursor: null, nextPageCursor: null, data: requests }); });
  await page.route(/friends\.roblox\.com\/v1\/users\/(\d+)\/unfriend/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const id = Number(/users\/(\d+)\/unfriend/.exec(r.request().url())[1]); unfriendPosts.push(id);
    if (id === 103 && tried103++ === 0) return json(r, {}, 429, { "retry-after": "1" });
    unfriendOk.push(id); json(r, {});
  });
  await setSettings({ "friends.bulkUnfriend": true });   // acts on the account: default OFF, so the test opts in
  // Pins and the unfriend-notice tracking are per account (key@<id>). The signed-in mock user is 10; account 77 shares this browser and has its own data.
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.friends.pins@77": [102, 103], "roxtra.friends.pins@10": [101, 104], "roxtra.friends.track@77": { snapshot: [{ id: 9999, name: "ghost77" }], gone: [{ id: 9998, name: "ghost77gone", at: 1 }] } }); });
  // a visit = a fresh page load: going from this URL to the same URL (or only another #hash) is a same-document navigation and would not run the content scripts again
  const fresh = async (url) => { await page.goto("about:blank"); await page.goto(url, { waitUntil: "domcontentloaded" }); };
  const open = async (hash = "#!/friends") => { await fresh("https://www.roblox.com/users/friends" + hash); await page.waitForSelector("#rx-fc-bar", { timeout: 10000 }); await page.waitForTimeout(300); };
  const visibleIds = () => page.$$eval("ul.avatar-cards > li", (l) => l.filter((x) => getComputedStyle(x).display !== "none").map((x) => x.id));

  const bar = page.locator("#rx-fc-bar"), notice = page.locator("#rx-fc-gone"), ask = page.getByRole("alertdialog");
  /** The "no longer your friend" line, opened: its words and everybody on it, once their names are in. */
  const readNotice = async () => {
    const line = notice.getByRole("button", { name: /no longer your friend/ }); await line.waitFor({ timeout: 8000 }); await whole(line); await line.click();
    await until("the name of who left", async () => /@amy/.test(await notice.locator(".gone").innerText())).catch(() => {});
    return notice.locator(".gone").innerText();
  };

  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
    }
  };
  await step("the floating panel is gone from the Friends tab", async () => {
    // 1. the floating panel is gone from the Friends tab; no separate window to open
    await open();
    check("no floating panel on the Friends tab", (await page.locator("#rx-friends").count()) === 0 && (await page.getByRole("dialog").count()) === 0);
    await until("this visit is remembered", async () => (await getStore("roxtra.friends.track@10"))?.snapshot?.length === 5, 8000);
    check("one friends-list request on the visit (for the notice), no request for requests", listCalls === 1 && reqCalls === 0, `list=${listCalls} req=${reqCalls}`);
  });

  await step("unfriend notice", async () => {
    // 2. unfriend notice: amy disappears between two visits
    friendsNow = all.filter((f) => f.id !== 102);
    await open();
    const gone = await readNotice();
    check("'no longer friends' names amy (and not account 77's ghost)", /1 person is no longer your friend/.test(gone) && /amy/.test(gone) && !/ghost77/.test(gone), gone);
    await open(); const again = await readNotice();
    check("notice persists on the next visit", /1 person is no longer your friend/.test(again) && /amy/.test(again), again);
    await page.screenshot({ path: path.join(OUT, "friends-notice.png"), clip: { x: 0, y: 0, width: 1100, height: 420 } });
  });

  await step("bulk unfriend", async () => {
    // 3. bulk unfriend: select cards, confirm exactly who, then one at a time
    const go = page.getByRole("group", { name: "Selected friends" }).getByRole("button", { name: "Unfriend", exact: true }), ticked = async (id) => (await page.locator(`li[id="${id}"] .rx-fc-sel`).getAttribute("aria-checked")) === "true";
    check("bulk button is hidden until Select friends is on", await go.isHidden());
    await bar.getByRole("button", { name: "Select friends" }).click(); await go.waitFor();
    check("select mode: button disabled with nothing selected", await go.isDisabled());
    await page.click('li[id="103"] .avatar-card-image'); await page.click('li[id="105"] .avatar-card-image');
    check("clicking a card ticks it (no navigation)", (await ticked(103)) && (await ticked(105)) && page.url().includes("/users/friends"));
    await whole(go); await go.click();
    await ask.waitFor();
    const li = await ask.locator(".who > div > :last-child").allInnerTexts();
    check("confirmation lists exactly the selected people", li.join() === "@bo,@dee", li.join());
    await page.screenshot({ path: path.join(OUT, "friends-confirm.png") });
    check("no unfriend POST before confirming", unfriendPosts.length === 0);
    await ask.getByRole("button", { name: "Cancel" }).click();
    await ask.waitFor({ state: "detached" });
    check("cancel sends nothing, selection kept", unfriendPosts.length === 0 && (await ticked(103)) && (await ticked(105)));
    await go.click(); await ask.waitFor();
    await ask.getByRole("button", { name: "Unfriend 2" }).click();
    await page.getByText("Removed 2 of 2.").first().waitFor({ timeout: 20000 });
    check("exactly the selected ids were removed", unfriendOk.join() === "103,105", unfriendOk.join());
    check("429 on 103 was retried (2 attempts), nothing else touched", unfriendPosts.join() === "103,103,105", unfriendPosts.join());
    check("removed friends are hidden from the grid, others stay", (await visibleIds()).join() === "101,102,104", (await visibleIds()).join());
    await page.screenshot({ path: path.join(OUT, "friends-done.png"), clip: { x: 0, y: 0, width: 1100, height: 420 } });
    friendsNow = all.filter((f) => ![102, 103, 105].includes(f.id));
    const visit = listCalls; await open(); await until("the list was compared again", async () => listCalls > visit && (await getStore("roxtra.friends.track@10")).snapshot.length === 2); await page.waitForTimeout(300);
    const g2 = await readNotice();
    check("self-removed friends are not reported as 'no longer friends'", /1 person is/.test(g2) && !/\bbo\b|dee/.test(g2), g2);
    const pinStore = await sw.evaluate(async () => chrome.storage.local.get(["roxtra.friends.pins", "roxtra.friends.pins@10", "roxtra.friends.pins@77"]));
    check("pins untouched by all of this (this account's [101,104], account 77's [102,103], no unscoped key)", JSON.stringify(pinStore["roxtra.friends.pins@10"]) === "[101,104]" && JSON.stringify(pinStore["roxtra.friends.pins@77"]) === "[102,103]" && !("roxtra.friends.pins" in pinStore), JSON.stringify(pinStore));
    check("dismiss removes a notice", await (async () => { const b = notice.getByRole("button", { name: /^Dismiss/ }); await whole(b); await b.click(); await notice.waitFor({ state: "detached", timeout: 3000 }).catch(() => {}); return (await notice.count()) === 0 && (await getStore("roxtra.friends.track@10")).gone.length === 0; })());
  });

  await step("last seen", async () => {
    // 4. last seen: written by the Notifications check, shown under the name of a watched friend
    await sw.evaluate(async (t) => { await chrome.storage.local.set({ "rx.nt.lastSeen@10": { "101": t - 5 * 3600_000 } }); }, Date.now());
    await open(); await page.waitForSelector('li[id="101"] .rx-fc-seen');
    check("'Seen 5h ago' under a watched friend, nothing under others", /^Seen 5h ago$/.test(await page.textContent('li[id="101"] .rx-fc-seen')) && (await page.$$(".rx-fc-seen")).length === 1);
    await setSettings({ "friends.lastSeen": false });
    await open(); check("friends.lastSeen off: no line", (await page.$$(".rx-fc-seen")).length === 0);
    await setSettings({ "friends.lastSeen": true });
  });

  await step("requests tab", async () => {
    // 5. requests tab: sent dates on Roblox's cards + the slim panel (sort + filter)
    reqCalls = 0;
    await fresh("https://www.roblox.com/users/friends#!/friend-requests");
    const opener = page.locator("#rx-friends").getByRole("button", { name: "All requests", exact: true }), panel = page.getByRole("dialog", { name: "All requests", exact: true });
    await opener.waitFor({ timeout: 8000 });
    await page.waitForFunction(() => document.querySelectorAll(".rx-rq-sent").length === 3, null, { timeout: 8000 }).catch(() => {});
    const sent = await page.$$eval("li.avatar-card", (ls) => Object.fromEntries(ls.map((l) => [l.id, l.querySelector(".rx-rq-sent")?.textContent ?? null])));
    check("every request card says when it was sent", Object.values(sent).length === 3 && Object.values(sent).every((t) => /^Sent /.test(t ?? "")), JSON.stringify(sent));
    check("no filter bar / Organize button on the Requests tab", (await page.$("#rx-fc-bar")) === null);
    const forDates = reqCalls;
    await whole(opener); await opener.click(); await panel.locator(".who").nth(2).waitFor();
    check("the dates load the requests list once, and opening the panel once more (some may have been answered since)", forDates === 1 && reqCalls === 2, `${forDates}, then ${reqCalls}`);
    const reqNames = async () => (await panel.locator("[role=listitem]:not([data-rx-leaving]) .who a").allTextContents()).join();
    /** The rows once they are what we expect, or what they are after three seconds. */
    const reads = async (want) => { await until(want, async () => (await reqNames()) === want, 3000).catch(() => {}); return reqNames(); };
    const sortBy = async (label) => { await panel.getByRole("button", { name: /^Sort: / }).click(); const o = page.getByRole("option", { name: label }); await whole(o); await o.click(); await o.waitFor({ state: "detached" }); };
    const newest = await reads("banhammer,newbie,popular");
    check("requests newest first", newest === "banhammer,newbie,popular", newest);
    const when = await panel.locator(".who p").allInnerTexts();
    check("the panel shows when each was sent", when.length === 3 && when.every((t) => /(^|· )Sent /.test(t)), when.join(" | "));
    await sortBy("Most mutual friends"); const mutual = await reads("popular,banhammer,newbie");
    check("sort by mutual", mutual === "popular,banhammer,newbie", mutual);
    await sortBy("Oldest first"); const oldest = await reads("popular,newbie,banhammer");
    check("sort oldest", oldest === "popular,newbie,banhammer", oldest);
    await panel.getByRole("checkbox", { name: "Hide banned" }).click(); const unbanned = await reads("popular,newbie");
    check("hide banned", unbanned === "popular,newbie", unbanned);
    await panel.getByRole("searchbox", { name: "Search requests" }).fill("pop"); const found = await reads("popular");
    check("search filter", found === "popular", found);
    await page.screenshot({ path: path.join(OUT, "friends-requests.png") });
    await page.evaluate(() => { location.hash = "#!/friends"; }); await page.waitForTimeout(700);
    check("leaving the Requests tab hides the panel and the sent lines", (await page.locator("#rx-friends").count()) === 0 && (await panel.count()) === 0 && (await page.$$(".rx-rq-sent")).length === 0);
    check("no page errors", errs.length === 0, errs.join("|"));
  });
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
