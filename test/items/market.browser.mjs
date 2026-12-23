// A Limited: Market insights in one row, where the card goes, and no number that Roblox's own price or chart says. See world.mjs for how to run it.
// Breaks if: the card covers or passes the resellers, a number is wrong, "Sell at" keeps an old answer, or switching off leaves something behind.
import { itemPage, limited, rows, routes, run, seen, until } from "./world.mjs";

await run("market", {}, async (b, check, part) => {
  const page = await b.page("/catalog/5/Blue-hat", itemPage({ limited: true }), routes(limited)), card = page.locator("#rx-item");
  await card.getByRole("heading", { name: "Market insights" }).waitFor(); await card.getByText("Sell at").waitFor();
  const market = page.locator("#rx-item > [slot=market]"), row = market.locator("[data-rx-value]"); await row.getByText("Sold per day").waitFor();
  const text = `${await seen(market)} ${await seen(row)}`;
  for (const words of ["Trend", "Sold per day", "More", "Copy ID 5"]) check(words, text.includes(words), text);
  check("not again: the lowest price, RAP, how many were made", !/Lowest listing|R\$ 900|R\$ 1,000|5,000|vs RAP/.test(text), text);
  check("under Roblox's chart, above Owned Items and the resellers", await page.evaluate(() => { const c = document.querySelector("#rx-item"), after = (a, x) => !!(a.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING); return after(document.querySelector("#price-chart"), c) && after(c, document.querySelector("#own")); }));
  check("Market first, then Details", (await rows(page)).slice(0, 2).join() === "Market,Details", await rows(page));
  check("one title: the card does not say ROXTRA over it", !await card.getByRole("heading", { name: "ROXTRA" }).isVisible());
  await part("one price, and the estimate", async () => {
    await card.getByText("Price (you own this)").waitFor(); const said = (await page.evaluate(() => { const all = (r) => [...r.querySelectorAll("*")].map((e) => (e.shadowRoot ? all(e.shadowRoot) : "") + [...e.childNodes].filter((n) => n.nodeType === 3 && e.localName !== "style").map((n) => n.data).join("")).join(" "); return all(document.querySelector("#rx-item").parentElement); })).match(/R\$ 900\b/g) ?? [];
    check("Roblox hides the price of what you own: the card says it, once", said.length === 1, said);
    await card.getByText("R$ 990").waitFor(); check("estimated RAP after buying at 900: 990", true);
  });

  await part("the calculator", async () => {
    const box = card.getByPlaceholder("Lowest resale"), fee = (words) => until(page, words, async () => (await card.locator(".sell").innerText()).replace(/\s+/g, " ").includes(words)); // made by the community: Roblox keeps half
    await box.fill("91"); await fee("after the 50% fee of R$ 46"); check("sell at 91: the odd Robux goes to the fee", true);
    await box.fill(""); await fee("after the 50% fee of R$ 450"); check("empty again: from the lowest resale", true);
  });
  await part("on a phone", async () => {
    await page.setViewportSize({ width: 360, height: 800 });
    check("fits a phone", await card.evaluate((e) => e.getBoundingClientRect().right <= innerWidth));
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await part("switched off", async () => {
    await b.set({ "item.insights": false }); await until(page, "the market part goes", async () => !(await rows(page)).includes("Market")); check("off, live: the rest stays", (await rows(page)).includes("Details"));
  });
  await page.close();

  // Roblox draws the resale part late: the card moves up to it
  await part("a late resale part", async () => {
    const late = await b.page("/catalog/5/Blue-hat", itemPage(), routes(limited));
    await late.locator("#rx-item").getByText("Sell at").waitFor();
    await late.evaluate(() => document.querySelector("#content").insertAdjacentHTML("beforeend", '<div id="asset-resale-data-container"><div id="price-chart">chart</div><div id="own"><h2>Owned Items</h2></div></div>'));
    await until(late, "the card moves", () => late.evaluate(() => document.querySelector("#own").previousElementSibling?.id === "rx-item")); check("a late resale part: the card moves under the chart", true);
  });
});
