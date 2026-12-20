// Retro Home greeting e2e (setting home.greeting). MOCK ONLY, like test/e2e-home.mjs: a stand-in logged-in Home page at
// https://www.roblox.com/home (#HomeContainer > div > .game-home-page-container > .friend-carousel-container ...) with
// meta user-data carrying the (made-up) viewer's names; every Roblox API is mocked and anything else is aborted and counted.
// RX_OUT=dist-motd node test/e2e-motd.mjs   (SHOTS=<dir> for the screenshots)
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-motd-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const SVG = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" fill="${c}"/><circle cx="75" cy="70" r="40" fill="#f5d6a0"/></svg>`;
const tile = (id, dn) => `<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"><img src="https://mock.invalid/f.svg" alt=""></span></a></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${id}/profile"><div class="text-title-small"><span class="text-truncate-end">${dn}</span></div></a></div></button></div></div></div>`;
const HOME = (theme) => `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title>
<meta name="user-data" data-userid="10" data-name="bob_builds" data-displayname="Builder Bob">
<style>body{margin:0;font:14px/1.4 Arial,sans-serif;background:var(--color-surface-0);color:var(--color-content-default)}
body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-content-muted:#5d6275}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8}
#header{height:56px;background:var(--color-surface-100)} #HomeContainer{max-width:980px;margin:0 auto;padding:12px}
.section-title{font-size:20px;font-weight:700;margin:14px 0 8px}.friends-carousel-container{display:flex}.friends-carousel-list-container-not-full{display:flex;gap:12px;overflow-x:auto;padding:4px;flex:1}
.friends-carousel-tile{flex:0 0 auto;width:90px;text-align:center}.avatar-card-image img{width:90px;height:90px;border-radius:50%;display:block;background:#ccc}
.flex{display:flex}.flex-col{flex-direction:column}button.options-dropdown{all:unset;display:block}.text-truncate-end{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}a{color:inherit;text-decoration:none}
.row{display:flex;gap:10px}.row div{width:150px;height:150px;background:#dfe2e5;border-radius:8px}</style></head>
<body class="rbx-body ${theme}-theme"><div id="header" class="rbx-header"></div><div id="HomeContainer"><div><div class="game-home-page-container">
<div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2 class="section-title">Friends (4)</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container-not-full">
${tile(101, "Zed")}${tile(102, "Amy")}${tile(103, "Bo")}${tile(104, "Cy")}</div></div></div></div></div>
<div class="game-sort-carousel-wrapper"><h2 class="section-title">Continue</h2><div class="row"><div></div><div></div><div></div></div></div>
<div class="game-sort-carousel-wrapper"><h2 class="section-title">Recommended For You</h2><div class="row"><div></div><div></div><div></div></div></div>
</div></div></div></body></html>`;

let theme = "light", heads = 0, headDelay = 0; const unexpected = [];
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const api = (re, fn) => ctx.route(re, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : fn(r)));
try {
  await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { unexpected.push(r.request().method() + " " + r.request().url()); r.abort(); });
  await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME(theme) }));
  await ctx.route(/mock\.invalid\/f\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#9aa0a6") }));
  await ctx.route(/mock\.invalid\/head10\.svg/, async (r) => { if (headDelay) await new Promise((res) => setTimeout(res, headDelay)); r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#3a7d44") }); });
  await api(/users\.roblox\.com\/v1\/users\/authenticated$/, (r) => json(r, { id: 10 }));
  // the other Home features (home.ts) ask for friends and presence when the row is on screen: empty answers
  await api(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => json(r, { data: [] }));
  await api(/presence\.roblox\.com\/v1\/presence\/users$/, (r) => json(r, { userPresences: [] }));
  await api(/thumbnails\.roblox\.com\/v1\/users\/avatar-headshot/, (r) => {
    heads++; const ids = new URL(r.request().url()).searchParams.get("userIds").split(",").map(Number);
    json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: `https://mock.invalid/head${id}.svg` })) });
  });

  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text()); });
  const go = async () => { await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" }); };

  // ── default OFF: nothing at all ──
  await go(); await page.waitForTimeout(1200);
  check("default OFF: no greeting, no style, no headshot request", (await page.locator("#rx-motd, #rx-motd-style").count()) === 0 && heads === 0, `heads=${heads}`);

  // ── turning it on loads the lazy module on the open page ──
  await setSettings({ "home.greeting": true });
  await page.waitForSelector("#rx-motd .rx-motd-hi", { timeout: 8000 });
  check("switched on: appears without a reload", true);
  check("big hello uses the display name from meta user-data", (await page.textContent("#rx-motd .rx-motd-hi")) === "Hello, Builder Bob!", await page.textContent("#rx-motd .rx-motd-hi"));
  await page.waitForFunction(() => document.querySelector("#rx-motd .rx-motd-av img.rx-on"), null, { timeout: 8000 });
  check("avatar headshot from thumbnails (one request)", heads === 1 && /head10\.svg$/.test(await page.getAttribute("#rx-motd img", "src")), `heads=${heads}`);
  check("@username hidden by default", (await page.locator("#rx-motd .rx-motd-user").count()) === 0);
  const msg1 = (await page.textContent("#rx-motd .rx-motd-msg"))?.trim();
  check("a message of the day is shown, placeholders filled", !!msg1 && !/[{}]/.test(msg1), msg1);

  // ── placement: above the friends row, inside the Home sections, nothing overlaps ──
  const box = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const g = r("#rx-motd"), f = r(".friend-carousel-container"), hd = r("#header"), cont = document.querySelector(".game-sort-carousel-wrapper").getBoundingClientRect();
    const m = document.getElementById("rx-motd"), inner = m.querySelector(".rx-motd-in").getBoundingClientRect();
    return { first: m.parentElement.matches(".game-home-page-container") && m.nextElementSibling.matches(".friend-carousel-container"),
      aboveFriends: g.bottom <= f.top + 0.5, belowHeader: g.top >= hd.bottom - 0.5, friendsBeforeContinue: f.bottom <= cont.top + 0.5, h: g.height,
      centred: Math.abs((inner.left + inner.right) / 2 - (g.left + g.right) / 2) < 2 };
  });
  check("sits right above the friends row (home.order keeps it first), below the header, no overlap", box.first && box.aboveFriends && box.belowHeader && box.friendsBeforeContinue, JSON.stringify(box));
  check("fixed height box, content centred", box.h === 112 && box.centred, JSON.stringify(box));
  const col = await page.evaluate(() => { const cs = (s) => getComputedStyle(document.querySelector(s)); return { hi: cs("#rx-motd .rx-motd-hi").color, msg: cs("#rx-motd .rx-motd-msg").color, size: cs("#rx-motd .rx-motd-hi").fontSize }; });
  const blueish = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return b > r + 25 && b > g + 10; };
  check("light theme: Roblox text tokens, not blue/purple, big hello", col.hi === "rgb(32, 34, 39)" && !blueish(col.hi) && !blueish(col.msg) && col.size === "32px", JSON.stringify(col));
  await page.waitForTimeout(400); // fade-in done
  await page.screenshot({ path: path.join(OUT, "motd-light.png"), clip: { x: 0, y: 0, width: 1100, height: 400 } });

  // ── a new message on every load, never the same twice in a row ──
  const seen = [msg1];
  for (let i = 0; i < 8; i++) {
    await go(); await page.waitForSelector("#rx-motd .rx-motd-msg", { timeout: 8000 });
    seen.push((await page.textContent("#rx-motd .rx-motd-msg")).trim());
  }
  check("9 loads: never the same message twice in a row", seen.every((m, i) => i === 0 || m !== seen[i - 1]), JSON.stringify(seen.slice(0, 4)));
  check("headshot URL cached: still one request after 9 loads", heads === 1, `heads=${heads}`);

  // ── no layout shift while the avatar loads ──
  await page.evaluate(() => localStorage.removeItem("rx.motd.head")); headDelay = 1500;
  await go(); await page.waitForSelector("#rx-motd .rx-motd-hi", { timeout: 8000 });
  const y0 = await page.evaluate(() => document.querySelector(".friend-carousel-container").getBoundingClientRect().top);
  await page.waitForFunction(() => document.querySelector("#rx-motd img.rx-on"), null, { timeout: 8000 });
  const y1 = await page.evaluate(() => document.querySelector(".friend-carousel-container").getBoundingClientRect().top);
  check("avatar arriving late does not move the friends row", y0 === y1 && heads === 2, `${y0} -> ${y1}, heads=${heads}`);
  headDelay = 0;

  // ── options ──
  const before = (await page.textContent("#rx-motd .rx-motd-msg")).trim();
  await setSettings({ "home.greetingUsername": true, "home.rows": "2" });
  await page.waitForSelector("#rx-motd .rx-motd-user", { timeout: 5000 });
  check("show @username", (await page.textContent("#rx-motd .rx-motd-user")) === "@bob_builds");
  check("changing an option keeps this load's message (no re-pick)", (await page.textContent("#rx-motd .rx-motd-msg")).trim() === before, before);
  await setSettings({ "home.greetingAvatar": false });
  await page.waitForFunction(() => !document.querySelector("#rx-motd .rx-motd-av"), null, { timeout: 5000 });
  check("avatar off: no picture, box height unchanged", (await page.evaluate(() => document.getElementById("rx-motd").getBoundingClientRect().height)) === 112);
  await setSettings({ "home.greetingSource": "mine", "home.greetingMine": "# my list\n{time}, {name}! (@{username})\n" + "x".repeat(200) });
  await page.waitForFunction(() => /^Good (morning|afternoon|evening), Builder Bob! \(@bob_builds\)$/.test(document.querySelector("#rx-motd .rx-motd-msg")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => {});
  check("my own list: placeholders filled, too-long line skipped", /^Good (morning|afternoon|evening), Builder Bob! \(@bob_builds\)$/.test(await page.textContent("#rx-motd .rx-motd-msg")), await page.textContent("#rx-motd .rx-motd-msg"));
  check("a message with the name is marked for Streamer mode", (await page.locator("#rx-motd .rx-motd-msg.rx-motd-named").count()) === 1);
  await go(); await page.waitForSelector("#rx-motd .rx-motd-msg", { timeout: 8000 });
  check("one-message own list still shows it on the next load", /Builder Bob/.test(await page.textContent("#rx-motd .rx-motd-msg")));

  // ── Streamer mode blurs the name, @username and named message ──
  await setSettings({ "streamer.preset": "streaming" });
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#rx-motd .rx-motd-hi")).filter.includes("blur"), null, { timeout: 5000 }).catch(() => {});
  const blur = await page.evaluate(() => ["hi", "user", "msg"].map((c) => getComputedStyle(document.querySelector(`#rx-motd .rx-motd-${c}`)).filter));
  check("Streamer mode: hello, @username and the named message are blurred", blur.every((f) => f.includes("blur")), JSON.stringify(blur));
  await page.screenshot({ path: path.join(OUT, "motd-streamer.png"), clip: { x: 0, y: 0, width: 1100, height: 400 } });
  await setSettings({ "streamer.preset": "off", "home.greetingAvatar": true, "home.greetingUsername": false });

  await setSettings({ "home.greetingSource": "none" });
  await page.waitForFunction(() => !document.querySelector("#rx-motd .rx-motd-msg"), null, { timeout: 5000 });
  check("source none: just the hello, no message line", (await page.locator("#rx-motd .rx-motd-hi").count()) === 1);
  await setSettings({ "home.greetingSource": "builtin" });

  // ── dark theme ──
  theme = "dark";
  await go(); await page.waitForFunction(() => document.querySelector("#rx-motd img.rx-on") && document.querySelector("#rx-motd .rx-motd-msg"), null, { timeout: 8000 });
  await page.waitForTimeout(400); // fade-in done
  const dark = await page.evaluate(() => getComputedStyle(document.querySelector("#rx-motd .rx-motd-hi")).color);
  check("dark theme: light text from the dark tokens", dark === "rgb(247, 247, 248)", dark);
  await page.screenshot({ path: path.join(OUT, "motd-dark.png"), clip: { x: 0, y: 0, width: 1100, height: 400 } });

  // ── off again: gone ──
  await setSettings({ "home.greeting": false });
  await page.waitForFunction(() => !document.getElementById("rx-motd"), null, { timeout: 5000 });
  check("switched off: removed", (await page.locator("#rx-motd, #rx-motd-style").count()) === 0);

  check("only mocked requests were made", unexpected.length === 0, unexpected.slice(0, 3).join(" | "));
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  crashed:", e.message); results.push(false); }
await ctx.close();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
