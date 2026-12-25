// Streamer mode e2e. Phase A: a mocked www.roblox.com page that uses the real class names/ids (logged-in markup is mock only).
// Phase B: one live logged-out page (community page) for the selectors that exist there. CSS-only feature: no network besides the live page.
// Masks: the class names ROXTRA 0.8.0 used are still covered, and the new kit's own mark (data-rx-private plus its --rx-mask-<part>) is checked per part.
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, parts, press, soon } from "./look/page.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-streamer-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 760 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx);
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const getSettings = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
const PART_IDS = ["robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"], DIGITS = ["robux", "personal", "amounts"]; // digits can be read through a blur: these go away completely
const avatar = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><rect width='48' height='48' fill='#e0602e'/><circle cx='24' cy='18' r='9' fill='#fff'/></svg>`);

// One element per part, using the class names the CSS targets. `ctl` elements must NEVER be touched.
const HTML = `<!doctype html><html><head><title>mock</title><style>body{font:16px system-ui;margin:0;padding:12px;background:#fff;color:#111}
section{border:1px solid #ccc;border-radius:8px;margin:8px 0;padding:8px}h4{margin:0 0 4px;font-size:12px;color:#666}.pills{display:flex;gap:6px}</style></head><body class="rbx-body light-theme">
<div id="header"><span id="ctl-logo" class="ctl">Roblox (control: never hidden)</span>
  <div id="navigation-robux-container"><span id="nav-robux-amount">R$ 12,345</span></div><span id="nav-funds-balance">R$ 12,345</span>
  <div id="navigation-account-switcher-container"><span class="age-bracket-label-username">SecretUser123</span></div></div>
<div id="left-navigation-container"><ul class="left-col-list"><li><a id="side-profile" href="https://www.roblox.com/users/123/profile"><img src="${avatar}" width="24"> SecretDisplayName</a></li>
  <li><a id="ctl-trade" class="ctl" href="/trades">Trade (control)</a></li></ul></div>
<section><h4>friends</h4><div class="friends-carousel-tile" id="friend1"><img src="${avatar}" width="48"> BestFriend42</div></section>
<section><h4>chat</h4><div id="chat-container"><div id="chat-text">hey whats your address</div></div></section>
<section><h4>groups</h4><span class="profile-header-details-community-name" id="grp">My Secret Clan</span></section>
<section><h4>amounts</h4><div id="transactions-web-app"><table id="tx-table"><tr><td>Sold item</td><td>+1,234 R$</td></tr></table></div></section>
<section><h4>trades</h4><div class="trade-row" id="trow">Trade with BestFriend42</div><div class="trade-list-detail-offer" id="toffer">Dominus Empyreus <span class="robux-line">R$ 5,000</span></div>
  <div class="rx-tn-card" data-rx-tn="res" id="rx-test-trade"><span>Trail pack</span> <b>Net +R$ 400</b></div></section>
<section><h4>servers</h4><span class="server-id-text" id="sid">ID: 5f3c9a-1b2c</span><input id="psl" value="https://www.roblox.com/games/1?privateServerLinkCode=12345"></section>
<section id="rx-priv-box"><div id="rx-private"><div class="rx-line" data-pid="123"><span id="rx-test-name">My server</span></div></div>
  <div id="rx-saved-links"><span id="rx-test-link" class="rx-sl-nm">Saved invite</span><input id="rx-link-in" value="Example invite"></div></section>
<section id="rx-ps"><h2 id="rx-test-summary">My server</h2></section>
<section id="rx-servers"><div class="rx-row rx-friend"><div class="rx-fr" id="rx-test-friend">Friends: SampleFriend</div>
  <div class="rx-count" id="rx-test-count">2 of 10</div></div></section>
<section id="settings-container"><h4>personal</h4><div id="account-field-phone" class="settings-text-field-container"><span class="settings-text-span-visible" id="phone">+1 555 0100</span></div>
  <div class="settings-text-field-container"><span class="settings-text-span-visible" id="email">me@example.com</span></div><select id="MonthDropdown"><option>March</option></select></section>
<section><h4>roxtra panels</h4>
  <div id="rx-spend"><button class="rx-pill" id="spend-pill">Spending</button><div class="rx-panel" id="spend-panel">Spent R$ 9,999 this month</div></div>
  <div id="rx-trades"><button class="rx-pill">Trade insights</button><div class="rx-panel" id="trades-panel">Net +R$ 400</div></div>
  <div id="rx-friends"><button class="rx-pill">Friend tools</button><div class="rx-panel" id="friends-panel">Pinned: BestFriend42</div></div>
  <span class="rx-stat" data-rx="friends" id="stat">Friends for 5y</span><div id="rx-about"><div id="note">note: owes me 5</div></div>
  <div class="pills"><span class="rx-playtime-chip" id="chip">Played 412 h</span><button id="rx-gx-friends">3 friends played</button><span class="rx-gx-funds" id="funds">R$ 88,000</span></div></section>
<section><h4>kit</h4>${PART_IDS.map((p) => `<span id="kit-${p}" data-rx-private="${p}" style="filter:var(--rx-mask-${p},none)">KitSecret</span>`).join(" ")}</section>
</body></html>`;
const URLM = "https://www.roblox.com/streamer-mock";
await ctx.route(URLM, (r) => r.fulfill({ status: 200, contentType: "text/html", body: HTML }));

// per-part probes: [part, element id, how it is hidden]
const PROBE = { robux: ["nav-robux-amount", "hide"], ownName: ["side-profile", "blur"], friends: ["friend1", "blur"], chat: ["chat-text", "blur"],
  groups: ["grp", "blur"], amounts: ["tx-table", "blur"], trades: ["trow", "blur"], servers: ["sid", "blur"], personal: ["phone", "hide"],
  roxtra: ["spend-panel", "blur"] };
const EXTRA = [["ownName", "navigation-account-switcher-container", "blur"], ["robux", "navigation-robux-container", "hide"], ["trades", "toffer", "blur"], ["servers", "psl", "blur"],
  ["trades", "rx-test-trade", "blur"],
  ["servers", "rx-test-name", "hide"], ["servers", "rx-test-link", "hide"], ["servers", "rx-link-in", "hide"], ["servers", "rx-test-summary", "hide"],
  ["personal", "email", "hide"], ["personal", "MonthDropdown", "hide"], ["roxtra", "trades-panel", "blur"], ["roxtra", "friends-panel", "blur"], ["roxtra", "stat", "blur"], ["roxtra", "rx-about", "blur"],
  ["roxtra", "chip", "blur"], ["friends", "rx-test-friend", "blur"], ["friends", "rx-gx-friends", "blur"], ["roxtra", "funds", "blur"], ["robux", "funds", "hide"]];
const state = (page, id) => page.evaluate((id) => { const c = getComputedStyle(document.getElementById(id)); return { filter: c.filter, vis: c.visibility, sel: c.userSelect, pe: c.pointerEvents }; }, id);
const hidden = (st) => (/blur\(|opacity\(0\)/.test(st.filter) || st.vis === "hidden");
const isHidden = async (page, id) => hidden(await state(page, id));
const styleCount = (page) => page.evaluate(() => document.querySelectorAll("style#roxtra-streamer").length);
const pillCount = (page, want) => soon(() => page.locator("#rx-streamer-pill").count(), (n) => want === undefined || n === want); // it is in a shadow root, and it fades
const PILL = "#rx-streamer-pill:not([data-rx-leaving])", part = parts(check, ctx); // one that is still fading out does not count
const allIds = () => [...new Set([...Object.values(PROBE).map((v) => v[0]), ...EXTRA.map((e) => e[1]), ...PART_IDS.map((p) => `kit-${p}`)])];

try {
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  // Record when the style tag is inserted relative to <body> and to first contentful paint
  await page.addInitScript(() => {
    window.__rx = { styleAt: null, bodyExisted: null, fcp: null };
    new MutationObserver(() => { if (window.__rx.styleAt === null && document.getElementById("roxtra-streamer")) { window.__rx.styleAt = performance.now(); window.__rx.bodyExisted = !!document.body; } })
      .observe(document, { childList: true, subtree: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__rx.fcp = e.startTime; }).observe({ type: "paint", buffered: true });
  });
  await page.goto(URLM, { waitUntil: "load" });
  await page.waitForSelector("#rx-spend");
  await page.waitForTimeout(400);

  let ctl0; // read while off, compared while on
  await part("off by default", async () => {
    // ── A1. Off by default: nothing injected, nothing blurred ──
    check("off by default: no style tag, no pill", (await styleCount(page)) === 0 && (await pillCount(page)) === 0);
    let any = false; for (const id of allIds()) if (await isHidden(page, id)) any = true;
    check("off by default: no element hidden", !any);
    ctl0 = await page.evaluate(() => getComputedStyle(document.getElementById("ctl-trade")).filter);
    await page.screenshot({ path: path.join(OUT, "streamer-mock-off.png"), fullPage: true });
  });

  await part("streaming", async () => {
    // ── A2. Streaming preset: every part hidden, controls untouched, live without reload ──
    await setSettings({ "streamer.preset": "streaming" });
    await page.waitForSelector("style#roxtra-streamer", { state: "attached", timeout: 5000 });
    check("exactly one style tag and one pill", (await styleCount(page)) === 1 && (await pillCount(page, 1)) === 1);
    for (const [part, [id, mode]] of Object.entries(PROBE)) {
      const st = await state(page, id);
      const ok = mode === "blur" ? /blur\(/.test(st.filter) : st.vis === "hidden";
      check(`streaming hides ${part} (#${id}, ${mode})`, ok && st.sel === "none" && st.pe === "none", JSON.stringify(st));
    }
    for (const [part, id, mode] of EXTRA) { const st = await state(page, id); check(`streaming: ${part} #${id}`, mode === "blur" ? /blur\(/.test(st.filter) : st.vis === "hidden", JSON.stringify(st)); }
    for (const part of PART_IDS) { const st = await state(page, `kit-${part}`); check(`streaming: ROXTRA's own ${part} mark`, (DIGITS.includes(part) ? /opacity\(0\)/ : /blur\(/).test(st.filter) && st.sel === "none" && st.pe === "none", JSON.stringify(st)); }
    const ctl1 = await state(page, "ctl-trade");
    check("control elements untouched", ctl1.filter === ctl0 && ctl1.vis === "visible" && ctl1.pe !== "none" && (await state(page, "ctl-logo")).filter === "none");
    check("Roxtra panel buttons stay visible and clickable", await page.evaluate(() => { const c = getComputedStyle(document.getElementById("spend-pill")); return c.filter === "none" && c.visibility === "visible" && c.pointerEvents !== "none"; }));
    await page.screenshot({ path: path.join(OUT, "streamer-mock-streaming.png"), fullPage: true });
    check("the second balance in the top bar is hidden too", await isHidden(page, "nav-funds-balance"));
    // hover never reveals
    const box = await (await page.$("#friend1")).boundingBox();
    await page.mouse.move(box.x + 20, box.y + 10); await page.waitForTimeout(150);
    check("hovering a blurred friend does not reveal it", await isHidden(page, "friend1"));
    const pbox = await (await page.$("#nav-robux-amount")).boundingBox().catch(() => null);
    if (pbox) { await page.mouse.move(pbox.x + 2, pbox.y + 2); await page.waitForTimeout(100); }
    check("hovering the hidden Robux balance does not reveal it", await isHidden(page, "nav-robux-amount"));
    check("user-select none: selecting the whole page does not select hidden text", await page.evaluate(() => { document.getSelection().selectAllChildren(document.body); const s = String(document.getSelection()); return !/SecretDisplayName|BestFriend42|12,345|me@example\.com|My Secret Clan|KitSecret/.test(s); }));
    await page.evaluate(() => document.getSelection().removeAllRanges());
    await page.mouse.move(5, 5);
  });

  await part("first paint", async () => {
    // ── A3. First paint: reload, CSS must be in before <body> exists and before FCP ──
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(300);
    const rx = await page.evaluate(() => window.__rx);
    check("on reload the style tag exists before <body> and before first contentful paint", rx.styleAt !== null && rx.bodyExisted === false && (rx.fcp === null || rx.styleAt < rx.fcp), JSON.stringify(rx));
    check("still hidden after reload", await isHidden(page, "friend1") && (await pillCount(page, 1)) === 1);
  });

  await part("recording", async () => {
    // ── A4. Recording preset: Robux amounts + names + chat only ──
    await setSettings({ "streamer.preset": "recording" });
    await page.waitForFunction(() => getComputedStyle(document.getElementById("grp")).filter === "none", null, { timeout: 5000 });
    const rec = {}; for (const [part, [id]] of Object.entries(PROBE)) rec[part] = await isHidden(page, id);
    check("recording masks public server friend names but keeps the count", await isHidden(page, "rx-test-friend") && !await isHidden(page, "rx-test-count"));
    check("recording hides robux, amounts, ownName, friends, chat only", JSON.stringify(rec) === JSON.stringify({ robux: true, ownName: true, friends: true, chat: true, groups: false, amounts: true, trades: false, servers: false, personal: false, roxtra: false }), JSON.stringify(rec));
  });

  await part("custom", async () => {
    // ── A5. Custom: only ticked parts ──
    const off = Object.fromEntries(Object.keys(PROBE).map((p) => [`streamer.p.${p}`, false]));
    await setSettings({ "streamer.preset": "custom", ...off, "streamer.p.trades": true, "streamer.p.personal": true });
    await page.waitForFunction(() => getComputedStyle(document.getElementById("trow")).filter !== "none", null, { timeout: 5000 });
    const cus = {}; for (const [part, [id]] of Object.entries(PROBE)) cus[part] = await isHidden(page, id);
    const same = async (want) => (await Promise.all(PART_IDS.map(async (p) => await isHidden(page, `kit-${p}`) === want[p]))).every(Boolean);
    check("custom: ROXTRA's own marks follow the same parts", await same(cus));
    check("custom hides only trades + personal", Object.entries(cus).every(([p, v]) => v === (p === "trades" || p === "personal")), JSON.stringify(cus));
    await setSettings({ "streamer.p.trades": false, "streamer.p.personal": false });
    await page.waitForFunction(() => document.querySelectorAll("style#roxtra-streamer").length === 0, null, { timeout: 5000 });
    check("custom with nothing ticked removes the style tag and pill", (await pillCount(page, 0)) === 0);
  });

  await part("the pill", async () => {
    // ── A6. Pill turns it off; style tag removed entirely; cache cleared ──
    await setSettings({ "streamer.preset": "streaming", ...Object.fromEntries(Object.keys(PROBE).map((p) => [`streamer.p.${p}`, true])) });
    await page.waitForSelector(PILL, { timeout: 5000 });
    check("pill text says Streamer mode", (await page.textContent(PILL)).trim() === "Streamer mode");
    for (const event of ["click", "keydown"]) {
      if (event === "click") await page.dispatchEvent(PILL, "click");
      else await page.dispatchEvent("body", "keydown", { altKey: true, shiftKey: true, code: "KeyS" });
      await page.waitForTimeout(250);
      check(`page-generated ${event} cannot turn masking off`, (await getSettings())["streamer.preset"] === "streaming");
      await setSettings({ "streamer.preset": "streaming" });
      await page.waitForSelector(PILL);
    }
    await press(page.locator(PILL));
    await page.waitForFunction(() => !document.getElementById("roxtra-streamer"), null, { timeout: 5000 });
    check("pill click: preset off in storage", (await getSettings())["streamer.preset"] === "off");
    check("off: style tag gone, pill gone, nothing hidden", (await styleCount(page)) === 0 && (await pillCount(page, 0)) === 0 && !(await (async () => { for (const id of allIds()) if (await isHidden(page, id)) return true; return false; })()));
    check("off: localStorage mirror cleared", await page.evaluate(() => localStorage.getItem("rx.streamer.css")) === null);
    await page.reload({ waitUntil: "load" }); await page.waitForTimeout(300);
    check("off + reload: still no style tag (nothing stale)", (await styleCount(page)) === 0 && (await pillCount(page)) === 0);
    await page.screenshot({ path: path.join(OUT, "streamer-mock-off-again.png") });
  });

  await part("the shortcut", async () => {
    // ── A7. Shortcut ──
    await setSettings({ "streamer.preset": "recording" });
    await page.waitForSelector("style#roxtra-streamer", { state: "attached" });
    await page.keyboard.press("Alt+Shift+S");
    await page.waitForFunction(() => !document.getElementById("roxtra-streamer"), null, { timeout: 5000 });
    check("Alt+Shift+S turns it off", (await getSettings())["streamer.preset"] === "off");
    await page.keyboard.press("Alt+Shift+S");
    await page.waitForSelector("style#roxtra-streamer", { state: "attached", timeout: 5000 });
    check("Alt+Shift+S again restores the previous preset (recording)", (await getSettings())["streamer.preset"] === "recording");
    await page.keyboard.down("Alt"); await page.keyboard.down("Shift");
    await page.keyboard.down("s"); await page.waitForTimeout(250); await page.keyboard.down("s");
    await page.keyboard.up("s"); await page.keyboard.up("Shift"); await page.keyboard.up("Alt");
    await page.waitForTimeout(250);
    check("holding the shortcut changes the preset only once", (await getSettings())["streamer.preset"] === "off");
    await setSettings({ "streamer.preset": "recording" });
    await setSettings({ "streamer.hotkey": false });
    await page.waitForTimeout(200);
    await page.keyboard.press("Alt+Shift+S"); await page.waitForTimeout(400);
    check("shortcut can be switched off", (await getSettings())["streamer.preset"] === "recording");
    await setSettings({ "streamer.preset": "off", "streamer.hotkey": true });
    await page.waitForFunction(() => !document.getElementById("roxtra-streamer"));
  });

  await part("the bundle", async () => {
    // ── A8. No observers / timers in the bundle ──
    // the files that hide: the one before the first paint, the masks, the shortcut and the page styles. The pill comes later and only shows.
    const src = ["content/early-look-first.js", ...["mode", "hotkey", "toggle", "style"].map((n) => `${fs.readdirSync(EXT).find((d) => /^f\d/.test(d))}/look-${n}.js`)].map((n) => fs.readFileSync(path.join(EXT, n), "utf8")).join("\n");
    check("bundle has no MutationObserver, setInterval, setTimeout, fetch or XHR", !/MutationObserver|setInterval|setTimeout|fetch\(|XMLHttpRequest|IntersectionObserver/.test(src));
    check("no page errors (mock)", errs.length === 0, errs.join("|"));
  });

  await part("live page", async () => {
    // ── B. Live logged-out community page ──
    const live = await ctx.newPage(); const lerrs = []; live.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack || "")) lerrs.push(e.message); });
    await live.goto("https://www.roblox.com/communities/1/Roblox", { waitUntil: "domcontentloaded" });
    await live.waitForSelector(".profile-header-details-community-name", { timeout: 25000 });
    await live.waitForTimeout(1500);
    check("live: community name visible before", !(await live.evaluate(() => /blur/.test(getComputedStyle(document.querySelector(".profile-header-details-community-name")).filter))));
    await live.screenshot({ path: path.join(OUT, "streamer-live-before.png") });
    await setSettings({ "streamer.preset": "streaming" });
    await live.waitForSelector("style#roxtra-streamer", { state: "attached", timeout: 5000 });
    const L = await live.evaluate(() => {
      const g = (s) => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e); return { filter: c.filter, vis: c.visibility, pe: c.pointerEvents }; };
      return { name: g(".profile-header-details-community-name"), emblem: g(".profile-header-details-avatar"), robux: g("#navigation-robux-container"), robuxMobile: g("#navigation-robux-mobile-container"),
        switcher: g("#navigation-account-switcher-container"), header: g("#header"), logo: g("#nav-logo-link"), tab: g("#about") };
    });
    console.log("    live:", JSON.stringify(L));
    check("live: community name blurred", /blur\(/.test(L.name?.filter ?? ""));
    check("live: community emblem blurred", /blur\(/.test(L.emblem?.filter ?? ""));
    check("live: Robux container hidden (desktop + mobile)", L.robux?.vis === "hidden" && L.robuxMobile?.vis === "hidden");
    check("live: account switcher blurred", /blur\(/.test(L.switcher?.filter ?? ""));
    check("live: header, logo and tabs untouched", L.header?.filter === "none" && L.logo?.filter === "none" && L.tab?.filter === "none");
    check("live: pill shown", (await pillCount(live, 1)) === 1);
    await live.screenshot({ path: path.join(OUT, "streamer-live-after.png") });
    check("live: no page errors", lerrs.length === 0, lerrs.join("|"));
    await setSettings({ "streamer.preset": "off" });
    await live.waitForFunction(() => !document.getElementById("roxtra-streamer"), null, { timeout: 5000 });
    check("live: style tag gone when switched off", (await styleCount(live)) === 0 && (await pillCount(live, 0)) === 0);
  });

} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
