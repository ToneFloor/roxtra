// Values on Roblox's own /trades page (trades.native): per-item Value/RAP/demand/flags, side totals, the W/L result, row chips.
// Stand-in page shaped like the owner's screenshots of the 2026 layout (left list with Received/Sent/Completed/Closed tabs,
// right pane "Trade with <name>", "Items you gave" / "Items you received", item cards, Total Value). Class names are made up on
// purpose: the feature must not depend on them. Every API is mocked, Rolimons through the worker's fetch.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-tn-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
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
// more inbound rows than the selected one (live 2026-12-18: only the selected row got its chip)
for (const [id, uid, name, dn] of [[3, 23, "thirdguy", "Third Guy"], [5, 25, "fifthone", "Fifth One"], [6, 26, "sixer", ""]])
  TRADES[id] = { id, offers: [{ user: me, userAssets: [asset(2, 800)], robux: 0 }, { user: { id: uid, name, displayName: dn || name }, userAssets: [asset(1, 1000)], robux: 0 }] }; // win +67%
const LISTS = { Inbound: [1, 2, 3, 5, 6], Outbound: [], Completed: [11, 12], Inactive: [] };
TRADES[12] = { id: 12, offers: [{ user: me, userAssets: [asset(1, 1000)], robux: 0 }, { user: { id: 32, name: "dee_two", displayName: "Dee Two" }, userAssets: [asset(2, 800)], robux: 0 }] }; // give 1500 get 900 -> loss
TRADES[1].offers[0].userAssets[0].serialNumber = 42; // shown in the expert table (trades.showSerials)
const NAMELESS = new Set([31, 32]); // live 2026-12-18: list rows may come back with empty name/displayName
const userOf = (id) => TRADES[id].offers.find((o) => o.user.id !== 10).user;
// Rolimons rows: [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]
const ROL_ROWS = { 1: ["Item 1", "I1", 1100, 1500, 1500, 3, 2, -1, -1, 1, 1], 2: ["Item 2", "", 900, -1, 900, 1, 0, -1, -1, -1, 1], 4: ["Item 4", "", 1000, 1200, 1200, 1, 2, 1, -1, -1, 1] };
let rolCalls = 0;
await ctx.route("https://api.rolimons.com/**", (r) => { rolCalls++; r.fulfill({ status: 200, headers: { "content-type": "application/json", etag: 'W/"m"' }, body: JSON.stringify({ success: true, item_count: 3, items: ROL_ROWS }) }); });

const card = (a) => `<li class="x-card"><a class="x-thumb" href="https://www.roblox.com/catalog/${a.assetId}/Item-${a.assetId}"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="92" height="92" alt=""></a><div class="x-name">${a.name}</div><div class="x-rap"><span class="icon-robux-16x16"></span><span>${a.recentAveragePrice.toLocaleString()}</span></div></li>`;
const side = (title, o) => `<section class="x-side"><h3>${title}</h3><ul class="x-cards">${o.userAssets.map(card).join("")}</ul>${o.robux ? `<div class="x-robux"><span class="icon-robux-16x16"></span><span>${o.robux.toLocaleString()}</span></div>` : ""}<div class="x-total"><span>Total Value</span> <span class="icon-robux-16x16"></span><span>${o.userAssets.reduce((s, a) => s + a.recentAveragePrice, 0).toLocaleString()}</span></div></section>`;
const PAGE = `<!doctype html><html><head><meta name="user-data" data-userid="10" data-name="me" data-displayname="me">
<style>.x-wrap{display:flex;gap:24px;padding:20px}.x-left{width:320px}.x-right{flex:1}.x-tabs button[aria-selected=true]{font-weight:700}.x-cards{display:flex;gap:12px;list-style:none;padding:0}.x-card{width:112px;height:150px;overflow:hidden;box-sizing:border-box;padding:0;font:13px/18px sans-serif}.x-thumb img{display:block}.x-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.x-rap{height:18px}.x-row{display:flex;align-items:center;gap:8px;padding:8px;border-bottom:1px solid #ddd;cursor:pointer}.x-row .x-meta{display:flex;flex-direction:column;flex:1;min-width:0}.x-tabs button{border:0;background:none;border-bottom:2px solid transparent}.x-tabs button.is-on{border-bottom-color:#222}.x-sides{display:grid;grid-template-columns:1fr 1fr;gap:24px}</style></head>
<body class="rbx-body light-theme"><div id="content"><h1>Trades</h1><div class="x-wrap"><div class="x-left"><div class="x-tabs" role="tablist">
${["Received", "Sent", "Completed", "Closed"].map((t, i) => `<button class="${i === 0 ? "is-on" : ""}">${t}</button>`).join("")}</div><div class="x-list"></div></div><div class="x-right"></div></div></div>
<script>
const TR=${JSON.stringify(TRADES)},LI=${JSON.stringify(LISTS)},MAP={Received:"Inbound",Sent:"Outbound",Completed:"Completed",Closed:"Inactive"};
const user=(id)=>TR[id].offers.find(o=>o.user.id!==10);const mine=(id)=>TR[id].offers.find(o=>o.user.id===10);
const card=${card.toString()};const side=${side.toString()};
function show(id){const u=user(id).user;document.querySelector('.x-right').innerHTML='<div class="x-head"><h2>Trade with</h2></div><div class="x-who"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="48" height="48" alt=""><div><span>'+(u.displayName||u.name)+'</span><span>@'+u.name+'</span></div></div><div class="x-sides">'+side('Items you gave',mine(id))+side('Items you received',user(id))+'</div><div class="x-actions"><button>Accept</button><button>Decline</button></div>';}
function list(tab){document.querySelectorAll('.x-tabs button').forEach(b=>b.className=b.textContent===tab?'is-on':'');const ids=LI[MAP[tab]];
 // rows as on the live page: a plain clickable div, the avatar inside its own profile link, display name, status, date
 document.querySelector('.x-list').innerHTML=ids.map(id=>{const u=user(id).user;return '<div class="x-row" data-id="'+id+'"><a href="https://www.roblox.com/users/'+u.id+'/profile"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="40" height="40" alt=""></a><div class="x-meta"><span>'+(u.displayName||u.name)+'</span><span>'+(tab==='Completed'?'Completed':'Pending')+'</span></div><span>Dec 1, 2026</span></div>'}).join('');
 document.querySelectorAll('.x-row').forEach(r=>r.onclick=()=>show(Number(r.dataset.id)));if(ids.length)show(ids[0]);else document.querySelector('.x-right').innerHTML='';}
document.querySelectorAll('.x-tabs button').forEach(b=>b.onclick=()=>list(b.textContent));
setTimeout(()=>list('Received'),300);
</script></body></html>`;
await ctx.route("https://www.roblox.com/trades*", (r) => r.fulfill({ contentType: "text/html", body: PAGE }));
const calls = { resale: [], list: [], detail: [], live: [], users: [] }; let throttled = false;
await ctx.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => {
  const u = new URL(r.request().url());
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  const lm = /^\/v1\/trades\/(Inbound|Outbound|Completed|Inactive)$/.exec(u.pathname);
  if (lm) { calls.list.push(lm[1]); return json(r, { data: LISTS[lm[1]].map((id) => { const u = userOf(id); return { id, user: NAMELESS.has(u.id) ? { id: u.id, name: "", displayName: "" } : u, created: "2026-12-01T00:00:00Z", status: "Open" }; }), nextPageCursor: null }); }
  if (u.hostname.startsWith("users.") && u.pathname === "/v1/users" && r.request().method() === "POST") {
    const ids = r.request().postDataJSON()?.userIds ?? []; calls.users.push(ids);
    return json(r, { data: ids.map((id) => Object.values(TRADES).flatMap((t) => t.offers.map((o) => o.user)).find((x) => x.id === id)).filter(Boolean).map((x) => ({ id: x.id, name: x.name, displayName: x.displayName || x.name })) });
  }
  const dm = /^\/v1\/trades\/(\d+)$/.exec(u.pathname);
  if (dm) {
    calls.detail.push(Number(dm[1]));
    // trade 3 is throttled once: the row must still get its chip after the wait
    if (dm[1] === "3" && !throttled) { throttled = true; return r.fulfill({ status: 429, headers: { ...cors, "retry-after": "1" }, body: "{}" }); }
    return json(r, TRADES[dm[1]]);
  }
  if (u.pathname === "/v1/users/authenticated") return json(r, { id: 10, name: "me" });
  if (/\/v1\/trades\/Inbound\/count/.test(u.pathname)) return json(r, { count: 2 });
  // sales history of the received items (risk line): item 2 jumped from 800 to 1,600 in the last days
  if (u.pathname === "/v1/catalog/items/details") return json(r, { data: [] });
  const cd = /^\/v1\/catalog\/items\/(\d+)\/details$/.exec(u.pathname);
  if (cd) return json(r, { id: Number(cd[1]), collectibleItemId: `00000000-0000-4000-8000-00000000000${cd[1]}` });
  const rh = /^\/marketplace-sales\/v1\/item\/[0-9a-f-]+(\d)\/resale-data$/.exec(u.pathname);
  if (rh) {
    calls.resale.push(Number(rh[1]));
    const pts = (f) => Array.from({ length: 90 }, (_, i) => ({ value: f(89 - i), date: new Date(Date.now() - (89 - i) * 86_400_000 - 3_600_000).toISOString() }));
    return json(r, { recentAveragePrice: 900, priceDataPoints: pts((ago) => (rh[1] === "2" && ago < 3 ? 1600 : 800 + (ago % 3) * 10)), volumeDataPoints: pts(() => 5) });
  }
  calls.live.push(u.href); return json(r, {}, 404);
});
try {
  for (let i = 0; i < 50 && !ctx.pages().some((p) => p.url().startsWith("chrome-extension:")); i++) await new Promise((r) => setTimeout(r, 100));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("https://www.roblox.com/trades", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-rx-tn=res]", { timeout: 15000 }).catch(() => {});
  const items = await page.$$eval("[data-rx-tn=item]", (els) => els.map((e) => ({ t: e.textContent, title: e.title, href: e.getAttribute("href") })));
  check("each item card gets one line: Value + first flag/demand chip, a Rolimons link", items.length === 2 && /^Val 1,500Rare/.test(items[0].t) && /rolimons\.com\/item\/1/.test(items[0].href ?? "") && /^No value/.test(items[1].t), JSON.stringify(items));
  check("the line's tooltip holds Value, RAP, demand, trend and flags", /Rolimons Value: R\$ 1,500\nRAP: R\$ 1,100\nDemand: High\nTrend: Stable\nFlags: Rare/.test(items[0].title) && /RAP: R\$ 900\nDemand: Low\nTrend: Lowering/.test(items[1].title), JSON.stringify(items.map((i) => i.title)));
  const clip = await page.$$eval(".x-card", (cs) => cs.map((c) => { const l = c.querySelector("[data-rx-tn=item]"), cr = c.getBoundingClientRect(), lr = l?.getBoundingClientRect();
    return { fitsCard: !c.style.minHeight && c.scrollHeight <= c.clientHeight && c.scrollWidth <= c.clientWidth, line: !!l && l.scrollWidth <= l.clientWidth && lr.bottom <= cr.bottom + 0.5 && lr.right <= cr.right + 0.5 && lr.height <= 17 }; }));
  check("item info fully visible in Roblox's fixed-size card (no clipping, one line)", clip.length === 2 && clip.every((c) => c.fitsCard && c.line), JSON.stringify(clip));
  const tots = await page.$$eval("[data-rx-tn=tot]", (els) => els.map((e) => e.textContent));
  check("totals by Value and RAP per side, received Robux after the fee", tots.length === 2 && /Value R\$ 1,500.*RAP R\$ 1,100/.test(tots[0]) && /Value R\$ 1,110.*RAP R\$ 1,110.*R\$ 210 after Roblox's 30% fee/.test(tots[1]), JSON.stringify(tots));
  const res = await page.$eval("[data-rx-tn=res]", (e) => ({ v: e.dataset.verdict, t: e.textContent, c: getComputedStyle(e.querySelector(".rx-tn-big")).color, under: e.previousElementSibling?.classList.contains("x-sides"), lvl: e.dataset.level }));
  check("trade card: loss in Robux and %, under both sides (full width)", res.v === "loss" && /-R\$ 390 \(-26%\)/.test(res.t) && res.under && res.lvl === "advanced", JSON.stringify(res));
  const geo = await page.$eval("[data-rx-tn=res]", (e) => ["", ".rx-tn-hd", ".rx-tn-cols", ".rx-tn-bar", ".rx-tn-list"].map((s) => Math.round((s ? e.querySelector(s) : e)?.getBoundingClientRect().width ?? 0)));
  check("trade card and its rows are laid out full width (live: width 0 beside a floated panel)", geo.every((w) => w > 300), JSON.stringify(geo));
  const card = await page.$eval("[data-rx-tn=res]", (e) => ({ cols: [...e.querySelectorAll(".rx-tn-col")].map((c) => c.textContent), bar: [...e.querySelectorAll(".rx-tn-bar > span")].map((s) => s.style.width),
    barl: e.querySelector(".rx-tn-barl")?.textContent, links: [...e.querySelectorAll(".rx-tn-li a")].map((a) => a.href), names: [...e.querySelectorAll(".rx-tn-li .rx-tn-nm")].map((n) => n.textContent),
    nums: getComputedStyle(e.querySelector(".rx-tn-nums b")).fontVariantNumeric, foot: e.querySelector(".rx-tn-foot")?.textContent, w: e.getBoundingClientRect().width, sides: document.querySelector(".x-sides").getBoundingClientRect().width }));
  check("trade card: both sides with Value and RAP", card.cols.length === 2 && /You give.*Value R\$ 1,500.*RAP R\$ 1,100/.test(card.cols[0]) && /You get.*Value R\$ 1,110.*RAP R\$ 1,110.*after the 30% fee/.test(card.cols[1]), JSON.stringify(card.cols));
  check("trade card: give/get bar 57.5% / 42.5% with labels", JSON.stringify(card.bar) === JSON.stringify(["57.5%", "42.5%"]) && /You give 57.5%.*You get 42.5%/.test(card.barl), JSON.stringify(card));
  check("trade card: per-item rows with names and an Open on Rolimons link each (links only)", card.names.join("|") === "Item 1|Item 2" && card.links.length === 2 && card.links.every((l) => /^https:\/\/www\.rolimons\.com\/item\/\d+$/.test(l)), JSON.stringify(card));
  check("trade card: tabular figures, credit line, as wide as the sides", /tabular-nums/.test(card.nums) && /Values from Rolimons/.test(card.foot) && Math.abs(card.w - card.sides) < 2, JSON.stringify(card));
  await page.waitForSelector("[data-rx-tn=res] [data-risk]", { timeout: 8000 }).catch(() => {});
  const ck = await page.$eval("[data-rx-tn=res]", (e) => ({ label: e.querySelector("[data-check]")?.dataset.check, notes: e.querySelector("[data-check]")?.textContent, risk: e.querySelector("[data-risk]")?.dataset.risk, why: e.querySelector("[data-risk]")?.textContent,
    trends: [...e.querySelectorAll(".rx-tn-li [data-trend]")].map((x) => x.textContent), short: [...e.querySelectorAll(".rx-tn-ac")].map((x) => x.textContent), usd: [...e.querySelectorAll(".rx-tn-col .rx-tn-usd")].map((x) => x.textContent) }));
  check("trade card: trend on every item, short name where Rolimons has one, dollars per side", JSON.stringify([ck.trends, ck.short, ck.usd]) === JSON.stringify([["→ Stable", "↘ Lowering"], ["I1"], ["≈ $18.75", "≈ $13.88"]]), JSON.stringify(ck));
  check("demand + trend verdict with its reasons", ck.label === "Bad trade" && /worse demand \(High to Low\)/.test(ck.notes) && /Going down: Item 2/.test(ck.notes), JSON.stringify(ck));
  check("risk: only the received item's sales history is read, and the price spike is named", JSON.stringify(calls.resale) === "[2]" && /High Risk|Insane Risk/.test(ck.risk) && /price spike/.test(ck.why), JSON.stringify([ck, calls.resale]));
  check("a loss never gets a green risk label, and the line says what the risk is about", /Price risk of the items you get/.test(ck.why) && !(await page.$("[data-rx-tn=res][data-verdict=loss] [data-risk] b[data-tone=good]")), JSON.stringify(ck));
  check("loss is red (theme loss tone), not blue or purple", res.c === "rgb(168, 35, 27)", res.c);
  await page.waitForSelector("[data-rx-tn=chip]", { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll("[data-rx-tn=chip]").length === 5, null, { timeout: 12000 }).catch(() => {});
  const chips = await page.$$eval("[data-rx-tn=chip]", (els) => els.map((e) => ({ t: e.textContent, v: e.dataset.verdict, row: e.closest(".x-row")?.dataset.id, c: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor })));
  check("EVERY on-screen row gets its W/L chip (not only the selected one), matched by partner", chips.length === 5 && chips[0].row === "1" && chips[0].t === "L -26%" && chips[1].row === "2" && chips[1].t === "W +33%" && chips.slice(2).every((c) => c.t === "W +67%") && JSON.stringify(chips.map((c) => c.row)) === '["1","2","3","5","6"]', JSON.stringify(chips));
  check("a 429 on one trade is waited out and retried once (no other repeats)", throttled && calls.detail.filter((x) => x === 3).length === 2 && [1, 2, 5, 6].every((id) => calls.detail.filter((x) => x === id).length === 1), JSON.stringify(calls.detail));
  check("win chip is green", chips[1]?.c === "rgb(23, 112, 58)", chips[1]?.c);
  check("chips use no blue or purple", chips.every((c) => ![c.c, c.bg].some((x) => { const m = /(\d+), (\d+), (\d+)/.exec(x); return m && +m[3] > +m[1] + 40 && +m[3] > +m[2] + 20; })), JSON.stringify(chips));
  await page.screenshot({ path: path.join(OUT, "trades-native.png") });
  const chipBox = await page.$eval("[data-rx-tn=chip]", (c) => { const r = c.getBoundingClientRect(), p = c.closest(".x-row").getBoundingClientRect(); return r.right <= p.right + 0.5 && r.left >= p.left; });
  check("chip stays inside its row", chipBox);

  await page.click(".x-row[data-id='2']");
  await page.waitForFunction(() => document.querySelector("[data-rx-tn=res]")?.dataset.verdict === "win", null, { timeout: 8000 }).catch(() => {});
  const res2 = await page.$eval("[data-rx-tn=res]", (e) => ({ v: e.dataset.verdict, t: e.textContent, c: getComputedStyle(e.querySelector(".rx-tn-big")).color }));
  check("selecting another trade repaints: win, green", res2.v === "win" && /\+R\$ 300 \(\+33%\)/.test(res2.t) && res2.c === "rgb(23, 112, 58)", JSON.stringify(res2));
  check("Projected flag on a projected item", (await page.$$eval("[data-rx-tn=item] [data-flag=Projected]", (e) => e.length)) === 1);
  check("trade card warns about the projected item", /Projected: Item 4/.test(await page.$eval("[data-rx-tn=res] [data-rx-warn=projected]", (e) => e.textContent).catch(() => "")));
  check("no duplicate cards or lines after repaints", (await page.$$eval("[data-rx-tn=res]", (e) => e.length)) === 1 && (await page.$$eval("[data-rx-tn=tot]", (e) => e.length)) === 2 && (await page.$$eval(".x-card", (cs) => cs.every((c) => c.querySelectorAll("[data-rx-tn=item]").length === 1))));

  await page.click(".x-tabs button:nth-child(3)");
  await page.waitForFunction(() => document.querySelector(".x-row[data-id='11'] [data-rx-tn=chip]"), null, { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector(".x-row[data-id='12'] [data-rx-tn=chip]"), null, { timeout: 8000 }).catch(() => {});
  const done = await page.$$eval(".x-row", (rs) => rs.map((r) => r.querySelector("[data-rx-tn=chip]")?.textContent ?? null));
  check("Completed tab (no aria-selected, nameless API users): its own list is read and every row gets its chip", calls.list.includes("Completed") && JSON.stringify(done) === JSON.stringify(["W +67%", "L -40%"]), JSON.stringify({ list: calls.list, done }));
  const asked = calls.users.flat();
  check("nameless trade partners resolved by a users lookup, each id once", asked.includes(31) && asked.includes(32) && new Set(asked).size === asked.length, JSON.stringify(calls.users));
  const rowFit = await page.$$eval(".x-row", (rs) => rs.map((r) => { const c = r.querySelector("[data-rx-tn=chip]").getBoundingClientRect(), b = r.getBoundingClientRect(); return c.left >= b.left && c.right <= b.right + 0.5 && c.top >= b.top && c.bottom <= b.bottom + 0.5 && r.offsetHeight < 70; }));
  check("chips sit inside their rows without changing the row's layout", rowFit.every(Boolean), JSON.stringify(rowFit));
  await page.screenshot({ path: path.join(OUT, "trades-native-completed.png") });
  check("each trade detail read once (cached)", calls.detail.filter((x) => x === 1).length === 1, JSON.stringify(calls.detail));
  check("Rolimons table fetched once", rolCalls === 1, String(rolCalls));
  check("the Trade insights panel is still there", !!(await page.$("#rx-trades")));

  // dark theme: semantic tones switch
  await page.evaluate(() => { document.body.classList.replace("light-theme", "dark-theme"); document.body.style.background = "#121215"; document.body.style.color = "#ddd"; });
  await page.waitForTimeout(100);
  const dark = await page.$eval("[data-rx-tn=res] .rx-tn-big", (e) => getComputedStyle(e).color);
  check("dark theme: gain tone for dark", dark === "rgb(76, 194, 116)", dark);
  await page.screenshot({ path: path.join(OUT, "trades-native-dark.png") });
  // detail levels (trades.level) and display options (trades.showSerials, trades.robuxAfterTax)
  await setSettings({ "trades.level": "expert" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-rx-tn=res][data-level=expert] table", { timeout: 10000 }).catch(() => {});
  const ex = await page.$eval("[data-rx-tn=res]", (e) => ({ th: [...e.querySelectorAll("th")].map((x) => x.textContent), rows: [...e.querySelectorAll("tbody tr")].map((r) => [...r.cells].map((c) => c.textContent)),
    fits: e.querySelector(".rx-tn-tblw").scrollWidth <= e.querySelector(".rx-tn-tblw").clientWidth + 1 || getComputedStyle(e.querySelector(".rx-tn-tblw")).overflowX === "auto" })).catch(() => null);
  check("expert: item table with Value, RAP, demand, trend, flags, serial and a Rolimons link", !!ex && ex.th.join("|") === "Side|Item|Value|RAP|Demand|Trend|Flags|Serial|" && ex.rows.length === 2 && ex.rows[0].slice(0, 8).join("|") === "Give|Item 1|1.5K|1.1K|High|Stable|Rare|#42" && ex.rows[1][0] === "Get" && ex.fits, JSON.stringify(ex));
  await setSettings({ "trades.level": "beginner", "trades.robuxAfterTax": false });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-rx-tn=res][data-level=beginner]", { timeout: 10000 }).catch(() => {});
  const bg = await page.evaluate(() => ({ lines: document.querySelectorAll("[data-rx-tn=item]").length, bar: !!document.querySelector("[data-rx-tn=res] .rx-tn-bar"), list: !!document.querySelector("[data-rx-tn=res] .rx-tn-list, [data-rx-tn=res] table"), big: document.querySelector("[data-rx-tn=res] .rx-tn-big")?.textContent, get: document.querySelectorAll("[data-rx-tn=res] .rx-tn-col")[1]?.textContent }));
  check("beginner: verdict and totals only (no item lines, bar or item list)", bg.lines === 0 && !bg.bar && !bg.list && !!bg.big, JSON.stringify(bg));
  check("Robux after tax off: received Robux count in full (1,100 + 300)", /-R\$ 300 \(-20%\)/.test(bg.big) && /Value R\$ 1,200/.test(bg.get) && /incl\. R\$ 300 Robux/.test(bg.get), JSON.stringify(bg));
  await setSettings({ "trades.level": "advanced", "trades.robuxAfterTax": true });
  check("no page errors", errs.length === 0, errs.join(" | "));
  check("nothing unmocked was requested", calls.live.length === 0, calls.live.join(" "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
