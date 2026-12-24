// The inventory and favorites panel. See world.mjs for how to run it.
// Breaks if: a hidden item is lost, shows for another account or can't be had back at once, "Load more" stands at the end of a list, a favorite is removed without the confirm or twice, off sale reads as free, or a private
// inventory looks empty, or the totals stay on RAP for as long as the window is open because Rolimons was away for a moment.
import { answer, html, ME, run, stored, until, usual } from "./world.mjs";

const iso = (d) => `${d}T12:00:00.000Z`, things = [[101, "Zeta Hat", "2026-06-01", 100], [102, "alpha Cap", "2026-05-01", 50], [104, "Beta Red", "2024-03-01", null], [108, "Eta Free", "2020-01-01", 0]];
const lims = [[1, "Item 1", 1000], [2, "Item 2", 800], [4, "Item 4", 900]].map(([id, name, rap]) => ({ userAssetId: 9000 + id, assetId: id, name, serialNumber: id === 1 ? 42 : null, recentAveragePrice: rap, assetStock: 5000, isOnHold: false }));
const details = async (q) => ({ json: { data: q.postDataJSON().items.map(({ id }) => { const t = things.find((x) => x[0] === id); return { id, itemType: "Asset", name: "x", price: t?.[3] ?? 0, priceStatus: t && t[3] === null ? "Off Sale" : null, isOffSale: t?.[3] === null, itemRestrictions: t ? [] : ["Limited"], lowestResalePrice: t ? 0 : 950 }; }) } });
const routes = () => ({ "https://inventory.roblox.com/v1/users/*/can-view-inventory": { canView: true },
  "https://inventory.roblox.com/v1/users/*/assets/collectibles*": async (q) => ({ json: /cursor=b/.test(q.url()) ? { data: lims.slice(2), nextPageCursor: null } : { data: lims.slice(0, 2), nextPageCursor: "b" } }),
  "https://inventory.roblox.com/v2/users/*/inventory/8*": { data: things.map(([assetId, assetName, d]) => ({ userAssetId: 5000 + assetId, assetId, assetName, created: iso(d), updated: iso(d) })), nextPageCursor: null },
  "https://catalog.roblox.com/v1/catalog/items/details": details, ...usual });
const page_ = (title) => html(`<h1>${title}</h1><p id="own">Roblox's list</p>`), names = (d) => d.locator(".card .nm").allTextContents();

await run("inventory", { settings: { "inventory.unfavorite": true } }, async (b, check, step) => {
  await step("inventory", async () => {
  const page = await b.page(`/users/${ME}/inventory`, page_("me's Inventory"), routes()); await page.getByRole("button", { name: "Browse inventory" }).click();
  const d = page.getByRole("dialog", { name: "Browse inventory" }); await d.getByText(/2 of 2 loaded/).waitFor(); const more = d.getByRole("button", { name: "Load more" }); check("\"Load more\" while there is more", await more.isVisible());
  await until(page, "values", async () => /Value R\$ 1,500/.test(await d.innerText())); check("totals of a part say so", /At least · Value/.test(await d.innerText()));
  await d.getByRole("button", { name: "Count all" }).click(); await until(page, "counted", async () => !/At least/.test(await d.innerText())); check("Count all has the whole list", /\b3\b/.test(await d.locator(".sums").innerText()));
  await d.getByLabel("Category").click(); await page.getByRole("option", { name: /^Head accessories/ }).click(); await d.getByText("Zeta Hat").waitFor(); await d.getByText("Off sale").waitFor();
  check("off sale and free are two things", await d.getByText("Free", { exact: true }).count() === 1);
  check("no \"Load more\" at the end", !await more.isVisible() && /everything/i.test(await d.innerText()));
  await d.getByRole("checkbox", { name: "Limiteds only" }).click(); await d.getByLabel("Search").fill("zeta"); await d.getByText("Nothing matches").waitFor(); const wipe = d.getByRole("button", { name: "Clear filters" });
  await until(page, "cleared", async () => { if (await wipe.count()) await wipe.click({ timeout: 2000 }).catch(() => {}); return await d.getByLabel("Search").inputValue() === ""; }); // a press while it still fades in is ignored on purpose (src/ui/guard.ts)
  await until(page, "all four again", async () => (await names(d)).length === 4);
  check("Clear filters empties the search and the ticks", await d.getByLabel("Search").inputValue() === "" && await d.getByRole("checkbox", { checked: true }).count() === 0);
  await d.getByLabel("Sort").click(); await page.getByRole("option", { name: "Name: A to Z" }).click(); await until(page, "sorted", async () => (await names(d))[0] === "alpha Cap"); check("sorted by name", true);
  const zeta = d.locator(".card", { hasText: "Zeta Hat" }), saved = () => stored(b, "roxtra.inventory.archive"), hide = async () => { await zeta.getByRole("button", { name: /^Hide$/ }).click(); await until(page, "hidden", async () => !(await names(d)).includes("Zeta Hat")); await page.getByText("Zeta Hat hidden").waitFor(); };
  await hide(); check("hidden, and saved for this inventory only", JSON.stringify(await saved()) === `{"${ME}":[101]}`, await saved());
  await page.getByRole("button", { name: "Undo" }).click(); await until(page, "back", async () => (await names(d)).includes("Zeta Hat") && !(await saved())); check("Undo brings it back", true); await hide();
  await d.getByRole("checkbox", { name: "Show hidden items" }).click(); await zeta.getByRole("button", { name: "Unhide", exact: true }).click(); await until(page, "gone from the archive", async () => !(await saved())); check("Unhide", true);
  await page.close();
  });

  await step("favorites", async () => {
  const deleted = [], fav = await b.page(`/users/${ME}/favorites`, page_("me's Favorites"), { "https://catalog.roblox.com/v1/favorites/users/10/assets/301/favorite": async (q) => { deleted.push(q.method()); return { json: {} }; },
    "https://catalog.roblox.com/v1/favorites/users/10/favorites/*": { data: [{ id: 301, itemType: "Asset", name: "Fav Hat", price: 30, itemRestrictions: [], creatorName: "Roblox", itemCreatedUtc: iso("2020-01-01") }], nextPageCursor: null }, ...usual });
  await fav.getByRole("button", { name: "Browse favorites" }).click(); const f = fav.getByRole("dialog", { name: "Browse favorites" }), bin = f.getByRole("button", { name: "Remove from favorites" }), ask = fav.getByRole("alertdialog");
  await bin.click(); await answer(ask, "Cancel"); check("Cancel removes nothing", deleted.length === 0);
  await bin.click(); await answer(ask, "Remove"); await until(fav, "removed", async () => await f.getByText("Fav Hat", { exact: true }).count() === 0); check("one confirm, one request", deleted.join() === "DELETE", deleted); await fav.close();
  });
  await step("somebody else's favorites", async () => {
  const other = await b.page("/users/99/favorites", page_("other's Favorites"), { "https://catalog.roblox.com/v1/favorites/users/99/favorites/*": { data: [{ id: 301, name: "Fav Hat", price: 30 }], nextPageCursor: null }, ...usual });
  await other.getByRole("button", { name: "Browse favorites" }).click(); await other.getByText("Fav Hat").waitFor(); check("someone else's favorites have no bin", await other.getByRole("button", { name: "Remove from favorites" }).count() === 0); await other.close();
  });

  await step("a private inventory", async () => {
  const priv = await b.page("/users/11/inventory", page_("secret's Inventory"), { "https://inventory.roblox.com/v1/users/11/can-view-inventory": { canView: false }, "https://inventory.roblox.com/v1/users/11/assets/*": async () => ({ status: 403 }), ...usual });
  await priv.getByRole("button", { name: "Browse inventory" }).click(); await priv.getByRole("heading", { name: /private/i }).waitFor(); check("private is said, not shown as empty", true); await priv.close();
  });
  await step("in the page", async () => {
  await b.set({ "inventory.redesign": true }); const inline = await b.page(`/users/${ME}/inventory`, page_("me's Inventory"), routes()); await inline.locator("#rx-inv").getByText(/\d of \d+ loaded/).waitFor();
  check("in place of Roblox's list", !await inline.locator("#own").isVisible()); await inline.getByRole("button", { name: "ROXTRA view" }).click(); await inline.locator("#own").waitFor(); check("Roblox's list comes back", true);
  });
});
await run("inventory without Rolimons", { rolimons: false }, async (b, check) => {
  const page = await b.page(`/users/${ME}/inventory`, page_("me's Inventory"), routes()); await page.getByRole("button", { name: "Browse inventory" }).click(); const d = page.getByRole("dialog", { name: "Browse inventory" });
  await d.getByText(/Rolimons can't be reached right now, so these totals use RAP/).waitFor(); check("RAP only, and it says so", /Value \(RAP only\)/.test(await d.innerText()) && !/R\$ 1,500/.test(await d.innerText()));
  b.rol.up = true; await b.worker.evaluate(() => chrome.storage.local.remove("rx.rol.meta")); // or the worker leaves Rolimons alone for a minute
  await until(page, "the values, by themselves", async () => { const t = await d.innerText(); return /Values from Rolimons/.test(t) && /Value R\$ 1,500/.test(t) && !/RAP only/.test(t); }, 80_000); check("Rolimons is back: the values come by themselves", true); await page.close();
});
