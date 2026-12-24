// The Copy outfit window: what each item costs, the exact list in the confirm, buying one by one, and the stops. Every purchase is answered here.
//   node build.mjs --test && RX_OUT=dist-test node test/profile/copy.browser.mjs
// Breaks if: anything is bought without the confirm click, a changed price is paid, an unclear payment is sent again, ownership that can't be read counts
// as "not owned", closing does not stop the run, or a Limited starts ticked.
import { ME, nameOf, press, profilePage, profileRoutes, run, THEM, until } from "./mocks.mjs";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, idOf = (u) => Number(u.slice(-12));
const PROFILE = `/users/${THEM}/profile`, SHOP = { 1001: 100, 1002: 5, 1003: 8 }, CATALOG = "https://catalog.roblox.com/v1/catalog/items/details", catalog = profileRoutes()[CATALOG];

/** A shop with its own till. */
function shop(over = {}) {
  const s = { owned: new Set([1001]), robux: 1000, price: { ...SHOP }, fail: 0, slow: 0, blind: 0, late: 0, bought: [], ...over };
  const has = (id) => s.owned.has(id);
  const buy = async (q) => {
    const b = JSON.parse(q.postData()), id = idOf(b.collectibleItemId);
    s.bought.push([id, b.expectedPrice]);
    if (s.slow) await new Promise((r) => setTimeout(r, s.slow));
    if (s.fail === id) return { status: 500, json: { errors: [{ code: 0, message: "Internal" }] } };
    s.owned.add(id); if (id === 192) s.owned.add(1006);
    s.robux -= b.expectedPrice;
    return { json: { purchased: true, purchaseResult: "Purchase transaction success.", pending: false } };
  };
  s.routes = {
    [`https://inventory.roblox.com/v1/users/${ME}/items/*`]: (q) => { const id = Number(/(\d+)\/is-owned/.exec(q.url())[1]); return s.blind === id ? { status: 500 } : { json: has(id) }; },
    [`https://economy.roblox.com/v1/users/${ME}/currency`]: async () => { if (s.late && s.bought.length === s.late) await new Promise((r) => setTimeout(r, 3000)); return { json: { robux: s.robux } }; },
    [CATALOG]: (q) => ({ json: { data: catalog(q).json.data.map((i) => i.itemType === "Asset" && i.id in s.price ? { ...i, price: s.price[i.id] } : i) } }),
    "https://economy.roblox.com/v2/assets/*/details": (q) => { const id = Number(/assets\/(\d+)/.exec(q.url())[1]), sale = id in s.price; return { json: { AssetId: id, TargetId: id, ProductId: 9000 + id, Name: nameOf(id), AssetTypeId: 8, Creator: { Id: 1, Name: "Roblox", CreatorType: "User", CreatorTargetId: 1 },
      PriceInRobux: s.price[id] ?? 0, IsForSale: sale, IsPublicDomain: false, IsLimited: id === 1004, IsLimitedUnique: false, SaleLocation: { SaleLocationType: 5 }, CollectibleItemId: uuid(id), CollectibleProductId: uuid(5000 + id), CollectiblesItemDetails: { IsLimited: id === 1004 } } }; },
    "https://catalog.roblox.com/v1/assets/*/bundles*": (q) => ({ json: { data: /assets\/1006\//.test(q.url()) ? [{ id: 192, name: "Korblox Deathspeaker", bundleType: "BodyParts", items: [{ id: 1006, type: "Asset" }, { id: 555, type: "UserOutfit" }] }] : [] } }),
    "https://catalog.roblox.com/v1/bundles/192/details": { id: 192, name: "Korblox Deathspeaker", bundleType: "BodyParts", creator: { id: 1, name: "Roblox", type: "User" }, product: { id: 4220, isForSale: true, priceInRobux: 170, isFree: false },
      collectibleItemDetail: { collectibleItemId: uuid(192), collectibleProductId: uuid(1192), price: 170, saleLocation: { saleLocationType: "ShopAndAllExperiences", saleLocationTypeId: 5 }, saleStatus: "OnSale", collectibleItemType: "NonLimited" } },
    "https://apis.roblox.com/marketplace-sales/v1/item/*/resellers*": { data: [{ price: 25000, collectibleProductId: uuid(6004), collectibleItemInstanceId: uuid(7004), seller: { sellerId: 77, sellerType: "User", name: "seller" } }] },
    "https://apis.roblox.com/marketplace-sales/v1/item/*/purchase-item": buy,
    "https://apis.roblox.com/marketplace-sales/v1/item/*/purchase-resale": buy,
  };
  return s;
}

await run("copy outfit", {}, async (b, check, part) => {
  const open = async (s) => {
    const page = await b.page(PROFILE, profilePage(), profileRoutes([], s.routes));
    await press(page.locator('[data-rx="copy-outfit"]')); // it fades in, and a press before that does not count
    await page.locator('[data-rx="co-buy"]').waitFor();
    return page;
  };
  const ready = (page) => until(page, "the plan is ready", async () => /R\$/.test(await page.locator('[data-rx="co-buy"]').innerText()) && await page.locator('[data-rx="co-buy"]').isEnabled());
  const chip = (page, key) => page.locator(`[data-key="${key}"] .rx-co-st`).innerText();
  const state = (page, key) => page.locator(`[data-key="${key}"] .rx-co-st`).getAttribute("data-s");
  /** The button names how many and what they cost together. */
  const offers = async (page, n, sum) => new RegExp(`\\b${n}\\b.*R\\$ ${sum}$`).test(await page.locator('[data-rx="co-buy"]').innerText());
  /** The confirm's button that says yes: the last one. */
  const yes = (page) => page.getByRole("alertdialog").getByRole("button").last();
  const said = (page, words) => page.locator(".cp-said", { hasText: words }).waitFor();

  const buy = (page) => press(page.locator('[data-rx="co-buy"]'));
  /** A shop of its own for each part: no payment or turn of the part before is left in ROXTRA's record. */
  const scene = (name, go) => part(name, async () => {
    await b.worker.evaluate(() => Promise.all([chrome.storage.local.remove("mcp.jobs"), chrome.storage.session.remove(["rx.buyRun", "rx.buySent"])]));
    await go();
  });

  // what it says
  await scene("what it says and buys", async () => {
  const s = shop(), page = await open(s);
  await ready(page);
  check("owned, shop price, resale, off sale and the bundle that brings the torso", (await state(page, "Asset:1001")) === "owned" && /^R\$ 5/.test(await chip(page, "Asset:1002")) && (await state(page, "Asset:1004")) === "limited" && /R\$ 25,000/.test(await chip(page, "Asset:1004"))
    && (await state(page, "Asset:1005")) === "offsale" && (await state(page, "Asset:1006")) === "inbundle" && /^R\$ 170/.test(await chip(page, "Bundle:192")));
  check("the plan is the shop items; the Limited is not ticked", await offers(page, 3, "183"), await page.locator('[data-rx="co-buy"]').innerText());
  await page.locator('[data-key="Bundle:192"] [role="checkbox"]').click();
  await until(page, "unticked: two left", () => offers(page, 2, "13"));

  // no press by a person, no purchase
  await page.locator('[data-rx="co-buy"]').evaluate((e) => e.click());
  await page.waitForTimeout(400);
  check("a script's click opens nothing", await page.locator('[data-rx="co-pick"]').count() === 0 && s.bought.length === 0);
  await buy(page);
  await page.locator('[data-rx="co-pick"]').waitFor();
  check("the confirm lists exactly what is bought", (await page.locator('[data-rx="co-pick"] li').count()) === 2 && s.bought.length === 0);
  await page.keyboard.press("Escape");
  await page.locator('[data-rx="co-pick"]').waitFor({ state: "detached" });
  check("Escape buys nothing and leaves the window", s.bought.length === 0 && await page.locator('[data-rx="co-buy"]').isVisible());

  await buy(page); await press(yes(page));
  await said(page, "Bought 2 of 2.");
  check("bought once each, at the shown price", JSON.stringify(s.bought) === "[[1002,5],[1003,8]]", s.bought);
  check("the lines say so", /^Bought\b.*R\$ 5$/.test(await chip(page, "Asset:1002")) && await page.locator('[data-rx="co-totals"]').innerText().then((t) => t.includes("R$ 987")));
  });

  // the price went up after the window was drawn
  await scene("the price went up", async () => {
  const up = shop(), dear = await open(up);
  await ready(dear); up.price[1002] = 500;
  await buy(dear); await press(yes(dear));
  await said(dear, /R\$ 5\D+R\$ 500/);
  check("a changed price is never paid, and nothing after it is sent", up.bought.length === 0);
  await until(dear, "the next yes is about the new price (break: the old one stays, and every yes fails)", () => offers(dear, 3, "678"));
  });

  // no clear answer: this item is locked, here and in a new window
  await scene("no clear answer", async () => {
  const lost = shop({ fail: 1002 }), first = await open(lost);
  await ready(first); await buy(first); await press(yes(first));
  await said(first, "Bought 0 of 3.");
  check("it stops at the unclear one", lost.bought.length === 1 && (await chip(first, "Asset:1002")) === "Check your inventory", lost.bought);
  await first.close();
  const again = await open(lost);
  await until(again, "still locked after a reload", async () => (await chip(again, "Asset:1002")) === "Check your inventory");
  await until(again, "it is not in the plan", () => offers(again, 2, "178"));
  check("an unclear payment is not offered again", await again.locator('[data-key="Asset:1002"] [role="checkbox"]').count() === 0 && lost.bought.length === 1);
  });

  // the same for a Limited: the record has its resale under another name
  await scene("no clear answer for a Limited", async () => {
  const lost = shop({ fail: 1004, robux: 30000, owned: new Set([1001, 1002, 1003, 1006]) }), first = await open(lost), box = (page) => page.locator('[data-key="Asset:1004"] [role="checkbox"]');
  await box(first).click(); await ready(first); await buy(first); await press(yes(first));
  await press(first.getByRole("alertdialog").filter({ has: first.locator('[data-rx="co-big"]') }).getByRole("button").last()); // more than the limit
  await said(first, "Bought 0 of 1.");
  await first.close();
  const again = await open(lost);
  await until(again, "a Limited is still locked after a reload", async () => (await chip(again, "Asset:1004")) === "Check your inventory");
  check("its resale is not offered again", await box(again).count() === 0 && lost.bought.length === 1, lost.bought);
  });

  // Roblox still says "not owned" right after the purchase
  await scene("Roblox is behind", async () => {
  const late = shop(), old = await open(late); await ready(old);
  const tab = await open(late); await ready(tab);
  await buy(tab); await press(yes(tab)); await said(tab, "Bought 3 of 3.");
  late.owned = new Set([1001]);
  await old.bringToFront(); await buy(old); await press(yes(old)); await said(old, "You already had 3.");
  check("a second tab that still lists them sends nothing", late.bought.length === 3, late.bought);
  await old.close(); await tab.close();
  const again = await open(late);
  await until(again, "owned after a reload", async () => (await state(again, "Asset:1002")) === "owned" && (await state(again, "Bundle:192")) === "owned");
  check("bought a moment ago: not offered again after a reload", await again.locator('[data-rx="co-buy"]').isDisabled() && (await state(again, "Asset:1006")) === "owned" && late.bought.length === 3, await again.locator('[data-rx="co-buy"]').innerText());
  });

  // closing during a purchase
  await scene("closing during a purchase", async () => {
  const slow = shop({ slow: 1500 }), shut = await open(slow);
  await ready(shut); await buy(shut); await press(yes(shut));
  await until(shut, "the first one is sent", () => slow.bought.length === 1);
  await shut.keyboard.press("Escape");
  await shut.getByText(/stopping/i).waitFor();
  await shut.waitForTimeout(3000);
  check("closing stops the run before the next item", slow.bought.length === 1, slow.bought);
  });
  // closed after the last purchase, before the new balance came. Breaks if nobody says how it ended
  await scene("closing while the balance is read", async () => {
  const till = shop({ late: 3 }), done = await open(till);
  await ready(done); await buy(done); await press(yes(done));
  await until(done, "all three are sent", () => till.bought.length === 3);
  await done.locator('[data-rx="co-stop"]').waitFor({ state: "hidden" });
  await done.keyboard.press("Escape");
  await done.getByRole("region", { name: "Messages from ROXTRA" }).getByText("Bought 3 of 3.").waitFor(); // the panel, still fading out, says it too
  check("closed before the balance came: it is still said how it ended", till.bought.length === 3);
  });

  // can't tell what is owned
  await scene("ownership can't be read", async () => {
  const blind = shop({ blind: 1003 }), dark = await open(blind);
  await dark.locator(".cp-hint", { hasText: "Cargo Pants" }).waitFor();
  check("unknown ownership: not in the plan, and wearing waits", await offers(dark, 2, "175") && await dark.locator('[data-rx="co-wear"]').isDisabled() && blind.bought.length === 0, await dark.locator('[data-rx="co-buy"]').innerText());
  });

  // the "..." menu
  await scene("the menu", async () => {
  const menu = await b.page(PROFILE, profilePage(), profileRoutes([], shop().routes));
  await menu.locator('[data-rx="copy-outfit"]').waitFor();
  await menu.locator("#user-profile-header-contextual-menu-button").click();
  await menu.locator('[data-rx="co-item"]').click();
  await menu.locator('[data-rx="co-buy"]').waitFor();
  check("the menu line opens the same window, once", await menu.locator('[data-rx="co-buy"]').count() === 1);
  });
});
