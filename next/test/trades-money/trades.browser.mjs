// The trades page: values on Roblox's own view, the insights panel, and declining. See world.mjs for how to run it.
// Breaks if: a chip lands on another trade's row, a decline is sent without the confirm or for a trade that changed, a page script can press it, a failed
// Rolimons looks like a verdict, or a decline is sent twice.
import { whole } from "./steps.mjs";
import { answer, html, ME, run, store, stored, until, usual } from "./world.mjs";

const me = { id: ME, name: "me", displayName: "me" }, asset = (n, rap) => ({ id: 700 + n, assetId: n, name: `Item ${n}`, serialNumber: null, recentAveragePrice: rap, originalPrice: 0, assetStock: 0 });
const deal = (id, uid, name, mine, theirs, robux = 0) => ({ id, status: "Open", created: "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: mine, robux: 0 }, { user: { id: uid, name, displayName: name }, userAssets: theirs, robux }] });
const world = () => ({ 1: deal(1, 21, "Loser", [asset(1, 1100)], [asset(2, 900)]), 2: deal(2, 22, "Winner", [asset(2, 900)], [asset(4, 1000)]), 3: deal(3, 23, "Changer", [asset(1, 1100)], [asset(4, 1000)]) });
const card = (a) => `<li><a href="https://www.roblox.com/catalog/${a.assetId}/x"><img width="92" height="92" alt=""></a><div>${a.name}</div><div><span class="icon-robux-16x16"></span><span>${a.recentAveragePrice.toLocaleString("en-US")}</span></div></li>`;
const side = (title, o) => `<section class="x-side"><h3>${title}</h3><ul class="x-cards">${o.userAssets.map(card).join("")}</ul><div><span>Total Value</span><span class="icon-robux-16x16"></span><span>${o.userAssets.reduce((s, a) => s + a.recentAveragePrice, 0).toLocaleString("en-US")}</span></div></section>`;
const row = (t) => { const u = t.offers[1].user; return `<div class="x-row" data-id="${t.id}"><a href="https://www.roblox.com/users/${u.id}/profile"><img width="40" height="40" alt=""></a><div><span>${u.displayName}</span><span>Pending</span></div><span>Dec 1, 2026</span></div>`; };
const pageOf = (T) => html(`<h1>Trades</h1><div class="x-wrap"><div class="x-left"><div role="tablist">${["Inbound", "Outbound", "Completed", "Inactive"].map((t, i) => `<button role="tab" aria-selected="${!i}">${t}</button>`).join("")}</div><div>${Object.values(T).map(row).join("")}</div></div><div>${side("Items you will give", T[1].offers[0])}${side("Items you will receive", T[1].offers[1])}</div></div>`,
  { css: ".x-wrap{display:flex;gap:24px}.x-left{width:340px}.x-row{display:flex;gap:8px;padding:8px}.x-cards{display:flex;gap:12px;list-style:none;padding:0}.x-cards li{width:112px;height:150px;overflow:hidden}" });
const routes = (T, sent, answer = () => ({ json: {} })) => ({
  "https://trades.roblox.com/v1/trades/*/decline": async (q) => { sent.push(q.url()); return answer(q); },
  "https://trades.roblox.com/v1/trades/Inbound?*": { data: Object.values(T).map((t) => ({ id: t.id, user: t.offers[1].user, created: t.created, status: "Open" })), nextPageCursor: null },
  "https://trades.roblox.com/v1/trades/Outbound?*": { data: [], nextPageCursor: null }, "https://trades.roblox.com/v1/trades/Completed?*": { data: [], nextPageCursor: null }, "https://trades.roblox.com/v1/trades/Inactive?*": { data: [], nextPageCursor: null },
  "https://trades.roblox.com/v1/trades/*": async (q) => ({ json: T[Number(q.url().split("/").at(-1))] }), ...usual,
});
const RULES = { "roxtra.tradeRules@10": { rules: { autoDeclineInbound: true, blockedUserIds: [21, 23] }, audit: [], evaluated: [] } };

await run("trades", { settings: { "trades.rules": true, "trades.live": true } }, async (b, check, step) => {
  await store(b, RULES);
  const T = world(), sent = [], page = await b.page("/trades", pageOf(T), routes(T, sent));
  const ask = page.getByRole("alertdialog");
  // Roblox's own view
  await step("Roblox's own view", async () => {
  const chip = (id) => page.locator(`.x-row[data-id="${id}"] [data-rx-tn=chip]`);
  await chip(1).waitFor(); await chip(2).waitFor();
  check("each row has its own trade's result", await chip(1).getAttribute("data-verdict") === "loss" && await chip(2).getAttribute("data-verdict") === "win" && await chip(1).getAttribute("data-trade") === "1");
  check("a line per item with Rolimons' value", /Val 1,500/.test(await page.locator(".x-cards li").first().innerText()));
  const res = page.locator("[data-rx-tn=res]"); await res.scrollIntoViewIfNeeded(); await res.getByText(/-R\$ 600/).first().waitFor(); check("the card says the difference", true);
  check("the table was downloaded once", b.rol.asked === 1, b.rol.asked);
  });
  // insights
  await page.getByRole("button", { name: "Trade insights" }).click();
  const panel = page.getByRole("dialog", { name: "Trade insights" }); await panel.getByText("Loser", { exact: true }).waitFor(); // its rule line names them too
  await step("search", async () => {
  await whole(panel.getByRole("searchbox")); // the kit takes no input while its window still fades in
  await panel.getByRole("searchbox").fill("winner"); await until(page, "the search filters", async () => await panel.locator(".row:visible").count() === 1); check("search finds one trade", true); await panel.getByRole("searchbox").fill("");
  await until(page, "all three are back, and can be pressed", async () => await panel.locator(".row:not([inert])").count() === 3); check("rows that left come back", true);
  });
  await step("declining", async () => {
  const go = panel.getByRole("button", { name: /^Decline 2 flagged trades/ }); await go.waitFor();
  await go.evaluate((e) => e.click()); await page.waitForTimeout(500); check("a script's click opens nothing", await page.getByRole("button", { name: "Decline 2", exact: true }).count() === 0);
  await go.click(); await answer(ask, "Cancel"); await page.waitForTimeout(300); check("Cancel sends nothing", sent.length === 0);
  await go.click(); T[3] = { ...T[3], offers: [T[3].offers[0], { ...T[3].offers[1], robux: 500 }] }; // it changed after the question
  await answer(ask, "Decline 2");
  await page.getByText(/Declined 1 trade\./).waitFor();
  check("only the unchanged one is declined, once", sent.length === 1 && sent[0].endsWith("/trades/1/decline"), sent);
  await page.waitForTimeout(500); const log = (await stored(b, "roxtra.tradeRules@10")).audit; check("the log has it", log.some((e) => e.tradeId === 1 && e.outcome === "declined"), log);
  });
  await page.close();

  // no answer: may have worked, and nothing more is sent
  await step("no answer", async () => {
  await store(b, RULES); const U = world(), sent2 = [], p2 = await b.page("/trades", pageOf(U), routes(U, sent2, () => ({ status: 504 })));
  await p2.getByRole("button", { name: "Trade insights" }).click(); await p2.getByRole("button", { name: /^Decline 2 flagged trades/ }).click(); await answer(p2.getByRole("alertdialog"), "Decline 2");
  await p2.getByText(/may have worked/).waitFor(); await p2.waitForTimeout(1500); check("an unknown outcome stops the run and is never repeated", sent2.length === 1, sent2);
  await p2.close();
  });
});
await run("trades without Rolimons", { rolimons: false }, async (b, check) => {
  const T = world(), page = await b.page("/trades", pageOf(T), routes(T, []));
  await page.getByRole("button", { name: "Trade insights" }).click(); await page.getByText(/values are not available right now/).first().waitFor();
  check("it says so, and shows no line per item", await page.locator("[data-rx-tn=item]").count() === 0);
});
