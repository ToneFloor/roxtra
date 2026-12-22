// Community page layout editor (groups.layout) + the Communities list (folders, keyboard order, pins), on a stand-in community page
// built from the REAL markup captured in the owner's Brave on 2026-12-20 (Redwing Works, Paradoxum Games, a personal community):
// cover photo, React header (info + actions, insight pills, description, an unclassed owner-card div), Angular tabs, the Home tab's
// .tab-content holding <ng-container>s that each get ONE custom element (group-announcements, group-events, group-games,
// group-forums-discovery) LATER, like Angular does, then group-payouts; and the React Communities list (heading, Roblox's own search,
// a one-row "Primary" list and the "My Communities" list). Every request except the stand-in page and a few stubs is aborted.
// Checks: order/hide persist across reloads, no wrong-order frame while sections stream in (and a probe that the frame sampler
// does see Roblox's order with the feature off), per-community override, other tabs untouched, the chat bar never covered,
// light + dark, broken storage, the setting off, no :has().
// Run: node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-communitylayout.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, colours, dragGrip, flip, press, steps, until } from "../next/test/communities/kit.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-cl-", { channel: "chromium", headless: true, viewport: { width: 1400, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ORIGIN = "https://www.roblox.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx); // a covered tab draws no frames
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const setCL = (v) => sw.evaluate(async (v) => v === undefined ? chrome.storage.local.remove("roxtra.communityLayout") : chrome.storage.local.set({ "roxtra.communityLayout": v }), v);
const getCL = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.communityLayout"))["roxtra.communityLayout"]);
const ignorable = (m) => /rbxcdn\.com|Maximum call stack/.test(m);

// ── the stand-in page ──
const GROUPS = [[701, "Robin"], [609, "Redwing Works"], [602, "Anthropic"], [603, "Kanye West"], [604, "Suite X"], [605, "UTOPIA"], [606, "VibeCoders"]];
const row = ([id, name], i) => `<a class="groups-list-item${id === 609 ? " active" : ""}" href="https://www.roblox.com/communities/${id}/${name.replace(/ /g, "-")}"><div class="groups-list-item-thumbnail"><span class="thumbnail-2d-container size-full"><img alt=""></span></div><div class="group-list-item-info grow-1 min-width-0"><div class="flex items-baseline"><div class="text-no-wrap text-truncate-end"><span class="text-title-medium">${name}</span></div></div><div class="text-no-wrap text-body-medium text-truncate-end content-muted"><span class="text-body-medium">${(i + 1) * 7} members</span> • <span class="text-body-medium" data-testid="groups-list-item-owned-marker">Owned</span></div></div></a>`;
const LIST = `<div class="groups-list-sidebar"><group-react-groups-list><div class="group-react-groups-list"><div class="groups-list-new">
<div class="flex justify-between items-baseline"><h1 class="groups-list-heading">Communities</h1><a class="text-label-medium" href="#">See All</a></div>
<div class="groups-list-search"><span class="icon-common-search-sm"></span><input class="groups-list-search-input" placeholder="Search My Communities"></div>
<div class="groups-list-items-container">
<div class="padding-bottom-small"><span class="text-caption-large padding-top-small padding-bottom-small block">Primary</span><div>${row(GROUPS[0], 0)}</div></div>
<div class="padding-bottom-small"><span class="text-caption-large padding-top-small padding-bottom-small block">My Communities</span><div>${GROUPS.slice(1).map(row).join("")}</div></div>
</div><div class="groups-list-buttons-bottom"><a class="groups-list-create-button btn-control-md"><span>Create Community</span></a></div></div></div></group-react-groups-list></div>`;
const SECTIONS = {
  "group-announcements": `<div class="group-announcements"><div class="section group-announcements"><div class="group-announcements-display"><div class="container-header flex items-center justify-between"><h2 class="grow-1">Announcements</h2></div><div class="group-section-content" style="height:220px">News</div></div></div></div>`,
  "group-events": `<div></div>`, // no events: Roblox draws an empty element
  "group-games": `<div class="section"><div class="container-header"><h2>Experiences</h2></div><div class="group-games" style="height:180px">Games</div></div>`,
  "group-forums-discovery": `<div><div class="group-forums-updates"><div class="container-header group-forums-updates-header"><h2 class="group-forums-updates-header-title">Top Community Posts</h2></div><div class="group-posts-list" style="height:200px">Posts</div></div></div>`,
};
const SLOTS = ["", "", "", "", "", "group-announcements", "group-events", "", "group-games", "group-forums-discovery", ""];
const PAGE = (gid, theme) => `<!doctype html><html><head><meta charset="utf-8"><title>Community (mock)</title>
<meta name="user-data" data-userid="10" data-name="bob" data-displayname="Bob">
<style>body{margin:0;font:14px/1.4 Arial,sans-serif;background:var(--color-surface-0);color:var(--color-content-default)}
body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-300:#e3e5e8;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-content-muted:#5d6275}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-300:#2b2d33;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8}
#header{position:fixed;top:0;left:0;right:0;height:40px;background:var(--color-surface-100);z-index:5}
#left-navigation-container{position:fixed;top:40px;left:0;width:280px;bottom:0;background:var(--color-surface-100)}
.container-main{margin-left:289px;padding-top:40px}.content{margin-left:327px;padding:0 20px;max-width:980px}
.groups-list-sidebar{position:fixed;left:289px;top:40px;width:327px;bottom:0;background:var(--color-surface-100)}
.groups-list-new{display:flex;flex-direction:column;height:100%;padding:0 12px;box-sizing:border-box}.groups-list-items-container{flex:1;overflow-y:scroll}
.groups-list-item{display:flex;gap:8px;padding:8px;color:inherit;text-decoration:none}.groups-list-item-thumbnail img{width:40px;height:40px;display:block;background:#c33;border-radius:8px}
.groups-list-search input{width:100%;height:32px;box-sizing:border-box}
.group-cover-photo-fullwidth{position:relative;margin-top:-24px;height:456px;background:linear-gradient(#7a1f1f,#121215)}
.profile-header-with-cover{position:relative;margin-top:-128px}
.group-profile-header{display:flex;flex-direction:column;gap:24px}.group-profile-header-info{display:flex;justify-content:space-between;align-items:center;height:128px}
.actions-container{display:flex;gap:8px}.contextual-menu-actions-btn{width:40px;height:40px;border-radius:8px;border:0;background:var(--color-surface-300);color:inherit}
.profile-insights-container{display:flex;gap:8px}.profile-insights-container>*{padding:4px 12px;border-radius:99px;background:var(--color-surface-300);font-size:12px}
.nav-tabs{display:flex;list-style:none;padding:0;margin:16px 0}.nav-tabs li{flex:1;text-align:center}
.tab-content{float:left;width:100%}.section{margin-bottom:24px}h2{margin:12px 0}
#chat-container{position:fixed;right:0;bottom:0;width:260px;height:40px;background:var(--color-surface-300);z-index:10}</style></head>
<body class="rbx-body ${theme}-theme"><div id="header"></div><div id="left-navigation-container"><nav><ul><li><a href="/home">Home</a></li></ul></nav></div>
<main class="container-main"><div id="content" class="content"><div id="group-container"><div class="group-details-container"><div class="section group-details-container-desktop-and-tablet new-list">
<system-feedback></system-feedback>
<div><group-react-cover-photo><div><div class="group-cover-photo-fullwidth"><div class="cover-gradient-overlay"></div></div></div></group-react-cover-photo></div>
${LIST}
<div class="group-details col-xs-12"><div>
<div class="profile-header-with-cover"><div class="group-profile-header-over-cover"><group-react-profile-header><div><div class="group-profile-header flex flex-col gap-large">
<div class="group-profile-header-info"><div class="profile-header-details-container"><span class="profile-header-details-community-name text-heading-large">Community ${gid}</span></div>
<div class="actions-container flex gap-small actions-desktop"><button class="contextual-menu-actions-btn" aria-label="More">...</button></div></div>
<div class="profile-insights-container flex gap-small"><span>47.3K Members</span><span>15,643,370 Place Visits</span></div>
<div class="description-container"><pre class="description-content">We upload games, and we LOVE OUR COMMUNITY!</pre></div>
<div><div><div class="flex flex-col"><div data-testid="section-header">Complete your community</div><div style="height:120px"></div></div></div></div>
</div></div></group-react-profile-header></div></div>
<div class="rbx-tabs-horizontal"><ul id="horizontal-tabs" class="nav nav-tabs"><li id="about"><a href="#!/about">Home</a></li><li id="forums"><a href="#!/forums">Posts</a></li><li id="store"><a href="#!/store">Store</a></li></ul></div>
<div><div class="tab-content rbx-tab-content col-xs-12"><community-tiers-disclosure-banner><div></div></community-tiers-disclosure-banner>
${SLOTS.map((t, i) => `<!-- ngRepeat --><ng-container data-slot="${i}"></ng-container>`).join("")}
<group-payouts><div class="section"><div class="container-header"><h2>Payouts</h2></div><div style="height:140px">23%</div></div></group-payouts><div class="clearfix"></div></div></div>
</div></div></div></div></div></div></main><div id="chat-container"><div class="chat-bar">Chat</div></div>
<script>
// Angular fills the ng-containers after its bootstrap, one by one (like the live page)
const S = ${JSON.stringify(SECTIONS)}, SL = ${JSON.stringify(SLOTS)};
let n = 0;
SL.forEach((tag, i) => { if (!tag) return; setTimeout(() => { const el = document.createElement(tag); el.innerHTML = S[tag]; document.querySelector('ng-container[data-slot="' + i + '"]').append(el); }, 150 + 120 * n++); });
</script></body></html>`;

// Frame sampler (main world, from document start): the visual order of the Home-tab sections on every frame.
const SAMPLER = () => {
  window.__frames = [];
  const tags = ["group-announcements", "group-games", "group-forums-discovery", "group-payouts"];
  const tick = () => {
    const seen = tags.map((t) => [t, document.querySelector(".tab-content " + t)]).filter(([, e]) => e && e.offsetHeight > 0).map(([t, e]) => [t, e.getBoundingClientRect().top]);
    if (seen.length) window.__frames.push(seen.sort((a, b) => a[1] - b[1]).map(([t]) => t).join(","));
    if (window.__frames.length < 400) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
await ctx.addInitScript(SAMPLER);

let theme = "light";
await ctx.route((u) => u.protocol !== "chrome-extension:", (r) => r.abort());
await ctx.route(/^https:\/\/www\.roblox\.com\/communities\/\d+/, (r) => { const gid = /communities\/(\d+)/.exec(r.request().url())[1]; r.fulfill({ contentType: "text/html", body: PAGE(gid, theme) }); });
await ctx.route(/users\.roblox\.com\/v1\/users\/authenticated/, (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: 10, name: "bob", displayName: "Bob" }) }));
await ctx.route(/groups\.roblox\.com\/v1\/users\/10\/groups\/roles/, (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: GROUPS.map(([id, name], i) => ({ group: { id, name, memberCount: (i + 1) * 7, owner: { userId: 10 } }, role: { name: "Owner", rank: 255 } })) }) }));

try {
  await setSettings({ "groups.createdDate": false, "groups.placeVisits": false, "groups.fundsPill": false, "groups.hiddenGames": false, "groups.memberCheck": false });
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => { if (!ignorable(e.stack ?? e.message)) errs.push(e.message); });
  const URL1 = `${ORIGIN}/communities/609/Redwing-Works`, URL2 = `${ORIGIN}/communities/602/Anthropic`;
  const open = async (url = URL1) => { await page.goto(url, { waitUntil: "domcontentloaded" }); await page.waitForSelector(".tab-content group-forums-discovery", { timeout: 10000 }); await page.waitForTimeout(350); };
  const order = () => page.$$eval(".tab-content group-announcements, .tab-content group-games, .tab-content group-forums-discovery, .tab-content group-payouts",
    (es) => es.filter((e) => e.offsetHeight > 0).map((e) => [e.tagName.toLowerCase(), e.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).map((x) => x[0]));
  const shown = (sel) => page.$eval(sel, (e) => e.offsetHeight > 0);
  const frames = () => page.evaluate(() => [...new Set(window.__frames)]);
  const ROBLOX = "group-announcements,group-games,group-forums-discovery,group-payouts";
  // The page's parts and the panel's rows glide to their new places: wait for the wanted order, then the check reads it once more.
  const settle = (what, run) => until(what, run, 5000).catch(() => {});
  const settled = (list) => settle(`order ${list}`, async () => (await order()).join() === list);
  const lay = page.locator("#rx-cl-lay"), pop = page.locator("[role=dialog]", { has: lay }), grip = (name) => lay.getByRole("button", { name: `Move ${name}`, exact: true });
  // by name: the open panel lives in the same host, with buttons of its own
  const editBtn = page.locator("#rx-cl-btn").getByRole("button", { name: "Edit layout", exact: true });
  const openEditor = async () => { if (await pop.count()) await closeEditor(); await press(editBtn); await page.waitForSelector("#rx-cl-lay [data-key]", { timeout: 8000 }); };
  const closeEditor = async () => { await page.keyboard.press("Escape"); await until("the panel closes", async () => !(await pop.count())); };

  const want = "group-forums-discovery,group-games,group-announcements";
  /** What the editor part leaves behind. When it stopped half way, the parts after it start from this. */
  const ORDERED = { v: 1, global: { order: ["cover", "about", "stats", "group-forums-discovery", "group-games", "group-announcements"], hidden: ["group-payouts", "cover"] }, per: {} };
  let edited = false;
  const stage = steps(check, () => page); // a part that stops is a failure, and the parts after it still run
  // ── 1. defaults: Roblox's page untouched, the button sits in Roblox's action row ──
  await stage("the page untouched", async () => {
    await open();
    check("default: Roblox's order, no layout CSS", (await order()).join() === ROBLOX && !(await page.evaluate(() => document.getElementById("rx-cl")?.textContent)), (await order()).join());
    check("default: Home tab marked (data-rx-cab) for the CSS gate", await page.evaluate(() => document.documentElement.hasAttribute("data-rx-cab")));
    const probe = await frames();
    check("probe: the frame sampler sees the sections streaming in (Roblox's order)", probe.length >= 2 && probe.every((f) => ROBLOX.startsWith(f.split(",")[0]) || ROBLOX.includes(f)), JSON.stringify(probe));
    await page.waitForSelector("#rx-cl-btn", { timeout: 8000 });
    const btn = await page.evaluate(() => {
      const b = document.getElementById("rx-cl-btn"), r = b.getBoundingClientRect(), more = document.querySelector(".contextual-menu-actions-btn").getBoundingClientRect();
      return { inRow: b.parentElement.matches(".actions-container"), first: b.parentElement.firstElementChild === b, h: Math.round(r.height), leftOfMore: r.right <= more.left };
    });
    check("Edit layout button: in Roblox's header action row, left of the ... menu, 40 px like it", btn.inRow && btn.first && btn.h === 40 && btn.leftOfMore, JSON.stringify(btn));
  });

  // ── 2. the editor ──
  await stage("the editor", async () => {
    await openEditor();
    const labels = () => page.$$eval("#rx-cl-lay [data-key]", (rs) => rs.map((r) => r.dataset.key));
    const l1 = await labels();
    check("editor lists the top of the page and the Home-tab sections by their real names", JSON.stringify(l1) === JSON.stringify(["cover", "stats", "about", "cards", "group-announcements", "group-events", "group-games", "group-forums-discovery", "group-payouts"]), JSON.stringify(l1));
    check("editor labels: Experiences, Top Community Posts, owner card title; empty Events marked", await lay.evaluate((box) => {
      const t = (k) => box.querySelector(`[data-key="${k}"] > span`).textContent;
      return t("group-games") === "Experiences" && t("group-forums-discovery") === "Top Community Posts" && /Complete your community/.test(t("cards")) && t("group-events") === "Events (empty now)";
    }));
    await until("the panel has its full size", () => pop.evaluate((p) => getComputedStyle(p).opacity === "1" && Math.abs(p.getBoundingClientRect().width - p.offsetWidth) < 1));
    const geo = await pop.evaluate((el) => { const p = el.getBoundingClientRect(), c = document.getElementById("chat-container").getBoundingClientRect();
      return { inView: p.left >= 0 && p.top >= 0 && p.right <= innerWidth && p.bottom <= innerHeight, chat: !(p.left < c.right && p.right > c.left && p.top < c.bottom && p.bottom > c.top) }; });
    check("panel is inside the window and does not cover the bottom-right chat bar", geo.inView && geo.chat, JSON.stringify(geo));
    await page.screenshot({ path: path.join(OUT, "communitylayout-editor-light.png") });

    // keyboard: Experiences up twice (the grip keeps the focus), Payouts hidden
    await grip("Experiences").focus();
    for (const key of ["Space", "ArrowUp", "ArrowUp", "Space"]) { await page.keyboard.press(key); await page.waitForTimeout(100); }
    await page.waitForFunction(() => /group-games\{order:/.test(document.getElementById("rx-cl")?.textContent ?? ""), null, { timeout: 5000 });
    await settled("group-games,group-announcements,group-forums-discovery,group-payouts");
    const o2 = await order();
    check("keyboard (Space and arrows on the grip, focus kept): Experiences moved above Announcements", await grip("Experiences").evaluate((g) => g.getRootNode().activeElement === g) && o2.join() === "group-games,group-announcements,group-forums-discovery,group-payouts", o2.join());
    await flip(lay, "Show Payouts", false);
    await page.waitForFunction(() => !document.querySelector(".tab-content group-payouts").offsetHeight, null, { timeout: 5000 });
    check("untick Payouts: hidden", !(await shown(".tab-content group-payouts")));
    // drag: Top Community Posts onto Experiences (lands above it)
    await dragGrip(page, grip("Top Community Posts"), grip("Experiences"), -6);
    await settled("group-forums-discovery,group-games,group-announcements");
    const o3 = await order();
    check("drag a row: Top Community Posts first", o3.join() === "group-forums-discovery,group-games,group-announcements", o3.join());
    // top of the page: description above the pills, cover hidden
    await grip("Description").focus();
    for (const key of ["Space", "ArrowUp", "Space"]) { await page.keyboard.press(key); await page.waitForTimeout(100); }
    await until("Description is saved above the pills", async () => { const o = (await getCL())?.global.order ?? []; return o.includes("about") && o.indexOf("about") < o.indexOf("stats"); });
    await flip(lay, "Show Cover photo", false);
    const readTop = () => page.evaluate(() => ({ about: document.querySelector(".description-container").getBoundingClientRect().top, stats: document.querySelector(".profile-insights-container").getBoundingClientRect().top,
      info: document.querySelector(".group-profile-header-info").getBoundingClientRect().top, cover: document.querySelector(".group-cover-photo-fullwidth").offsetHeight, margin: getComputedStyle(document.querySelector(".profile-header-with-cover")).marginTop }));
    await settle("the header stands still", async () => { const t = await readTop(); return t.info < t.about && t.about < t.stats && t.cover === 0 && t.margin === "0px"; });
    const top = await readTop();
    check("header: name row stays first, Description above the pills; cover hidden and the header no longer pulled up", top.info < top.about && top.about < top.stats && top.cover === 0 && top.margin === "0px", JSON.stringify(top));
    const saved = await getCL();
    check("saved in roxtra.communityLayout (global, small)", saved?.global?.order?.[0] === "cover" && saved.global.hidden.includes("group-payouts") && saved.global.hidden.includes("cover") && !Object.keys(saved.per ?? {}).length && JSON.stringify(saved).length < 800, JSON.stringify(saved));
    check("Roblox's nodes were not moved", await page.evaluate(() => document.querySelector('ng-container[data-slot="5"]').firstElementChild?.tagName === "GROUP-ANNOUNCEMENTS"));
    edited = true;
  });

  // ── 3. reload: applied before the sections are drawn, never a frame in the wrong order ──
  await stage("after a reload", async () => {
    if (!edited) { await setCL(ORDERED); await open(); }
    await open();
    check("reload: the order and hiding persist", (await order()).join() === want && !(await shown(".tab-content group-payouts")), (await order()).join());
    const fr = await frames();
    const okFrame = (f) => { const w = want.split(","), got = f.split(","); let j = 0; for (const t of got) { j = w.indexOf(t, j); if (j < 0) return false; j++; } return true; };
    check("no flicker: every frame while the sections stream in already shows the saved order (no Payouts frame)", fr.length >= 2 && fr.every(okFrame), JSON.stringify(fr));
    const cls = await page.evaluate(() => new Promise((res) => { let s = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) s += e.value; }).observe({ type: "layout-shift", buffered: true }); setTimeout(() => res(s), 200); }));
    console.log(`    layout shift on reload (streamed sections): ${cls.toFixed(3)}`);
  });

  // ── 4. only for this community ──
  await stage("only this community", async () => {
    await openEditor();
    await flip(lay, "Only for this community", true);
    await flip(lay, "Show Announcements", false);
    await page.waitForFunction(() => !document.querySelector(".tab-content group-announcements").offsetHeight, null, { timeout: 5000 });
    const s4 = await getCL();
    check("own layout: stored under per[609], the global one unchanged", s4.per?.["609"]?.hidden?.includes("group-announcements") && !s4.global.hidden.includes("group-announcements"), JSON.stringify(s4));
    await open(URL2);
    check("another community uses the global layout (Announcements shown, saved order)", (await order()).join() === want, (await order()).join());
    await open(URL1);
    check("back on this community: its own layout (Announcements hidden)", !(await shown(".tab-content group-announcements")));
    await openEditor();
    await flip(lay, "Only for this community", false);
    await page.waitForFunction(() => document.querySelector(".tab-content group-announcements").offsetHeight > 0, null, { timeout: 5000 });
    check("untick: back to the global layout, own copy dropped", !Object.keys((await getCL()).per).length);
    await closeEditor();
  });

  // ── 5. other tabs untouched ──
  await stage("other tabs", async () => {
    await page.evaluate(() => { location.hash = "#!/store"; }); await page.waitForTimeout(200);
    check("Posts/Store tabs: the gate is off, tab content is Roblox's block layout", await page.evaluate(() => !document.documentElement.hasAttribute("data-rx-cab") && getComputedStyle(document.querySelector(".tab-content")).display === "block"));
    await page.evaluate(() => { location.hash = "#!/about"; }); await page.waitForTimeout(200);
    check("back on Home tab: the gate is on again", await page.evaluate(() => document.documentElement.hasAttribute("data-rx-cab") && getComputedStyle(document.querySelector(".tab-content")).display === "flex"));
    // every style of ours for the layout and the list, whatever element it is in: by our own class names, ids and marks
    await page.waitForSelector(".rx-gl-pin", { state: "attached", timeout: 8000 });
    const styles = await page.evaluate(() => [...[...document.querySelectorAll("style")].map((s) => s.textContent), ...document.adoptedStyleSheets.map((s) => [...s.cssRules].map((r) => r.cssText).join("\n"))].filter((t) => /data-rx-cab|rx-gl-|rx-gx-folder/.test(t)));
    const css = styles.join("\n");
    check("no :has() in the layout / list styles", /data-rx-cab/.test(css) && /rx-gl-/.test(css) && !css.includes(":has("), css.match(/[^\n]*:has\([^\n]*/)?.[0] ?? "");
  });

  // ── 6. dark theme ──
  await stage("dark theme", async () => {
    theme = "dark"; await open();
    await openEditor();
    const blueish = (m) => m[2] > m[0] + 40 && m[2] > m[1] + 20, lum = (m) => (m[0] + m[1] + m[2]) / 3;
    const b = await colours(editBtn), p = await colours(pop);
    const look = { btn: b.back, fg: b.text, panel: p.back, blue: [b.back, b.text, p.back].some(blueish), dark: p.back[3] === 1 && lum(p.back) < 90 };
    check("dark theme: theme tokens (dark panel), no blue/purple", !look.blue && look.dark, JSON.stringify(look));
    await page.screenshot({ path: path.join(OUT, "communitylayout-editor-dark.png") });
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    check("Escape closes the panel", (await pop.count()) === 0);
  });

  // ── 7. reset ──
  await stage("reset", async () => {
    await openEditor();
    await press(lay.getByRole("button", { name: "Reset to Roblox's layout" }));
    await page.waitForFunction(() => !(document.getElementById("rx-cl")?.textContent), null, { timeout: 5000 });
    await settled(ROBLOX);
    check("Reset: Roblox's order and everything shown again", (await order()).join() === ROBLOX && (await shown(".group-cover-photo-fullwidth")), (await order()).join());
    theme = "light";
  });

  // ── 8. break tests ──
  await stage("broken storage and the switch", async () => {
    await setCL({ v: 1, global: { order: ['x"]{}body{display:none}', "group-games", "group-games", "<script>", 5], hidden: ["*", "body", "group-payouts"] }, per: { "../x": { order: ["group-payouts"] }, 609: "junk" } });
    await open(URL2);
    const br = await page.evaluate(() => ({ body: document.body.offsetHeight > 0, css: document.getElementById("rx-cl")?.textContent ?? "" }));
    check("broken storage: bad keys dropped (page visible, only valid keys in the CSS)", br.body && !/body\{|script|"\]/.test(br.css) && /group-games\{order:1\}/.test(br.css) && (await order())[0] === "group-games", br.css);
    await open();
    check("broken storage: a junk per-community entry means Roblox's default for it, not a crash", errs.length === 0 && (await order())[0] === "group-announcements", (await order()).join());
    await setCL({ v: 1, global: { order: ["group-games"], hidden: [] }, per: {} });
    await setSettings({ "groups.layout": false });
    await open();
    check("groups.layout off: no CSS and no button", (await order()).join() === ROBLOX && (await page.locator("#rx-cl-btn").count()) === 0 && !(await page.evaluate(() => document.getElementById("rx-cl")?.textContent)), (await order()).join());
    await setSettings({ "groups.layout": true }); await settle("the layout is back", async () => (await order())[0] === "group-games");
    check("turned back on: applied live without a reload", (await order())[0] === "group-games", (await order()).join());
    await setCL(undefined);
  });

  // ── 9. the Communities list: bar placement, Primary row, keyboard order, pin, folder ──
  await stage("the Communities list", async () => {
    await open();
    await page.waitForSelector("#rx-gl-bar", { timeout: 8000 }); await page.waitForSelector('.groups-list-item[draggable="true"]', { timeout: 8000 });
    const bar = await page.evaluate(() => { const b = document.getElementById("rx-gl-bar"), r = b.getBoundingClientRect();
      return { beforeList: b.nextElementSibling?.matches(".groups-list-items-container"), inView: r.top >= 0 && r.bottom <= innerHeight, ourSearchHidden: b.shadowRoot.querySelector("input[type=search]").hidden }; });
    check("list tools bar: right above the scrolling list (in view), our search hidden next to Roblox's", bar.beforeList && bar.inView && bar.ourSearchHidden, JSON.stringify(bar));
    const rows = () => page.$$eval(".groups-list-items-container .padding-bottom-small:nth-child(2) .groups-list-item:not([data-rx-row])",
      (els) => els.filter((e) => e.style.display !== "none").sort((a, b) => Number(a.style.order || 0) - Number(b.style.order || 0)).map((e) => Number(/communities\/(\d+)/.exec(e.getAttribute("href"))[1])));
    check("Primary row left alone; My Communities rows can be dragged", await page.evaluate(() => { const p = document.querySelector('.groups-list-item[href*="/701/"]'); return !p.style.order && !p.hasAttribute("draggable") && document.querySelector('.groups-list-item[href*="/602/"]').getAttribute("draggable") === "true"; }));
    const r0 = await rows();
    await page.focus('.groups-list-item[href*="/609/"]');
    await page.keyboard.press("Alt+ArrowDown"); await page.waitForTimeout(300);
    const r1 = await rows();
    check("Alt+Down moves the focused community one place down", r1.join() === [r0[1], r0[0], ...r0.slice(2)].join(), r0.join() + " -> " + r1.join());
    await page.keyboard.press("Alt+ArrowUp"); await page.keyboard.press("Alt+ArrowUp"); await page.waitForTimeout(300);
    check("Alt+Up past the top stays first (focus kept on the row)", (await rows())[0] === 609 && await page.evaluate(() => document.activeElement?.matches('.groups-list-item[href*="/609/"]')), (await rows()).join());
    await page.focus('.groups-list-item[href*="/604/"]'); await page.keyboard.press("Alt+ArrowUp"); await page.waitForTimeout(300);
    const r2 = await rows();
    await page.$eval('.groups-list-item[href*="/606/"]', (e) => e.scrollIntoView({ block: "center" }));
    await page.hover('.groups-list-item[href*="/606/"]'); await page.waitForTimeout(250); // faded in
    await page.click('.groups-list-item[href*="/606/"] .rx-gl-pin'); await page.waitForTimeout(300); // another row (604) still has keyboard focus
    check("pin: the star puts a community on top", (await rows())[0] === 606, (await rows()).join());
    await page.evaluate(() => document.activeElement?.blur()); // keyboard focus off the rows first (a focused row shows its quick links)
    await page.click(".rx-gx-add"); await page.keyboard.type("Studios"); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
    await page.waitForSelector(".rx-gx-folder", { timeout: 3000 });
    await page.locator('.groups-list-item[href*="/605/"]').dragTo(page.locator(".rx-gx-folder"));
    await page.waitForTimeout(400);
    check("folder: created, and a community dragged into it", await page.evaluate(() => document.querySelector('.groups-list-item[href*="/605/"]').dataset.rxFold === document.querySelector(".rx-gx-folder").dataset.rxFolder));
    await page.screenshot({ path: path.join(OUT, "communitylayout-list.png") });
    await open();
    await page.waitForSelector(".rx-gx-folder", { timeout: 8000 }); await page.waitForTimeout(300);
    const r3 = await rows();
    check("list order, pin and folder persist across reload", r3[0] === 606 && r3.filter((x) => x !== 606 && x !== 605).join() === r2.filter((x) => x !== 606 && x !== 605).join() && (await page.evaluate(() => !!document.querySelector('.groups-list-item[href*="/605/"]').dataset.rxFold)), r3.join());
  });

  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
