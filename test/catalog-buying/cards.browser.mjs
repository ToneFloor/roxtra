// Owned ticks, stock, Hide owned and the block list on the Marketplace. See world.mjs for how to run it.
// Breaks if: the features ask more than one list request together, a failed list is never asked again, a reused card keeps the old item's marks, our two buttons go with
// Roblox's filter row in a narrow window, wait there for a row that never comes, change places, or push a list down whose row is still coming, or half a "12 left" sticks out behind the buttons on a picture.
import { answers, market, put, run, stored, until, world } from "./world.mjs";

await run("cards", {}, async (b, check) => {
  const w = world(), LIST = "https://catalog.roblox.com/v1/catalog/items/details", all = answers(w); let lists = 0, broken = 0;
  await put(b, { "roxtra.hiddenGames@10": { items: {}, keywords: ["spam"], creators: [] } });
  // a narrow window: a filter icon beside the search box, and the row hidden. The row comes seconds after the first cards, as on Roblox
  const html = market().replace("}, 600)", "}, 2500)").replace("</head>", "<style>.mobile-menu-button{display:none}@media (max-width:900px){.mobile-menu-button{display:inline}.catalog-search-options-filters{display:none!important}}</style></head>").replace('<div id="content">', '$&<div class="search-bar"><button class="mobile-menu-button">Filter</button></div>').replace('id="results"', '$& class="catalog-results" style="margin:0"');
  const p = await b.page("/catalog", html, { ...all, [LIST]: async (q) => { lists++; return broken-- > 0 ? { status: 500 } : all[LIST](q); } });
  await p.setViewportSize({ width: 1600, height: 900 });
  const cell = (n) => p.locator(".cell").nth(n);
  await cell(3).locator(".rx-own").waitFor(); check("Owned on what you own", await p.locator(".rx-own").count() === 1);
  check("one request for ticks, stock and makers", lists === 1, lists);
  await until("the keyword rule", async () => !await cell(5).isVisible()); check("a blocked keyword hides its card and its cell", await cell(5).evaluate((e) => getComputedStyle(e).display === "none"));
  await put(b, { "roxtra.hiddenGames@10": { items: {}, keywords: [], creators: [] } });
  await until("it comes back", () => cell(5).isVisible()); check("the rule off, live", true);
  check("12 left", (await cell(5).locator(".rx-left").innerText()).trim() === "12 left");

  const row = p.locator(".catalog-search-options-filters"), hide = p.locator("#rx-hide-owned");
  await row.locator("#rx-hide-owned").waitFor(); await row.locator("#rx-bl-pill").waitFor(); // Roblox's row comes after the first cards
  check("both buttons are in Roblox's filter row", await row.locator("#rx-hide-owned").count() === 1 && await row.locator("#rx-bl-pill").count() === 1);
  await hide.click(); await until("owned hidden", async () => !await cell(3).isVisible()); check("Hide owned hides it and is saved", await stored(b, "roxtra.catalog.hideOwned") === true);
  await p.addInitScript(() => { window.early = 0; const look = () => { const e = document.querySelector("#rx-hide-owned,#rx-bl-pill"); if (e && !e.closest(".catalog-search-options-filters")) window.early++; requestAnimationFrame(look); }; look(); });
  await p.reload(); await until("still hidden", async () => await hide.count() && !await cell(3).isVisible()); check("also after a reload", await hide.getAttribute("aria-pressed") === "true"); check("they wait for a row that is still coming, and never push the list down first", await p.evaluate(() => window.early) === 0);
  await hide.click(); await until("owned back", () => cell(3).isVisible()); check("off again", true);

  // the pill on the picture, and the buttons that come over it when the card is pointed at
  const SHOTS = process.env.SHOTS, shot = async (name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
  await cell(5).hover(); await cell(5).locator(".add-to-cart-btn-container button").first().waitFor(); await p.waitForTimeout(500);
  const pill = await cell(5).locator(".rx-left").boundingBox(), tops = await cell(5).locator(".add-to-cart-btn-container button").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().top));
  check("the pill stands clear above the buttons", tops.length > 0 && tops.every((y) => pill.y + pill.height <= y), { pill, tops }); await shot("cards-hover"); await p.mouse.move(5, 500);
  // Roblox takes its filter row away in a narrow window: right above the results then, and back again
  const ours = (q) => q.locator("#rx-hide-owned,#rx-bl-pill").evaluateAll((l) => l.map((e) => ({ seen: e.checkVisibility(), inRow: !!e.closest(".catalog-search-options-filters"), above: e.getBoundingClientRect().bottom <= document.querySelector("#results li").getBoundingClientRect().top, x: e.getBoundingClientRect().left, y: e.getBoundingClientRect().top, id: e.id })));
  const placed = async (inRow, q = p) => { const l = await ours(q); return l.length === 2 && l.every((x) => x.seen && x.above && x.inRow === inRow); };
  await p.setViewportSize({ width: 882, height: 593 }); await until("both leave the hidden row", () => placed(false)); check("a narrow window: both right above the results", true); await p.waitForTimeout(500); await shot("cards-882");
  await p.addInitScript(() => { window.tops = []; const look = () => { const e = document.querySelector("#results"), y = e?.firstElementChild && Math.round(e.getBoundingClientRect().top); if (y) window.tops[+!!document.querySelector(".rx-filters")] = y; requestAnimationFrame(look); }; look(); }); // [the last place before the buttons, with them]
  await p.reload(); await until("narrow from the start", () => placed(false), 15_000); check("also when it opens narrow", true);
  const stood = await p.evaluate(() => window.tops); check("the results stand still when the buttons come", stood[0] > 0 && stood[0] === stood[1], stood);
  await p.setViewportSize({ width: 1366, height: 768 }); await p.reload(); await p.locator(".catalog-search-options-filters").waitFor(); await until("a laptop's window", () => placed(false)); const [m, n] = await ours(p); check("a window in which only one of them fits behind Roblox's filters: both above the results, on one line", m.y === n.y, [m, n]);
  await p.setViewportSize({ width: 1600, height: 900 }); await until("both are back in the row", () => placed(true)); check("a wide window: both in Roblox's row", true); await p.waitForTimeout(500); await shot("cards-1600");

  // a narrow window for which Roblox draws no row at all
  const q = await b.page("/catalog", html.replace(/<template id="late">[^]*?<\/script>/, ""), all); await q.setViewportSize({ width: 882, height: 593 }); await q.reload();
  await until("both above the results", () => placed(false, q)); check("narrow, and no row comes: right above the results, without the wait", true);
  await q.evaluate(() => document.querySelector("#results").insertAdjacentHTML("beforebegin", "<div>Recently viewed</div>")); // something else that also wants to be right above the list
  await b.set({ "catalog.hideOwned": false }); await until("it goes", async () => await q.locator("#rx-hide-owned").count() === 0); await b.set({ "catalog.hideOwned": true }); await until("it is back", () => placed(false, q)); await q.waitForTimeout(500);
  const [first, second] = (await ours(q)).sort((m, n) => m.x - n.x);
  check("Hide owned stands first, also when it comes last, as far in as Roblox's cards (9 px)", first.id === "rx-hide-owned" && first.y === second.y && Math.abs(first.x - 9 - await q.locator("#results").evaluate((e) => e.getBoundingClientRect().left)) < 1, { first, second });
  await q.setViewportSize({ width: 1600, height: 900 }); await q.waitForTimeout(300); // the resize is handled first, so that the row has to be noticed by itself
  await q.evaluate(() => document.querySelector("#results").insertAdjacentHTML("beforebegin", '<div class="catalog-search-options-filters" style="display:flex"><button>Sort</button></div>'));
  await until("both move into it", () => placed(true, q)); check("a row that comes later takes them in", true); await q.close(); await p.bringToFront();

  // Roblox uses a card again for another item
  await cell(3).evaluate((c) => { c.querySelector("a").href = "https://www.roblox.com/catalog/1/x"; });
  await until("the old tick goes", async () => await cell(3).locator(".rx-own").count() === 0); check("a reused card loses the old tick", true);

  await b.set({ "catalog.ownedMarker": false, "catalog.leftCount": false, "discover.hide": false });
  await until("all marks go", async () => await p.locator(".rx-own,.rx-left,#rx-hide-owned,#rx-bl-pill").count() === 0); check("all off, live: nothing is left", true);

  await b.set({ "catalog.ownedMarker": true }); await p.evaluate(() => sessionStorage.clear()); broken = 1; w.owned.add(2); lists = 0;
  await p.reload(); await cell(1).locator(".rx-own").waitFor({ timeout: 45_000 }); check("a failed list is asked again", lists >= 2, lists);
});
