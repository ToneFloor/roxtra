// Retro Home greeting e2e (setting home.greeting). MOCK ONLY, like test/e2e-home.mjs: a stand-in logged-in Home page at
// https://www.roblox.com/home (#HomeContainer > div > .game-home-page-container > .friend-carousel-container ...) with
// meta user-data carrying the (made-up) viewer's names; every Roblox API is mocked and anything else is aborted and counted.
// RX_OUT=dist-motd node test/e2e-motd.mjs   (SHOTS=<dir> for the screenshots)
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, deepPages, parts, soon } from "./look/page.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-motd-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx); await deepPages(ctx);
/** The greeting's lines, found by what they say: "Hello, name!", "@name", and the one that is left. `marked` and `blurred` look at the line, what is in it and what is around it. */
await ctx.addInitScript(() => { globalThis.rxMotd = () => {
  const host = document.getElementById("rx-motd"); if (!host) return null;
  const all = rxDeep.all(host).filter((e) => !e.matches("style,script") && !e.closest("[data-rx-leaving]") && e.getClientRects().length), text = (e) => e.textContent.trim(), last = (ok) => all.filter((e) => ok(text(e))).at(-1);
  const chain = (e) => { const out = []; for (let p = e; p; p = rxDeep.up(p)) { out.push(p); if (p === host) break; } return out; };
  const hi = last((t) => /^Hello, [^!]+!$/.test(t)), user = last((t) => t === "@bob_builds"), others = [hi, user].filter(Boolean), img = all.find((e) => e.tagName === "IMG");
  let msg = all.find((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && !others.some((o) => o.contains(e) || e.contains(o)) && !chain(e).some((p) => others.includes(p)));
  for (let p = msg && rxDeep.up(msg); p && p !== host && !p.shadowRoot && ![...others, img].some((o) => o && chain(o).includes(p)) && p.getRootNode() !== document && text(p); p = rxDeep.up(p)) msg = p;
  const line = (e) => { if (!e) return null; const near = [...chain(e), ...e.querySelectorAll("*")], cs = getComputedStyle(e);
    return { text: text(e), color: cs.color, size: cs.fontSize, marked: near.some((x) => x.getAttribute("data-rx-private") === "ownName"), blurred: near.some((x) => getComputedStyle(x).filter.includes("blur")) }; };
  const seen = img ? chain(img).reduce((o, e) => o * Number(getComputedStyle(e).opacity), 1) : 0, rs = [hi, msg, img].filter(Boolean).map((e) => e.getBoundingClientRect());
  return { hi: line(hi), user: line(user), msg: line(msg), img: img ? { src: img.currentSrc || img.src, ready: img.complete && img.naturalWidth > 0 && seen > 0.99 } : null, left: Math.min(...rs.map((r) => r.left)), right: Math.max(...rs.map((r) => r.right)) };
}; });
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

const part = parts(check, ctx);
let theme = "light", heads = 0, headDelay = 0; const unexpected = [];
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const api = (re, fn) => ctx.route(re, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : fn(r)));
try {
  await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { unexpected.push(r.request().method() + " " + r.request().url()); r.abort(); });
  await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME(theme) }));
  await ctx.route(/mock\.invalid\/f\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#9aa0a6") }));
  await ctx.route(/tr\.rbxcdn\.com\/head10\.svg/, async (r) => { if (headDelay) await new Promise((res) => setTimeout(res, headDelay)); r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#3a7d44") }); });
  await api(/users\.roblox\.com\/v1\/users\/authenticated$/, (r) => json(r, { id: 10 }));
  // the other Home features ask for friends, their names and presence when the row is on screen
  await api(/users\.roblox\.com\/v1\/users$/, (r) => json(r, { data: JSON.parse(r.request().postData()).userIds.map((id) => ({ id, name: `friend${id}`, displayName: `Friend ${id}`, hasVerifiedBadge: false })) }));
  await api(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => json(r, { data: [] }));
  await api(/presence\.roblox\.com\/v1\/presence\/users$/, (r) => json(r, { userPresences: [] }));
  await api(/apis\.roblox\.com\/search-landing-page-api\/v1\?/, (r) => json(r, { sorts: [] })); // the games played last, asked at the start of every Home (home/ask.feature.ts): no list, so the Continue row stays as it is
  await api(/thumbnails\.roblox\.com\/v1\/users\/avatar-headshot/, (r) => {
    heads++; const ids = new URL(r.request().url()).searchParams.get("userIds").split(",").map(Number);
    json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: `https://tr.rbxcdn.com/head${id}.svg` })) });
  });

  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text()); });
  const motd = () => page.evaluate(() => rxMotd()), when = (ok, ms = 8000) => soon(motd, (m) => !!m && ok(m), ms);
  // by way of about:blank: the same address again would be a reload, and a reload asks for new answers on purpose
  const go = async () => { await page.goto("about:blank"); await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" }); };

  let m, msg1; // shared by the parts below
  await part("off", async () => {
    // ── default OFF: nothing at all ──
    await go(); await page.waitForTimeout(1200);
    check("default OFF: no greeting, no style, no headshot request", (await page.locator("#rx-motd, #rx-motd-style").count()) === 0 && heads === 0, `heads=${heads}`);
  });

  await part("switched on", async () => {
    // ── turning it on loads the lazy module on the open page ──
    await setSettings({ "home.greeting": true });
    m = await when((m) => m.hi);
    check("switched on: appears without a reload", !!m?.hi);
    check("big hello uses the display name from meta user-data", m.hi.text === "Hello, Builder Bob!", m.hi.text);
    m = await when((m) => m.img?.ready && m.msg);
    check("avatar headshot from thumbnails (one request)", heads === 1 && m.img?.ready && /head10\.svg$/.test(m.img.src), `heads=${heads} ${JSON.stringify(m.img)}`);
    check("@username hidden by default", m.user === null);
    msg1 = m.msg?.text;
    check("a message of the day is shown, placeholders filled", !!msg1 && !/[{}]/.test(msg1), msg1);
  });

  await part("placement", async () => {
    // ── placement: above the friends row, inside the Home sections, nothing overlaps ──
    const box = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const g = r("#rx-motd"), f = r(".friend-carousel-container"), hd = r("#header"), cont = document.querySelector(".game-sort-carousel-wrapper").getBoundingClientRect();
      const m = document.getElementById("rx-motd"), inner = rxMotd();
      return { first: m.parentElement.matches(".game-home-page-container") && m.nextElementSibling.matches(".friend-carousel-container"),
        aboveFriends: g.bottom <= f.top + 0.5, belowHeader: g.top >= hd.bottom - 0.5, friendsBeforeContinue: f.bottom <= cont.top + 0.5, h: g.height,
        centred: Math.abs((inner.left + inner.right) / 2 - (g.left + g.right) / 2) < 2 };
    });
    check("sits right above the friends row (home.order keeps it first), below the header, no overlap", box.first && box.aboveFriends && box.belowHeader && box.friendsBeforeContinue, JSON.stringify(box));
    check("fixed height box, content centred", box.h === 112 && box.centred, JSON.stringify(box));
    const col = { hi: m.hi.color, msg: m.msg.color, size: m.hi.size };
    const blueish = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return b > r + 25 && b > g + 10; };
    check("light theme: Roblox text tokens, not blue/purple, big hello", col.hi === "rgb(32, 34, 39)" && !blueish(col.hi) && !blueish(col.msg) && col.size === "32px", JSON.stringify(col));
    await page.waitForTimeout(400); // fade-in done
    await page.screenshot({ path: path.join(OUT, "motd-light.png"), clip: { x: 0, y: 0, width: 1100, height: 400 } });
  });

  await part("a new message", async () => {
    // ── a new message on every load, never the same twice in a row ──
    const seen = [msg1];
    for (let i = 0; i < 8; i++) {
      await go(); seen.push((await when((m) => m.msg))?.msg?.text);
    }
    check("9 loads: never the same message twice in a row", seen.every((m, i) => !!m && (i === 0 || m !== seen[i - 1])), JSON.stringify(seen.slice(0, 4)));
    check("the headshot is asked for once a page at most", heads <= 9, `heads=${heads}`);
  });

  await part("a late picture", async () => {
    // ── no layout shift while the avatar loads ──
    await page.evaluate(() => localStorage.removeItem("rx.motd.head")); headDelay = 1500; // forget the kept address
    const asked = heads;
    await go(); await when((m) => m.hi); const early = (await motd()).img?.ready;
    const y0 = await page.evaluate(() => document.querySelector(".friend-carousel-container").getBoundingClientRect().top);
    await when((m) => m.img?.ready);
    const y1 = await page.evaluate(() => document.querySelector(".friend-carousel-container").getBoundingClientRect().top);
    check("avatar arriving late does not move the friends row", !early && y0 === y1 && heads === asked + 1, `${y0} -> ${y1}, heads=${asked} -> ${heads}, early=${early}`);
    headDelay = 0;
  });

  await part("options", async () => {
    // ── options ──
    const before = (await when((m) => m.msg)).msg.text;
    await setSettings({ "home.greetingUsername": true, "home.rows": "2" });
    m = await when((m) => m.user && m.msg);
    check("show @username", m.user?.text === "@bob_builds");
    check("changing an option keeps this load's message (no re-pick)", m.msg?.text === before, `${before} -> ${m.msg?.text}`);
    await setSettings({ "home.greetingAvatar": false });
    m = await when((m) => !m.img);
    check("avatar off: no picture, box height unchanged", m.img === null && (await page.evaluate(() => document.getElementById("rx-motd").getBoundingClientRect().height)) === 112);
    await setSettings({ "home.greetingSource": "mine", "home.greetingMine": "# my list\n{time}, {name}! (@{username})\n" + "x".repeat(200) });
    const MINE = /^Good (morning|afternoon|evening), Builder Bob! \(@bob_builds\)$/;
    m = await when((m) => MINE.test(m.msg?.text));
    check("my own list: placeholders filled, too-long line skipped", MINE.test(m.msg?.text), m.msg?.text);
    check("a message with the name is marked for Streamer mode", m.msg?.marked === true);
    await go(); m = await when((m) => m.msg);
    check("one-message own list still shows it on the next load", /Builder Bob/.test(m.msg?.text));
  });

  await part("streamer mode", async () => {
    // ── Streamer mode blurs the name, @username and named message ──
    await setSettings({ "streamer.preset": "streaming" });
    m = await when((m) => m.hi?.blurred && m.user?.blurred && m.msg?.blurred);
    const blur = [m.hi, m.user, m.msg].map((l) => l?.blurred);
    check("Streamer mode: hello, @username and the named message are blurred", blur.every((b) => b === true), JSON.stringify(blur));
    await page.screenshot({ path: path.join(OUT, "motd-streamer.png"), clip: { x: 0, y: 0, width: 1100, height: 400 } });
    await setSettings({ "streamer.preset": "off", "home.greetingAvatar": true, "home.greetingUsername": false });
  });

  await part("no message", async () => {
    await setSettings({ "home.greetingSource": "none" });
    m = await when((m) => m.hi && !m.msg);
    check("source none: just the hello, no message line", !!m.hi && m.msg === null, JSON.stringify(m.msg));
    await setSettings({ "home.greetingSource": "builtin" });
  });

  await part("dark theme", async () => {
    // ── dark theme ──
    theme = "dark";
    await go(); m = await when((m) => m.img?.ready && m.msg);
    await page.waitForTimeout(400); // fade-in done
    const dark = (await motd()).hi.color;
    check("dark theme: light text from the dark tokens", dark === "rgb(247, 247, 248)", dark);
    await page.screenshot({ path: path.join(OUT, "motd-dark.png"), clip: { x: 0, y: 0, width: 1100, height: 400 } });
  });

  await part("off again", async () => {
    // ── off again: gone ──
    await setSettings({ "home.greeting": false });
    await page.waitForFunction(() => !document.getElementById("rx-motd"), null, { timeout: 5000 });
    check("switched off: removed", (await page.locator("#rx-motd, #rx-motd-style").count()) === 0);
  });

  check("only mocked requests were made", unexpected.length === 0, [...new Set(unexpected)].slice(0, 12).join(" | "));
  check("no page errors", errs.length === 0, [...new Set(errs)].join(" | "));
} catch (e) { console.log("FAIL  crashed:", e.message); results.push(false); }
await ctx.close();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
