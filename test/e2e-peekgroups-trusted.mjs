// Mocked e2e (MOCK ONLY, no live Roblox writes): the community hover card (peek.groups) in light and dark, and the Trusted friend control on a
// profile (friends.trusted, default OFF): nothing is sent with the setting off, nothing without a confirm, and the live status is re-read first.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-pg-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 760 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
// first install opens the options page (background.ts onInstalled): let it open and close it, so it cannot take over a test tab
await ctx.waitForEvent("page", { predicate: (p) => p.url().includes("options.html"), timeout: 3000 }).then((p) => p.close(), () => {});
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
  await page.route(/groups\.roblox\.com\/v2\/groups\?groupIds=9/, (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [{ id: 9, created: "2019-05-01T00:00:00Z" }] }) }));
  await page.route(/thumbnails\.roblox\.com\/v1\/groups\/icons/, (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [{ targetId: 9, state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/icon.png" }] }) }));
  await page.route("https://tr.rbxcdn.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await page.route(/friends\.roblox\.com\/v1\/my\/trusted-friends\/(\d+)\/status/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre }); statusCalls.push(r.request().url()); r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ status: trust }) }); });
  await page.route(/friends\.roblox\.com\/v1\/users\/\d+\/(send-trusted-friend-request|accept-trusted-friend-request|decline-trusted-friend-request|remove-trusted-friend)/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    posts.push(r.request().url().split("/").pop()); r.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.route(/www\.roblox\.com\/list-(light|dark)/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: LIST(/dark/.test(r.request().url()) ? "dark" : "light") }));
  await page.route(/www\.roblox\.com\/users\/102\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: PROFILE }));

  // ── community card ──
  await setSettings({ "peek.enabled": true, "peek.delay": 100 });
  for (const theme of ["light", "dark"]) {
    await page.goto(`https://www.roblox.com/list-${theme}`, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(500);
    await page.mouse.move(5, 5); await page.hover("#g");
    await page.waitForSelector("#rx-peek.rx-show .rx-gstats", { timeout: 8000 });
    const t = await page.textContent("#rx-peek");
    check(`${theme}: card shows name, owner, members, visits, created, description, shout`, /Builders Guild/.test(t) && /@owner1/.test(t) && /12\.3K\s*members/.test(t) && /1\.5M\s*visits/.test(t) && /Created/.test(t) && /We build/.test(t) && /Event on Saturday/.test(t), t);
    const colors = await page.evaluate(() => { const c = getComputedStyle(document.getElementById("rx-peek")); return [c.backgroundColor, c.color]; });
    check(`${theme}: card follows the theme`, theme === "dark" ? colors[0] !== "rgb(255, 255, 255)" : true, colors.join());
    await page.screenshot({ path: path.join(OUT, `peekgroups-${theme}.png`) });
  }
  check("10 min cache: the community was fetched once for two hovers", groupCalls === 1, String(groupCalls));
  await page.mouse.move(600, 600); await page.waitForTimeout(400);
  await page.hover("#own"); await page.waitForTimeout(600);
  check("links inside ROXTRA panels do not open a card", !(await page.$("#rx-peek.rx-show")));
  await page.mouse.move(600, 600); await page.waitForTimeout(400);
  await page.hover("#cfg"); await page.waitForTimeout(600);
  check("configure links (no numeric id) do not open a card", !(await page.$("#rx-peek.rx-show")));
  await setSettings({ "peek.groups": false });
  await page.goto("https://www.roblox.com/list-light", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(500);
  await page.hover("#g"); await page.waitForTimeout(800);
  check("peek.groups off: no community card", !(await page.$("#rx-peek.rx-show")));
  await setSettings({ "peek.groups": true });

  // ── trusted friend: OFF by default ──
  await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
  check("friends.trusted default off: no control, no status read, nothing sent", !(await page.$(".rx-trust")) && statusCalls.length === 0 && posts.length === 0);
  await setSettings({ "friends.trusted": true });
  await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-trust button[data-act=add]", { timeout: 8000 });
  check("control sits after Roblox's own buttons", await page.evaluate(() => document.querySelector(".rx-trust").previousElementSibling?.id === "fr"));
  await page.click(".rx-trust button[data-act=add]"); await page.waitForSelector("#rx-confirm");
  check("nothing sent before the confirm is answered", posts.length === 0);
  await page.screenshot({ path: path.join(OUT, "trusted-confirm.png") });
  await page.click("#rx-confirm .rx-cf-no"); await page.waitForFunction(() => !document.getElementById("rx-confirm"));
  check("Cancel: nothing sent", posts.length === 0);
  await page.click(".rx-trust button[data-act=add]"); await page.waitForSelector("#rx-confirm");
  await page.evaluate(() => document.querySelector("#rx-confirm .rx-cf-yes").click()); await page.waitForTimeout(300);
  check("a script click on the confirm sends nothing", posts.length === 0);
  const before = statusCalls.length;
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /request sent/i.test(document.querySelector(".rx-trust")?.textContent ?? ""));
  check("Yes: live status re-read, then exactly one send-trusted-friend-request", statusCalls.length === before + 1 && posts.join() === "send-trusted-friend-request", posts.join());
  // stale page: the page says Friends, Roblox now says TrustedFriends -> nothing sent
  posts.length = 0;
  await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-trust button[data-act=add]", { timeout: 8000 });
  trust = "TrustedFriends";
  await page.click(".rx-trust button[data-act=add]"); await page.waitForSelector("#rx-confirm"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /changed meanwhile/i.test(document.querySelector(".rx-trust")?.textContent ?? ""));
  check("status changed meanwhile: zero writes", posts.length === 0, posts.join());
  check("after the re-read it offers Remove", !!(await page.$(".rx-trust button[data-act=remove]")));
  await page.click(".rx-trust button[data-act=remove]"); await page.waitForSelector("#rx-confirm");
  check("remove confirm warns they stay a friend", /stay your friend/.test(await page.textContent("#rx-confirm")));
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /no longer a trusted friend/i.test(document.querySelector(".rx-trust")?.textContent ?? ""));
  check("remove: one remove-trusted-friend", posts.join() === "remove-trusted-friend", posts.join());
  trust = "NotFriends"; posts.length = 0;
  await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
  check("not friends: nothing shown", !(await page.$(".rx-trust:not([hidden])")));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
