// MOCK ONLY perf probe for /my/avatar: what ROXTRA costs Roblox's avatar editor before the user touches anything.
// [CPU=4] node test/perf-avatar.mjs [extDir|none][,extDir|none...] [runs]   (extDir defaults to $RX_OUT/chrome or dist/chrome; "none" = no extension)
// The page is a stand-in for Roblox's editor: the live-selectors markup (#horizontal-tabs, item cards, #chat-container) and an
// inline "hydration" script that renders 420 cards in 7 chunks, then marks the editor ready. Every API is stubbed and counted;
// nothing reaches Roblox. Reported per run (medians printed): editor-ready ms, input delay of a native tab click made right when
// the editor is ready, long tasks (count, total blocking time), ROXTRA requests before any click, extension scripts/modules fetched.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";

// several builds can be compared in one go (comma-separated): their runs are interleaved, so machine load hits them alike
const ARGS = (process.argv[2] ?? path.resolve(process.env.RX_OUT ?? "dist", "chrome")).split(",");
const RUNS = Number(process.argv[3] ?? 5);
const CPU = Number(process.env.CPU ?? 4);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };

const HYDRATE = `
(function(){
  var list = document.getElementById("grid"), n = 0;
  function card(i){ return '<li class="list-item item-card seven-column"><div></div><div class="item-card-container remove-panel"><div class="item-card-link"><a class="item-card-thumb-container" data-item-name="Item '+i+'"><div class="item-card-thumb" data-thumbnail-target-id="'+(1000+i)+'" data-thumbnail-type="Asset"><span class="thumbnail-2d-container"><img alt=""></span></div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name">Item '+i+'</div></a></div></div></div></li>'; }
  function chunk(){
    var t = performance.now(), html = "";
    for (var k = 0; k < 60; k++) html += card(n++);
    list.insertAdjacentHTML("beforeend", html);
    while (performance.now() - t < 30) {} // React-sized work per chunk
    if (n < 420) setTimeout(chunk, 0); else { window.__editorReady = performance.now(); document.body.setAttribute("data-editor-ready", ""); }
  }
  setTimeout(chunk, 0);
  document.querySelectorAll("#horizontal-tabs li").forEach(function(li){ li.addEventListener("click", function(e){ window.__inputDelay = performance.now() - e.timeStamp; }); });
})();`;
const PAGE = `<!doctype html><html><head><title>Avatar</title><meta name="user-data" data-userid="10" data-name="me" data-displayname="me"></head>
<body class="rbx-body light-theme" style="font:16px sans-serif;margin:0">
<div id="header" class="rbx-header" style="height:56px;background:#eee"></div>
<div id="content" style="max-width:970px;margin:0 auto;padding:12px">
 <h1>Avatar Editor</h1>
 <div id="horizontal-tabs" class="rbx-tabs-horizontal"><ul class="nav nav-tabs"><li class="rbx-tab"><a class="rbx-tab-heading"><span class="text-lead">Recent</span></a></li><li class="rbx-tab"><a class="rbx-tab-heading"><span class="text-lead">Clothing</span></a></li><li class="rbx-tab"><a class="rbx-tab-heading"><span class="text-lead">Body</span></a></li></ul></div>
 <div class="thumbnail-holder"><div class="redraw-avatar"><button>Redraw</button></div></div>
 <ul class="item-cards-stackable" id="grid"></ul>
</div>
<div id="chat-container" class="chat-container" style="position:fixed;right:6px;bottom:0;width:240px;height:40px;background:#ddd">Chat</div>
<script>${HYDRATE}</script></body></html>`;

const AV = { playerAvatarType: "R15", bodyColor3s: { headColor3: "#F8F8F8", torsoColor3: "#1B2A35", leftArmColor3: "#F8F8F8", rightArmColor3: "#F8F8F8", leftLegColor3: "#1B2A35", rightLegColor3: "#1B2A35" },
  scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, emotes: [],
  assets: [1, 2, 3, 4, 5, 6].map((id) => ({ id, name: "Worn " + id, assetType: { id: 8, name: "Hat" }, currentVersionId: id })) };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

async function once(EXT) {
  const args = EXT ? [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] : [];
  const ctx = await launchTempContext("rx-perf-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 }, args });
  try {
    if (EXT) { const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker"); await sw.evaluate(() => chrome.storage.local.get(null)); }
    const page = await ctx.newPage();
    const api = [], extFiles = [];
    page.on("request", (r) => { const u = r.url(); if (u.startsWith("chrome-extension://")) extFiles.push(u.replace(/^chrome-extension:\/\/[^/]+\//, "")); });
    await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => {
      const req = r.request(); if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      api.push(`${req.method()} ${req.url().split("?")[0]}`);
      if (req.method() !== "GET" && !req.headers()["x-csrf-token"]) return r.fulfill({ status: 403, headers: { ...cors, "x-csrf-token": "t" }, body: "{}" });
      const u = req.url();
      const body = /v2\/avatar\/avatar$/.test(u) ? AV : /catalog\/items\/details/.test(u) ? { data: (req.postDataJSON()?.items ?? []).map((i) => ({ id: i.id, name: "Item " + i.id, price: 10 })) }
        : /avatar\/render/.test(u) ? { state: "Blocked" } : { data: [{ userId: 10, hasRobloxSubscription: false }] };
      r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.route("https://www.roblox.com/my/avatar**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: PAGE }));
    const cdp = await ctx.newCDPSession(page); await cdp.send("Performance.enable");
    if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU }); // a slower machine makes script cost visible
    await page.addInitScript(() => {
      window.__lt = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: "longtask", buffered: true });
    });
    await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("body[data-editor-ready]", { timeout: 20000 });
    await page.click("#horizontal-tabs li:nth-child(2)");
    await page.waitForTimeout(3000); // let idle work (ROXTRA's and the page's) finish
    const before = api.slice(); // the only click so far went to a native tab, never to ROXTRA
    const filesBefore = [...new Set(extFiles)];
    const pm = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    const m = await page.evaluate(() => ({ ready: window.__editorReady, delay: window.__inputDelay, lt: window.__lt.slice() }));
    const fixedOverChat = () => page.evaluate(() => {
      const c = document.getElementById("chat-container").getBoundingClientRect();
      return [...document.querySelectorAll("[id^=rx-], [class*=rx-]")].filter((e) => { const s = getComputedStyle(e); if (s.position !== "fixed" && s.position !== "sticky") return false; const r = e.getBoundingClientRect(); return r.width && r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom; }).map((e) => e.id || e.className);
    });
    const overChat = await fixedOverChat();
    // open ROXTRA's avatar studio (whichever entry this build has) and time it to the first summary line
    let openMs = NaN, overChatOpen = [];
    const entry = await page.$("[data-rx=studio-tab], #rx-av [data-rx=open]");
    if (entry) { const t0 = Date.now(); await entry.click(); await page.waitForSelector("[data-rx=cost]", { timeout: 15000 }).catch(() => null); openMs = Date.now() - t0; overChatOpen = await fixedOverChat(); }
    return { openMs, script: pm.ScriptDuration * 1000, task: pm.TaskDuration * 1000, heap: pm.JSHeapUsedSize / 1048576, ready: m.ready, delay: m.delay, ltCount: m.lt.length, tbt: m.lt.reduce((s, d) => s + Math.max(0, d - 50), 0), api: before, extFiles: filesBefore, overChat, overChatOpen };
  } finally { await ctx.close(); }
}

const rows = new Map(ARGS.map((a) => [a, []]));
for (let i = 0; i < RUNS; i++) for (const a of ARGS) rows.get(a).push(await once(a === "none" ? null : path.resolve(a)));
for (const [a, rs] of rows) {
  const last = rs[rs.length - 1];
  console.log(JSON.stringify({
    ext: a === "none" ? "none" : path.basename(path.dirname(path.resolve(a))), runs: RUNS, cpuSlowdown: CPU,
    editorReadyMs: Math.round(median(rs.map((r) => r.ready))), inputDelayMs: +median(rs.map((r) => r.delay)).toFixed(1),
    scriptMs: Math.round(median(rs.map((r) => r.script))), taskMs: Math.round(median(rs.map((r) => r.task))), heapMB: +median(rs.map((r) => r.heap)).toFixed(2),
    studioOpenMs: Math.round(median(rs.map((r) => r.openMs))),
    longTasks: median(rs.map((r) => r.ltCount)), tbtMs: Math.round(median(rs.map((r) => r.tbt))),
    requestsBeforeClick: last.api, extensionFiles: [...new Set(last.extFiles)], fixedUiOverChat: last.overChat, fixedUiOverChatWhenOpen: last.overChatOpen,
  }));
}
