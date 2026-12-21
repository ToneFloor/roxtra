// Headless e2e for the notification features. MOCK ONLY: no Roblox session, every roblox.com request is either
// fulfilled with a mock or aborted. The background logic is driven through the worker's exported test hooks with an
// injected fetch; alarms are only checked for registration and cleared again before the first one could fire.
//   node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-notify.mjs
import { launchTempContext } from "./temp-profile.mjs";
import { answer as confirmWith, closeWelcome, shown as whole, steps, until } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-nt-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
  const cfg = (o) => sw.evaluate(async (o) => { await chrome.storage.local.set({ "roxtra.settings": o }); self.__rxPing?.(["roxtra.settings"]); }, o); // a real save messages the worker
  const changed = (keys) => sw.evaluate((k) => self.__rxPing?.(k), keys); // what writeScoped / the Home pins send after a write
  const alarmsNow = () => sw.evaluate(async () => (await chrome.alarms.getAll()).filter((a) => a.name !== "roxtra.release").map((a) => ({ n: a.name, p: a.periodInMinutes })));
  const settle = () => new Promise((r) => setTimeout(r, 700));
  await closeWelcome(ctx);
  check("default OFF: no alarms at all", (await alarmsNow()).length === 0);
  // The background worker has polled before and knows which account is signed in (alarms decide from that, with no request), and with which login
  // (rx.us.mark). One real check with a mocked Roblox writes both. The mock cookie can take a moment to reach the extension's cookie store; without
  // it the account counts as unknown, which keeps every alarm on and would fail the "nothing watched -> no alarm" checks.
  await ctx.addCookies([{ name: ".ROBLOSECURITY", value: "mock-only-notify-1", domain: ".roblox.com", path: "/", secure: true, httpOnly: true, sameSite: "None" }]);
  await until("the mock login cookie reached the extension", () => sw.evaluate(async () => !!(await chrome.cookies.get({ url: "https://www.roblox.com/", name: ".ROBLOSECURITY" }))));
  await cfg({ "notify.trades": true });
  const mark = await sw.evaluate(async () => {
    await self.__rxNotify.runNotifyTick({ now: Date.now(), fetch: async (url) => new Response(JSON.stringify(String(url).endsWith("/users/authenticated") ? { id: 1 } : { count: 0, data: [] }), { status: 200 }) });
    const got = await chrome.storage.local.get(["rx.us.last", "rx.us.mark"]);
    return { last: got["rx.us.last"], id: got["rx.us.mark"]?.id, kept: !!got["rx.us.mark"]?.c };
  });
  check("setup: one check remembers account 1 and its login", mark.last === 1 && mark.id === 1 && mark.kept, JSON.stringify(mark));
  await cfg({}); await settle();
  await sw.evaluate(async () => { const all = Object.keys(await chrome.storage.local.get(null)); await chrome.storage.local.remove(all.filter((k) => k.startsWith("rx.nt."))); }); // this check itself leaves nothing behind
  // nothing real may ever be requested: abort every roblox.com request not explicitly mocked below
  await ctx.route(/^https:\/\/([a-z0-9-]+\.)?roblox\.com\//, (r) => r.abort());

  // ── manifest ──
  check("manifest: notifications + alarms permissions", manifest.permissions.includes("notifications") && manifest.permissions.includes("alarms"), manifest.permissions.join(","));
  check("manifest: trades/catalog/friends hosts added", ["trades", "catalog", "friends"].every((h) => manifest.host_permissions.includes(`https://${h}.roblox.com/*`)));
  check("notifications API exists in the worker", await sw.evaluate(() => typeof chrome.notifications?.create === "function"));

  const step = steps(check, () => ctx.pages().at(-1));
  let a;
  /** No pop-up there: does this browser keep any at all? */
  const why = () => sw.evaluate(async () => {
    const level = await chrome.notifications.getPermissionLevel(), made = await chrome.notifications.create("probe", { type: "basic", iconUrl: chrome.runtime.getURL("icons/128.png"), title: "probe", message: "probe" }).then(() => "accepted", (e) => String(e));
    const kept = "probe" in await chrome.notifications.getAll(); await chrome.notifications.clear("probe");
    return `none; a plain one: permission ${level}, ${made}, ${kept ? "kept" : "dropped by the system"}`;
  });
  await step("alarms", async () => {
    // ── alarm registration ──
    await cfg({ "notify.trades": true }); await settle();
    a = await alarmsNow();
    check("trade notifications on -> 5-minute rx-notify alarm", a.length === 1 && a[0].n === "rx-notify" && a[0].p === 5, JSON.stringify(a));
    await cfg({}); await settle();
    check("turned off -> alarm cleared", (await alarmsNow()).length === 0);
    await cfg({ "notify.items": true }); await settle();
    a = await alarmsNow(); check("item notifier on but nothing watched -> no alarm", a.length === 0, JSON.stringify(a));
    await sw.evaluate(() => chrome.storage.local.set({ "rx.nt.items@1": [{ id: 5, type: "Asset", name: "Hat", target: null, added: 1 }] })); await changed(["rx.nt.items"]); await settle();
    a = await alarmsNow();
    check("a watched item starts the alarm", a.length === 1 && a[0].n === "rx-notify", JSON.stringify(a));
    await sw.evaluate(() => chrome.storage.local.remove("rx.nt.items@1")); await changed(["rx.nt.items"]); await settle();
    a = await alarmsNow(); check("removing the last watched item stops it", a.length === 0, JSON.stringify(a));
    await cfg({ "notify.friends": true }); await settle();
    a = await alarmsNow(); check("friends on but nobody watched -> no alarm", a.length === 0, JSON.stringify(a));
    await sw.evaluate(() => chrome.storage.local.set({ "roxtra.friends.pins@1": [10, 11] })); await changed(["roxtra.friends.pins"]); await settle();
    a = await alarmsNow();
    check("pinning a friend starts the shared 1-minute presence alarm (no second one)", a.length === 1 && a[0].n === "rx-playtime" && a[0].p === 1, JSON.stringify(a));
    await cfg({ "notify.friends": true, "notify.trades": true }); await settle();
    check("friends + trades: exactly the two alarms", (await alarmsNow()).map((x) => x.n).sort().join() === "rx-notify,rx-playtime");
  });
  await step("friends in the background", async () => {
    // ── friend events through the real worker with a mocked Roblox ──
    const run = await sw.evaluate(async () => {
      const calls = [], own = fetch; // Chrome loads the picture of a pop-up with the same `fetch` that is replaced here
      let phase = 0;
      const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: h });
      const f = async (url, init = {}) => {
        if (String(url).startsWith("chrome-extension:")) return own(url, init);
        calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
        if (String(url).endsWith("/users/authenticated")) return J({ id: 1 });
        if (String(url).includes("/v1/users")) return J({ data: [{ id: 10, name: "alice", displayName: "Alice" }] });
        if (!init.headers["x-csrf-token"]) return J({}, 403, { "x-csrf-token": "T" });
        return J({ userPresences: [{ userId: 10, userPresenceType: phase ? 2 : 0, placeId: 1818, rootPlaceId: 1818, lastLocation: "Classic <Crossroads>" }, { userId: 11, userPresenceType: 0 }] });
      };
      const t0 = Date.now();
      await chrome.storage.local.set({ "roxtra.settings": { "notify.friends": true } });
      const s1 = await self.__rxPlaytime.runTick({ fetch: f, now: t0 });
      phase = 1;
      const s2 = await self.__rxPlaytime.runTick({ fetch: f, now: t0 + 60_000 });
      const got = await chrome.storage.local.get(["rx.nt.log@1", "rx.nt.pres@1"]);
      const shown = await new Promise((r) => chrome.notifications.getAll(r));
      return { s1, s2, calls: calls.map((c) => c.url + " " + JSON.stringify(c.body)), log: got["rx.nt.log@1"], keys: Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("rx.nt.")), shown: Object.keys(shown), real: calls.every((c) => /presence|users/.test(c.url)) };
    });
    check("worker: the log lives under the signed-in account (user 1) and no unscoped rx.nt.* data key exists", run.keys.includes("rx.nt.log@1") && !run.keys.some((k) => /^rx\.nt\.(pres|log|seen|friends|trades|items|isnap)$/.test(k)), run.keys.join());
    check("worker: two mocked polls, friend ids ride in the same presence request", run.s1 === "watching" && run.s2 === "watching" && run.calls.some((c) => c.includes("presence") && c.includes('"userIds":[10,11]')), JSON.stringify(run.calls));
    check("worker: exactly one presence request per poll (plus one CSRF retry on the first)", run.calls.filter((c) => c.includes("presence")).length === 3, String(run.calls.length));
    check("worker: friend event written to the local log with name and game as plain text", run.log?.length === 1 && run.log[0].n === "Alice" && run.log[0].g === "Classic <Crossroads>" && run.log[0].k === "game", JSON.stringify(run.log));
    console.log("   note: real browser notification ids shown:", run.shown.length, run.shown[0] ?? "");
    check("worker: a real chrome notification was created", run.shown.length === 1 && run.shown[0].startsWith("rxn:g:1818:10:"), run.shown.join() || await why());
    await cfg({}); await sw.evaluate(() => chrome.storage.local.remove(["roxtra.friends.pins@1"])); await changed(["roxtra.friends.pins"]); await settle();
    check("everything off again: no alarms", (await alarmsNow()).length === 0);
  });
  await step("messages in the background", async () => {
    // ── new messages (RoGold-derived, shared/msgnotify.ts) through the real worker with a mocked Roblox ──
    await cfg({ "notify.messages": true }); await settle();
    a = await alarmsNow();
    check("message notifications on -> the same 5-minute rx-notify alarm", a.length === 1 && a[0].n === "rx-notify" && a[0].p === 5, JSON.stringify(a));
    check("manifest: privatemessages host added", manifest.host_permissions.includes("https://privatemessages.roblox.com/*"));
    const msg = await sw.evaluate(async () => {
      const calls = [], own = fetch;
      let unread = 0, box = [];
      const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
      const f = async (url, init = {}) => {
        const u = String(url); if (u.startsWith("chrome-extension:")) return own(url, init); calls.push((init.method ?? "GET") + " " + u);
        if (u.endsWith("/users/authenticated")) return J({ id: 1 });
        if (u.endsWith("/v1/messages/unread/count")) return J({ count: unread });
        if (u.includes("privatemessages.roblox.com/v1/messages?")) return J({ collection: box });
        return J({}, 404);
      };
      await chrome.notifications.getAll((all) => Object.keys(all).forEach((k) => chrome.notifications.clear(k)));
      const t0 = Date.now();
      const r1 = await self.__rxNotify.runNotifyTick({ fetch: f, now: t0 });
      unread = 1; box = [{ id: 77, subject: "Hello", body: "<p>Want to build?</p>", isRead: false, isSystemMessage: false, sender: { id: 5, name: "bob", displayName: "Bob" } }];
      const r2 = await self.__rxNotify.runNotifyTick({ fetch: f, now: t0 + 5 * 60_000 + 1 });
      const shown = await new Promise((r) => chrome.notifications.getAll(r));
      return { r1, r2, calls, shown: Object.keys(shown).filter((k) => k.includes(":pm:")) };
    });
    check("worker: messages poll = unread count, inbox only on baseline and when the count rose, GET only", msg.r1 === "ok" && msg.r2 === "ok" && msg.calls.filter((c) => c.includes("privatemessages")).length === 4 && msg.calls.every((c) => c.startsWith("GET ")), JSON.stringify(msg.calls));
    check("worker: one real chrome notification for the new message", msg.shown.length === 1 && msg.shown[0].startsWith("rxn:pm:77:"), msg.shown.join() || await why());
    await cfg({}); await settle();
    await ctx.clearCookies({ name: ".ROBLOSECURITY" });
  });
  // ── Activity page ──
  const T0 = Date.now();
  const rows = [];
  for (let i = 0; i < 60; i++) rows.push({ t: T0 - i * 600_000, id: 100 + (i % 3), n: ["Alice", "Bob", "Cyrus"][i % 3], u: ["alice1", "bob2", "cyrus3"][i % 3], k: i % 5 === 4 ? "online" : "game", g: i % 5 === 4 ? "" : ["Adopt Me!", "Brookhaven", "Doors"][i % 3], rp: i % 5 === 4 ? 0 : 1000 + (i % 3) });
  await sw.evaluate(async ({ rows, T0 }) => {
    await chrome.storage.local.set({
      "rx.nt.log@1": rows, "rx.nt.log@2": [{ t: T0 - 5000, id: 300, n: "Zed", u: "zed9", k: "game", g: "Bloxburg", rp: 2000 }], "rx.nt.friends@2": [9], "rx.nt.items@2": [{ id: 333, type: "Asset", name: "Other Cap", target: null, added: 1 }], "rx.nt.names": { 7: { n: "Pinned Pete", u: "pete" }, 8: { n: "Chosen Chloe", u: "chloe" } },
      "roxtra.friends.pins@1": [7], "roxtra.friends.pins@2": [99], "rx.nt.friends@1": [8],
      "rx.nt.items@1": [{ id: 111, type: "Asset", name: "Cool Hat", target: 80, added: 1 }, { id: 222, type: "Bundle", name: "Mega <b>Bundle</b>", target: null, added: 2 }],
      "roxtra.settings": { "notify.friends": true, "notify.items": true, "notify.quiet": true, "notify.quietFrom": 22, "notify.quietTo": 8 },
    });
  }, { rows, T0 });
  // the friends picker: mocked own id + friends list + names (all read-only; Roblox's friends list has empty names since 2026-12)
  const friendReq = [], NAMES = [{ id: 1, name: "alice1", displayName: "Alice One" }, { id: 2, name: "bob2", displayName: "Bob Two" }, { id: 7, name: "pete", displayName: "Pinned Pete" }, { id: 8, name: "chloe", displayName: "Chosen Chloe" }, { id: 9, name: "dan", displayName: "Dan the Man" }, { id: 12, name: "eve", displayName: "Eve" }];
  const cors = { "access-control-allow-origin": `chrome-extension://${id}`, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
  const mock = (url, body, note = false) => ctx.route(url, (r) => { const q = r.request(); if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); if (note) friendReq.push(q.url()); return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(typeof body === "function" ? body(q) : body) }); });
  const FRIENDS = "https://friends.roblox.com/v1/users/1/friends", lists = () => friendReq.filter((u) => u === FRIENDS).length;
  await mock("https://users.roblox.com/v1/users/authenticated", { id: 1, name: "alice1", displayName: "Alice One" }, true);
  await mock("https://users.roblox.com/v1/users", (q) => ({ data: NAMES.filter((n) => q.postDataJSON().userIds.includes(n.id)) }));
  await mock(FRIENDS, { data: [7, 8, 9, 12].map((n) => ({ id: n, name: "", displayName: "" })) }, true);
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message)); pg.setDefaultTimeout(10000);
  const stored = (k) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key], k), soon = (what, run) => until(what, run, 8000).catch(() => {});
  const text = (sel) => pg.locator(sel).textContent(), logText = () => pg.locator("#ac-log").evaluate((e) => [...e.children].map((c) => c.textContent).join("\n")), logSays = (re) => soon(String(re), async () => re.test(await logText())); // each part on its own line: "Delete all" stands right before the number
  const tab = async (name, at) => { await pg.getByRole("tab", { name, exact: true }).click(); await pg.locator(at).waitFor(); await until("the old tab is gone", async () => !(await pg.locator("[data-rx-leaving]").count())); await whole(pg.locator(at)); };
  const ask = pg.getByRole("alertdialog"), answer = (name) => confirmWith(ask, name);
  // the list draws only the rows in view: scroll through all of it
  const logRows = () => pg.locator("#ac-log .ac-row").evaluateAll((l) => l.filter((r) => !r.closest("[data-rx-leaving]")).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((r) => [r.querySelector("time").dateTime, r.querySelector("p").textContent, r.querySelector("a")?.getAttribute("href") ?? ""]));
  const allRows = async () => { const seen = new Map(); for (let y = 0; ; y += 500) { await pg.evaluate((to) => scrollTo(0, to), y); await pg.waitForTimeout(120); for (const r of await logRows()) seen.set(r[0], r); if (await pg.evaluate((to) => to + innerHeight >= document.documentElement.scrollHeight, y)) break; } await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(120); return [...seen.values()]; };
  const account = async (name) => { await pg.locator("#vu-select").click(); const o = pg.getByRole("option", { name }); await whole(o); await o.click(); await until("closed", async () => !(await pg.getByRole("option").count())); };
  await step("Activity: log", async () => {
    await pg.goto(`chrome-extension://${id}/options/activity.html`);
    await pg.locator("#ac-log .ac-row").first().waitFor();
    const top = await logRows(), every = await allRows();
    check("log shows rows, newest first, and scrolling reaches all 60", every.length === 60 && top.length > 5 && top.every((r, i) => !i || top[i - 1][0] > r[0]), `${every.length} ${top.length}`);
    check("log heading counts rows", /\b60 entries/.test(await logText()), (await logText()).slice(0, 200));
    check("newest row first, with game link", top[0][0] === new Date(T0).toISOString() && top[0][1] === "Alice started Adopt Me!", top[0].join(" "));
    check("game name links to the game page", top[0][2] === "https://www.roblox.com/games/1000", top[0][2]);
    check("online rows read as came online", every.filter((r) => / came online$/.test(r[1])).length === 12);
  });
  const watchedRows = pg.locator("#ac-friends > .rows > .ac-fr");
  const its = pg.locator("#ac-items .ac-it");
  await step("Activity: search", async () => {
    const find = pg.locator("#ac-search");
    await whole(find); await find.fill("brook"); await logSays(/\d+ of 60/);
    const brook = await allRows(), nB = brook.length;
    check("search filters by game", nB > 10 && nB < 20 && brook.every((r) => r[1].includes("Brookhaven")) && (await logText()).includes(`${nB} of 60`), String(nB));
    await find.fill("CYRUS3"); await logSays(/20 of 60/);
    const cyrus = await allRows();
    check("search matches username, case-insensitive", cyrus.length === 20 && cyrus.every((r) => r[1].startsWith("Cyrus ")), String(cyrus.length));
    await find.click(); await find.fill("zzzz"); await logSays(/No matches\./);
    check("no match shows the empty text", /No matches\./.test(await text("#ac-log .ac-empty")) && (await pg.locator("#ac-log .ac-row:visible").count()) === 0);
    check("typing keeps focus in the search box", await find.evaluate((e) => e.getRootNode().activeElement === e));
    await find.fill(""); await logSays(/\b60 entries/);
  });
  await step("Activity: lists and accounts", async () => {
    await tab("Friends", "#ac-friends");
    const fr1 = await watchedRows.allTextContents();
    check("watched friends: one chosen, one pinned", fr1.length === 2 && /Chosen Chloe.*chosen/.test(fr1[0]) && /Pinned Pete.*pinned/.test(fr1[1]), fr1.join(" | "));
    await tab("Items", "#ac-items");
    check("watched items listed, HTML in a name is text", (await its.count()) === 2 && (await its.nth(1).locator("a").textContent()) === "Mega <b>Bundle</b>" && (await its.nth(1).locator("a").getAttribute("href")) === "https://www.roblox.com/bundles/222");
    const state = await text("#ac-state");
    check("state strip shows the settings", /Friend activity: On/.test(state) && /Trades: Off/.test(state) && /22:00 to 8:00/.test(state), state);
    check("opening the page asks who is signed in, never for the friends list", friendReq.length === 1 && /users\/authenticated$/.test(friendReq[0]), friendReq.join());
    await pg.locator("#vu-select").click(); await pg.getByRole("option").first().waitFor();
    const who = (await pg.getByRole("option").allTextContents()).map((x) => x.trim()).join("|");
    check("account bar: signed-in account 1 selected, account 2 (public name) listed", who === "Alice One (@alice1) (signed in now)|Bob Two (@bob2)" && /Alice One/.test(await text("#vu-select")), who);
    await pg.keyboard.press("Escape"); await until("closed", async () => !(await pg.getByRole("option").count()));
    await tab("Friend activity", "#ac-log");
    await pg.screenshot({ path: path.join(OUT, "activity-page.png"), fullPage: true });
  });
  await step("Activity: account 2", async () => {
    // switch scenario: account 2 has its own log, friend and item; none of account 1's rows leak in
    await tab("Friend activity", "#ac-log"); await account(/Bob Two/); await logSays(/\b1 entry/);
    const two1 = await allRows();
    check("account 2: only its own log row", two1.length === 1 && two1[0][1] === "Zed started Bloxburg" && /\b1 entry/.test(await logText()), JSON.stringify(two1) + (await logText()).slice(0, 200));
    await tab("Items", "#ac-items");
    check("account 2: its own watched item, none of account 1's", (await its.count()) === 1 && /Other Cap/.test(await its.first().textContent()));
    await tab("Friends", "#ac-friends");
    const fr2 = await watchedRows.allTextContents();
    check("account 2: its own chosen friend and its own pin only (account 1's chosen friend and pin 'Pinned Pete' are not shown)", fr2.length === 2 && fr2.some((t) => /chosen/.test(t)) && fr2.some((t) => /pinned/.test(t)) && !fr2.some((t) => /Chosen Chloe|Pinned Pete/.test(t)), JSON.stringify(fr2));
    check("account 2 is flagged as not signed in, and choosing friends is disabled for it", /Not the signed-in account/.test(await text("#vu-bar")) && (await pg.locator("#ac-choose").isDisabled()));
    await pg.screenshot({ path: path.join(OUT, "activity-page-account2.png"), fullPage: true });
    await tab("Friend activity", "#ac-log");
    await account(/Alice One/); await logSays(/\b60 entries/);
    check("back to account 1: its 60 rows", (await allRows()).length === 60 && !/Not the signed-in account/.test(await text("#vu-bar")));
  });
  await step("Activity: choose friends", async () => {
    // choose friends
    if (!/Alice One/.test(await text("#vu-select"))) await account(/Alice One/);
    await tab("Friends", "#ac-friends");
    check("no friends list was asked for before the click", lists() === 0, friendReq.join());
    const picks = pg.locator("#ac-picker .ac-fr");
    await pg.locator("#ac-choose").click(); await picks.first().waitFor();
    check("Choose friends: the friends list is requested once, only on click", lists() === 1, friendReq.join());
    const names = await picks.allTextContents();
    check("picker lists my friends, sorted", names.length === 4 && ["Chosen Chloe", "Dan the Man", "Eve", "Pinned Pete"].every((n, i) => names[i].startsWith(n)), names.join(" | "));
    const pick = pg.locator("#ac-pq"); await whole(pick); await pick.fill("dan"); await soon("one friend", async () => (await picks.count()) === 1);
    check("picker search", (await picks.count()) === 1 && /Dan the Man/.test(await picks.first().textContent()));
    await picks.getByRole("button", { name: "Watch", exact: true }).click(); await soon("saved", async () => (await stored("rx.nt.friends@1"))?.length === 2);
    const chosen = { list: await stored("rx.nt.friends@1"), names: await stored("rx.nt.names") };
    check("Watch adds the friend to the chosen list and remembers the name", JSON.stringify(chosen.list) === "[8,9]" && chosen.names["9"]?.n === "Dan the Man", JSON.stringify(chosen));
    await soon("three rows", async () => (await watchedRows.count()) === 3);
    check("watched list updates live", (await watchedRows.count()) === 3 && /\(3 of 50\)/.test(await text("#ac-friends h2")));
    await pg.screenshot({ path: path.join(OUT, "activity-page-picker.png"), fullPage: true });
    await watchedRows.filter({ hasText: "Dan the Man" }).getByRole("button", { name: "Stop watching" }).click();
    await ask.waitFor(); check("Stop watching asks first", JSON.stringify(await stored("rx.nt.friends@1")) === "[8,9]");
    await answer("Stop watching"); await soon("removed", async () => (await stored("rx.nt.friends@1"))?.length === 1);
    const four = []; for (const k of ["rx.nt.friends@1", "roxtra.friends.pins@1", "roxtra.friends.pins@2", "rx.nt.friends@2"]) four.push(await stored(k));
    check("Stop watching removes a chosen friend (pins untouched)", JSON.stringify(four) === "[[8],[7],[99],[9]]", JSON.stringify(four));
  });
  await step("Activity: items", async () => {
    // items: edit target + remove
    await tab("Items", "#ac-items");
    await its.first().getByRole("textbox").fill("60"); await its.first().getByRole("button", { name: "Save" }).click(); await soon("target", async () => (await stored("rx.nt.items@1"))[0].target === 60);
    check("item target can be edited", (await stored("rx.nt.items@1"))[0].target === 60);
    await its.nth(1).getByRole("button", { name: "Remove" }).click(); await ask.waitFor();
    check("removing an item asks first", (await stored("rx.nt.items@1")).length === 2);
    await answer("Remove"); await soon("removed", async () => (await stored("rx.nt.items@1")).length === 1 && (await its.count()) === 1);
    check("item can be removed", (await stored("rx.nt.items@1")).length === 1 && (await stored("rx.nt.items@1"))[0].id === 111 && (await its.count()) === 1);
  });
  await step("Activity: delete all", async () => {
    // Delete all
    await tab("Friend activity", "#ac-log");
    await pg.locator("#ac-delete").click(); await ask.waitFor();
    const warned = await ask.textContent(); await answer("Cancel"); await pg.waitForTimeout(300);
    check("Delete all asks first; cancelling keeps the log", /cannot be undone/.test(warned) && (await stored("rx.nt.log@1")).length === 60, warned);
    await pg.locator("#ac-delete").click(); await answer("Delete all"); await logSays(/Nothing logged yet/);
    const after = await sw.evaluate(async () => { const a = await chrome.storage.local.get(null); return { log: a["rx.nt.log@1"], log2: a["rx.nt.log@2"]?.length, items: a["rx.nt.items@1"]?.length, ext: a["rx.nt.friends@1"], pins: a["roxtra.friends.pins@1"], pins2: a["roxtra.friends.pins@2"], settings: !!a["roxtra.settings"], names: !!a["rx.nt.names"] }; });
    check("Delete all removes this account's log only (its watch lists, account 2's log, pins, settings stay)", after.log === undefined && after.log2 === 1 && after.items === 1 && JSON.stringify(after.ext) === "[8]" && JSON.stringify(after.pins) === "[7]" && JSON.stringify(after.pins2) === "[99]" && after.settings && after.names, JSON.stringify(after));
    check("page shows the empty log", (await pg.locator("#ac-log .ac-row:visible").count()) === 0 && /Nothing logged yet/.test(await text("#ac-log .ac-empty")));
  });
  await step("Activity: no friends list", async () => {
    // picker failure message, on a fresh page that has no list yet
    await ctx.unroute(FRIENDS); // refused from here on
    await pg.reload(); await pg.locator("#ac-log").waitFor(); await tab("Friends", "#ac-friends");
    await pg.locator("#ac-choose").click(); await until("the message", async () => /Could not/.test(await text("#ac-pmsg")), 20000).catch(() => {});
    check("friends list failure is explained, nothing breaks", /Could not load your friends/.test(await text("#ac-pmsg")) && (await text("#ac-choose")).trim() === "Choose friends" && (await watchedRows.count()) === 2, await text("#ac-pmsg"));
  });
  check("no page errors on the Activity page", errs.length === 0, errs.join("|"));

  // ── "Watch this item" content hook on a mocked item page ──
  await sw.evaluate(() => chrome.storage.local.clear());
  let pageUser = 1; // the page's own user-data meta tag says who is signed in (0 = logged out)
  const html = (t) => `<!doctype html><html><head><title>${t} - Roblox</title><meta name="user-data" data-userid="${pageUser}"></head><body><div class="content"><div class="item-details-name-row"><h1>${t}</h1></div><div id="item-details-container">price area</div><div id="asset-resale-data-container"></div></div></body></html>`;
  // stand-in pages for every address used below; anything else a page asks for is refused
  const TITLES = { "/catalog/424242/": "Test Hat", "/bundles/777/": "Test Bundle" }, PAGES = /^https:\/\/www\.roblox\.com\/([a-z]{2}(-[a-z]{2})?\/)?(catalog|bundles|games|users|home)(\/|$)/;
  await ctx.route(PAGES, (r) => r.request().resourceType() !== "document" ? r.fallback() : r.fulfill({ status: 200, contentType: "text/html", body: html(Object.entries(TITLES).find(([p]) => r.request().url().includes(p))?.[1] ?? "Some page") }));
  const ip = await ctx.newPage(); const ierrs = []; ip.on("pageerror", (e) => ierrs.push(e.message)); ip.setDefaultTimeout(10000);
  const list = (n) => stored(`rx.nt.items@${n}`), has = (n, run) => until(`list of ${n}`, async () => run((await list(n)) ?? []), 8000).catch(() => {});
  const row = (p) => ({ on: p.getByRole("switch", { name: "Watch this item" }), price: p.getByRole("textbox", { name: "Alert at or below (R$)" }), async there() { await this.on.waitFor(); await whole(this.on); }, watching() { return this.on.isChecked(); } });
  const w = row(ip);
  await step("Watch: switched on", async () => {
    await ip.goto("https://www.roblox.com/catalog/424242/Test-Hat"); await ip.waitForTimeout(1200);
    check("setting OFF (default): no Watch button", (await w.on.count()) === 0);
    await cfg({ "notify.items": true });
    await w.there();
    check("turning the setting on adds the button live", !(await w.watching()) && !(await w.price.isVisible()));
  });
  await step("Watch: which pages", async () => {
    // breaks if the watch code loads on other pages, or stops loading on /de/... links
    const asks = async (at, ms) => { const p = await ctx.newPage(); let hit = false; p.on("request", (r) => { if (/\/f\/discover-chat-watch\.js/.test(r.url())) hit = true; }); await p.goto(`https://www.roblox.com${at}`); const end = Date.now() + ms; while (!hit && Date.now() < end) await p.waitForTimeout(100); await p.close(); return hit; };
    const yes = ["/catalog/1/x", "/bundles/1/x", "/de/catalog/1/x", "/pt-br/bundles/1/x"], no = ["/home", "/games/1/x", "/de/games/1/x", "/users/1/catalog/2"], where = {};
    for (const at of yes) where[at] = await asks(at, 8000);
    for (const at of no) where[at] = await asks(at, 2000);
    check("watch code only on catalog and bundles pages, with or without a language prefix", yes.every((p) => where[p]) && !no.some((p) => where[p]), JSON.stringify(where));
  });
  await step("Watch: row, target, stop", async () => {
    await ip.bringToFront();
    // WP2 (docs/port/FEATURE-AUDIT.md B9): Watch is the Watch row of the one ROXTRA block under the price, not a box under the title
    check("button is the Watch row of the ROXTRA block, under the price area and not between the title and the price", (await ip.locator('#rx-item > [slot="watch"]').getByRole("switch", { name: "Watch this item" }).count()) === 1 && await ip.evaluate(() => { const card = document.getElementById("rx-item"), label = card.shadowRoot.querySelector('slot[name="watch"]').previousElementSibling, t = document.querySelector(".item-details-name-row"); return label?.textContent === "Watch" && t.nextElementSibling !== card && !!(document.getElementById("item-details-container").compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING); }));
    await w.on.click(); await has(1, (l) => l.length === 1);
    const w1 = (await list(1)) ?? [];
    check("watching stores id, type, name (from the page) and no target", w1.length === 1 && w1[0].id === 424242 && w1[0].type === "Asset" && w1[0].name === "Test Hat" && w1[0].target === null, JSON.stringify(w1));
    await w.price.waitFor().catch(() => {});
    check("button now says it is watching, and the target price can be set", (await w.watching()) && await w.price.isVisible());
    await whole(w.price); await w.price.fill("75"); await w.price.press("Enter"); await has(1, (l) => l[0]?.target === 75);
    check("target price saved", (await list(1))[0].target === 75);
    await ip.screenshot({ path: path.join(OUT, "watch-button.png"), fullPage: true });
    await w.on.click(); await has(1, (l) => !l.length);
    check("stop watching removes it", ((await list(1)) ?? []).length === 0 && !(await w.watching()));
  });
  await step("Watch: bundles", async () => {
    // bundles use their own type
    await sw.evaluate(() => chrome.storage.local.remove("rx.nt.items@1"));
    const bp = await ctx.newPage(), bw = row(bp); await bp.goto("https://www.roblox.com/bundles/777/Test-Bundle"); await bw.there(); await bw.on.click(); await has(1, (l) => l.length === 1);
    const wb = (await list(1)) ?? [];
    check("bundle page watches type Bundle", wb.length === 1 && wb[0].type === "Bundle" && wb[0].id === 777, JSON.stringify(wb)); await bp.close(); await ip.bringToFront();
  });
  await step("Watch: account 2", async () => {
    // switch scenario: signed in as account 2 the same item page has its OWN list (account 1's watch is not shown), and logged out there is no button
    await sw.evaluate(() => chrome.storage.local.set({ "rx.nt.items@1": [{ id: 424242, type: "Asset", name: "Test Hat", target: 75, added: 1 }] }));
    pageUser = 2; await ip.reload(); await w.there();
    check("account 2 does not see account 1's watch on the same item", !(await w.watching()) && !(await w.price.isVisible()));
    await w.on.click(); await has(2, (l) => l.length === 1);
    const two = { one: await list(1), two: await list(2) };
    check("account 2's watch is stored under account 2 and account 1's list is unchanged", two.two?.length === 1 && two.one?.length === 1 && two.one[0].target === 75 && two.two[0].target === null, JSON.stringify(two));
    pageUser = 0; await ip.reload(); await ip.waitForTimeout(1500);
    check("logged out: no Watch button (no account to attach it to) and nothing written", (await w.on.count()) === 0 && JSON.stringify({ one: await list(1), two: await list(2) }) === JSON.stringify(two));
    pageUser = 1; await ip.reload(); await w.there(); // back to account 1
    check("account 1 sees its own watch and target again", (await w.watching()) && (await w.price.inputValue()) === "75");
  });
  await step("Watch: 20 at most", async () => {
    // the cap of 20
    await sw.evaluate(async () => { await chrome.storage.local.remove(["rx.nt.items@2", "rx.nt.items@1"]); await chrome.storage.local.set({ "rx.nt.items@1": Array.from({ length: 20 }, (_, i) => ({ id: 1 + i, type: "Asset", name: "I" + i, target: null, added: 1 })) }); });
    await ip.reload(); await w.there(); await w.on.click();
    const full = ip.getByRole("alert").filter({ hasText: /already/ }); await full.waitFor().catch(() => {});
    check("21st item is refused with a message", (await full.count()) === 1 && (await list(1)).length === 20 && !(await list(1)).some((x) => x.id === 424242));
  });
  await step("Watch: switched off", async () => {
    await cfg({}); await w.on.waitFor({ state: "detached" }).catch(() => {});
    check("turning the setting off removes the button live", (await w.on.count()) === 0);
    check("no page errors on the item page", ierrs.length === 0, ierrs.join("|"));
  });
  await step("options page", async () => {
    // ── options page ──
    // 2026-12-20: the options page was redesigned (#shell, rows carry data-id; no per-group sections), so rows are found by setting id.
    const op = await ctx.newPage(); await op.goto(`chrome-extension://${id}/options/options.html`); await op.locator("#shell.all").waitFor();
    const IDS = ["notify.friends", "notify.friendsPinned", "notify.trades", "notify.messages", "notify.items", "notify.newReleases", "notify.quiet", "messages.view", "messages.actions"];
    const optRows = []; // rows of other groups are there but hidden
    for (const k of IDS) { const r = op.locator(`.row[data-id="${k}"]`), here = (await r.count()) === 1; optRows.push({ k, here, c: here && await r.getByRole("switch", { includeHidden: true }).first().isChecked() }); }
    check("options: every notification setting has a row", optRows.every((r) => r.here), JSON.stringify(optRows.filter((r) => !r.here)));
    await op.locator("#nav-manage-settings").click(); await op.locator("#activity-link").waitFor().catch(() => {});
    check("options: Activity link", (await op.locator("#activity-link").count()) === 1 && /activity\.html$/.test(await op.locator("#activity-link").getAttribute("href")));
    // Sub-options of an OFF parent may default ON (pinned friends, new releases); the page-only "Clean messages view" defaults ON.
    check("options: background toggles default OFF; pinned, new releases, messages view default ON",
      optRows.filter((r) => r.c).map((r) => r.k).sort().join() === ["messages.view", "notify.friendsPinned", "notify.newReleases"].sort().join(), JSON.stringify(optRows));
  });
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
