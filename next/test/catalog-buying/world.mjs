// A stand-in Roblox for this area's browser checks. Everything is mocked; whatever is not fails and is listed. Nothing is ever bought.
// Build first with open roots: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/catalog-buying/<name>.browser.mjs
import { openBrowser } from "../browser.mjs";

export const still = (ms) => new Promise((r) => setTimeout(r, ms));
export const until = async (what, test, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error(`Never happened: ${what}`); await still(50); } };
/** Until it is faded in (a pointed-at button of ours rests at 0.9): a press on something half visible does not count, and a script is faster than any hand. */
export const settled = async (loc) => { await loc.waitFor(); await until("fully shown", () => loc.evaluate((e) => { let o = 1; for (let x = e; x; x = x.assignedSlot ?? x.parentElement ?? x.getRootNode().host) o *= Number(getComputedStyle(x).opacity); return o > 0.85; })); return loc; };
/** A new install opens the settings in a tab over ours. A covered tab draws no frames and holds its requests: close it first. */
export const closeWelcome = async (ctx) => { for (let i = 0; i < 50; i++) { const p = ctx.pages().find((x) => /^chrome-extension:.*options\.html/.test(x.url())); if (p) { await p.close(); return; } await still(100); } };
/** Init script for the old scripts: `__q` and `__qa` find elements like `document.querySelector(All)`, also inside our roots (open in a --test build). */
export const deepQuery = () => { window.__qa = (sel, root = document) => { const out = []; const go = (r) => { for (const e of r.querySelectorAll("*")) { if (e.matches(sel)) out.push(e); if (e.shadowRoot) go(e.shadowRoot); } }; go(root); return out; }; window.__q = (sel) => window.__qa(sel)[0] ?? null; };
/** Power Search for the old scripts: open it (a function that presses something), close it, and is it there. */
export const searchBox = (p) => { const box = p.locator(".rx-ps-in"); return { open: async (press = () => p.keyboard.press("Control+K")) => { await press(); await box.waitFor({ timeout: 8000 }); }, gone: () => box.waitFor({ state: "detached", timeout: 5000 }), count: () => box.count() }; };
/** For the old scripts: a part that stops is a failure, and the next part still runs. */
export const partsOf = (results) => async (name, go) => { try { await go(); } catch (e) { results.push(false); console.log(`FAIL  ${name} (stopped): ${String(e?.stack ?? e).split("\n").filter((l) => !/node_modules|node:internal/.test(l)).slice(0, 6).join("\n      ")}`); } };
/** No window left open by the step before. */
export const noDialog = async (p) => { await p.bringToFront(); for (let i = 0; i < 6 && await p.locator("dialog").count(); i++) { await p.keyboard.press("Escape"); await still(450); } };
/** The kit's confirm, for the old scripts too: its text, its two buttons, and gone. Its yes button sleeps for half a second; a click waits for that. */
export const confirmOf = (p) => { const box = p.getByRole("alertdialog"); return { box, no: box.locator("footer button").first(), yes: box.locator("footer button").last(), words: async () => (await box.innerText()).replace(/\s+/g, " "), gone: () => box.waitFor({ state: "detached" }) }; };

export const ME = 10, U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const head = (title, css = "", me = ME) => `<!doctype html><html><head><title>${title}</title>${me ? `<meta name="user-data" data-userid="${me}" data-name="Tester">` : ""}<meta name="csrf-token" data-token="t"><style>body{margin:0;font:14px sans-serif;background:#121215;color:#ddd}a{color:inherit}${css}</style></head>`;
const TOP = `<div id="right-navigation-header" style="position:fixed;top:0;left:0;right:0;height:40px;z-index:9"><div class="navbar-search" style="width:300px"><input id="navbar-search-input"></div></div>`;

// ── the Marketplace, with Roblox's own card markup (test/e2e-quickbuy.mjs) ──
export const ITEMS = [{ id: 1, name: "Groove", price: 55 }, { id: 2, name: "Dear crown", price: 5000 }, { id: 3, name: "Old hat", price: 90, limited: true }, { id: 4, name: "Mine", price: 25, owned: true }, { id: 5, name: "Free tee", price: 0 }, { id: 6, name: "Spam sword", price: 10, left: 12 }];
const card = (it) => `<li class="cell"><div class="catalog-item-container"><a class="item-card-link" href="https://www.roblox.com/catalog/${it.id}/x"><div class="item-card-thumb-container"><span class="thumbnail-2d-container"><img alt=""></span>${it.limited ? '<span class="restriction-icon icon-limited-label"></span>' : ""}</div></a>
  <div class="item-card-caption"><div class="item-card-name" title="${it.name}">${it.name}</div><div class="item-card-price"><span class="text-robux-tile">${it.price || "Free"}</span></div></div></div></li>`;
export const market = (me = ME) => `${head("Marketplace", "ul{display:flex;gap:16px;list-style:none;padding:60px 20px}.cell{width:170px}.item-card-thumb-container{position:relative;width:170px;height:170px;background:#333}.add-to-cart-btn-container{position:absolute;left:0;bottom:0;width:100%;padding:8px;box-sizing:border-box}", me)}
<body class="rbx-body dark-theme">${TOP}<div id="content"><template id="late"><div class="catalog-search-options-filters" style="display:flex;padding:50px 20px 0"><button>Sort</button></div></template><script>setTimeout(() => { const t = document.getElementById("late"); t.replaceWith(t.content); }, 600)</script><ul id="results" class="results-container">${ITEMS.map(card).join("")}</ul></div>
<script>window.opened=0;window.cart=0;document.querySelectorAll(".catalog-item-container").forEach((c)=>{c.querySelector("a").addEventListener("click",(e)=>{e.preventDefault();opened++});
c.addEventListener("mouseenter",()=>{const b=document.createElement("div");b.className="add-to-cart-btn-container";b.innerHTML='<button class="add-to-cart btn-primary-md">Add</button>';b.firstChild.onclick=(e)=>{e.preventDefault();e.stopPropagation();cart++};c.querySelector(".item-card-thumb-container").append(b)});
c.addEventListener("mouseleave",()=>c.querySelector(".add-to-cart-btn-container")?.remove())})</script></body></html>`;

/** Roblox's answers. `w` can be changed while the page is open; every purchase lands in w.sent. */
export const world = (more = {}) => ({ sent: [], robux: 1000, owned: new Set(ITEMS.filter((i) => i.owned).map((i) => i.id)), ownedFails: false, uid: ME, buy: () => ({ json: { purchased: true, pending: false, purchaseResult: "Purchase transaction success." } }), ...more });
const row = (i) => ({ id: i.id, itemType: "Asset", assetType: 8, name: i.name, creatorName: "Maker", creatorType: "User", creatorTargetId: 7, price: i.price, itemRestrictions: i.limited ? ["Limited"] : i.left ? ["Collectible"] : [], ...(i.left ? { unitsAvailableForConsumption: i.left, totalQuantity: 500 } : {}) });
export const answers = (w) => ({
  "https://users.roblox.com/v1/users/authenticated": async () => ({ json: { id: w.uid, name: "Tester" } }),
  "https://catalog.roblox.com/v1/catalog/items/details": async (q) => ({ json: { data: q.postDataJSON().items.map((i) => ITEMS.find((x) => x.id === i.id)).filter(Boolean).map((i) => ({ ...row(i), owned: w.owned.has(i.id) })) } }),
  "https://inventory.roblox.com/v1/users/10/items/*/is-owned": async (q) => w.ownedFails ? { status: 500 } : { json: w.owned.has(Number(/Asset\/(\d+)/.exec(q.url())?.[1])) },
  "https://economy.roblox.com/v1/users/10/currency": async () => ({ json: { robux: w.robux } }),
  "https://economy.roblox.com/v2/assets/*/details": async (q) => { const i = ITEMS.find((x) => x.id === Number(/assets\/(\d+)/.exec(q.url())[1])); return i ? { json: { AssetId: i.id, Name: i.name, AssetTypeId: 8, PriceInRobux: i.price, IsForSale: true, IsLimited: !!i.limited, ProductId: 900 + i.id, Creator: { CreatorTargetId: 7, CreatorType: "User", Name: "Maker" }, CollectibleItemId: U(i.id), CollectibleProductId: U(50 + i.id) } } : { status: 404 }; },
  "https://apis.roblox.com/marketplace-sales/v1/item/*/purchase-item": async (q) => { w.sent.push(q.postDataJSON()); return w.buy(q); },
  "https://thumbnails.roblox.com/*": async () => ({ json: { data: [] } }),
});

// ── Home and Charts tiles ──
const GAMES = [[99, 11, "Alpha"], [55, 20, "Beta"], [300, 30, "Gamma"]];
export const charts = () => `${head("Charts", "ul{display:flex;list-style:none;padding:60px 20px}li{width:164px}.game-card-thumb-container{width:150px;height:150px}.game-card-thumb,.game-card-thumb img{display:block;width:150px;height:150px;background:#444}")}<body class="rbx-body dark-theme">${TOP}<h1 class="games-list-header">Charts</h1>
<ul class="game-cards">${GAMES.map(([u, p, n]) => `<li class="list-item game-card game-tile"><div class="game-card-container" data-testid="game-tile"><a class="game-card-link" id="${u}" href="https://www.roblox.com/games/${p}/${n}?placeId=${p}&amp;universeId=${u}"><div class="game-card-thumb-container"><div class="game-card-thumb"><img alt="${n}"></div></div><div class="game-card-name" title="${n}">${n}</div><div class="game-card-info">90%</div></a></div></li>`).join("")}</ul>
<script>window.opened=0;document.querySelectorAll("a.game-card-link").forEach((a)=>a.addEventListener("click",(e)=>{e.preventDefault();opened++}))</script></body></html>`;
export const page = (title, body, css) => `${head(title, css)}<body class="rbx-body dark-theme">${TOP}${body}</body></html>`;

/** `check` notes a wrong answer and goes on. `step` does the same for a wait that never ends: what stands after it still runs. Each step brings its own page into order first. */
export async function run(name, settings, checks) {
  const b = await openBrowser({ settings: { "notify.items": false, ...settings } });
  let n = 0;
  const bad = [], fail = (what, more) => { bad.push(what); process.exitCode = 1; console.log(`FAIL ${what} ${more}`); };
  const check = (what, ok, more = "") => { n++; if (ok) console.log(`PASS ${what}`); else fail(what, typeof more === "string" ? more : JSON.stringify(more)); };
  const step = async (what, go) => { try { await go(); } catch (e) { fail(`${what} (stopped)`, String(e?.stack ?? e).split("\n").filter((l) => !/node_modules|node:internal/.test(l)).slice(0, 7).join("\n     ")); } };
  try {
    b.ctx.setDefaultTimeout(12_000);
    await closeWelcome(b.ctx);
    await step(name, () => checks(b, check, step));
    if (bad.length) for (const e of [...new Set(b.errors)].slice(0, 12)) console.log(`  console: ${e.slice(0, 300)}`);
    console.log(`${bad.length ? `FAIL ${name}: ${bad.length} failed (${bad.join("; ")}),` : `PASS ${name}:`} ${n} checks. Not mocked, so refused: ${new Set(b.leaks).size}`); for (const l of new Set(b.leaks)) console.log(`  ${l}`);
  } finally { await b.close(); }
}
export const stored = (b, key) => b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
export const put = (b, items) => b.worker.evaluate((i) => chrome.storage.local.set(i), items);
