// The rows with arrows on a profile: Currently Wearing, friends, and the Inventory with its cards, prices and pages.
//   node build.mjs --test && RX_OUT=dist-test node test/profile/rows.browser.mjs      (SHOTS=folder: pictures)
// Breaks if: a card is cut at an edge, the end is not reached in the fewest presses, quick presses get lost, an arrow stays where there is no more, a wheel stops between two cards,
// more items take the row somewhere else, an item stands there twice, or "Try again" does not go on where it stopped.
import { asset, LOOK, profilePage, profileRoutes, put, run, THEM, until } from "./mocks.mjs";
import { shot } from "./shots.mjs";

const worn = Array.from({ length: 15 }, (_, i) => asset(3001 + i, `Hat number ${i}`, 8, "Hat")), INVENTORY = `https://inventory.roblox.com/v2/users/${THEM}/inventory*`;
const item = (n) => ({ assetId: 5000 + n, name: `Thing ${n}`, assetType: "Hat" });
const routes = (over = {}, log = []) => profileRoutes(log, { [`https://avatar.roblox.com/v1/users/${THEM}/avatar`]: { ...LOOK, bodyColors: {}, assets: worn }, ...over });

/** What stands in the row once it is still: how many whole cards, how many cut ones, the first one's number, and how far the outer two are from the edges. */
const look = (row) => row.evaluate(async (r) => {
  for (let same = 0, was = NaN; same < 12; await new Promise(requestAnimationFrame)) { same = r.scrollLeft === was ? same + 1 : 0; was = r.scrollLeft; }
  const box = r.getBoundingClientRect(), all = [...r.children].map((c) => c.getBoundingClientRect()), whole = all.filter((c) => c.left >= box.left - 1 && c.right <= box.right + 1);
  return { whole: whole.length, cut: all.filter((c) => c.right > box.left + 1 && c.left < box.right - 1).length - whole.length, first: all.indexOf(whole[0]), gaps: [whole[0].left - box.left, box.right - whole.at(-1).right].map((x) => Math.round(Math.abs(x))), of: all.length, wide: Math.round(whole[0].width) };
});
const fine = (s) => s.cut === 0 && s.gaps.every((g) => g <= 1);

await run("rows", { "profile.limiteds": false }, async (b, check, part) => {
  /** Through a row and back, one press at a time, then with two quick ones. */
  const through = async (page, name, box, cards) => {
    const row = box.locator(".rx-wr-row"), next = box.locator(".rx-next"), prev = box.locator(".rx-prev");
    await row.scrollIntoViewIfNeeded(); await next.waitFor(); let now = await look(row); const start = now, n = now.whole, most = Math.ceil((cards - n) / n);
    check(`${name}: ${n} whole cards fill the row, the left arrow is away`, fine(now) && !await prev.isVisible(), now);
    let presses = 0; while (await next.isVisible() && presses < 20) { await next.click(); presses++; now = await look(row); if (!fine(now)) break; await page.waitForTimeout(250); }
    check(`${name}: whole cards after each press, the last card after ${most}`, fine(now) && presses === most && now.first + now.whole === cards && await prev.isVisible(), [presses, now]);
    presses = 0; while (await prev.isVisible() && presses < 20) { await prev.click(); presses++; now = await look(row); if (!fine(now)) break; await page.waitForTimeout(250); }
    check(`${name}: and back to the first in as many`, fine(now) && presses === most && now.first === 0, [presses, now]);
    await next.click(); await next.click(); now = await look(row);
    check(`${name}: two quick presses are two pages`, fine(now) && now.first === Math.min(2 * n, cards - n), now);
    await prev.click(); await prev.click(); await look(row);
    const at = await next.boundingBox(), url = page.url(); // more quick presses on the spot than there are pages: the arrow goes, the card under it stays shut
    for (let i = 1; i <= most + 3; i++) { await page.mouse.move(at.x + 12, at.y + 20); await page.mouse.down({ clickCount: i }); await page.mouse.up({ clickCount: i }); await page.waitForTimeout(150); if (i === most) await look(row); }
    now = await look(row); check(`${name}: a press too many opens no card`, page.url() === url && now.first + now.whole === cards, now);
    await row.evaluate((r) => r.scrollTo({ left: 0, behavior: "instant" })); await look(row);
    return start;
  };
  for (const [width, cards] of [[1280, 6], [1000, 6], [600, 4], [390, 2]]) await part(`${width} px`, async () => {
    const page = await b.page(`/users/${THEM}/profile`, profilePage(), routes()); await page.setViewportSize({ width, height: 900 });
    await page.locator("#rx-wear .item-card").nth(14).waitFor();
    const s = await through(page, `wearing at ${width}`, page.locator("#rx-wear"), 15); check(`${cards} of about 152 px`, s.whole === cards && Math.abs(s.wide - 152) < 40, s);
    await page.locator("#rx-friends .rx-fr-tile").first().waitFor();
    if (width === 1280) {
      const row = page.locator("#rx-friends .rx-wr-row"); // it grows as you go: 20 first, 30 in all
      for (let i = 0; i < 9 && await page.locator("#rx-friends .rx-next").isVisible(); i++) { await page.locator("#rx-friends .rx-next").click(); const f = await look(row); if (!fine(f)) check("friends: a tile is cut", false, f); await page.waitForTimeout(250); }
      const f = await look(row); check("friends: whole tiles to the last one", fine(f) && f.of === 30 && f.first + f.whole === 30, f);
      const wear = page.locator("#rx-wear .rx-wr-row"); await wear.hover();
      for (const [by, card] of [[110, 1], [110, 2], [-200, 1]]) { await page.mouse.wheel(by, 0); const w = await look(wear); check(`the wheel by ${by} ends on a card`, fine(w) && Math.abs(w.first - card) <= 1, w); }
      await wear.evaluate((r) => r.scrollTo({ left: 0, behavior: "instant" })); await look(wear); await page.locator("#rx-wear .rx-next").click(); await wear.hover(); await page.mouse.wheel(-4000, 0); // back by hand within the second
      await page.waitForTimeout(250); await page.locator("#rx-wear .rx-next").click(); { const w = await look(wear); check("back by hand, then the arrow: the next page, none skipped", fine(w) && w.first === w.whole, w); }
      await page.locator("#rx-wear .rx-next").click(); await look(wear); await page.setViewportSize({ width: 800, height: 900 }); await page.waitForTimeout(400); const w = await look(wear); check("another width: still whole cards", fine(w), w);
    }
    await page.close();
  });

  await part("inventory", async () => {
    await put(b, { profileInventoryOpen: true });
    let hold = null, fail = false; const asked = [], prices = [];
    const page = await b.page(`/users/${THEM}/profile`, profilePage(), routes({
      [INVENTORY]: async (q) => { const u = new URL(q.url()), at = Number(u.searchParams.get("cursor") ?? 0); asked.push(at); if (at) await hold; if (fail) return { status: 500 }; return { json: { data: Array.from({ length: at === 50 ? 7 : 25 }, (_, i) => item(at + i - (at ? 1 : 0))), nextPageCursor: at === 50 ? null : String(at + 25) } }; }, // the last of a page comes again as the first of the next
      "https://catalog.roblox.com/v1/catalog/items/details": (q) => { const ids = JSON.parse(q.postData()).items.map((i) => i.id); if (ids[0] >= 5000) prices.push(ids.length); return { json: { data: ids.map((id) => ({ id, itemType: "Asset", ...(id % 3 ? { price: id % 100 } : { price: 0, priceStatus: "Off Sale", itemRestrictions: ["LimitedUnique"], lowestResalePrice: 12_345 }) })) } }; },
    }));
    const box = page.locator("#rx-pinv"), row = box.locator(".rx-wr-row"), cards = box.locator(".rx-pi-card"), next = box.locator(".rx-next");
    await box.scrollIntoViewIfNeeded(); await cards.nth(24).waitFor(); await box.locator(".rx-wr-limited").first().waitFor();
    check("name, price line and Limited label, as above", await cards.nth(2).locator(".item-card-price").innerText() === "2" && await cards.nth(2).locator(".icon-robux-16x16").count() === 1 && await box.locator(".rx-wr-limited").first().getAttribute("aria-label") === "Limited Unique" && (await box.innerText()).includes((12_345).toLocaleString("en")));
    check("the same card as in Currently Wearing", await page.evaluate(() => { const c = (s) => { const e = document.querySelector(s), t = getComputedStyle(e.querySelector(".item-card-name")); return [e.offsetWidth, e.querySelector(".thumbnail-2d-container").offsetHeight, t.font, getComputedStyle(e.querySelector(".item-card-price")).font].join(); }; return c("#rx-wear .item-card") === c("#rx-pinv .item-card"); }));
    check("one page and its prices, no pager", asked.join() === "0" && prices.join() === "25" && !/Previous|Page 1/.test(await box.innerText()), [asked, prices]); await shot(page, "inventory");
    let go; hold = new Promise((r) => { go = r; });
    await next.click(); await next.click(); let now = await look(row); check("two quick presses: two pages on, and the next items are asked for", fine(now) && now.first === 12 && asked.join() === "0,25", [now, asked]);
    await next.click(); await next.click(); now = await look(row); check("faster than Roblox: grey cards, the arrow never leaves the row's end early", fine(now) && await box.locator(".rx-pi-grey").count() === 6, now);
    go(); await cards.nth(48).waitFor(); const after = await look(row); check("the items come in where the grey ones stood", fine(after) && after.first === now.first, [now, after]);
    fail = true; for (let i = 0; i < 6 && !await box.getByRole("button", { name: "Try again" }).count(); i++) { await next.click(); await look(row); await page.waitForTimeout(250); }
    await box.getByText("Couldn't load this list.").waitFor(); if (await next.isVisible()) { await next.click(); await look(row); } await shot(page, "inventory-lost");
    fail = false; await box.getByRole("button", { name: "Try again" }).click(); await until(page, "the rest", async () => await cards.count() === 56);
    check("Try again goes on where it stopped, each item once", new Set(await cards.locator("a").evaluateAll((l) => l.map((a) => a.href))).size === 56 && await box.locator(".rx-pi-grey,.rx-pi-lost").count() === 0);
    for (let i = 0; i < 12 && await next.isVisible(); i++) { await next.click(); await look(row); await page.waitForTimeout(250); }
    now = await look(row); check("the very last item stands at the right edge", fine(now) && now.first + now.whole === 56, now);
    const many = prices.length; await box.locator(".rx-cats button", { hasText: "Places" }).click(); await until(page, "places", async () => (await cards.first().locator("a").getAttribute("href")) !== null && prices.length === many && asked.at(-1) === 0);
    await until(page, "its first page", async () => await cards.count() === 25); now = await look(row); check("another tab starts at its first card, without prices for what has none", now.first === 0 && fine(now) && (await cards.first().locator(".item-card-price").innerText()) === "", now);
    await page.close();
  });
});
