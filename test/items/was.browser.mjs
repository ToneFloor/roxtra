// "was R$ 75" on off-sale cards, with every neighbour on a card on: Owned, stock, block list, Buy, Plus price. See world.mjs for how to run it.
// Breaks if: cards ask one by one, a card on sale gets a mark, a card grows though its price fits, a long price is cut, a reused card keeps the old price, or a mark is left after the switch.
import { head, routes, run, until } from "./world.mjs";

const SHOTS = process.env.SHOTS ?? "test/shots/items", LIST = "https://catalog.roblox.com/v1/catalog/items/details";
const card = (id, name, price) => `<li class="cell"><div class="catalog-item-container"><div class="item-card-container"><a class="item-card-link" href="https://www.roblox.com/catalog/${id}/x"><div class="item-card-thumb-container"></div></a><div class="item-card-caption"><div class="item-card-name" title="${name}">${name}</div><div class="text-overflow item-card-price">${price}</div></div></div></div></li>`;
const R = (n) => `<span class="icon icon-robux-tile">◎</span><span class="text-robux-tile">${n}</span>`, OFF = '<span class="text-robux-tile">Off Sale</span>';
const page = (light) => `${head().replace("<head>", '<head><meta charset="utf-8">').replace("</style>", "ul{display:flex;align-items:flex-start;gap:16px;list-style:none;padding:20px}.item-card-price{height:20px}.cell{width:150px}.item-card-thumb-container{position:relative;width:150px;height:150px;background:#8884}.text-overflow{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}</style>").replace("#101114;color:#e6e6e6", light ? "#fff;color:#202227" : "#101114;color:#e6e6e6")}<body class="rbx-body ${light ? "light" : "dark"}-theme"><div id="content">
  <div class="catalog-search-options-filters" style="display:flex"><button>Sort</button></div><div class="catalog-results"><ul>${card(1, "Old crown", OFF)}${card(2, "On sale", R(50))}${card(3, "Never priced", OFF)}${card(4, "Old and mine", OFF)}${card(5, "Very expensive old hat", OFF)}</ul></div>
  <ul class="current-items"><li class="cell"><div class="item-card"><div class="item-card-container"><a class="item-card-link" href="/bundles/1/x">pic</a><div class="item-card-caption"><div class="item-card-price">${OFF}</div></div></div></div></li></ul></div></body></html>`;
const row = (i) => ({ ...i, name: `Item ${i.id}`, owned: i.id === 4, itemRestrictions: [], creatorTargetId: 7, ...(i.itemType === "Bundle" ? { isOffSale: true, price: 300 } : { 1: { isOffSale: true, price: 75 }, 2: { price: 50 }, 3: { isOffSale: true, price: 1 }, 4: { priceStatus: "Off Sale", price: 1250 }, 5: { isOffSale: true, price: 1234567 } }[i.id] ?? { isOffSale: true, price: 9 }) });

await run("was", { "plus.showFor": "always" }, async (b, check) => {
  let lists = 0; const all = routes(undefined, { [LIST]: async (q) => { lists++; return { json: { data: q.postDataJSON().items.map(row) } }; } });
  const p = await b.page("/catalog", page(false), all), label = (n) => p.locator(".item-card-price").nth(n), marks = p.locator(".rx-was"), tall = () => p.locator(".cell").evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().height)));
  await marks.first().waitFor(); await p.locator(".rx-own").waitFor(); await until(p, "four marks", async () => await marks.count() === 4);
  check("off sale with a price: what it was; the bundle's card is not asset 1", (await marks.allInnerTexts()).join() === "was R$ 75,was R$ 1,250,was R$ 1,234,567,was R$ 300", await marks.allInnerTexts());
  check("on sale, and Roblox's placeholder: nothing", await label(1).locator(".rx-was").count() === 0 && await label(2).locator(".rx-was").count() === 0);
  check("one request for Owned, stock and this", lists === 1, lists);
  const h = await tall(), whole = await label(4).evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight);
  check("a card whose price fits keeps its height; a long price is there to its last digit", new Set(h.slice(0, 3)).size === 1 && whole, { h, whole });
  await p.waitForTimeout(400); if (SHOTS) await p.screenshot({ path: `${SHOTS}/cards-dark.png`, clip: { x: 0, y: 0, width: 900, height: 520 } });

  await p.locator(".cell").first().evaluate((c) => { c.querySelector("a").href = "https://www.roblox.com/catalog/2/x"; });
  await until(p, "the old price goes", async () => await label(0).locator(".rx-was").count() === 0); await p.waitForTimeout(400); check("a reused card loses the old price", await label(0).locator(".rx-was").count() === 0);
  await label(3).evaluate((e) => { const n = e.cloneNode(true); n.querySelector(".rx-was").remove(); e.replaceWith(n); }); await label(3).locator(".rx-was").waitFor(); check("Roblox draws the price again: the mark is back, once", await label(3).locator(".rx-was").count() === 1);
  await b.set({ "items.previousPrice": false }); await until(p, "off", async () => await marks.count() === 0); check("off, live: nothing left", await p.locator(".rx-own").count() === 1);
  await p.close();
  await b.set({ "items.previousPrice": true, "catalog.ownedMarker": false, "catalog.leftCount": false, "discover.hide": false }); lists = 0;
  const q = await b.page("/catalog", page(true), all); await until(q, "alone too", async () => await q.locator(".rx-was").count() === 4); check("with the neighbours off: still one request", lists === 1, lists);
  await q.waitForTimeout(400); if (SHOTS) await q.screenshot({ path: `${SHOTS}/cards-light.png`, clip: { x: 0, y: 0, width: 900, height: 520 } });
});
