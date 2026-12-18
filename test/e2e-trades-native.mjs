// Values on Roblox's own /trades page (trades.native): per-item Value/RAP/demand/flags, side totals, the W/L result, row chips.
// Stand-in page shaped like the owner's screenshots of the 2026 layout (left list with Received/Sent/Completed/Closed tabs,
// right pane "Trade with <name>", "Items you gave" / "Items you received", item cards, Total Value). Class names are made up on
// purpose: the feature must not depend on them. Every API is mocked, Rolimons through the worker's fetch.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-tn-")), { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "content-type": "application/json" };
const json = (r, body, status = 200) => r.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const me = { id: 10, name: "me" };
const asset = (n, rap) => ({ id: n, assetId: n, name: "Item " + n, recentAveragePrice: rap });
const TRADES = {
  1: { id: 1, offers: [{ user: me, userAssets: [asset(1, 1000)], robux: 0 }, { user: { id: 21, name: "fairpal", displayName: "Fair Pal" }, userAssets: [asset(2, 800)], robux: 300 }] }, // value: give 1500, get 900 + 210 -> loss
  2: { id: 2, offers: [{ user: me, userAssets: [asset(2, 800)], robux: 0 }, { user: { id: 22, name: "winner" }, userAssets: [asset(4, 1000)], robux: 0 }] },                              // give 900, get 1200 -> win
  11: { id: 11, offers: [{ user: me, userAssets: [asset(2, 800)], robux: 0 }, { user: { id: 31, name: "c1" , displayName: "Cee One" }, userAssets: [asset(1, 1000)], robux: 0 }] },     // give 900 get 1500 -> win
};
const LISTS = { Inbound: [1, 2], Outbound: [], Completed: [11], Inactive: [] };
const userOf = (id) => TRADES[id].offers.find((o) => o.user.id !== 10).user;
// Rolimons rows: [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]
const ROL_ROWS = { 1: ["Item 1", "I1", 1100, 1500, 1500, 3, 2, -1, -1, 1, 1], 2: ["Item 2", "", 900, -1, 900, 1, 0, -1, -1, -1, 1], 4: ["Item 4", "", 1000, 1200, 1200, 1, 2, 1, -1, -1, 1] };
let rolCalls = 0;
await ctx.route("https://api.rolimons.com/**", (r) => { rolCalls++; r.fulfill({ status: 200, headers: { "content-type": "application/json", etag: 'W/"m"' }, body: JSON.stringify({ success: true, item_count: 3, items: ROL_ROWS }) }); });

const card = (a) => `<li class="x-card"><a href="https://www.roblox.com/catalog/${a.assetId}/Item-${a.assetId}"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="90" height="90" alt=""></a><div class="x-name">${a.name}</div><div class="x-rap"><span class="icon-robux-16x16"></span><span>${a.recentAveragePrice.toLocaleString()}</span></div></li>`;
const side = (title, o) => `<section class="x-side"><h3>${title}</h3><ul class="x-cards">${o.userAssets.map(card).join("")}</ul>${o.robux ? `<div class="x-robux"><span class="icon-robux-16x16"></span><span>${o.robux.toLocaleString()}</span></div>` : ""}<div class="x-total"><span>Total Value</span> <span class="icon-robux-16x16"></span><span>${o.userAssets.reduce((s, a) => s + a.recentAveragePrice, 0).toLocaleString()}</span></div></section>`;
const PAGE = `<!doctype html><html><head><meta name="user-data" data-userid="10" data-name="me" data-displayname="me">
<style>.x-wrap{display:flex;gap:24px;padding:20px}.x-left{width:320px}.x-right{flex:1}.x-tabs button[aria-selected=true]{font-weight:700}.x-cards{display:flex;gap:12px;list-style:none;padding:0}.x-card{width:150px}.x-row{display:flex;align-items:center;gap:8px;padding:8px;border-bottom:1px solid #ddd;cursor:pointer}.x-sides{display:grid;grid-template-columns:1fr 1fr;gap:24px}</style></head>
<body class="rbx-body light-theme"><div id="content"><h1>Trades</h1><div class="x-wrap"><div class="x-left"><div class="x-tabs" role="tablist">
${["Received", "Sent", "Completed", "Closed"].map((t, i) => `<button role="tab" aria-selected="${i === 0}">${t}</button>`).join("")}</div><ul class="x-list"></ul></div><div class="x-right"></div></div></div>
<script>
const TR=${JSON.stringify(TRADES)},LI=${JSON.stringify(LISTS)},MAP={Received:"Inbound",Sent:"Outbound",Completed:"Completed",Closed:"Inactive"};
const user=(id)=>TR[id].offers.find(o=>o.user.id!==10);const mine=(id)=>TR[id].offers.find(o=>o.user.id===10);
const card=${card.toString()};const side=${side.toString()};
function show(id){const u=user(id).user;document.querySelector('.x-right').innerHTML='<h2>Trade with '+(u.displayName||u.name)+'</h2><div class="x-sides">'+side('Items you gave',mine(id))+side('Items you received',user(id))+'</div>';}
function list(tab){document.querySelectorAll('.x-tabs button').forEach(b=>b.setAttribute('aria-selected',String(b.textContent===tab)));const ids=LI[MAP[tab]];
 document.querySelector('.x-list').innerHTML=ids.map(id=>{const u=user(id).user;return '<li class="x-row" data-id="'+id+'"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="40" height="40" alt=""><div><div>'+(u.displayName||u.name)+'</div><div>@'+u.name+'</div></div></li>'}).join('');
 document.querySelectorAll('.x-row').forEach(r=>r.onclick=()=>show(Number(r.dataset.id)));if(ids.length)show(ids[0]);else document.querySelector('.x-right').innerHTML='';}
document.querySelectorAll('.x-tabs button').forEach(b=>b.onclick=()=>list(b.textContent));
setTimeout(()=>list('Received'),300);
</script></body></html>`;
await ctx.route("https://www.roblox.com/trades*", (r) => r.fulfill({ contentType: "text/html", body: PAGE }));
const calls = { list: [], detail: [], live: [] };
await ctx.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => {
  const u = new URL(r.request().url());
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  const lm = /^\/v1\/trades\/(Inbound|Outbound|Completed|Inactive)$/.exec(u.pathname);
  if (lm) { calls.list.push(lm[1]); return json(r, { data: LISTS[lm[1]].map((id) => ({ id, user: userOf(id), created: "2026-12-01T00:00:00Z", status: "Open" })), nextPageCursor: null }); }
  const dm = /^\/v1\/trades\/(\d+)$/.exec(u.pathname);
  if (dm) { calls.detail.push(Number(dm[1])); return json(r, TRADES[dm[1]]); }
  if (u.pathname === "/v1/users/authenticated") return json(r, { id: 10, name: "me" });
  if (/\/v1\/trades\/Inbound\/count/.test(u.pathname)) return json(r, { count: 2 });
  calls.live.push(u.href); return json(r, {}, 404);
});
try {
  for (let i = 0; i < 50 && !ctx.pages().some((p) => p.url().startsWith("chrome-extension:")); i++) await new Promise((r) => setTimeout(r, 100));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("https://www.roblox.com/trades", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-rx-tn=res]", { timeout: 15000 }).catch(() => {});
  const items = await page.$$eval("[data-rx-tn=item]", (els) => els.map((e) => e.textContent));
  check("each item card gets Value, RAP, demand, trend, flags and a Rolimons link", items.length === 2 && /Value R\$ 1,500.*RAP R\$ 1,100.*Demand High.*Trend Stable.*Rare.*Rolimons/.test(items[0]) && /Value none.*RAP R\$ 900.*Demand Low.*Trend Lowering/.test(items[1]), JSON.stringify(items));
  const tots = await page.$$eval("[data-rx-tn=tot]", (els) => els.map((e) => e.textContent));
  check("totals by Value and RAP per side, received Robux after the fee", tots.length === 2 && /Value R\$ 1,500.*RAP R\$ 1,100/.test(tots[0]) && /Value R\$ 1,110.*RAP R\$ 1,110.*R\$ 210 after Roblox's 30% fee/.test(tots[1]), JSON.stringify(tots));
  const res = await page.$eval("[data-rx-tn=res]", (e) => ({ v: e.dataset.verdict, t: e.textContent, c: getComputedStyle(e.querySelector(".rx-tn-big")).color, inGet: !!e.closest("section")?.querySelector("h3")?.textContent.includes("received") }));
  check("result: loss in Robux and %, in the received side", res.v === "loss" && /-R\$ 390 \(-26%\)/.test(res.t) && res.inGet, JSON.stringify(res));
  check("loss is red (theme loss tone), not blue or purple", res.c === "rgb(168, 35, 27)", res.c);
  await page.waitForSelector("[data-rx-tn=chip]", { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll("[data-rx-tn=chip]").length === 2, null, { timeout: 8000 }).catch(() => {});
  const chips = await page.$$eval("[data-rx-tn=chip]", (els) => els.map((e) => ({ t: e.textContent, v: e.dataset.verdict, row: e.closest(".x-row")?.dataset.id, c: getComputedStyle(e).color })));
  check("list rows get a W/L chip matched by partner", chips.length === 2 && chips[0].row === "1" && chips[0].t === "L -26%" && chips[1].row === "2" && chips[1].t === "W +33%", JSON.stringify(chips));
  check("win chip is green", chips[1]?.c === "rgb(23, 112, 58)", chips[1]?.c);
  await page.screenshot({ path: path.join(OUT, "trades-native.png") });
  const chipBox = await page.$eval("[data-rx-tn=chip]", (c) => { const r = c.getBoundingClientRect(), p = c.closest(".x-row").getBoundingClientRect(); return r.right <= p.right + 0.5 && r.left >= p.left; });
  check("chip stays inside its row", chipBox);

  await page.click(".x-row[data-id='2']");
  await page.waitForFunction(() => document.querySelector("[data-rx-tn=res]")?.dataset.verdict === "win", null, { timeout: 8000 }).catch(() => {});
  const res2 = await page.$eval("[data-rx-tn=res]", (e) => ({ v: e.dataset.verdict, t: e.textContent, c: getComputedStyle(e.querySelector(".rx-tn-big")).color }));
  check("selecting another trade repaints: win, green", res2.v === "win" && /\+R\$ 300 \(\+33%\)/.test(res2.t) && res2.c === "rgb(23, 112, 58)", JSON.stringify(res2));
  check("Projected flag on a projected item", (await page.$$eval("[data-rx-tn=item] [data-flag=Projected]", (e) => e.length)) === 1);
  check("no duplicate lines after repaints", (await page.$$eval("[data-rx-tn=res]", (e) => e.length)) === 1 && (await page.$$eval("[data-rx-tn=tot]", (e) => e.length)) === 2 && (await page.$$eval(".x-card", (cs) => cs.every((c) => c.querySelectorAll("[data-rx-tn=item]").length === 1))));

  await page.click(".x-tabs button:nth-child(3)");
  await page.waitForFunction(() => document.querySelector(".x-row[data-id='11'] [data-rx-tn=chip]"), null, { timeout: 8000 }).catch(() => {});
  check("Completed tab: its own list is read and its rows get chips", calls.list.includes("Completed") && (await page.$eval(".x-row[data-id='11'] [data-rx-tn=chip]", (e) => e.textContent).catch(() => "")) === "W +67%", JSON.stringify(calls.list));
  check("each trade detail read once (cached)", calls.detail.filter((x) => x === 1).length === 1, JSON.stringify(calls.detail));
  check("Rolimons table fetched once", rolCalls === 1, String(rolCalls));
  check("the Trade insights panel is still there", !!(await page.$("#rx-trades")));

  // dark theme: semantic tones switch
  await page.evaluate(() => { document.body.classList.replace("light-theme", "dark-theme"); document.body.style.background = "#121215"; document.body.style.color = "#ddd"; });
  await page.waitForTimeout(100);
  const dark = await page.$eval("[data-rx-tn=res] .rx-tn-big", (e) => getComputedStyle(e).color);
  check("dark theme: gain tone for dark", dark === "rgb(76, 194, 116)", dark);
  await page.screenshot({ path: path.join(OUT, "trades-native-dark.png") });
  check("no page errors", errs.length === 0, errs.join(" | "));
  check("nothing unmocked was requested", calls.live.length === 0, calls.live.join(" "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
