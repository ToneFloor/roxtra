// Transactions: the spending window and revenue analytics. See world.mjs for how to run it.
// Breaks if: money in another currency is added up as Robux, a failed answer reads as "nothing", anything loads before its press, "Load more" stands at the end, or what the records add
// up to (sums, prices, counts) stays readable while the transactions are hidden, or the balance goes with them.
import { html, run, until, usual } from "./world.mjs";

const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString(), tx = (id, amount, o = {}) => ({ id, idHash: `h${id}`, transactionType: amount < 0 ? "Purchase" : "Sale", created: day(id), isPending: false, agent: { id: 1, type: "User", name: "Maker" }, details: { id: 100 + id, name: `Thing ${id}`, type: "Asset" }, currency: { amount, type: "Robux" }, ...o });
const BASE = "https://apis.roblox.com/transaction-records/v1/users/10/", routes = (o = {}) => ({ ...o,
  [`${BASE}transactions?*`]: async (q) => ({ json: /Purchase/.test(q.url()) ? { data: [tx(1, -100), tx(2, -50), tx(3, -5, { currency: { amount: -5, type: "USD" } })], nextPageCursor: null } : /=Sale/.test(q.url()) ? { data: [tx(4, 70), tx(5, 30)], nextPageCursor: null } : { data: [], nextPageCursor: null } }),
  [`${BASE}transaction-totals*`]: { purchasesTotal: -150, salesTotal: 100, pendingRobuxTotal: 0 }, "https://games.roblox.com/v1/private-servers/my-private-servers*": { data: [], nextPageCursor: null }, ...usual, ...o }); // `o` again: a key in both must keep the caller's answer
/** The numbers one can read in our two windows: no mask above them, also through our own roots. Dates and the words of a choice are no amounts. */
const readable = (page) => page.evaluate(() => {
  const out = [], up = (n) => n.assignedSlot ?? n.parentElement ?? n.getRootNode().host;
  const go = (n) => {
    if (n.nodeType === 3 && /\d/.test(n.data.replace(/[A-Z][a-z]{2} \d{1,2}, \d{4}|^\d+ days$/g, ""))) {
      let ours = false, masked = false;
      for (let e = up(n); e; e = up(e)) { const s = getComputedStyle(e); masked ||= s.filter !== "none" || s.display === "none"; ours ||= e.matches("dialog,#rx-revenue"); }
      if (ours && !masked) out.push(n.data.trim());
    }
    for (const c of [...n.childNodes, ...n.shadowRoot ? [n.shadowRoot] : []]) if (!/^(STYLE|SCRIPT)$/.test(c.nodeName)) go(c);
  };
  go(document.body); return out;
});
const body = html(`<h1>My Transactions</h1><div id="transactions-web-app"><div class="summary"><table class="summary"><tr><td>Total</td><td>-50</td></tr></table></div></div><div style="height:800px"></div>`);
await run("transactions", {}, async (b, check, step) => {
  const asked = []; b.ctx.on("request", (r) => { if (/transaction-records/.test(r.url())) asked.push(r.url()); });
  let page, d;
  await step("spending", async () => {
  page = await b.page("/transactions", body, routes()); await page.waitForTimeout(1500); check("nothing is asked before a press", asked.length === 0, asked);
  await page.getByRole("button", { name: "Spending" }).click(); d = page.getByRole("dialog", { name: "Spending" }); await d.getByText("Thing 1").waitFor();
  await until(page, "spent", async () => /R\$ 150/.test(await d.innerText())); check("dollars are not added to the Robux", /1 in another currency (is|are) not counted/.test(await d.innerText()), (await d.innerText()).slice(0, 400)); check("no \"Load more\" at the end", !await d.getByRole("button", { name: "Load more" }).isVisible());
  // the table without rows would say that there is nothing
  await d.getByLabel("Search transactions").fill("Thing 3"); await d.getByText(/^1 of 3 loaded/).waitFor(); await d.getByRole("radio", { name: "Top items" }).click(); await d.getByText(/another currency/i).filter({ hasNotText: "not counted" }).first().waitFor();
  check("top items, only dollars: a sentence instead of the table", !await d.getByRole("table", { name: "Top items" }).isVisible());
  await d.getByRole("tab", { name: "Roblox totals" }).click(); const spentLine = d.locator(".line", { hasText: "Purchases" }); await spentLine.waitFor(); check("Roblox's own totals", /-R\$ 150/.test(await spentLine.innerText())); await d.getByRole("button", { name: "Close", exact: true }).click(); await d.waitFor({ state: "detached" });
  });
  await step("revenue", async () => {
  await page.getByRole("button", { name: "Show", exact: true }).click(); await page.locator("#rx-revenue").getByText(/R\$ 100/).first().waitFor(); check("revenue under Roblox's table", true);
  });
  await step("hidden", async () => { // breaks if it reads on for nobody, up to 30 pages, or never goes on
  let n = 0; const p = await b.page("/transactions", body, routes({ [`${BASE}transactions?*`]: async () => { const id = ++n; await new Promise((r) => setTimeout(r, 600)); return { json: { data: [tx(id, 10, { created: day(1) })], nextPageCursor: `c${id}` } }; } }));
  const box = p.locator("#rx-revenue"), got = async () => Number(/(\d+) records? loaded/.exec(await box.locator(".says").innerText())?.[1] ?? 0);
  await box.getByRole("button", { name: "Show", exact: true }).click(); const had = await until(p, "it reads", async () => { const x = await got(); return x > 1 && x; }); await box.getByRole("button", { name: "Hide", exact: true }).click(); await p.waitForTimeout(800);
  const asked = n; await p.waitForTimeout(2000); check("hidden: it stops reading", n === asked && n < 28, [asked, n]);
  await box.getByRole("button", { name: "Show", exact: true }).click(); await until(p, "it goes on with what it had", async () => await got() > had + 1); check("shown again: it goes on", true); await p.close();
  });
  await step("streamer mode", async () => {
  await page.close();
  const p = await b.page("/transactions", body, routes({ [`${BASE}transactions?*`]: async (q) => ({ json: { data: /=Sale/.test(q.url()) ? [tx(2, 41, { isPending: true }), tx(4, 70), tx(5, 30)] : /Purchase/.test(q.url()) ? [tx(1, -100), tx(2, -50), tx(3, -5, { currency: { amount: -5, type: "USD" } })] : [], nextPageCursor: null } }),
    [`${BASE}transaction-types`]: async () => ({ json: Object.fromEntries("AffiliateSale AffiliatePayout GroupPayout CurrencyPurchase TradeRobux PremiumStipend EngagementPayout CreatorRewardsPayout GroupEngagementPayout CSAdjustment AdsRevsharePayout GroupAdsRevsharePayout SubscriptionsRevsharePayout GroupSubscriptionsRevsharePayout PublishingAdvanceRebates LicensingPayment Transfer PrivateServerEngagementPayout".split(" ").map((t) => [`Has${t}`, false])) }),
    "https://games.roblox.com/v1/private-servers/my-private-servers*": { data: [{ privateServerId: 5, name: "My server", universeName: "A game", priceInRobux: 321, expirationDate: day(-9), willRenew: true, active: true }], nextPageCursor: null } }));
  // here Roblox's own box around ours goes as a whole, on a community's page nothing does: our masks alone must be enough
  await p.addStyleTag({ content: "#transactions-web-app .summary:not(#_#_#_#_){filter:none!important}" });
  await p.getByRole("button", { name: "Show", exact: true }).click(); await p.locator("#rx-revenue").getByText("3 records loaded").waitFor(); await p.locator("#rx-revenue").getByText("Balance: R$ 12,345").waitFor();
  await p.getByRole("button", { name: "Spending" }).click(); const w = p.getByRole("dialog", { name: "Spending" }); await w.getByText("3 of 3 loaded").waitFor();
  const all = await readable(p); check("without streamer mode they can be read", ["3 records loaded", "3 of 3 loaded", "R$ 70"].every((x) => all.some((t) => t.includes(x))), all);
  const tabs = [["Transactions", "3 of 3 loaded"], ["Roblox totals", "Sales of goods"], ["Private servers", "My server"], ["Pending", "R$ 41"]];
  for (const [set, want] of [[{ "streamer.preset": "custom", "streamer.p.robux": false }, /^Balance: R\$ 12,345( \(.+\))?$/], [{ "streamer.preset": "streaming" }, null]]) {
    await b.set(set); await p.waitForTimeout(500);
    for (const [tab, shows] of tabs) {
      await w.getByRole("tab", { name: tab, exact: true }).click(); await w.getByText(shows).first().waitFor();
      if (tab === "Transactions") { await w.getByRole("radio", { name: "Top items" }).click(); await w.getByText("Thing 1").first().waitFor(); }
      const left = await readable(p); check(`${set["streamer.preset"]}, ${tab}: ${want ? "only the balance can be read" : "no number can be read"}`, want ? left.length === 1 && want.test(left[0]) : !left.length, left);
    }
  }
  await p.close();
  });
  await b.set({ "streamer.preset": "off" });
  await step("a bad answer", async () => {
  const bad = await b.page("/transactions", body, routes({ [`${BASE}transactions?*`]: async () => ({ json: { data: null } }) })); await bad.getByRole("button", { name: "Spending" }).click();
  await bad.getByText(/Couldn't load your transactions/).first().waitFor(); check("an answer that makes no sense is an error, not an empty list", await bad.getByRole("button", { name: "Try again" }).count() > 0);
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
