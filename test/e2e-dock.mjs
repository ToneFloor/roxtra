// Mocked pages with Roblox's chat (collapsed bar, then the opened window) and the left menu column: ROXTRA's launchers sit IN the page
// (next to the title / in Roblox's toolbar), and whatever still floats (fallback launchers, the streamer pill, the layout editor)
// never overlaps the chat, the left menu or each other (the kit's dock and side windows). Every Roblox call is stubbed.
// The chat markup is a stand-in: Roblox's real chat is only drawn logged in (docs/port/specs/live-selectors.md "Chat").
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, deepPages, GEAR, parts, press, soon } from "./look/page.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-dock-", { channel: "chromium", headless: true, viewport: { width: 1440, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const part = parts(check, ctx), sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx); await deepPages(ctx);
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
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

  const spend = button(/^Spending/), panel = page.getByRole("dialog", { name: "Spending" });
  /** Press Spending: its window is modal, inside the browser window, shows the first figure, and the page behind stays where it was. Then close it again. */
  const spendingWindow = async (name, shot) => {
    const top = () => page.evaluate(() => (document.querySelector("#content h1") ?? document.querySelector("#main")).getBoundingClientRect().top), before = await top();
    await press(spend); await panel.waitFor();
    const total = panel.getByText(/^(Total )?spent\b/i).first(); await total.waitFor().catch(() => {});
    const seen = { total: await total.count(), modal: await panel.evaluate((d) => d.matches(":modal")), moved: await top() - before,
      fits: (await total.count()) > 0 && await total.evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }) };
    check(`${name}: Spending opens as a window over the whole page (modal, in view, the page behind does not move)`, seen.total > 0 && seen.modal && seen.fits && seen.moved === 0, JSON.stringify(seen));
    await page.screenshot({ path: path.join(OUT, shot) });
    await press(panel.getByRole("button", { name: "Close", exact: true })); await panel.waitFor({ state: "detached" });
  };

  // 1. Transactions: "Spending" sits on the line of the page title, not on top of the chat
  await part("transactions", async () => {
    await go("https://www.roblox.com/transactions", PAGE(`<div id="content"><h1>My Transactions</h1><p>Roblox's table</p></div>`));
    await spend.waitFor();
    // inside the title, right after its words (trades-money/page/titleButton.ts), so it is measured against the words and not against the whole heading
    const at = await spend.evaluate((b) => { let e = b; while (e.getRootNode() !== document) e = rxDeep.up(e);
      const h1 = document.querySelector("h1"), words = document.createRange(); words.selectNodeContents(h1.firstChild); const r = b.getBoundingClientRect(), t = words.getBoundingClientRect();
      return { inTitle: e.parentElement === h1, sameLine: r.top < t.bottom && r.bottom > t.top, gap: r.left - t.right }; });
    check("transactions: the launcher is in the page, on the title's own line, right after its words", await inPage(spend) && at.inTitle && at.sameLine && at.gap >= 0 && at.gap <= 40, JSON.stringify(at));
    await clearOf(page, "transactions, chat collapsed");
    await openChat(page);
    await clearOf(page, "transactions, chat open");
    await spendingWindow("transactions", "dock-transactions-inpage.png");
  });

  // 2. Transactions without a page title: the launcher floats, above the collapsed chat bar, beside the opened chat
  await part("no title", async () => {
    await go("https://www.roblox.com/transactions", PAGE(`<div id="main"><p>unknown markup</p></div>`, { nav: true }));
    const there = await spend.waitFor().then(() => true, () => false);
    check("without Roblox's title the Spending button is still there", there);
    if (!there) return console.log("SKIP  where the fallback button stands, beside the closed and the open chat: there is no button");
    let m = await clearOf(page, "fallback, chat collapsed", { nav: true });
    const bar = m.chat[0], pill0 = spending(m);
    check("fallback: the pill sits right above the chat bar, at the page margin", pill0 && bar && pill0.bottom <= bar.top && bar.top - pill0.bottom <= 16 && Math.round(1440 - pill0.right) >= 16, JSON.stringify({ pill0, bar }));
    await page.screenshot({ path: path.join(OUT, "dock-fallback-collapsed.png") });
    await openChat(page);
    m = await clearOf(page, "fallback, chat open (window added as a new child of #chat-container)", { nav: true });
    const pill1 = spending(m);
    check("fallback: the pill moved when the chat opened", pill0 && pill1 && pill1.bottom < pill0.bottom - 100, JSON.stringify({ pill0, pill1 }));
    await spendingWindow("fallback", "dock-fallback-panel.png");
    await closeChat(page);
    m = await clearOf(page, "fallback, chat closed again", { nav: true });
    const back = spending(m);
    check("fallback: the pill came back down when the chat closed (right above the bar)", back && back.bottom <= 752 && back.bottom >= 752 - 16, JSON.stringify(back));
  });

  // 2b. What floats on every page: the streamer pill, and the layout editor from the gear menu (page scripts must not open it)
  await part("floaters", async () => {
    // only one part is hidden, and not the chat: Streaming and Recording mask the chat, and a masked chat takes no clicks on purpose
    await setSettings({ "streamer.preset": "custom", ...Object.fromEntries(["robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"].map((p) => [`streamer.p.${p}`, p === "servers"])) });
    await go("https://www.roblox.com/transactions", PAGE(`<div id="content"><h1>My Transactions</h1></div>`, { nav: true }));
    const pill = page.locator("#rx-streamer-pill:not([data-rx-leaving])"), lay = page.locator("#rx-lay"), floats = (m, what) => check(`${what}: the streamer pill was measured`, m.rx.some((r) => /Streamer mode/.test(r.id) && r.fixed), JSON.stringify(m.rx.map((r) => r.id)));
    await pill.waitFor();
    floats(await clearOf(page, "streamer pill, chat collapsed", { nav: true }), "chat collapsed");
    await openChat(page);
    floats(await clearOf(page, "streamer pill, chat open", { nav: true }), "chat open");
    await page.hover("#navbar-settings"); await page.waitForTimeout(600); // our items are loaded by the pointer
    await page.click("#navbar-settings button"); await page.click("[data-rx-gear-layout]");
    await lay.getByRole("tab", { name: "Sidebar" }).waitFor();
    const m = await clearOf(page, "streamer pill + layout editor, chat open", { nav: true }), left = Math.min(...m.rx.filter((r) => r.id === "rx-lay").map((r) => r.left));
    check("layout editor: right of the left menu column", left >= 200 + 8 && left < 1440, String(left));
    await page.screenshot({ path: path.join(OUT, "dock-fallback-open.png") });
    const free = await closeChat(page).then(() => true, () => false);
    check("the chat bar can still be clicked: nothing of ROXTRA covers it", free);
    await press(lay.getByRole("button", { name: "Close", exact: true })); await lay.waitFor({ state: "detached" });
    if (!free) await closeChat(page);
    floats(await clearOf(page, "streamer pill, chat closed again", { nav: true }), "chat closed again");
  });
  await setSettings({ "streamer.preset": "off" });

  await part("trades", async () => {
    // 3. Trades and Friends requests: in the page
    await go("https://www.roblox.com/trades", PAGE(`<div id="content"><h1>Trades</h1></div>`, { meta: true }));
    await button(/insights/i).waitFor({ timeout: 8000 });
    check("trades: the launcher is in the page", await inPage(button(/insights/i)));
    await clearOf(page, "trades");
  });

  await part("friend requests", async () => {
    await go("https://www.roblox.com/users/friends#!/friend-requests", PAGE(`<div id="content"><h1>My Friends</h1><ul class="hlist avatar-cards"></ul></div>`, { meta: true }));
    await button("All requests").waitFor({ timeout: 8000 });
    check("friends: the requests launcher is in the page", await inPage(button("All requests")));
    await clearOf(page, "friends requests");
  });

  await part("catalog", async () => {
    // 4. Catalog: "Block list" joins Roblox's own filter row (live markup, 2026-12-17), in a window wide enough for it
    await page.setViewportSize({ width: 1600, height: 800 });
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
  });

  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e); results.push(false); } finally { await ctx.close(); }
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
