// The item page's newer facts with their neighbours on: previous price, attributes, when friends got the item, price marks in the history.
// See world.mjs for how to run it. Breaks if: the item's file is fetched twice or without the setting, an inventory is read before the press, a friend's name is
// readable in streamer mode, a row stands twice, or something is left after the switch.
import { load } from "../kit.mjs";
import { hat, itemPage, ME, routes, run, until } from "./world.mjs";

const SHOTS = process.env.SHOTS ?? "test/shots/items", shot = (page, name, clip) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, clip });
const XML = `<roblox version="4"><Item class="Accessory" referent="A"><Properties></Properties><Item class="Part" referent="B"><Properties></Properties><Item class="ParticleEmitter" referent="C"><Properties></Properties></Item><Item class="Sound" referent="D"><Properties></Properties></Item></Item></Item></roblox>`;
const PRICE = '<div class="price-row-container" style="padding:12px 0"><div class="price-container-text"><div>This item is not currently for sale.</div></div></div><div id="item-details">';
const LIGHT = [["#101114;color:#e6e6e6", "#fff;color:#202227"], ["dark-theme", "light-theme"]];
const { attributesIn } = await load("features/items/attributes.ts"), word = (className) => attributesIn([{ className, children: [] }])[0], SOUND = word("Sound"), PARTICLES = word("ParticleEmitter");
/** `own`: Roblox's own Attributes row is there too. `late`: its list is not drawn yet. */
const doc = ({ light = false, own = "", late = false, price = PRICE } = {}) => (light ? LIGHT : late ? [[/item-info-row-container/g, "later"]] : []).reduce((s, [a, b]) => s.replace(a, b), itemPage()).replace('<div id="item-details">', price + (own && `<div class="clearfix item-info-row-container"><div class="row-label">Attributes</div><span class="item-hold-tooltip"><span class="font-body">${own}</span></span></div>`));
const gone = { ...hat, price: 75, lowestPrice: null, isOffSale: true, priceStatus: "Off Sale", offSaleDeadline: "2025-03-04T12:00:00Z", saleLocationType: "ShopOnly" };
const rowsOf = (page) => page.locator("#item-details .item-info-row-container").evaluateAll((l) => l.map((r) => `${r.firstElementChild.textContent.trim()}: ${r.lastElementChild.textContent.trim()}`));

await run("extras", {}, async (b, check, part) => {
  await b.worker.evaluate(([me]) => chrome.storage.local.set({ "roxtra.recentItems": { [me]: [{ id: 6, type: "Asset", name: "Got cheaper", price: 70, at: 1 }, { id: 7, type: "Asset", name: "Got dearer", price: 40, at: 1 }, { id: 8, type: "Asset", name: "Left the shop", price: 60, at: 1 }, { id: 9, type: "Asset", name: "Came back", price: null, at: 1 }] } }), [ME]);
  const asked = []; b.ctx.on("request", (r) => asked.push(r.url())); const times = (re) => asked.filter((u) => re.test(u)).length;
  let slow = true;
  const more = {
    "https://catalog.roblox.com/v1/catalog/items/details": async (q) => ({ json: { data: q.postDataJSON().items.map((i) => ({ ...hat, ...i, name: `Item ${i.id}`, price: 60, lowestPrice: 60, ...(i.id === 8 ? { isOffSale: true } : {}) })) } }),
    "https://assetdelivery.roblox.com/v2/assetId/*": { locations: [{ location: "https://c0.rbxcdn.com/5" }] },
    "https://friends.roblox.com/v1/users/10/friends*": { data: [{ id: 15, name: "" }, { id: 17, name: "Amy" }, { id: 18, name: "Bo" }] },
    "https://inventory.roblox.com/v1/users/*/items/*": true,
    "https://users.roblox.com/v1/users": { data: [{ id: 15, name: "SecretFriend", displayName: "SecretFriend" }, { id: 17, name: "Amy", displayName: "Amy" }, { id: 18, name: "Bo", displayName: "Bo with a very long name indeed" }] },
    "https://inventory.roblox.com/v2/users/15/inventory/8*": { data: [{ assetId: 5, created: "2024-05-03T12:00:00Z" }], nextPageCursor: null },
    "https://inventory.roblox.com/v2/users/17/inventory/8*": async () => (slow ? (slow = false, { status: 429 }) : { json: { data: [], nextPageCursor: null } }),
    "https://inventory.roblox.com/v2/users/18/inventory/8*": async () => ({ status: 403, json: {} }),
  };
  const open = async (item, o, extra = {}) => { asked.length = 0; const got = [], page = await b.page(`/catalog/${item.id}/Blue-hat`, doc(o), routes(item, { ...more, "https://c0.rbxcdn.com/*": async (q) => { got.push(q.url()); return { body: XML }; }, ...extra })); return { page, got, card: page.locator("#rx-item") }; };

  const { page, got, card } = await open(gone);
  const was = page.locator(".rx-was-line"); await was.getByText("until").waitFor(); await page.locator("[data-rx-row=attributes]").waitFor(); await page.locator("[data-rx-row=sales]").waitFor();
  check("what it cost, and until when", /^Was R\$ 75 until .*2025/.test(await was.innerText()), await was.innerText());
  const facts = await rowsOf(page);
  check("one row each, in order, Attributes before Created", facts.map((r) => r.split(":")[0]).join() === "Attributes,Created,Updated,Sales,Description", facts);
  check("what the file says", facts[0].split(", ").length === 3 && facts[0].includes(SOUND) && facts[0].includes(PARTICLES), facts[0]);
  await card.getByRole("button", { name: "Download" }).waitFor();
  await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Download" }).click()]);
  check("Download uses the file that is already here", got.length === 1 && times(/assetdelivery/) === 1, got);
  check("the details are asked once for all parts", times(/items\/5\/details/) === 1, times(/items\/5\/details/));

  await card.getByRole("button", { name: "Check friends" }).click();
  const when = card.getByRole("button", { name: "When did they get it?" }); await when.waitFor();
  check("no inventory is read before the press", times(/\/v2\/users/) === 0);
  await when.click(); await card.getByRole("button", { name: "Go on" }).waitFor();
  check("too many: it says so and keeps what it has", await card.getByText("Roblox is limiting requests").isVisible() && await card.locator(".since li").count() === 1);
  await page.waitForTimeout(2200); await card.getByRole("button", { name: "Go on" }).click(); // the core holds a refused question back for 2 s
  await until(page, "all three friends", async () => await card.locator(".since li").count() === 3, 30_000); await until(page, "the button goes", async () => await card.getByRole("button", { name: "Go on" }).count() === 0);
  const list = (await card.locator(".since li").allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
  check("a date, not found, private", /^SecretFriend .*2024/.test(list[0]) && list[1] === "Amy date not found" && /private inventory$/.test(list[2]), list);
  check("the names are asked together", times(/users\.roblox\.com\/v1\/users$/) <= 2, times(/users\.roblox\.com\/v1\/users$/));

  await card.getByRole("button", { name: "Recently viewed" }).click();
  const line = (name) => card.locator(".rec > li", { hasText: name }).locator(".small"); await line("Got cheaper").getByText("down").waitFor();
  const lines = {}; for (const n of ["Got cheaper", "Got dearer", "Left the shop", "Came back"]) lines[n] = await line(n).innerText();
  check("the marks", /^R\$ 60 · down R\$ 10 · /.test(lines["Got cheaper"]) && /^R\$ 60 · up R\$ 20 · /.test(lines["Got dearer"]) && /^now off sale · /.test(lines["Left the shop"]) && /^R\$ 60 · back on sale · /.test(lines["Came back"]), lines);
  await page.waitForTimeout(500); await page.evaluate(() => scrollTo(0, 0)); await shot(page, "item-dark"); await card.scrollIntoViewIfNeeded(); await page.setViewportSize({ width: 1280, height: 1500 }); await page.waitForTimeout(300); await shot(page, "item-card-dark");

  await b.set({ "streamer.preset": "recording" });
  await until(page, "the names are masked", () => card.locator(".since").evaluate((e) => getComputedStyle(e).filter !== "none")); check("streamer mode hides who and when", true);
  await b.set({ "streamer.preset": "off", "items.recentChanges": false });
  await until(page, "the marks go", async () => !/down/.test(await line("Got cheaper").innerText())); check("marks off, live: only the price", /^Off sale · /.test(await line("Left the shop").innerText()), await line("Left the shop").innerText());
  await b.set({ "items.previousPrice": false, "item.attributes": false, "items.friendsOwnSince": false });
  await until(page, "they go", async () => await page.locator(".rx-was-line,[data-rx-row=attributes]").count() === 0 && await card.locator(".since").count() === 0); check("off, live: nothing is left, the neighbours stay", await page.locator("[data-rx-row=updated]").count() === 1);
  await page.close();

  await part("off from the start", async () => { const o = await open(gone); await o.page.locator("[data-rx-row=sales]").waitFor(); await o.card.getByRole("button", { name: "Download" }).waitFor(); await o.page.waitForTimeout(500); check("off: no file, no line", o.got.length === 0 && times(/assetdelivery/) === 0 && await o.page.locator(".rx-was-line,[data-rx-row=attributes]").count() === 0); await o.page.close(); });

  await part("Roblox's own Attributes row, light, neighbours off", async () => {
    await b.set({ "items.previousPrice": true, "item.attributes": true, "items.extras": false, "item.assetTools": false, "item.updatedSales": false });
    const o = await open({ ...hat, isOffSale: true, price: null }, { light: true, own: `Layered, ${SOUND}` }, { "https://catalog.roblox.com/v1/catalog/items/22/details*": { ...hat, id: 22, itemType: "Bundle", name: "Winter", isOffSale: true, price: 250 } });
    await o.page.locator(".rx-was-line").getByText("in the bundle Winter").waitFor(); check("a part of a bundle: the bundle's price, and it says so", await o.page.locator(".rx-was-line").innerText() === "Was R$ 250, in the bundle Winter", await o.page.locator(".rx-was-line").innerText());
    await o.page.getByText(`, ${PARTICLES}`).waitFor(); const now = await rowsOf(o.page);
    check("only what Roblox does not say, in Roblox's row", now[0] === `Attributes: Layered, ${SOUND}, ${PARTICLES}` && now.length === 3, now);
    await o.page.evaluate((t) => { document.querySelector("#item-details .item-hold-tooltip .font-body").firstChild.nodeValue = t; }, `${SOUND} and ${PARTICLES}`); await until(o.page, "Roblox says both itself", async () => (await rowsOf(o.page))[0] === `Attributes: ${SOUND} and ${PARTICLES}`); check("Roblox's row changes: nothing stands there twice", true);
    await o.page.waitForTimeout(400); await shot(o.page, "item-light"); await o.page.close();
  });
  await part("Roblox draws its list when the file is read", async () => { // breaks if: a row of ours comes after it and pushes the page down
    await b.set({ "item.updatedSales": true }); const o = await open(gone, { late: true }); await until(o.page, "the file", async () => o.got.length === 1); await o.page.waitForTimeout(500);
    const first = await o.page.evaluate(() => new Promise((say) => { for (const r of document.querySelectorAll(".later")) { r.classList.replace("later", "item-info-row-container"); r.parentElement.append(r); } requestAnimationFrame(() => setTimeout(() => say([...document.querySelectorAll("#item-details .row-label")].map((x) => x.textContent).join()))); }));
    check("all our rows stand in its first frame", first === "Attributes,Created,Updated,Sales,Description", first); await o.page.close();
  });
  await part("a Limited people resell", async () => { // breaks if: the late note changes the layout of Roblox's price row
    const o = await open(gone, { price: PRICE.replace("<div>This item is not currently for sale.</div>", '<div class="item-info-row-container"><div class="text-label">Best Price</div><div class="price-info row-content"><div class="item-price-value icon-text-wrapper clearfix icon-robux-price-container"><span class="text-robux-lg">900</span></div><button>Buy</button></div></div>') });
    await o.page.locator(".item-price-value > .rx-was-line").waitFor();
    const [now, before] = await o.page.evaluate(() => { const boxes = () => JSON.stringify([...document.querySelectorAll(".price-row-container, .price-row-container *:not(.rx-was-line, .rx-was-line *)")].map((e) => { const r = e.getBoundingClientRect(); return [e.className, r.x, r.y, r.width, r.height]; })), a = boxes(); document.querySelector(".rx-was-line").remove(); return [a, boxes()]; });
    check("the note moves nothing of Roblox's", now === before, { now, before }); await o.page.close();
  });
  await part("on sale", async () => { const o = await open(hat); await o.page.locator("[data-rx-row=attributes]").waitFor(); check("on sale: no previous price", await o.page.locator(".rx-was-line").count() === 0); await o.page.close(); });
});
