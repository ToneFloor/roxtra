// Owned ticks, stock, Hide owned and the block list on the Marketplace. See world.mjs for how to run it.
// Breaks if: the features ask more than one list request together, a failed list is never asked again, or a reused card keeps the old item's marks.
import { answers, market, put, run, stored, until, world } from "./world.mjs";

await run("cards", {}, async (b, check) => {
  const w = world(), LIST = "https://catalog.roblox.com/v1/catalog/items/details", all = answers(w); let lists = 0, broken = 0;
  await put(b, { "roxtra.hiddenGames@10": { items: {}, keywords: ["spam"], creators: [] } });
  const p = await b.page("/catalog", market(), { ...all, [LIST]: async (q) => { lists++; return broken-- > 0 ? { status: 500 } : all[LIST](q); } });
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
  await p.reload(); await until("still hidden", async () => await hide.count() && !await cell(3).isVisible()); check("also after a reload", await hide.getAttribute("aria-pressed") === "true");
  await hide.click(); await until("owned back", () => cell(3).isVisible()); check("off again", true);

  // Roblox uses a card again for another item
  await cell(3).evaluate((c) => { c.querySelector("a").href = "https://www.roblox.com/catalog/1/x"; });
  await until("the old tick goes", async () => await cell(3).locator(".rx-own").count() === 0); check("a reused card loses the old tick", true);

  await b.set({ "catalog.ownedMarker": false, "catalog.leftCount": false, "discover.hide": false });
  await until("all marks go", async () => await p.locator(".rx-own,.rx-left,#rx-hide-owned,#rx-bl-pill").count() === 0); check("all off, live: nothing is left", true);

  await b.set({ "catalog.ownedMarker": true }); await p.evaluate(() => sessionStorage.clear()); broken = 1; w.owned.add(2); lists = 0;
  await p.reload(); await cell(1).locator(".rx-own").waitFor({ timeout: 45_000 }); check("a failed list is asked again", lists >= 2, lists);
});
