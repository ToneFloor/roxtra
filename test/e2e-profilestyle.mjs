// ROXTRA profile style (banner + accent from a code in the public About). Every Roblox call is stubbed (nothing real touched);
// the DOM mimics the profile header chain (.profile-platform-container > div > .profile-header-overlay ...) plus an About text.
// Proves: banner only from the thumbnails API and only on *.rbxcdn.com, img with no-referrer/lazy/async, accent from 6 hex digits,
// code hidden from the About text, malformed/injected codes ignored with no request, editor copies only (no POST anywhere),
// no layout shift when the picture arrives, settings off, no page errors.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-ps-")), { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const b36 = (n) => n.toString(36);
const DESC = {
  42: `I build obbies.\n\n[rx1 b=${b36(777001)} c=c8161d f=ring]`,
  43: `Malformed: [rx1 c=zzzzzz] and [rx1 c=c8161d c=000000]`,
  44: `[rx1 b=${b36(777002)} c=e5a823]`,                       // thumbnails answers with a non-Roblox host
  45: `colour only [rx1 c=17703a]`,
  46: `[rx1 b=javascript:alert(1)] [rx1 c="c8161d"] <img src=x onerror=alert(1)> [rx1 b=https://evil.example/x.png]`,
  47: `[rx1 b=${b36(777003)}]`,                                // moderated (Blocked) image, no colour
  10: "my own profile, no code yet",
};
const THUMB = { 777001: { state: "Completed", imageUrl: "https://tr.rbxcdn.com/180DAY-banner42/768/432/Image/Png/noFilter" },
  777002: { state: "Completed", imageUrl: "https://evil.example/track.png" }, 777003: { state: "Blocked", imageUrl: "https://tr.rbxcdn.com/blocked" },
  555: { state: "Completed", imageUrl: "https://t2.rbxcdn.com/own555" } };
const calls = { thumbs: [], users: {}, evil: 0, cdn: [], nonGet: [], foreign: [] };
let authed = 10;
const stub = (uid) => "<!doctype html><title>profile</title><body class='light-theme' style='font:16px sans-serif;margin:0'><div id='wrap'><div class='profile-platform-container'><div>" +
  "<div class='profile-header-overlay'><div id='user-profile-header-bg' style='height:140px'><div class='user-profile-header'>Header (stub) <button id='user-profile-header-contextual-menu-button'>...</button></div></div></div>" +
  `<div class='profile-content'><section class='profile-about-stub'><h2>About</h2><p class='about-text' style='white-space:pre-line'></p></section>` +
  "<div class='profile-currently-wearing' style='height:120px'>Currently Wearing (stub)</div></div></div></div></div>" +
  // the About text arrives late like React's, as text (never HTML)
  `<script>setTimeout(()=>{document.querySelector('.about-text').textContent=${JSON.stringify(DESC[uid] ?? "")}},300)</script></body>`;

try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (r.method() !== "GET" && r.method() !== "OPTIONS" && u.hostname !== "www.roblox.com" && /^(users|thumbnails)\./.test(u.hostname)) calls.nonGet.push(`${r.method()} ${r.url()}`);
    if (!/(^|\.)roblox\.com$|(^|\.)rbxcdn\.com$/.test(u.hostname) && u.protocol.startsWith("http")) calls.foreign.push(r.url());
  });
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  // catch-all for the other profile bundles' API calls (registered first = lowest priority): nothing reaches the real Roblox
  await page.route(/^https:\/\/(?!www\.)[a-z0-9.-]*roblox\.com\//, (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : json(r, { data: [] }));
  await page.route(/^https:\/\/www\.roblox\.com\/users\/\d+\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub(/users\/(\d+)/.exec(r.request().url())[1]) }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => authed ? json(r, { id: authed, name: "me" }) : json(r, { errors: [] }, 401));
  await page.route(/users\.roblox\.com\/v1\/users\/(\d+)$/, (r) => {
    const id = /users\/(\d+)$/.exec(r.request().url())[1]; calls.users[id] = (calls.users[id] ?? 0) + 1;
    json(r, { id: +id, name: `u${id}`, displayName: `U${id}`, hasVerifiedBadge: false, created: "2015-01-01T00:00:00Z", description: DESC[id] ?? "" });
  });
  await page.route(/thumbnails\.roblox\.com\/v1\/assets\?/, (r) => {
    const u = new URL(r.request().url()); if (u.searchParams.get("format") === "Png") calls.thumbs.push(u.search);
    const id = Number(u.searchParams.get("assetIds"));
    json(r, { data: THUMB[id] ? [{ targetId: id, ...THUMB[id], version: "x" }] : [] });
  });
  let cdnDelay = 0;
  await page.route(/^https:\/\/[a-z0-9-]+\.rbxcdn\.com\//, async (r) => {
    calls.cdn.push({ url: r.request().url(), referer: r.request().headers()["referer"] ?? null });
    if (cdnDelay) await new Promise((res) => setTimeout(res, cdnDelay));
    r.fulfill({ status: 200, contentType: "image/png", body: PNG, headers: { "access-control-allow-origin": "*" } });
  });
  await page.route(/^https:\/\/evil\.example\//, (r) => { calls.evil++; r.fulfill({ status: 200, contentType: "image/png", body: PNG }); });
  const aboutText = () => page.textContent(".about-text");
  const go = async (uid) => { await page.goto(`https://www.roblox.com/users/${uid}/profile`, { waitUntil: "domcontentloaded" }); };

  // 1. styled profile: banner + ring accent, image from the CDN only, no referrer, code hidden, no layout shift
  authed = 10; cdnDelay = 900;
  await go(42);
  await page.waitForSelector("#rx-pstyle", { timeout: 10000 });
  const nextCls = await page.$eval("#rx-pstyle", (e) => e.nextElementSibling?.className);
  check("banner mounted right before .profile-header-overlay", nextCls === "profile-header-overlay", String(nextCls));
  const top0 = await page.$eval(".profile-header-overlay", (e) => e.getBoundingClientRect().top);
  const h0 = await page.$eval("#rx-pstyle", (e) => e.getBoundingClientRect().height);
  await page.waitForSelector("#rx-pstyle img.rx-ps-in", { timeout: 10000 });
  const top1 = await page.$eval(".profile-header-overlay", (e) => e.getBoundingClientRect().top);
  check("height reserved before the picture: header does not move when it loads", h0 >= 88 && top0 === top1, `h0=${h0} top ${top0} -> ${top1}`);
  const img = await page.$eval("#rx-pstyle img", (i) => ({ src: i.src, rp: i.getAttribute("referrerpolicy"), lazy: i.getAttribute("loading"), dec: i.getAttribute("decoding"), fit: getComputedStyle(i).objectFit }));
  check("img src is the rbxcdn URL from the thumbnails API", img.src === THUMB[777001].imageUrl, img.src);
  check("img referrerpolicy=no-referrer, loading=lazy, decoding=async, object-fit:cover", img.rp === "no-referrer" && img.lazy === "lazy" && img.dec === "async" && img.fit === "cover", JSON.stringify(img));
  check("CDN image request carried no Referer", calls.cdn.length >= 1 && calls.cdn.every((c) => !c.referer), JSON.stringify(calls.cdn));
  const acc = await page.$eval("#rx-pstyle", (e) => ({ v: e.style.getPropertyValue("--rx-ps-accent"), ring: e.classList.contains("rx-ps-ring"), bc: getComputedStyle(e).borderTopColor }));
  check("accent #c8161d applied as a ring", acc.v === "#c8161d" && acc.ring && acc.bc === "rgb(200, 22, 29)", JSON.stringify(acc));
  await page.waitForFunction(() => !/\[rx1/.test(document.querySelector(".about-text").textContent), null, { timeout: 5000 }).catch(() => {});
  const at = await aboutText();
  check("code hidden from the About text, the rest kept", !/\[rx1/.test(at) && /I build obbies\./.test(at), JSON.stringify(at));
  check("one thumbnails GET (Png, 768x432) and one users/42 GET shared with the details card", calls.thumbs.length === 1 && /format=Png/.test(calls.thumbs[0]) && /size=768x432/.test(calls.thumbs[0]) && calls.users["42"] === 1, JSON.stringify(calls));
  check("no Style button on someone else's profile", !(await page.$(".rx-ps-edit")));
  await page.screenshot({ path: path.join(OUT, "profilestyle-light.png"), clip: { x: 0, y: 0, width: 1100, height: 420 } });
  await page.evaluate(() => document.body.classList.replace("light-theme", "dark-theme"));
  const darkBg = await page.$eval("#rx-pstyle", (e) => getComputedStyle(e).backgroundColor);
  await page.screenshot({ path: path.join(OUT, "profilestyle-dark.png"), clip: { x: 0, y: 0, width: 1100, height: 420 } });
  check("banner box follows theme tokens (surface colour set)", !!darkBg && darkBg !== "rgba(0, 0, 0, 0)", darkBg);
  cdnDelay = 0;

  // 2. malformed codes: nothing shown, no thumbnails request, About untouched
  let t0 = calls.thumbs.length;
  await go(43); await page.waitForTimeout(1500);
  check("malformed: no banner, no thumbnails call, About text untouched", !(await page.$("#rx-pstyle")) && calls.thumbs.length === t0 && /\[rx1 c=zzzzzz\]/.test(await aboutText()));

  // 3. API returns a non-Roblox host: refused, never requested; accent still shown
  t0 = calls.thumbs.length;
  await go(44); await page.waitForSelector("#rx-pstyle"); await page.waitForTimeout(1200);
  check("non-rbxcdn imageUrl refused: no <img>, evil host never contacted", calls.thumbs.length === t0 + 1 && !(await page.$("#rx-pstyle img")) && calls.evil === 0);
  check("accent (line) still shown", await page.$eval("#rx-pstyle", (e) => e.classList.contains("rx-ps-line") && e.style.getPropertyValue("--rx-ps-accent") === "#e5a823"));

  // 4. colour only: a slim bar, no thumbnails request
  t0 = calls.thumbs.length;
  await go(45); await page.waitForSelector("#rx-pstyle");
  const bare = await page.$eval("#rx-pstyle", (e) => ({ bare: e.classList.contains("rx-ps-bare"), h: e.getBoundingClientRect().height, bg: getComputedStyle(e).backgroundColor }));
  check("colour only: slim accent bar, no image request", bare.bare && bare.h <= 8 && bare.bg === "rgb(23, 112, 58)" && calls.thumbs.length === t0, JSON.stringify(bare));

  // 5. injection attempts in the description: ignored entirely
  t0 = calls.thumbs.length;
  await go(46); await page.waitForTimeout(1500);
  check("injection codes ignored: no banner, no request, no <img> anywhere", !(await page.$("#rx-pstyle")) && calls.thumbs.length === t0 && !(await page.$('img[src*="evil"], img[src^="javascript"], img[src="x"]')) && calls.evil === 0);

  // 6. moderated image and no colour: nothing left on the page
  await go(47); await page.waitForTimeout(1800);
  check("Blocked thumbnail and no colour: banner removed, no image", !(await page.$("#rx-pstyle img")) && !(await page.$("#rx-pstyle")), await page.evaluate(() => document.querySelector("#rx-pstyle")?.outerHTML + " " + document.querySelector(".about-text").textContent));

  // 7. own profile: editor, preview, copy only
  authed = 10; t0 = calls.thumbs.length;
  await go(10);
  await page.waitForSelector("#rx-pstyle-own .rx-ps-edit", { timeout: 10000 });
  check("own profile without a code: Style my profile button only (no banner)", (await page.textContent(".rx-ps-edit")) === "Style my profile" && !(await page.$("#rx-pstyle")));
  await page.click(".rx-ps-edit");
  await page.waitForSelector("#rx-ps-modal");
  const code0 = await page.inputValue("#rx-ps-out");
  check("editor starts with the brand red accent", code0 === "[rx1 c=c8161d]", code0);
  await page.fill("#rx-ps-id", "hello there");
  await page.waitForFunction(() => /not a Roblox image/.test(document.querySelector("#rx-ps-modal .rx-ps-msg").textContent), null, { timeout: 3000 });
  check("bad input: error and Copy disabled, no request", await page.$eval("#rx-ps-copy", (b) => b.disabled) && calls.thumbs.length === t0);
  await page.fill("#rx-ps-id", "https://www.roblox.com/library/555/My-Banner");
  await page.waitForSelector("#rx-pstyle-pv img", { timeout: 6000 });
  check("preview resolves the id through the thumbnails API to the CDN", (await page.$eval("#rx-pstyle-pv img", (i) => i.src)) === THUMB[555].imageUrl && calls.thumbs.some((q) => /assetIds=555&/.test(q)));
  await page.click('#rx-ps-modal .rx-ps-sw[title="#17703a"]');
  await page.selectOption("#rx-ps-frame", "ring");
  const code = await page.inputValue("#rx-ps-out");
  check("code generated from the choices", code === `[rx1 b=${b36(555)} c=17703a f=ring]`, code);
  check("preview shows the ring in the chosen accent", await page.$eval("#rx-pstyle-pv", (e) => e.classList.contains("rx-ps-ring") && e.style.getPropertyValue("--rx-ps-accent") === "#17703a"));
  await page.click("#rx-ps-copy");
  await page.waitForFunction(() => /Copied|Copy failed/.test(document.querySelector("#rx-ps-modal .rx-ps-code + .rx-ps-msg").textContent), null, { timeout: 4000 });
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  check("Copy puts exactly the code on the clipboard", clip === code, String(clip));
  await page.screenshot({ path: path.join(OUT, "profilestyle-editor.png") });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#rx-ps-modal", { state: "detached", timeout: 3000 });
  check("Escape closes the editor", !(await page.$("#rx-ps-modal")));
  check("no POST/PATCH to users or thumbnails at any point (copy only, never writes the About)", calls.nonGet.length === 0, calls.nonGet.join(" | "));

  // 8. settings off
  await setSettings({ "profile.styles": false });
  t0 = calls.thumbs.length;
  await go(42); await page.waitForTimeout(1500);
  check("profile.styles off: no banner, no thumbnails call, About untouched", !(await page.$("#rx-pstyle")) && calls.thumbs.length === t0 && /\[rx1/.test(await aboutText()));
  await setSettings({ "profile.styles": true, "profile.styleEditor": false });
  await go(10); await page.waitForTimeout(1500);
  check("profile.styleEditor off: no button on own profile", !(await page.$(".rx-ps-edit")));
  await setSettings({ "profile.styleEditor": true });

  check("no request to any non-Roblox host", calls.foreign.length === 0, calls.foreign.join(" | "));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
