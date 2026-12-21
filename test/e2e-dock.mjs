// Mocked pages with Roblox's chat (collapsed bar, then the opened window) and the left menu column: ROXTRA's launchers sit IN the page
// (next to the title / in Roblox's toolbar), and whatever still floats (fallback launchers, panels opened from them, the layout editor)
// never overlaps the chat, the left menu or each other (the kit's dock and side windows). Every Roblox call is stubbed.
// The chat markup is a stand-in: Roblox's real chat is only drawn logged in (docs/port/specs/live-selectors.md "Chat").
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, deepPages, GEAR, press, soon } from "../next/test/look/page.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-dock-", { channel: "chromium", headless: true, viewport: { width: 1440, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
await closeWelcome(ctx); await deepPages(ctx);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };

// Chat stand-in: a zero-size fixed container whose children are fixed boxes (the harder case: the container itself never resizes).
// Clicking the bar adds/removes the opened window (a new child of #chat-container).
const CHAT = `<div id="chat-container" class="chat-container" style="position:fixed;right:0;bottom:0;width:0;height:0;z-index:1060">
<div class="chat-bar" style="position:fixed;right:24px;bottom:0;width:260px;height:48px;background:#393b3d;color:#fff;border-radius:8px 8px 0 0;font:600 15px sans-serif;display:flex;align-items:center;padding:0 16px;box-sizing:border-box;cursor:pointer" onclick="(function(){var c=document.getElementById('chat-container'),w=c.querySelector('.chat-window');if(w)w.remove();else{var d=document.createElement('div');d.className='chat-window';d.style.cssText='position:fixed;right:24px;bottom:48px;width:360px;height:520px;background:#2b2d2f;border-radius:8px 8px 0 0';c.append(d);}})()">Chat</div></div>`;
const NAV = `<div id="left-navigation-container" style="position:fixed;left:0;top:40px;bottom:0;width:200px;background:#eee"></div>`;
const MENU = `<ul style="position:fixed;top:0;right:300px;margin:0;list-style:none">${GEAR}</ul>`; // the gear menu, where "Layout" is
const PAGE = (body, { nav = false, meta = false } = {}) => `<!doctype html><html><head><meta charset="utf-8"><title>mock</title>${meta ? '<meta name="user-data" data-userid="10" data-name="me">' : ""}
<style>body{margin:0;font:16px/1.4 Arial,sans-serif}#content{max-width:970px;margin:0 auto;padding:56px 24px 24px}</style></head>
<body class="rbx-body light-theme">${nav ? NAV + MENU : ""}${body}${CHAT}</body></html>`;

const isect = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
/** Every box of ours a person sees, and the chat / nav boxes. A shadow host often has no size of its own, so this goes down to the outermost
 *  elements that paint a background; what lets clicks through (the kit's row for messages) is not a box. `fixed`: it or a parent floats. */
const measure = (page) => page.evaluate(() => {
  const R = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
  const seen = (sel) => [...document.querySelectorAll(sel)].map(R).filter((r) => r.w > 1 && r.h > 1);
  const boxes = (e) => { if (!e.getClientRects().length && !e.shadowRoot) return []; const cs = getComputedStyle(e);
    if (cs.pointerEvents !== "none" && cs.visibility === "visible" && !/^(rgba\(.*, 0\)|transparent)$/.test(cs.backgroundColor)) return [e];
    return [...(e.shadowRoot?.children ?? []), ...e.children].filter((c) => !c.matches("style,script")).flatMap(boxes); };
  const isRoot = (e) => !!e.shadowRoot || e.id.startsWith("rx-"), roots = [...document.body.querySelectorAll("*")].filter((e) => { if (!isRoot(e)) return false; for (let p = e.parentElement; p; p = p.parentElement) if (isRoot(p)) return false; return true; });
  const rx = roots.flatMap((root) => { const words = rxDeep.text(root).replace(/\s+/g, " "); return boxes(root).map((e) => { let fixed = false; for (let p = e; p; p = rxDeep.up(p)) fixed ||= getComputedStyle(p).position === "fixed";
    return { id: root.id || words.slice(0, 24) || root.tagName, spending: /Spending/.test(words), root: roots.indexOf(root), fixed, ...R(e) }; }); }).filter((r) => r.w > 1 && r.h > 1);
  return { chat: seen("#chat-container *"), nav: seen("#left-navigation-container"), rx };
});
async function clearOf(page, name, { nav = false } = {}) {
  await page.waitForTimeout(700); // the chat click re-checks (250 / 600 ms) ran
  // headless windows get animation frames irregularly: jump every running animation (glides, pop-ins) to its end before measuring
  await page.evaluate(() => [document, ...rxDeep.all().map((e) => e.shadowRoot).filter(Boolean)].flatMap((d) => d.getAnimations()).forEach((a) => { try { a.finish(); } catch {} }));
  const m = await measure(page);
  const bad = [];
  for (const r of m.rx) {
    for (const c of m.chat) if (isect(r, c)) bad.push(`${r.id} hits chat`);
    if (nav && r.fixed) for (const n of m.nav) if (isect(r, n)) bad.push(`${r.id} hits the left menu`);
    for (const o of m.rx) if (o.root !== r.root && o.fixed && r.fixed && isect(r, o)) bad.push(`${r.id} hits ${o.id}`);
  }
  check(`${name}: no ROXTRA element overlaps the chat${nav ? ", the left menu" : ""} or another ROXTRA floater (${m.rx.length} elements, ${m.chat.length} chat boxes)`, bad.length === 0 && m.chat.length > 0, bad.join("; "));
  return m;
}
/** The box of the Spending button or window nearest to the bottom. */
const spending = (m) => m.rx.filter((r) => r.spending).sort((a, b) => b.bottom - a.bottom)[0];
/** Part of the page: nothing around it floats. */
const inPage = (loc) => loc.evaluate((el) => { for (let e = el; e; e = rxDeep.up(e)) if (getComputedStyle(e).position === "fixed") return false; return true; });
const openChat = async (page) => { await page.click("#chat-container .chat-bar"); await page.waitForSelector("#chat-container .chat-window"); };
const closeChat = async (page) => { await page.click("#chat-container .chat-bar", { timeout: 4000 }); await page.waitForSelector("#chat-container .chat-window", { state: "detached" }); };

try {
  const page = await ctx.newPage(); const errs = [];
  await page.bringToFront(); // a background window gets no animation frames (the glide would stay at its first frame)
  page.on("pageerror", (e) => errs.push(e.message));
  const json = (route, body) => route.fulfill({ status: 200, headers: cors, body: JSON.stringify(body) });
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await page.route(/apis\.roblox\.com\/transaction-records\/v1\/users\/10\/transactions/, (r) => json(r, { data: [], nextPageCursor: null }));
  await page.route(/apis\.roblox\.com\/transaction-records\/v1\/users\/10\/transaction-totals/, (r) => json(r, {}));
  await page.route(/games\.roblox\.com\/v1\/private-servers/, (r) => json(r, { data: [], nextPageCursor: null }));
  await page.route(/friends\.roblox\.com\//, (r) => json(r, { data: [], nextPageCursor: null, previousPageCursor: null }));
  await page.route(/trades\.roblox\.com\//, (r) => json(r, { data: [], nextPageCursor: null, count: 0 }));
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => r.abort());
  let html = "";
  await page.route(/^https:\/\/www\.roblox\.com\/(transactions|trades|users\/friends|catalog)/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
  const button = (name) => page.getByRole("button", { name }).first();
  const go = async (url, body) => { html = body; await page.goto("about:blank"); await page.goto(url, { waitUntil: "domcontentloaded" }); };

  // 1. Transactions: "Spending" sits right under the page title, not on top of the chat
  await go("https://www.roblox.com/transactions", PAGE(`<div id="content"><h1>My Transactions</h1><p>Roblox's table</p></div>`));
  await button(/^Spending/).waitFor({ timeout: 8000 });
  check("transactions: the launcher is in the page, right after the title", await inPage(button(/^Spending/)) && await button(/^Spending/).evaluate((b) => { let e = b; while (e && e.getRootNode() !== document) e = rxDeep.up(e); for (; e; e = e.parentElement) if (e.previousElementSibling) return e.previousElementSibling.tagName === "H1"; return false; }));
  await clearOf(page, "transactions, chat collapsed");
  await openChat(page);
  await clearOf(page, "transactions, chat open");
  await press(button(/^Spending/));
  const total = page.getByText(/^(Total )?spent\b/i).first(); // the first figure of the panel
  await total.waitFor({ timeout: 8000 }).catch(() => {});
  check("transactions: the panel opens in the page (scrolls with it, not fixed)", (await total.count()) > 0 && await inPage(total));
  await page.screenshot({ path: path.join(OUT, "dock-transactions-inpage.png") });

  // 2. Transactions without a page title: the launcher floats, above the collapsed chat bar, beside the opened chat, and the panel too
  await go("https://www.roblox.com/transactions", PAGE(`<div id="main"><p>unknown markup</p></div>`, { nav: true }));
  await button(/^Spending/).waitFor({ timeout: 12000 });
  let m = await clearOf(page, "fallback, chat collapsed", { nav: true });
  const bar = m.chat[0], pill0 = spending(m);
  check("fallback: the pill sits right above the chat bar, at the page margin", pill0 && bar && pill0.bottom <= bar.top && bar.top - pill0.bottom <= 16 && Math.round(1440 - pill0.right) >= 16, JSON.stringify({ pill0, bar }));
  await page.screenshot({ path: path.join(OUT, "dock-fallback-collapsed.png") });
  await openChat(page);
  m = await clearOf(page, "fallback, chat open (window added as a new child of #chat-container)", { nav: true });
  const pill1 = spending(m);
  check("fallback: the pill moved when the chat opened", pill0 && pill1 && pill1.bottom < pill0.bottom - 100, JSON.stringify({ pill0, pill1 }));
  await press(button(/^Spending/)); await total.waitFor({ timeout: 8000 }).catch(() => {});
  await clearOf(page, "fallback, Spending panel open next to the open chat", { nav: true });
  // the layout editor joins, from the gear menu (the page event that used to open it is gone: page scripts must not open it): clear of the left menu, the chat and the Spending panel
  await page.click("#navbar-settings button"); await page.click("[data-rx-gear-layout]", { timeout: 5000 });
  await page.locator("#rx-lay").getByRole("tab", { name: "Sidebar" }).waitFor({ timeout: 8000 });
  m = await clearOf(page, "fallback + layout editor", { nav: true });
  const lay = m.rx.find((r) => r.id === "rx-lay");
  check("layout editor: right of the left menu column", lay && lay.left >= 200 + 8, JSON.stringify(lay));
  await page.screenshot({ path: path.join(OUT, "dock-fallback-open.png") });
  const free = await closeChat(page).then(() => true, () => false);
  check("the chat bar can still be clicked: nothing of ROXTRA covers it", free);
  if (!free) { await press(page.locator("#rx-lay").getByRole("button", { name: "Close", exact: true })); await soon(async () => !(await page.locator("#rx-lay").count())); await closeChat(page); }
  m = await clearOf(page, "fallback, chat closed again", { nav: true });
  const back = spending(m);
  check("fallback: the panel came back down when the chat closed (right above the bar)", back && back.bottom <= 752 && back.bottom >= 752 - 16, JSON.stringify(back));

  // 3. Trades and Friends requests: in the page
  await go("https://www.roblox.com/trades", PAGE(`<div id="content"><h1>Trades</h1></div>`, { meta: true }));
  await button(/insights/i).waitFor({ timeout: 8000 });
  check("trades: the launcher is in the page", await inPage(button(/insights/i)));
  await clearOf(page, "trades");
  await go("https://www.roblox.com/users/friends#!/friend-requests", PAGE(`<div id="content"><h1>My Friends</h1><ul class="hlist avatar-cards"></ul></div>`, { meta: true }));
  await button(/^Sort and filter/i).waitFor({ timeout: 8000 });
  check("friends: the requests launcher is in the page", await inPage(button(/^Sort and filter/i)));
  await clearOf(page, "friends requests");

  // 4. Catalog: "Block list" joins Roblox's own filter row (live markup, 2026-12-17)
  const cards = Array.from({ length: 6 }, (_, i) => `<div class="catalog-item-container"><div class="item-card-container"><a class="item-card-link" href="https://www.roblox.com/catalog/${100 + i}/x"><div class="item-card-name" title="Item ${i}">Item ${i}</div></a></div></div>`).join("");
  await go("https://www.roblox.com/catalog?Category=1", PAGE(`<div id="content"><div class="catalog-header"><div class="catalog-search-options-top-bar"><div class="catalog-search-options-filters" style="display:flex;gap:12px;align-items:center"><div><button class="filter-select btn-secondary-md" style="height:32px">All</button></div><div><button class="filter-select btn-secondary-md" style="height:32px">Sort</button></div></div></div></div><div id="results"><ul class="hlist item-cards-stackable">${cards}</ul></div></div>`, { meta: true }));
  const inRow = await button(/^Block list/).waitFor({ timeout: 15000 }).then(() => button(/^Block list/).evaluate((b) => { for (let e = b; e; e = rxDeep.up(e)) if (e.matches(".catalog-search-options-filters")) return true; return false; }), () => false);
  check("catalog: Block list is a button in Roblox's filter row", inRow);
  if (inRow) {
    const geo = await button(/^Block list/).evaluate((el) => { const b = el.getBoundingClientRect(), f = document.querySelector(".filter-select").getBoundingClientRect(); return { h: b.height, fh: f.height, dy: Math.abs((b.top + b.bottom) / 2 - (f.top + f.bottom) / 2) }; });
    check("catalog: same height as Roblox's filter buttons and centred on their line", geo.h === geo.fh && geo.dy < 1, JSON.stringify(geo));
  }
  await clearOf(page, "catalog");
  await page.screenshot({ path: path.join(OUT, "dock-catalog.png") });

  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e); results.push(false); } finally { await ctx.close(); }
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
