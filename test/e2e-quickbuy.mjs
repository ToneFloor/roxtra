// Quick buy on Marketplace cards (catalog-buying) + chat "Mark all as read" / hide badges (discover-chat).
// MOCK ONLY: a stand-in /catalog with Roblox's card markup (hover mounts `.add-to-cart-btn-container` like Roblox's React card) and
// Roblox's chat header markup. EVERY purchase and chat-write endpoint is mocked; any other roblox.com / rbxcdn.com request is aborted.
// Nothing real is ever bought or marked read.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-quickbuy.mjs   (SHOTS=<dir> for screenshots)
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, confirmOf, settled, until, partsOf } from "./catalog-buying/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-qb-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const preflight = (r) => r.request().method() === "OPTIONS" ? (r.fulfill({ status: 204, headers: cors }), true) : false;
const errs = [], leaks = [];

// ── fixtures ──
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ITEMS = [
  { id: 104131847054135, n: 1, name: "Jamal Brazil Groove", price: 55, seller: "Setalcix Emote Creations", group: 11245608 },
  { id: 2001, n: 2, name: "Price Will Change", price: 75 },
  { id: 2002, n: 3, name: "Golden Crown of Wealth", price: 5000 },
  { id: 2003, n: 4, name: "Old Limited Hat", price: 90, limited: true },
  { id: 2004, n: 5, name: "Hat You Own", price: 25 },
  { id: 2005, n: 6, name: "Free Starter Tee", price: 0 },
];
const BUNDLE = { id: 192, n: 7, name: "Korblox Deathspeaker", price: 170 };
const asset = (it) => ({ TargetId: it.id, ProductType: "Collectible Item", AssetId: it.id, ProductId: 9000 + it.n, Name: it.name, AssetTypeId: 8,
  Creator: it.group ? { Id: 77, Name: it.seller, CreatorType: "Group", CreatorTargetId: it.group } : { Id: 1, Name: "Roblox", CreatorType: "User", CreatorTargetId: 1 },
  PriceInRobux: it.price, IsForSale: true, IsPublicDomain: false, IsLimited: !!it.limited, IsLimitedUnique: false, SaleLocation: { SaleLocationType: 5, UniverseIds: [] },
  CollectibleItemId: uuid(it.n), CollectibleProductId: uuid(100 + it.n), CollectiblesItemDetails: { IsLimited: !!it.limited } });
const bundle = { id: 192, name: BUNDLE.name, bundleType: "BodyParts", creator: { id: 1, name: "Roblox", type: "User" },
  product: { id: 4220707046826442, isForSale: true, priceInRobux: BUNDLE.price, isFree: false },
  collectibleItemDetail: { collectibleItemId: uuid(7), collectibleProductId: uuid(107), price: BUNDLE.price, saleLocation: { saleLocationType: "ShopAndAllExperiences", saleLocationTypeId: 5 }, saleStatus: "OnSale", collectibleItemType: "NonLimited" } };
const OWNED = new Set([2004]);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN89+7dfwAJbAPeMVTcpwAAAABJRU5ErkJggg==", "base64");

const card = (it, kind = "catalog") => `<div style="display:contents"><div class="catalog-item-container"><div class="item-card-container">
  <a class="item-card-link" href="https://www.roblox.com/${kind}/${it.id}/${encodeURIComponent(it.name.replace(/ /g, "-"))}"><div class="item-card-link"><div class="item-card-thumb-container">
    <div class="item-card-thumb-container-inner"><div class="catalog-item-card-thumbnail-2d"><span class="thumbnail-2d-container"><img src="https://tr.rbxcdn.com/mock-${it.id}.png" alt=""></span></div></div>
    ${it.limited ? '<span class="restriction-icon icon-limited-label"></span>' : ""}</div></div></a>
  <div class="item-card-caption"><div class="item-card-name-link"><div class="item-card-name" title="${it.name}">${it.name}</div></div>
    <div class="text-overflow item-card-creator"><span class="text-secondary">By </span><span class="creator-name">${it.seller ?? "Roblox"}</span></div>
    <div class="text-overflow item-card-price">${it.price === 0 ? '<span class="text text-label text-robux-tile">Free</span>' : `<span class="icon-robux-16x16"></span><span class="text-robux-tile">${it.price.toLocaleString("en-US")}</span>`}</div></div>
  </div></div></div>`;
// Roblox's card CSS for the cart box (copied from Roblox's catalog CSS, 2026-12-17) + minimal utility classes for the mock
const robloxCss = `
body{margin:0;font:14px "Builder Sans",Helvetica,Arial,sans-serif;background:var(--color-surface-0);color:var(--color-content-default)}
body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-stroke-default:rgba(0,0,0,.12);--color-action-sub-emphasis-background:#202227;--color-action-sub-emphasis-foreground:#f7f7f8}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-stroke-default:rgba(255,255,255,.12);--color-stroke-emphasis:rgba(255,255,255,.2);--color-action-sub-emphasis-background:#f7f7f8;--color-action-sub-emphasis-foreground:#202227}
#catalog-react-container{padding:24px}
.item-cards-stackable{display:grid;grid-template-columns:repeat(6,170px);gap:16px;list-style:none;margin:0;padding:0}
.item-card-link{display:block;color:inherit;text-decoration:none}
.item-card-thumb-container{position:relative;width:170px;height:170px;border-radius:8px;background:var(--color-surface-100);overflow:hidden}
.item-card-thumb-container-inner img{width:170px;height:170px;display:block}
.item-card-caption{padding-top:6px}.item-card-name{font-weight:600;color:var(--color-content-emphasis);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item-card-creator,.item-card-price{font-size:12px}
.restriction-icon{position:absolute;left:6px;bottom:6px;width:40px;height:16px;background:#2e9e4f;border-radius:3px}
.btn-primary-md{background:#335fff;color:#fff;border:0;border-radius:8px;height:36px;font-weight:600;cursor:pointer}
.btn-secondary-md{background:#fff;color:#202227;border:1px solid #ccc;border-radius:8px;height:36px}
#catalog-react-container .catalog-revamp .catalog-item-container .add-to-cart-btn-container{opacity:0;width:100%;padding:8px;transition:all .3s;position:absolute;bottom:-20px;left:0}
#catalog-react-container .catalog-revamp .catalog-item-container .add-to-cart-btn-container button.add-to-cart,#catalog-react-container .catalog-revamp .catalog-item-container .add-to-cart-btn-container button.remove-from-cart{width:inherit;width:-webkit-fill-available;font-size:12px}
#catalog-react-container .catalog-revamp .catalog-item-container:hover .add-to-cart-btn-container{opacity:1;display:block;bottom:0}
.add-to-cart-btn-container{box-sizing:border-box}
.flex{display:flex}.grow-1{flex-grow:1}.items-center{align-items:center}.justify-between{justify-content:space-between}.gap-small{gap:8px}.shrink-0{flex-shrink:0}
.padding-x-small{padding-left:8px;padding-right:8px}.padding-y-small{padding-top:8px;padding-bottom:8px}.min-width-0{min-width:0}
.text-title-medium{font-size:16px;font-weight:700}.content-emphasis{color:var(--color-content-emphasis)}
.foundation-web-badge{display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:999px;background:#d6453d;color:#fff;font-size:11px;font-weight:700}
#chat-container{position:fixed;right:16px;bottom:0;z-index:1000}
.react-chat-section{width:286px;background:var(--color-surface-100);border:1px solid var(--color-stroke-default);border-radius:12px 12px 0 0}
.react-chat-section [role=button]{min-height:48px;box-sizing:border-box;cursor:pointer}
.mock-pencil{width:28px;height:28px;border-radius:50%;border:0;background:transparent;color:var(--color-content-emphasis)}`;
const cardScript = `
document.addEventListener("mouseover", function (e) {
  var c = e.target.closest(".catalog-item-container"); if (!c || c.__hov) return; c.__hov = true; mount(c);
});
document.addEventListener("mouseout", function (e) {
  var c = e.target.closest(".catalog-item-container"); if (!c || (e.relatedTarget && c.contains(e.relatedTarget))) return; c.__hov = false;
  var b = c.querySelector(".add-to-cart-btn-container:not(.rx-qb-own)"); if (b) b.remove();
});
window.__cart = [];
function mount(c) {
  var thumb = c.querySelector(".item-card-thumb-container"); var old = thumb.querySelector(":scope > .add-to-cart-btn-container:not(.rx-qb-own)"); if (old) old.remove();
  var id = c.querySelector("a").href; var inCart = window.__cart.indexOf(id) >= 0;
  var box = document.createElement("div"); box.className = "add-to-cart-btn-container";
  var btn = document.createElement("button"); btn.type = "button";
  btn.className = inCart ? "btn-secondary-md remove-from-cart" : "btn-primary-md add-to-cart"; btn.textContent = inCart ? "Remove" : "Add";
  btn.onclick = function (e) { e.preventDefault(); e.stopPropagation(); if (inCart) window.__cart.splice(window.__cart.indexOf(id), 1); else window.__cart.push(id); mount(c); };
  box.append(btn); setTimeout(function () { if (c.__hov) thumb.append(box); }, 30); // React renders on the next task
}
window.__toggled = 0;`;
const chatHtml = `<div id="chat-container"><div class="react-chat-root"><section class="react-chat-section" aria-label="Chat">
  <div class="react-chat-top-radius flex width-full min-height-[48px] shrink-0 items-center justify-between gap-small bg-surface-100 padding-x-small padding-y-small cursor-pointer" role="button" tabindex="0" aria-expanded="false" onclick="window.__toggled++" onkeydown="window.__toggled++">
    <div class="flex grow-1 items-center gap-small"><span class="text-title-medium content-emphasis">Chat</span><div class="foundation-web-badge flex items-center select-none" id="mock-badge"><span>25</span></div></div>
    <button type="button" class="mock-pencil" aria-label="Create group" onclick="event.stopPropagation()">&#9998;</button>
  </div></section></div></div>`;
const pageHtml = (theme) => `<!doctype html><html><head><title>Marketplace</title><style>${robloxCss}</style></head><body class="${theme}"><div id="catalog-react-container"><div class="catalog-revamp"><div id="results" class="results-container"><ul class="hlist item-cards-stackable">
${ITEMS.map((it) => card(it)).join("")}${card(BUNDLE, "bundles")}</ul></div></div></div>${chatHtml}<script>${cardScript}</script></body></html>`;

const part = partsOf(results); // one part that stops does not end the others
ctx.setDefaultTimeout(12_000);
try {
  await closeWelcome(ctx);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (/chrome-extension|rx-|quickbuy|chat-ui/.test(e.stack || e.message)) errs.push(e.message); });
  await page.addInitScript(() => {
    const add = () => { if (!document.head) return false; const m = document.createElement("meta"); m.name = "user-data"; m.setAttribute("data-userid", "10"); m.setAttribute("data-name", "mockuser"); document.head.append(m); return true; };
    if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  });
  const calls = { details: 0, owned: 0, currency: 0, purchaseAll: [], purchase: [], legacy: 0, chatList: [], chatMeta: 0, chatMarkAll: [], chatMark: [] };
  let balance = 1000; let theme = "light-theme";
  // catch-all first: later routes win
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().url()); r.abort(); });
  await page.route(/^https:\/\/www\.roblox\.com\/(?!catalog(\?|$))/, (r) => { leaks.push(r.request().url()); r.abort(); });
  await page.route(/^https:\/\/www\.roblox\.com\/catalog(\?.*)?$/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: pageHtml(theme) }));
  await page.route(/tr\.rbxcdn\.com\/mock-/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await page.route(/thumbnails\.roblox\.com\/v1\/(assets|bundles\/thumbnails)\?/, (r) => preflight(r) || json(r, { data: (/(?:assetIds|bundleIds)=([\d,%C]+)/.exec(r.request().url())?.[1] ?? "").split(/,|%2C/).map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: `https://tr.rbxcdn.com/mock-${id}.png` })) }));
  await page.route(/users\.roblox\.com\/v1\/users\/authenticated/, (r) => preflight(r) || json(r, { id: 10, name: "mockuser", displayName: "mockuser" }));
  await page.route(/economy\.roblox\.com\/v2\/assets\/(\d+)\/details/, (r) => { if (preflight(r)) return; calls.details++; const id = Number(/assets\/(\d+)/.exec(r.request().url())[1]); const it = ITEMS.find((x) => x.id === id); return it ? json(r, asset(it)) : json(r, { errors: [{ code: 0 }] }, 404); });
  await page.route(/catalog\.roblox\.com\/v1\/bundles\/192\/details/, (r) => { if (preflight(r)) return; calls.details++; json(r, bundle); });
  await page.route(/inventory\.roblox\.com\/v1\/users\/10\/items\/(Asset|Bundle)\/(\d+)\/is-owned/, (r) => { if (preflight(r)) return; calls.owned++; json(r, OWNED.has(Number(/\/(\d+)\/is-owned/.exec(r.request().url())[1]))); });
  await page.route(/economy\.roblox\.com\/v1\/users\/10\/currency/, (r) => { if (preflight(r)) return; calls.currency++; json(r, { robux: balance }); });
  await page.route(/apis\.roblox\.com\/user-profile-api\/v1\/user\/profiles\/get-profiles/, (r) => preflight(r) || json(r, { profileDetails: [{ userId: 10, hasRobloxSubscription: false }] }));
  await page.route(/apis\.roblox\.com\/marketplace-sales\/v1\/item\/([0-9a-f-]+)\/purchase-item/, (r) => {
    if (preflight(r)) return;
    const req = r.request(); const tok = req.headers()["x-csrf-token"]; const body = JSON.parse(req.postData() || "{}");
    calls.purchaseAll.push({ tok, body });
    if (!tok) return json(r, { errors: [{ code: 0, message: "Token Validation Failed" }] }, 403, { "x-csrf-token": "mock-token" });
    calls.purchase.push(body); // a purchase Roblox would process
    if (body.collectibleItemId === uuid(2)) return json(r, { purchased: false, purchaseResult: "Price mismatch", pending: false, errorMessage: "PriceMismatch" });
    balance -= body.expectedPrice;
    json(r, { purchased: true, purchaseResult: "Purchase transaction success.", pending: false });
  });
  await page.route(/economy\.roblox\.com\/v1\/purchases\/products/, (r) => { if (preflight(r)) return; calls.legacy++; r.abort(); });
  // chat: 25 unread conversations over two pages (20 + 5), a third page that must not be read
  const conv = (id, n) => ({ id, type: "one_to_one", name: "", participant_user_ids: [10, 2], unread_message_count: n, updated_at: "2026-12-17T00:00:00Z" });
  const CHAT_PAGES = {
    "": { conversations: Array.from({ length: 20 }, (_, i) => conv("c" + i, 1)), next_cursor: "p2" },
    p2: { conversations: [...Array.from({ length: 5 }, (_, i) => conv("c" + (20 + i), 1)), ...Array.from({ length: 15 }, (_, i) => conv("r" + i, 0))], next_cursor: "p3" },
    p3: { conversations: [conv("late", 0)], next_cursor: "" },
  };
  await page.route(/apis\.roblox\.com\/platform-chat-api\/v1\/get-conversation-metadata/, (r) => { if (preflight(r)) return; calls.chatMeta++; json(r, { global_unread_message_count: 25 }); });
  await page.route(/apis\.roblox\.com\/platform-chat-api\/v1\/get-user-conversations/, (r) => { if (preflight(r)) return; const u = new URL(r.request().url()); calls.chatList.push(u.search); json(r, CHAT_PAGES[u.searchParams.get("cursor") ?? ""]); });
  await page.route(/apis\.roblox\.com\/platform-chat-api\/v1\/mark-conversations/, (r) => {
    if (preflight(r)) return;
    const tok = r.request().headers()["x-csrf-token"]; const body = JSON.parse(r.request().postData() || "{}");
    calls.chatMarkAll.push(body);
    if (!tok) return json(r, { errors: [{ code: 0 }] }, 403, { "x-csrf-token": "mock-token" });
    calls.chatMark.push(body); json(r, {});
  });

  await page.goto("https://www.roblox.com/catalog", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".catalog-item-container");
  await page.waitForTimeout(1500);
  const sel = (id) => `.catalog-item-container:has(a[href*="/${id}/"])`; // test-only selector on a 7-card page
  const hoverBuy = async (id) => {
    await page.mouse.move(5, 5); await page.waitForTimeout(80);
    await page.hover(`${sel(id)} .item-card-thumb-container`);
    await page.waitForSelector(`${sel(id)} .rx-qb-buy`, { timeout: 8000 });
    const b = page.locator(`${sel(id)} .rx-qb-buy`);
    return settled(b); // a press on something still fading in does not count
  };
  // the kit's confirm: its text once the numbers stopped rolling, its two buttons, and gone
  const ask = confirmOf(page), dialogs = () => page.getByRole("alertdialog").count();
  const words = async (want) => { await ask.box.waitFor({ timeout: 8000 }); await until("the confirm's text", async () => want.test(await ask.words()), 4000).catch(() => {}); return { text: await ask.words(), yes: (await ask.yes.innerText()).trim() }; };
  const toastText = async () => { await page.locator(".k-ts").first().waitFor({ timeout: 8000 }).catch(() => {}); return (await page.locator(".k-ts").allTextContents()).join(" | "); };
  const clearToasts = async () => {
    await until("no message left", async () => { const x = page.locator(".k-ts").getByRole("button", { name: "Close message" }); if (await x.count()) await x.first().click({ timeout: 1500 }).catch(() => {}); return (await page.locator(".k-ts").count()) === 0; }, 15000);
  };

  check("nothing requested before any hover (no details, owned, currency or purchase calls)", calls.details + calls.owned + calls.currency + calls.purchaseAll.length === 0, JSON.stringify(calls));

  let buy, t, read; // shared by the parts below
  await part("card, confirm and purchase", async () => {
  // ── layout: Buy + Roblox's own cart button, inside the picture, clear of the card text ──
  const A1 = ITEMS[0];
  buy = await hoverBuy(A1.id);
  await page.waitForTimeout(400); // Roblox's .3s opacity transition
  const geo = await page.evaluate((s) => {
    const c = document.querySelector(s); const r = (e) => e && e.getBoundingClientRect();
    const box = c.querySelector(".add-to-cart-btn-container"); const buy = box.querySelector(".rx-qb-buy"); const add = box.querySelector("button.add-to-cart");
    const thumb = r(c.querySelector(".item-card-thumb-container")); const texts = [...c.querySelectorAll(".item-card-name, .item-card-creator, .item-card-price")].map(r);
    const inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
    const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    return { buyText: buy.textContent, addLabel: getComputedStyle(add, "::after").content, addHandlerKept: add.textContent === "Add", order: [...box.children].map((b) => b.className),
      inThumb: inside(r(buy), thumb) && inside(r(add), thumb), overText: texts.some((t) => hit(t, r(buy)) || hit(t, r(add))), overEach: hit(r(buy), r(add)),
      clipped: [buy, add].some((b) => b.scrollWidth > b.clientWidth + 1), h: [r(buy).height, r(add).height], centred: Math.abs((r(buy).top + r(buy).bottom) / 2 - (r(add).top + r(add).bottom) / 2) < 1 || r(buy).bottom <= r(add).top };
  }, sel(A1.id));
  check("hover: Buy sits first in Roblox's own cart box, Roblox's button kept (text, handler) and labelled 'Add to cart'", geo.buyText === "Buy" && geo.addLabel === '"Add to cart"' && geo.addHandlerKept && /rx-qb-buy/.test(geo.order[0]) && /add-to-cart/.test(geo.order[1]), JSON.stringify(geo));
  check("layout: both buttons inside the picture, not over the name, creator or price, not over each other, text not clipped", geo.inThumb && !geo.overText && !geo.overEach && !geo.clipped, JSON.stringify(geo));
  await page.locator(sel(A1.id)).screenshot({ path: path.join(OUT, "quickbuy-card-light.png") });

  // Roblox's own cart still works: Add -> Remove, and Buy comes back in the new box
  await page.click(`${sel(A1.id)} button.add-to-cart`);
  await page.waitForSelector(`${sel(A1.id)} button.remove-from-cart`);
  await page.waitForSelector(`${sel(A1.id)} .add-to-cart-btn-container .rx-qb-buy`, { timeout: 4000 }).catch(() => {});
  check("Roblox's Add to cart still adds to Roblox's cart (not ROXTRA's), Buy stays next to Remove", (await page.evaluate(() => window.__cart.length)) === 1 && (await page.locator(`${sel(A1.id)} .add-to-cart-btn-container .rx-qb-buy`).count()) === 1, await page.evaluate((s) => JSON.stringify({ cart: window.__cart.length, boxes: [...document.querySelector(s).querySelectorAll(".add-to-cart-btn-container")].map((b) => b.className + ":" + [...b.children].map((c) => c.className).join("/")) }), sel(A1.id)));
  check("clicking Add to cart sent no purchase", calls.purchaseAll.length === 0);

  // ── confirm is mandatory ──
  buy = await hoverBuy(A1.id);
  await buy.click();
  await ask.box.locator("img.rx-qb-img").waitFor({ timeout: 8000 }).catch(() => {});
  const dlg = { ...(await words(/Balance after R\$ 945/)), img: await ask.box.locator("img.rx-qb-img").getAttribute("src", { timeout: 1000 }).catch(() => null) };
  check("confirm shows name, seller, picture, exact price, balance and balance after", /Jamal Brazil Groove/.test(dlg.text) && /By Setalcix Emote Creations/.test(dlg.text) && /Price R\$ 55/.test(dlg.text) && /Your balance R\$ 1,000/.test(dlg.text) && /Balance after R\$ 945/.test(dlg.text) && /tr\.rbxcdn\.com\/mock-/.test(dlg.img ?? "") && dlg.yes === "Buy for R$ 55", JSON.stringify(dlg));
  await page.waitForTimeout(400); await ask.box.screenshot({ path: path.join(OUT, "quickbuy-confirm-light.png") });
  check("no purchase request while the confirm is open", calls.purchaseAll.length === 0);
  await until("the Buy button is awake", () => ask.yes.isEnabled()); // asleep, it would ignore any click: that proves nothing
  await ask.yes.evaluate((b) => b.click()); // a page script clicking Buy
  await page.waitForTimeout(800);
  check("a scripted (untrusted) click on the confirm button buys nothing", calls.purchaseAll.length === 0 && (await dialogs()) === 1);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  check("Escape cancels: no purchase request", calls.purchaseAll.length === 0 && (await dialogs()) === 0);
  buy = await hoverBuy(A1.id); await buy.click(); await ask.box.waitFor();
  await ask.no.click(); await ask.gone();
  check("Cancel: no purchase request", calls.purchaseAll.length === 0);

  // ── confirmed: exactly one purchase ──
  await clearToasts();
  buy = await hoverBuy(A1.id); await buy.click(); await ask.box.waitFor();
  await ask.yes.click();
  t = await toastText();
  await page.waitForTimeout(500);
  const sent = calls.purchase[0];
  check("after confirm: exactly ONE purchase processed (plus at most the CSRF handshake), toast says bought", calls.purchase.length === 1 && calls.purchaseAll.length <= 2 && /Bought Jamal Brazil Groove for R\$ 55/.test(t), `${calls.purchase.length}/${calls.purchaseAll.length} ${t}`);
  check("purchase body is Roblox's own shape (collectible ids, expected price/seller/purchaser, UUID idempotency key)", !!sent && sent.collectibleItemId === uuid(1) && sent.collectibleProductId === uuid(101) && sent.expectedPrice === 55 && sent.expectedCurrency === 1
    && sent.expectedPurchaserId === "10" && sent.expectedPurchaserType === "User" && sent.expectedSellerId === 11245608 && sent.expectedSellerType === "Group" && /^[0-9a-f-]{36}$/.test(sent.idempotencyKey), JSON.stringify(sent));
  check("CSRF retry reused the same idempotency key", new Set(calls.purchaseAll.map((p) => p.body.idempotencyKey)).size === 1);
  check("card button turns into Owned (disabled)", (await page.locator(`${sel(A1.id)} .rx-qb-buy`).textContent().catch(() => null)) === "Owned" || (await hoverBuy(A1.id).then((b) => b.textContent())) === "Owned");

  // ── no double submit: two fast clicks on Buy, then a double click on confirm ──
  await clearToasts();
  const before = calls.purchase.length;
  buy = await hoverBuy(BUNDLE.id);
  await buy.dblclick();
  await ask.box.waitFor();
  check("two fast clicks open one dialog", (await dialogs()) === 1);
  const bt = (await words(/Balance after R\$ 775/)).text;
  check("bundle confirm: R$ 170, balance after R$ 775", /Korblox Deathspeaker/.test(bt) && /R\$ 170/.test(bt) && /Balance after R\$ 775/.test(bt), bt);
  await until("the Buy button is awake", () => ask.yes.isEnabled()); await ask.yes.dblclick().catch(() => {});
  t = await toastText(); await page.waitForTimeout(800);
  check("bundle: exactly one purchase for a double click, bundle collectible ids sent", calls.purchase.length === before + 1 && calls.purchase.at(-1).collectibleItemId === uuid(7) && calls.purchase.at(-1).expectedPrice === 170 && calls.purchase.at(-1).expectedSellerId === 1, `${calls.purchase.length - before} ${JSON.stringify(calls.purchase.at(-1))}`);

  });
  await part("errors", async () => {
  // ── errors ──
  await clearToasts();
  let n = calls.purchase.length;
  buy = await hoverBuy(ITEMS[1].id); await buy.click(); await ask.box.waitFor(); await ask.yes.click();
  t = await toastText(); await page.waitForTimeout(400);
  check("price changed: clear message, nothing retried, Buy usable again", calls.purchase.length === n + 1 && /price/i.test(t) && /Nothing was bought/.test(t) && (await page.locator(`${sel(ITEMS[1].id)} .rx-qb-buy`).textContent().catch(() => "Buy")) === "Buy", t);
  await clearToasts();
  n = calls.purchaseAll.length;
  buy = await hoverBuy(ITEMS[2].id); await buy.click(); await ask.box.waitFor();
  const poor = await words(/You need R\$ [\d,]+ more/).then((w) => ({ t: w.text, yes: w.yes }));
  check("not enough Robux: says how many more you need, offers Get Robux instead of Buy", /Not enough Robux/.test(poor.t) && new RegExp(`You need R\\$ ${(5000 - 775).toLocaleString("en-US")} more`).test(poor.t) && poor.yes === "Get Robux", JSON.stringify(poor));
  await page.waitForTimeout(400); await ask.box.screenshot({ path: path.join(OUT, "quickbuy-short-light.png") });
  await ask.no.click(); await ask.gone();
  check("not enough Robux: no purchase request", calls.purchaseAll.length === n);
  buy = await hoverBuy(ITEMS[3].id);
  check("Limited card: button says View (opens the item page, never buys)", (await buy.textContent()) === "View");
  await clearToasts();
  n = calls.purchaseAll.length;
  buy = await hoverBuy(ITEMS[4].id); await buy.click();
  t = await toastText(); await page.waitForTimeout(300);
  check("already owned: says so, no dialog, no purchase", /already own Hat You Own/.test(t) && (await dialogs()) === 0 && calls.purchaseAll.length === n, t);
  buy = await hoverBuy(ITEMS[5].id);
  check("free item: button says Get", (await buy.textContent()) === "Get");
  await buy.click(); await ask.box.waitFor();
  const free = await words(/Price Free/).then((w) => ({ t: w.text, yes: w.yes }));
  check("free item: same confirm, 'Get for free'", /Price Free/.test(free.t) && free.yes === "Get for free", JSON.stringify(free));
  await page.keyboard.press("Escape"); await ask.gone();
  check("never the legacy products endpoint for collectible items", calls.legacy === 0);

  });
  await part("chat", async () => {
  // ── chat: Mark all as read ──
  // the button lives in a small root of its own, in a host element right after the title
  read = page.locator("#chat-container [role=button] button:not(.mock-pencil)");
  await settled(read);
  const cg = await read.evaluate((b) => {
    const head = document.querySelector('#chat-container [role=button]'); const host = [...head.children].find((c) => c === b || c.contains(b.getRootNode().host ?? b)); const r = (e) => e.getBoundingClientRect();
    const hit = (a, c) => a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top;
    const others = [head.querySelector(".text-title-medium"), head.querySelector(".foundation-web-badge"), head.querySelector(".mock-pencil")].map(r);
    const hb = r(head), bb = r(b);
    return { order: [...head.children].map((c) => c === host ? "ours" : c.className.split(" ")[0]), label: b.textContent.trim(), overlaps: others.some((o) => hit(o, bb)), inside: bb.left >= hb.left && bb.right <= hb.right && bb.top >= hb.top && bb.bottom <= hb.bottom,
      centred: Math.abs((bb.top + bb.bottom) / 2 - (hb.top + hb.bottom) / 2) <= 1, floating: [getComputedStyle(b).position, getComputedStyle(host).position].find((p) => p !== "static" && p !== "relative") ?? "static" };
  });
  check("chat: 'Mark all as read' inside Roblox's chat header, after the title, before Roblox's own buttons; nothing floating", cg.label === "Mark all as read" && cg.order[0] === "flex" && cg.order[1] === "ours" && cg.order[2] === "mock-pencil" && cg.inside && !cg.overlaps && cg.centred && cg.floating === "static", JSON.stringify(cg));
  check("chat: no chat requests before the click", calls.chatList.length === 0 && calls.chatMeta === 0 && calls.chatMarkAll.length === 0);
  await page.locator("#chat-container").screenshot({ path: path.join(OUT, "quickbuy-chat-light.png") });
  await read.click();
  let ended = ""; // it says so for a few seconds
  await until("the chat button says how it ended", async () => (ended = (await read.textContent()).trim()) !== "Mark all as read" && calls.chatMark.flatMap((b) => b.conversation_ids).length >= 25, 10000).catch(() => {});
  const marked = calls.chatMark.map((b) => b.conversation_ids);
  check("chat: clicking does not open/close the chat bar", (await page.evaluate(() => window.__toggled)) === 0);
  check("chat: lists 2 pages (stops when all 25 unread are found), never the 3rd", calls.chatList.length === 2 && calls.chatMeta === 1 && calls.chatList.every((q) => /include_user_data=true/.test(q) && /pageSize=20/.test(q)), JSON.stringify(calls.chatList));
  check("chat: mark-conversations in batches, with exactly the unread ids", marked.length > 1 && marked.every((x) => x.length <= 20) && marked.flat().join() === Array.from({ length: 25 }, (_, i) => "c" + i).join(), JSON.stringify(marked));
  check("chat: button reports the result", !!ended && ended !== "Mark all as read", ended);
  // hide badges
  await setSettings({ "chat.noBadges": true }); await page.waitForTimeout(600);
  check("chat: 'Hide chat unread badges' hides the header count", await page.$eval("#mock-badge", (b) => getComputedStyle(b).display === "none"));
  await setSettings({ "chat.noBadges": false }); await page.waitForTimeout(600);
  check("chat: badge back when the setting is off", await page.$eval("#mock-badge", (b) => getComputedStyle(b).display !== "none"));
  await setSettings({ "chat.readAll": false }); await page.waitForTimeout(600);
  check("chat: button removed when its setting is off", (await read.count()) === 0);
  await setSettings({ "chat.readAll": true });

  });
  await part("dark theme", async () => {
  // ── dark theme look ──
  theme = "dark-theme";
  await page.goto("https://www.roblox.com/catalog", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1200);
  await hoverBuy(ITEMS[1].id); await page.waitForTimeout(400);
  await page.locator(sel(ITEMS[1].id)).screenshot({ path: path.join(OUT, "quickbuy-card-dark.png") });
  const dk = await page.$eval(`${sel(ITEMS[1].id)} .rx-qb-buy`, (b) => ({ bg: getComputedStyle(b).backgroundColor, fg: getComputedStyle(b).color }));
  check("dark: Buy is the neutral light primary (no blue/purple)", /rgb\(247, 247, 248\)/.test(dk.bg), JSON.stringify(dk));
  await (await hoverBuy(ITEMS[1].id)).click(); await ask.box.waitFor();
  await page.waitForTimeout(400); await ask.box.screenshot({ path: path.join(OUT, "quickbuy-confirm-dark.png") });
  await page.keyboard.press("Escape"); await ask.gone();
  await settled(read);
  await page.locator("#chat-container").screenshot({ path: path.join(OUT, "quickbuy-chat-dark.png") });

  });
  await part("setting off", async () => {
  // ── setting off ──
  await setSettings({ "catalog.quickBuy": false }); await page.waitForTimeout(500);
  await page.mouse.move(5, 5); await page.hover(`${sel(ITEMS[5].id)} .item-card-thumb-container`); await page.waitForTimeout(900);
  check("setting off: no Buy button, Roblox's own Add stays", (await page.locator(".rx-qb-buy").count()) === 0 && (await page.locator(`${sel(ITEMS[5].id)} button.add-to-cart`).count()) === 1);

  });
  check("purchases total: exactly 3 processed (two buys + one refused for price change), all after a real confirm", calls.purchase.length === 3, String(calls.purchase.length));
  check("no extension page errors", errs.length === 0, errs.join("|"));
  console.log("    blocked unstubbed requests:", leaks.length, [...new Set(leaks)].join("\n      "));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); try { await ctx.pages().at(-1).screenshot({ path: path.join(OUT, "quickbuy-failure.png") }); } catch {} }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
