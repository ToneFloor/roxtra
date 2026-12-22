// Transactions: the spending window and revenue analytics. See world.mjs for how to run it.
// Breaks if: money in another currency is added up as Robux, a failed answer reads as "nothing", anything loads before its press, or amounts stay readable
// in streamer mode.
import { html, run, until, usual } from "./world.mjs";

const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString(), tx = (id, amount, o = {}) => ({ id, idHash: `h${id}`, transactionType: amount < 0 ? "Purchase" : "Sale", created: day(id), isPending: false, agent: { id: 1, type: "User", name: "Maker" }, details: { id: 100 + id, name: `Thing ${id}`, type: "Asset" }, currency: { amount, type: "Robux" }, ...o });
const BASE = "https://apis.roblox.com/transaction-records/v1/users/10/", routes = (o = {}) => ({ ...o,
  [`${BASE}transactions?*`]: async (q) => ({ json: /Purchase/.test(q.url()) ? { data: [tx(1, -100), tx(2, -50), tx(3, -5, { currency: { amount: -5, type: "USD" } })], nextPageCursor: null } : /=Sale/.test(q.url()) ? { data: [tx(4, 70), tx(5, 30)], nextPageCursor: null } : { data: [], nextPageCursor: null } }),
  [`${BASE}transaction-totals*`]: { purchasesTotal: -150, salesTotal: 100, pendingRobuxTotal: 0 }, "https://games.roblox.com/v1/private-servers/my-private-servers*": { data: [], nextPageCursor: null }, ...usual, ...o }); // `o` again: a key in both must keep the caller's answer
const body = html(`<h1>My Transactions</h1><div id="transactions-web-app"><div class="summary"><table class="summary"><tr><td>Total</td><td>-50</td></tr></table></div></div><div style="height:800px"></div>`);
await run("transactions", {}, async (b, check, step) => {
  const asked = []; b.ctx.on("request", (r) => { if (/transaction-records/.test(r.url())) asked.push(r.url()); });
  let page, d;
  await step("spending", async () => {
  page = await b.page("/transactions", body, routes()); await page.waitForTimeout(1500); check("nothing is asked before a press", asked.length === 0, asked);
  await page.getByRole("button", { name: "Spending" }).click(); d = page.getByRole("dialog", { name: "Spending" }); await d.getByText("Thing 1").waitFor();
  await until(page, "spent", async () => /R\$ 150/.test(await d.innerText())); check("dollars are not added to the Robux", /1 in another currency (is|are) not counted/.test(await d.innerText()), (await d.innerText()).slice(0, 400));
  await d.getByRole("tab", { name: "Roblox totals" }).click(); const spentLine = d.locator(".line", { hasText: "Purchases" }); await spentLine.waitFor(); check("Roblox's own totals", /-R\$ 150/.test(await spentLine.innerText())); await d.getByRole("button", { name: "Close", exact: true }).click(); await d.waitFor({ state: "detached" });
  });
  await step("revenue", async () => {
  await page.getByRole("button", { name: "Show", exact: true }).click(); await page.locator("#rx-revenue").getByText(/R\$ 100/).first().waitFor(); check("revenue under Roblox's table", true);
  });
  await step("streamer mode", async () => {
  await b.set({ "streamer.preset": "streaming" }); await page.getByRole("button", { name: "Spending" }).click({ force: true }).catch(() => {}); await page.waitForTimeout(500);
  check("streamer mode hides the amounts", await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--rx-mask-robux").includes("opacity"))); await page.close();
  });
  await b.set({ "streamer.preset": "off" });
  await step("a bad answer", async () => {
  const bad = await b.page("/transactions", body, routes({ [`${BASE}transactions?*`]: async () => ({ json: { data: null } }) })); await bad.getByRole("button", { name: "Spending" }).click();
  await bad.getByText(/Could not load your transactions/).first().waitFor(); check("an answer that makes no sense is an error, not an empty list", await bad.getByRole("button", { name: "Try again" }).count() > 0);
  await bad.close();
  });
  await step("no title", async () => {
  // no title from Roblox: the button floats, right above where the chat bar would be, and goes to the title when that comes after all
  const bare = await b.page("/transactions", html("<p>unknown markup</p>"), routes()), spend = bare.getByRole("button", { name: "Spending" }); await spend.waitFor();
  const r = await spend.boundingBox(); check("without a title the button floats at the bottom right", r.y > 900 - 80 && r.x + r.width > 1280 - 60, r);
  await bare.evaluate(() => document.querySelector("#content").prepend(Object.assign(document.createElement("h1"), { textContent: "My Transactions" })));
  await until(bare, "one button, on the title's line", async () => await spend.count() === 1 && (await spend.boundingBox())?.y < 200); check("a late title still gets it", true);
  });
});
