// The ROXTRA card, its facts, the history, friends, and Roblox's own info rows. See world.mjs for how to run it.
// Breaks if: a setting needs a reload, a lookup runs before its press, a friend's name is readable in streamer mode, the history of another account
// changes, or a fact is wrong.
import { isDeepStrictEqual } from "node:util";
import { hasFocus } from "./old.mjs";
import { hat, itemPage, ME, rows, routes, run, stored, until } from "./world.mjs";

const KEY = "roxtra.recentItems", other = [{ id: 9, type: "Asset", name: "Theirs", price: 1, at: 1 }];
await run("card", {}, async (b, check, part) => {
  await b.worker.evaluate(([k, v]) => chrome.storage.local.set({ [k]: v }), [KEY, { [ME]: [{ id: 6, type: "Asset", name: "Old hat", price: 70, at: 1 }], 77: other }]);
  const asked = []; b.ctx.on("request", (r) => asked.push(r.url()));
  const item = { ...hat, owned: true, offSaleDeadline: new Date(Date.now() + 2 * 86_400_000 + 60_000).toISOString(), saleLocation: { universeIds: [55] } };
  const page = await b.page("/catalog/5/Blue-hat", itemPage(), routes(item)), card = page.locator("#rx-item");
  await card.getByText("R$ 30 above the floor").waitFor(); await card.getByText("Hat shop").waitFor(); await card.getByText("Winter").waitFor();
  const text = async () => (await card.locator(".facts").first().innerText()).replace(/\s+/g, " ");
  for (const words of ["R$ 70", "R$ 30 above the floor", "Leaves sale in", "Price (you own this)"]) check(words, (await text()).includes(words), await text());
  check("an ordinary item can't be sold again: no You receive", await card.getByText("You receive").count() === 0);
  check("a late fact looks like the others", await until(page, "bold", () => card.locator(".fact", { hasText: "above the floor" }).locator(".v").last().evaluate((e) => getComputedStyle(e).fontWeight === "600"), 2000));
  check("friends and inventory wait for a press", !asked.some((u) => /friends\.roblox|inventory/.test(u)), asked);
  check("an ordinary item asks for no sales history", !asked.some((u) => u.includes("resale-data")), asked);
  check("the rows and their order", JSON.stringify(await rows(page)) === JSON.stringify(["Details", "File", "History"]), await rows(page));

  // friends
  await card.getByRole("button", { name: "Check friends" }).click();
  await card.getByText("1 friend owns this").waitFor();
  const name = card.getByText("SecretFriend");
  check("a missing name is looked up; the private inventory is counted", await name.isVisible() && (await text()).includes("1 has a private inventory."), await text());
  check("without streamer mode the name is readable", await name.evaluate((e) => getComputedStyle(e.closest("[data-rx-private=friends]")).filter) === "none");
  await b.set({ "streamer.preset": "recording" });
  await until(page, "the name is masked", () => name.evaluate((e) => getComputedStyle(e.closest("[data-rx-private=friends]")).filter !== "none"));
  check("streamer mode hides friends' names, live", true);
  await b.set({ "streamer.preset": "off" });
  await card.getByRole("button", { name: "When did I get it?" }).click();
  const since = card.locator(".fact", { hasText: "Owned since" }); await since.getByText(/ago\. Last equipped 3d ago/).waitFor(); check("owned since, as a fact like the others", await since.locator(".v").last().evaluate((e) => getComputedStyle(e).fontWeight === "600" && /^Owned since [^()]+$/.test(e.textContent)));

  // history
  await card.getByRole("button", { name: "Recently viewed" }).click();
  await card.getByText(/R\$ 60 · down R\$ 10/).waitFor();
  const mine = (await stored(b, KEY))[ME];
  check("this visit is first, with its price", mine[0].id === 5 && mine[0].price === 100 && mine.length === 2, mine);
  await card.locator("li", { hasText: "Old hat" }).getByRole("button", { name: "Remove from the list" }).click();
  await until(page, "removed", async () => (await stored(b, KEY))[ME].length === 1);
  { const now = (await stored(b, KEY))[77]; check("another account's list is untouched", isDeepStrictEqual(now, other), now); }

  // Roblox's own rows
  const info = await page.locator("#item-details .item-info-row-container").evaluateAll((l) => l.map((r) => r.firstElementChild.textContent.trim()));
  check("Updated and Sales follow Created", info.join() === "Created,Updated,Sales,Description", info);
  check("the exact time is on Created", await page.locator("#item-details .item-info-row-container span").first().getAttribute("title") !== null);

  // settings, live
  await b.set({ "items.ownedPrice": false }); await until(page, "the price goes", async () => !(await text()).includes("Price (you own this)")); check("one fact off, live", true);
  await b.set({ "items.recent": false }); await until(page, "the history goes", async () => !(await rows(page)).includes("History")); check("the history off, live", true);
  await b.set({ "items.extras": false }); await until(page, "the details go", async () => (await rows(page)).join() === "File");
  await page.evaluate(() => document.querySelector("#item-details-container").insertAdjacentHTML("afterend", '<div id="asset-resale-data-container"><div id="price-chart">chart</div><div><h2>Resellers</h2></div></div>'));
  await until(page, "it moves", () => page.evaluate(() => document.querySelector("#rx-item").previousElementSibling?.id === "price-chart")); check("the first row's feature off: the card stays for the other one, and still moves to a chart that comes late", true);
  await b.set({ "item.assetTools": false, "item.updatedSales": false });
  await until(page, "the card goes", async () => await page.locator("#rx-item,#rx-item-tools,[data-rx-row]").count() === 0); check("all off, live: nothing is left", true);
  await b.set({ "items.extras": true, "items.ownedPrice": true }); await card.getByText("Price (you own this)").waitFor(); check("on again, without a reload", true);
  await page.close();

  const out = await b.page("/catalog/5/Blue-hat", itemPage({ me: null }), routes()), c2 = out.locator("#rx-item");
  await c2.getByText("Winter").waitFor();
  check("signed out: no friends, no history, no owned", await c2.getByText(/friends own|Recently viewed|You own this/).count() === 0);
  check("signed out: nothing is written", (await stored(b, KEY))[ME].length === 1);
  await out.setViewportSize({ width: 360, height: 800 });
  await until(out, "it fits, once the kit's fade is over", () => c2.evaluate((e) => e.getBoundingClientRect().right <= innerWidth && e.scrollWidth <= e.clientWidth), 2000); check("fits a phone", true);
  await out.close();

  const bundle = { id: 7, itemType: "Bundle", name: "Look", bundleType: 1, price: 250, lowestPrice: 250, bundledItems: [{ id: 1, type: "Asset", name: "Arm", assetType: 28 }, { id: 2, type: "UserOutfit", name: "Look" }] };
  const p3 = await b.page("/bundles/7/Look", itemPage(), routes(bundle)), c3 = p3.locator("#rx-item");
  const partsHead = c3.locator(".split .k-ds > button"); check("bundle: the heading counts its items", /\b2\b/.test(await partsHead.innerText())); await partsHead.click();
  check("bundle: its items with their ids", await c3.getByRole("link", { name: "Arm" }).getAttribute("href") === "/catalog/1");
  check("bundle: no file row", !(await rows(p3)).includes("File"), await rows(p3));

  await p3.close();

  await part("a clear no, and half an answer", async () => { // breaks when a 404 turns into "Couldn't load this.", or a known date is lost or has no new try
    const no = async () => ({ status: 404, json: { errors: [] } }), half = await b.page("/catalog/5/Blue-hat", itemPage(), routes({ ...hat, owned: true }, { "https://itemconfiguration.roblox.com/v1/items/price-floor*": no,
      "https://avatar.roblox.com/v1/avatar-inventory*": async (q) => (q.url().includes("recentAdded") ? { json: { avatarInventoryItems: [{ itemId: 5, acquisitionTime: "2020-01-05T12:00:00Z" }] } } : no()) })), c = half.locator("#rx-item");
    await c.getByText("Price (you own this)").waitFor(); await until(half, "the floor leaves", async () => await c.getByText("Price floor").count() === 0); check("a clear no: the fact leaves its place", await c.getByText("Couldn't load this.").count() === 0);
    await c.getByRole("button", { name: "When did I get it?" }).click(); await c.getByText(/^Owned since .*2020/).waitFor(); check("the date stays, with a new try for the rest", await c.getByRole("button", { name: "Try again" }).isVisible()); await half.close();
  });

  await part("bought with Roblox's own button", async () => { // breaks when the card keeps saying what it read before
    let owned = false; const shop = await b.page("/catalog/5/Blue-hat", itemPage(), routes(undefined, { "https://catalog.roblox.com/v1/catalog/items/5/details*": async () => ({ json: { ...hat, owned } }) })), c = shop.locator("#rx-item"), mine = c.getByText("You own this", { exact: true });
    await c.getByText("R$ 30 above the floor").waitFor(); check("not yours yet", await mine.count() === 0);
    owned = true; await shop.evaluate(() => dispatchEvent(new CustomEvent("navigation-update-user-currency"))); await mine.waitFor({ timeout: 8000 }); check("Roblox announces the new balance: it is yours, without a reload", true);
    await shop.close();
  });

  await part("Roblox's price chart that never loads", async () => { // breaks when the card stays away with it, or comes before the chart had its time and then jumps
    const spins = await b.page("/catalog/5/Blue-hat", itemPage({ limited: true }).replace('<div id="price-chart" style="height:200px">chart</div>', '<div class="price-chart-spinner" style="height:24px"></div>').replace('<div id="item-details">', '<div id="item-info-container-frontend"></div><div id="item-details">'), routes(item)), c = spins.locator("#rx-item");
    const seen = () => c.evaluate((e) => getComputedStyle(e).visibility === "visible"); await c.waitFor({ state: "attached" }); await spins.waitForTimeout(1500); check("the card waits while Roblox still draws", !await seen());
    const from = await spins.evaluate(() => { document.querySelector("#item-info-container-frontend").append(document.createElement("p")); return Date.now(); }); await until(spins, "the card without the chart", seen);
    const took = await spins.evaluate((t) => Date.now() - t, from); check("5 s after Roblox's facts it comes without the chart", took > 4500 && took < 8000, took); await spins.close();
  });

  await part("a name that Roblox draws late", async () => {
    await b.set({ "items.recent": true }); // switched off further up
    const late = await b.page("/catalog/8/Late-hat", itemPage().replace("<h1>Blue hat</h1>", ""), routes({ ...hat, id: 8, name: "Late hat" }, { "https://catalog.roblox.com/v1/assets/8/bundles*": { data: [] } })), c4 = late.locator("#rx-item"), names = () => c4.locator(".rec > li a").allTextContents();
    await c4.getByRole("button", { name: "Recently viewed" }).click();
    const keep = c4.locator("li", { hasText: "Blue hat" }).getByRole("button", { name: "Remove from the list" }).first(); await keep.waitFor(); await keep.focus();
    check("the list opens before this visit is saved", !(await names()).includes("Late hat"), await names());
    await late.evaluate(() => document.querySelector(".item-details-name-row").insertAdjacentHTML("afterbegin", "<h1>Late hat</h1>"));
    await until(late, "the visit joins the open list", async () => (await names())[0] === "Late hat");
    check("a late visit joins the open list, first and once; the focus stays", (await names()).filter((n) => n === "Late hat").length === 1 && await hasFocus(keep), await names());
    await late.close();
  });
});
