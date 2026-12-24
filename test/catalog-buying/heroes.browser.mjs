// Featured collections above the Marketplace, with Recently viewed, Owned and the block list on. See world.mjs for how to run it.
// Breaks if: the results move when the banner arrives, it folds away on the front page, it shows on a category or stays while something is filtered, a blocked item is shown, or it asks Roblox without the setting.
import { answers, ME, put, run, until, world } from "./world.mjs";

const SHOTS = process.env.SHOTS ?? "test/shots/items", WIDGETS = "https://apis.roblox.com/marketplace-widgets/v1/widgets*", LIST = "https://catalog.roblox.com/v1/catalog/items/details", DAY = 86_400_000;
const image = (id) => ({ backgroundLayers: { default: [{ type: "ImageBackground", resourceIdentifier: { default: `rbxassetid://${id}` } }] } });
const unit = (localizedTitle, ids, more = {}) => ({ type: "HeroUnitWidget", template: { localizedTitle, localizedDescription: "Warm coats, bright scarves and a hat or two for the longest nights of the year.", availableUntil: new Date(Date.now() + 3 * DAY + 3_700_000).toISOString(), ...more }, content: ids.map((id) => ({ id, type: id === 304 ? "Bundle" : "Asset" })) });
const TWO = { widgets: { a: unit("Winter Collection", [301, 302, 303, 304, 305, 306, 307, 308, 309], { widgetStyle: image(555) }), b: unit("Quiet Classics", [310, 311], { availableUntil: undefined }) } };
const ALL = "tZsUsd2BqGViQrJ9Vs3Wah";
// as on the real page: Roblox writes its own two values into the address a second later, and marks the button of a chosen category after that
const html = (light, all = ALL) => `<!doctype html><html><head><title>Marketplace</title><meta name="user-data" data-userid="${ME}" data-name="Tester"><meta name="csrf-token" data-token="t"><style>body{margin:0;font:14px sans-serif;background:${light ? "#fff;color:#202227" : "#121215;color:#f7f7f8"}}#content{width:970px;max-width:100%;margin:0 auto;padding-top:16px}</style></head>
<body class="rbx-body ${light ? "light" : "dark"}-theme"><div id="content"><div class="catalog-search-options-top-bar"><button class="filter-select">Clothing</button></div></div>
<script>setTimeout(()=>{const r=document.createElement("div");r.className="catalog-results";r.innerHTML='<h2>All items</h2><div style="height:600px;background:#8882"></div>';document.querySelector("#content").append(r);
let y=null;window.moves=0;window.at=()=>document.querySelector('#rx-hero')?.getBoundingClientRect().bottom??-1;const go=()=>{const t=at();if(y!==null&&Math.abs(t-y)>1)moves++;y=t;requestAnimationFrame(go)};requestAnimationFrame(()=>requestAnimationFrame(go))},400);
setTimeout(()=>{const q=new URLSearchParams(location.search),part=q.has("Category");q.delete("Category");q.set("taxonomy",part?"5G3bZScC9Hxp2D2EUtGSNm":"${all}");q.set("salesTypeFilter","1");history.replaceState({},"","?"+q);
if(part)setTimeout(()=>document.querySelector(".filter-select").classList.add("selected"),600)},1400)</script></body></html>`;
const svg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="432"><rect width="768" height="432" fill="${c}"/><circle cx="600" cy="90" r="160" fill="#7fb4e6"/><circle cx="120" cy="380" r="200" fill="#26527d"/></svg>`;

await run("heroes", { "catalog.heroUnits": true }, async (b, check, step) => {
  await put(b, { "roxtra.hiddenGames@10": { items: {}, keywords: ["spam"], creators: [] }, "roxtra.recentItems": { [ME]: [{ id: 1, type: "Asset", name: "Seen", price: 5, at: 1 }] } });
  let asked = 0, lists = 0, wait = null; const all = { ...answers(world()), [WIDGETS]: async () => { asked++; await wait; return { json: TWO }; },
    [LIST]: async (q) => { lists++; return { json: { data: q.postDataJSON().items.map((i) => ({ ...i, name: i.id === 303 ? "Spam hat" : i.id === 302 ? "A coat with a rather long name" : `Item ${i.id}`, price: i.id === 305 ? 0 : 120, owned: i.id === 306, creatorTargetId: 7 })) } }; },
    "https://thumbnails.roblox.com/*": async (q) => { const u = new URL(q.url()), ids = [...u.searchParams].find(([k]) => /Ids$/.test(k))[1].split(",").map(Number); return { json: { data: ids.map((targetId) => ({ targetId, state: "Completed", imageUrl: `https://tr.rbxcdn.com/${targetId}` })) } }; } };
  const open = async (light, at = "/catalog", id) => { const p = await b.page(at, html(light, id), all); await p.route("https://tr.rbxcdn.com/**", (r) => r.fulfill({ contentType: "image/svg+xml", body: svg(r.request().url().endsWith("/555") ? "#3b7dbd" : "#c98b4a") })); return p; };

  let go; wait = new Promise((r) => { go = r; });
  const p = await open(false), hero = p.locator("#rx-hero"), items = hero.locator(".items article"); await p.waitForFunction(() => window.at && window.at() > 200);
  const before = await p.evaluate(() => at()); go(); await items.first().waitFor(); await p.waitForFunction(() => location.search); await p.waitForTimeout(700);
  check("its height is there with the results and never changes, also when Roblox adds its values to the address (Recently viewed, below it, comes later by itself)", before > 0 && await p.evaluate(() => moves) === 0 && Math.abs(before - await p.evaluate(() => at())) < 1, [before, await p.evaluate(() => [at(), moves])]);
  const say = (await hero.locator(".hero").innerText()).replace(/\s+/g, " ");
  check("title, words, end, items", /Winter Collection/.test(say) && /Ends in 3 days/.test(say) && /Item 301 R\$ 120/.test(say), say);
  check("a blocked item is not in it", !/Spam/.test(say) && await items.count() === 8, await items.count());
  check("Free, and Owned instead of a price", /Item 305 Free/.test(say) && /Item 306 Owned/.test(say), say);
  check("a bundle links to its own page", await hero.getByRole("link", { name: "Item 304" }).getAttribute("href") === "/bundles/304/Item-304");
  check("one request for all names and prices", lists <= 2, lists);
  const order = await p.evaluate(() => [...document.querySelector("#content").children].map((e) => e.id || e.className));
  check("one place: the banner, Recently viewed, the results", order.indexOf("rx-hero") < order.indexOf("rx-recent") && order.indexOf("rx-recent") + 1 === order.indexOf("catalog-results"), order);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/hero-dark.png` });
  await hero.getByRole("button", { name: "Next collection" }).click(); await hero.getByText("Quiet Classics").waitFor(); check("the next one, in the same space", await hero.getByText("2 of 2").isVisible() && !/Ends in/.test(await hero.locator(".hero").last().innerText())); await p.waitForTimeout(400);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/hero-second-dark.png` });

  await p.evaluate(() => document.querySelector(".filter-select").classList.add("selected")); await until("it folds away", () => hero.evaluate((e) => e.hidden)); check("a filter folds it away", true);
  await p.evaluate(() => document.querySelector(".filter-select").classList.remove("selected")); await until("it is back", () => hero.evaluate((e) => !e.hidden)); check("without the filter it is back, not asked again", asked === 1, asked);
  await p.evaluate(() => history.pushState({}, "", "/catalog?Keyword=hat")); await until("a search folds it", () => hero.evaluate((e) => e.hidden)); check("a search folds it away", true);
  await p.close();

  await step("light, narrow", async () => { const q = await open(true); await q.locator("#rx-hero .items article").first().waitFor(); await q.waitForTimeout(600); if (SHOTS) await q.screenshot({ path: `${SHOTS}/hero-light.png` });
    await q.setViewportSize({ width: 390, height: 800 }); await q.waitForTimeout(300); check("fits a phone", await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (SHOTS) await q.screenshot({ path: `${SHOTS}/hero-phone-light.png` }); await q.close(); });
  await step("opened with a search", async () => { asked = 0; const q = await open(false, "/catalog?Keyword=hat"); await q.waitForFunction(() => location.search.includes("taxonomy")); await q.waitForTimeout(500); check("a search asks nothing and shows nothing", asked === 0 && !await q.locator("#rx-hero").isVisible(), asked); await q.close(); });
  await step("opened with a category", async () => { asked = 0; const q = await open(false, "/catalog?Category=3"); await q.locator(".filter-select.selected").waitFor(); await q.waitForTimeout(500); const moved = await q.evaluate(() => moves); check("a category asks nothing and never shows it, also while its button is not marked yet", asked === 0 && moved === 0, [asked, moved]); await q.close(); });
  for (const [what, ...at] of [["a reload, with Roblox's values in the address", `/catalog?taxonomy=${ALL}&salesTypeFilter=1`], ["\"All\" got another id", "/catalog", "another"]]) await step(what, async () => { const q = await open(false, ...at); await q.waitForFunction(() => window.at && location.search); await q.waitForTimeout(500); check(`${what}: it shows`, await q.locator("#rx-hero").isVisible()); await q.close(); });
  await step("nothing featured", async () => { const q = await b.page("/catalog", html(false), { ...all, [WIDGETS]: async () => ({ status: 401, json: {} }) }); await q.waitForFunction(() => window.at); await until("it goes", async () => await q.locator("#rx-hero").count() === 0); check("Roblox refuses: the space closes", true); await q.close(); });
  await b.set({ "catalog.heroUnits": false }); await step("off", async () => { asked = 0; const q = await open(false); await q.waitForFunction(() => window.at); await q.waitForTimeout(500); check("off: nothing asked", asked === 0 && await q.locator("#rx-hero").count() === 0); await q.close(); });
});
