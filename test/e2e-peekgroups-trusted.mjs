// Mocked e2e (MOCK ONLY, no live Roblox writes): the community hover card (peek.groups) in light and dark, and the Trusted friend control on a
// profile (friends.trusted, default OFF): nothing is sent with the setting off, nothing without a confirm, and the live status is re-read first.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-peekgroups-trusted.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, colours, press, shown, steps, until } from "./communities/kit.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-pg-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 760 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx); // the first install opens the options page: closed, so it cannot take over a test tab
await ctx.route((u) => u.protocol !== "chrome-extension:", (r) => r.abort()); // what no route below answers never reaches Roblox
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const LIST = (theme) => `<!doctype html><html><head><meta charset="utf-8"><title>List (mock)</title><meta name="user-data" data-userid="10" data-name="me"><style>body{margin:0;font:16px Arial,sans-serif;padding:40px}</style></head>
<body class="rbx-body ${theme}-theme"><p><a id="g" href="https://www.roblox.com/communities/9/Builders">Builders community</a></p><p><a id="cfg" href="/communities/configure?id=9">Configure</a></p>
<div id="rx-own"><a id="own" href="/communities/9/Builders">in a ROXTRA panel</a></div><div style="height:600px"></div></body></html>`;
const PROFILE = `<!doctype html><html><head><meta charset="utf-8"><title>Profile (mock)</title><meta name="user-data" data-userid="10" data-name="me"><style>body{margin:0;font:16px Arial,sans-serif}.user-profile-header{max-width:800px;margin:24px auto;padding:16px}button{font:inherit;margin-right:8px;padding:6px 12px}</style></head>
<body class="rbx-body light-theme"><div class="user-profile-header"><h1>Amy A</h1><div class="actions"><button id="msg">Message</button><button id="fr">Friends</button></div></div></body></html>`;
const posts = []; const statusCalls = []; let trust = "Friends"; let groupCalls = 0;
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: 10, name: "me" }) }));
  await page.route(/groups\.roblox\.com\/v1\/groups\/9$/, (r) => { groupCalls++; r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: 9, name: "Builders Guild", description: "We build things together.\nEvery weekend.", memberCount: 12345, hasVerifiedBadge: true, isLocked: false, publicEntryAllowed: true,
    owner: { userId: 1, username: "owner1", displayName: "Owner One", hasVerifiedBadge: false }, shout: { body: "Event on Saturday!", poster: { userId: 1, username: "owner1", displayName: "Owner One" }, updated: "2024-01-02T00:00:00Z" } }) }); });
  await page.route(/games\.roblox\.com\/v2\/groups\/9\/games/, (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [{ placeVisits: 1500000 }, { placeVisits: 2500 }] }) }));
  await ctx.route(/groups\.roblox\.com\/v2\/groups\?groupIds=9/, (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [{ id: 9, created: "2019-05-01T00:00:00Z" }] }) })); // the worker asks for this one
  await page.route(/thumbnails\.roblox\.com\/v1\/groups\/icons/, (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [{ targetId: 9, state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/icon.png" }] }) }));
  await page.route("https://tr.rbxcdn.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await page.route(/friends\.roblox\.com\/v1\/my\/trusted-friends\/(\d+)\/status/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre }); statusCalls.push(r.request().url()); r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ status: trust }) }); });
  await page.route(/friends\.roblox\.com\/v1\/users\/\d+\/(send-trusted-friend-request|accept-trusted-friend-request|decline-trusted-friend-request|remove-trusted-friend)/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    posts.push(r.request().url().split("/").pop()); r.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.route(/www\.roblox\.com\/list-(light|dark)/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: LIST(/dark/.test(r.request().url()) ? "dark" : "light") }));
  await page.route(/www\.roblox\.com\/users\/102\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: PROFILE }));

  const stage = steps(check, () => page); // a part that stops is a failure, and the parts after it still run
  const control = page.locator('[data-rx="trusted"]'), add = control.getByRole("button", { name: /add/i }), remove = control.getByRole("button", { name: /remove/i });
  const ask = page.locator("dialog[open][role=alertdialog]"), no = ask.getByRole("button", { name: "Cancel" }), yes = ask.locator("footer button").last();
  const says = (re) => until(String(re), async () => re.test(await page.evaluate(() => { const go = (n) => (n.nodeType === 3 ? n.data : n.localName === "style" || n.localName === "script" ? "" : [...(n.shadowRoot?.childNodes ?? []), ...n.childNodes].map(go).join(" ")); return go(document.body); })), 8000); // beside the control or in a message, whichever it is
  // ── community card ──
  const card = page.locator("#rx-peek:popover-open");
  await setSettings({ "peek.enabled": true, "peek.delay": 100 });
  for (const theme of ["light", "dark"]) await stage(`card, ${theme}`, async () => {
    await page.goto(`https://www.roblox.com/list-${theme}`, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(500);
    await page.mouse.move(5, 5); await page.hover("#g");
    await card.getByText("Builders Guild").first().waitFor({ timeout: 8000 });
    await until("visits and date", async () => /visits[\s\S]*Created|Created[\s\S]*visits/.test(await card.locator(".card").innerText()), 8000).catch(() => {});
    const t = (await card.locator(".card").innerText()).replace(/\s+/g, " ");
    check(`${theme}: card shows name, owner, members, visits, created, description, shout`, /Builders Guild/.test(t) && /@owner1/.test(t) && /12\.3K\s*members/.test(t) && /1\.5M\s*visits/.test(t) && /Created/.test(t) && /We build/.test(t) && /Event on Saturday/.test(t), t);
    const look = await colours(card.locator(".card")), lum = (c) => (c[0] + c[1] + c[2]) / 3;
    check(`${theme}: card follows the theme`, look.back[3] === 1 && (theme === "dark" ? lum(look.back) < 90 && lum(look.text) > 150 : lum(look.back) > 200 && lum(look.text) < 110), JSON.stringify(look));
    await page.screenshot({ path: path.join(OUT, `peekgroups-${theme}.png`) });
  });
  await stage("card: once per community, and where it stays away", async () => {
    check("10 min cache: the community was fetched once for two hovers", groupCalls === 1, String(groupCalls));
    await page.mouse.move(600, 600); await page.waitForTimeout(400);
    await page.hover("#own"); await page.waitForTimeout(600);
    check("links inside ROXTRA panels do not open a card", (await card.count()) === 0);
    await page.mouse.move(600, 600); await page.waitForTimeout(400);
    await page.hover("#cfg"); await page.waitForTimeout(600);
    check("configure links (no numeric id) do not open a card", (await card.count()) === 0);
    await setSettings({ "peek.groups": false });
    await page.goto("https://www.roblox.com/list-light", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(500);
    await page.hover("#g"); await page.waitForTimeout(800);
    check("peek.groups off: no community card", (await card.count()) === 0);
  });
  await setSettings({ "peek.groups": true });

  // ── trusted friend: OFF by default ──
  await stage("trusted: off", async () => {
    await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
    check("friends.trusted default off: no control, no status read, nothing sent", (await control.count()) === 0 && statusCalls.length === 0 && posts.length === 0);
  });
  await setSettings({ "friends.trusted": true });
  await stage("trusted: ask, then send once", async () => {
    await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" });
    await add.waitFor({ timeout: 8000 });
    check("control sits after Roblox's own buttons", await page.evaluate(() => document.querySelector('[data-rx="trusted"]').previousElementSibling?.id === "fr"));
    await press(add); await ask.waitFor();
    check("nothing sent before the confirm is answered", posts.length === 0);
    await page.screenshot({ path: path.join(OUT, "trusted-confirm.png") });
    await press(no); await until("the question closes", async () => (await ask.count()) === 0); await page.waitForTimeout(300);
    check("Cancel: nothing sent", posts.length === 0);
    await press(add); await ask.waitFor();
    await shown(yes); await until("the button is awake", () => yes.isEnabled()); // or the click below would prove nothing
    await yes.evaluate((b) => b.click()); await page.waitForTimeout(300);
    check("a script click on the confirm sends nothing", posts.length === 0 && (await ask.count()) === 1);
    const before = statusCalls.length;
    await press(yes);
    await says(/request sent/i);
    check("Yes: live status re-read, then exactly one send-trusted-friend-request", statusCalls.length === before + 1 && posts.join() === "send-trusted-friend-request", posts.join());
  });
  // stale page: the page says Friends, Roblox now says TrustedFriends -> nothing sent
  await stage("trusted: changed meanwhile, then remove", async () => {
    posts.length = 0; trust = "Friends";
    await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" });
    await add.waitFor({ timeout: 8000 });
    trust = "TrustedFriends";
    await press(add); await ask.waitFor(); await press(yes);
    await says(/changed/i);
    check("status changed meanwhile: zero writes", posts.length === 0, posts.join());
    await remove.waitFor({ timeout: 8000 }).catch(() => {});
    check("after the re-read it offers Remove", (await remove.count()) === 1);
    await press(remove); await ask.waitFor();
    check("remove confirm warns they stay a friend", /stay your friend/.test(await ask.textContent()));
    await press(yes);
    await says(/no longer a trusted friend/i);
    check("remove: one remove-trusted-friend", posts.join() === "remove-trusted-friend", posts.join());
  });
  await stage("trusted: not friends", async () => {
    trust = "NotFriends"; posts.length = 0;
    await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
    check("not friends: nothing shown", (await control.getByRole("button").count()) === 0);
  });
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
