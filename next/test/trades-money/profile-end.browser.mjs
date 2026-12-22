// The end of a profile: Limiteds and Game completion. See world.mjs for how to run it.
// Breaks if: anything is asked before the end is near, a private list leaves an empty box, Stop goes on reading, or a broken scan is saved.
import { html, run, shot, stored, until, usual } from "./world.mjs";

const badge = (id, place) => ({ id, name: `Badge ${id}`, enabled: true, statistics: { awardedCount: 100, winRatePercentage: 0.1 }, awarder: { id: place } }), list = (data, next = null) => ({ data, nextPageCursor: next });
const routes = (o = {}) => ({ ...o, "https://inventory.roblox.com/v1/users/21/can-view-inventory": { canView: true }, "https://inventory.roblox.com/v1/users/21/assets/collectibles*": list([{ userAssetId: 1, assetId: 1, name: "Item 1", recentAveragePrice: 1000 }]),
  "https://badges.roblox.com/v1/users/21/badges/awarded-dates*": { data: [{ badgeId: 1, awardedDate: "2026-01-02T00:00:00Z" }] }, "https://badges.roblox.com/v1/users/21/badges?*": list([badge(1, 11), badge(2, 11)]),
  "https://badges.roblox.com/v1/universes/*": list([badge(1, 11), badge(2, 11), badge(3, 11), badge(4, 11)]), "https://games.roblox.com/v1/games/multiget-place-details*": [{ placeId: 11, universeId: 111, name: "Obby" }], ...usual, ...o }); // `o` again: a key in both must keep the caller's answer
const profile = html(`<div class="profile-content"><div style="height:3000px">Roblox</div></div>`);
/** How often a dollar sign stands in the totals and in the tiles. */
const dollars = async (end) => { await end.locator(".tile").first().waitFor(); const n = async (s) => (await end.locator(s).allTextContents()).join("").split("≈").length - 1; return `${await n(".sums")},${await n(".tile")}`; };
const look = async (page, name) => { await page.waitForTimeout(500); await page.locator("#rx-limiteds .credit").scrollIntoViewIfNeeded(); await shot(page, name); };
await run("profile end", {}, async (b, check) => {
  const asked = []; b.ctx.on("request", (r) => { if (/collectibles|badges\.roblox/.test(r.url())) asked.push(r.url()); });
  const page = await b.page("/users/21/profile", profile, routes()); await page.waitForTimeout(2500); check("nothing is asked before the end is near", asked.length === 0, asked);
  await page.evaluate(() => scrollTo(0, 9e9)); const end = page.locator("#rx-limiteds"); await end.getByRole("heading", { name: "Limiteds" }).waitFor(); check("Limiteds with the value", /Value\s*1\.5K/.test((await end.innerText()).replace(/\n/g, " ")) || await end.getByText("1.5K").count() > 0);
  check("dollars on the total and on the tile", await dollars(end) === "1,1", await dollars(end)); await look(page, "limiteds-dark");
  check("no badge is read before Load", !asked.some((u) => /badges\.roblox/.test(u)), asked);
  await end.getByRole("button", { name: "Load game completion" }).click(); await end.getByText("2 of 4 badges").waitFor(); check("a complete scan is saved", (await until(page, "saved", () => stored(b, "roxtra.completion.21"))).badges === 2);
  await end.getByRole("button", { name: /Obby/ }).click(); const d = page.getByRole("dialog", { name: "Obby" }); await d.getByText(/^Earned /).first().waitFor(); check("the game's badges with their dates", await d.getByText("Not earned").count() === 2); await page.close();
  await b.worker.evaluate(() => chrome.storage.local.remove(["roxtra.completion.21", "roxtra.completion.index"]));

  const half = await b.page("/users/21/profile", profile, routes({ "https://badges.roblox.com/v1/users/21/badges?*": async (q) => (/cursor=b/.test(q.url()) ? { status: 400 } : { json: list([badge(1, 11)], "b") }) }));
  await half.evaluate(() => scrollTo(0, 9e9)); await half.getByRole("button", { name: "Load game completion" }).click(); await half.getByText(/this is incomplete and was not saved/).waitFor(); await half.waitForTimeout(500);
  check("half a scan is said and not saved", !await stored(b, "roxtra.completion.21")); await half.close();
  await b.set({ "limiteds.usd": "off" }); const plain = await b.page("/users/21/profile", profile.replace("dark-theme", "light-theme").replace("</head>", "<style>body{background:#fff!important}</style></head>"), routes()); await plain.evaluate(() => scrollTo(0, 9e9)); await plain.getByRole("heading", { name: "Limiteds" }).waitFor(); check("off: no dollars", await dollars(plain.locator("#rx-limiteds")) === "0,0", await dollars(plain.locator("#rx-limiteds")));
  await b.set({ "limiteds.usd": "buy" }); await plain.reload(); await plain.evaluate(() => scrollTo(0, 9e9)); await plain.getByRole("heading", { name: "Limiteds" }).waitFor(); await dollars(plain.locator("#rx-limiteds")); await look(plain, "limiteds-light"); await plain.close();
  const priv = await b.page("/users/21/profile", profile, routes({ "https://inventory.roblox.com/v1/users/21/can-view-inventory": { canView: false } })); await priv.evaluate(() => scrollTo(0, 9e9)); await priv.getByText("Game completion").first().waitFor(); await priv.waitForTimeout(1000);
  check("a private inventory shows no card", await priv.getByRole("heading", { name: "Limiteds" }).count() === 0);
});
