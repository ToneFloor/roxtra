// The trades page: values on Roblox's own view, the insights panel, and declining. See world.mjs for how to run it.
// Breaks if: a chip lands on another trade's row, a decline is sent without the confirm or for a trade that changed, a page script can press it, a failed
// Rolimons looks like a verdict, a decline is sent twice, sales are read for a closed trade or while the risk is off, or a losing trade shows a green risk.
import { load } from "../kit.mjs";
import { whole } from "./steps.mjs";
import { CSS, DE, EN, tradesPage } from "./tradespage.mjs";
import { answer, html, ME, run, shot, store, stored, until, usual, v2 } from "./world.mjs";
const LEVELS = (await load("features/trades-money/trades/risk.ts")).RISK_LEVELS;

const me = { id: ME, name: "me", displayName: "me" }, asset = (n, rap) => ({ id: 700 + n, assetId: n, name: `Item ${n}`, serialNumber: null, recentAveragePrice: rap, originalPrice: 0, assetStock: 0 });
const deal = (id, uid, name, mine, theirs, robux = 0) => ({ id, status: "Open", created: "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: mine, robux: 0 }, { user: { id: uid, name, displayName: name }, userAssets: theirs, robux }] });
const knight = { ...asset(555, 5000), name: "Big Knight", bundle: true };
const world = () => ({ 1: deal(1, 21, "Loser", [asset(1, 1100)], [asset(2, 900)]), 2: deal(2, 22, "Winner", [asset(2, 900)], [asset(4, 1000)]), 3: deal(3, 23, "Changer", [asset(1, 1100)], [asset(4, 1000)]) });
const pageOf = (T, { tab = "Inbound", light, words = EN } = {}) => html(tradesPage({ [tab]: Object.values(T) }, { open: tab, words }), { css: CSS, light });
const none = { data: [], nextPageCursor: null };
const routes = (T, sent, answer = () => ({ json: {} }), tab = "Inbound") => ({
  "https://trades.roblox.com/v1/trades/*/decline": async (q) => { sent.push(q.url()); return answer(q); },
  [`https://trades.roblox.com/v1/trades/${tab}?*`]: { data: Object.values(T).map((t) => ({ id: t.id, user: t.offers[1].user, created: t.created, status: "Open" })), nextPageCursor: null },
  ...Object.fromEntries(["Inbound", "Outbound", "Completed", "Inactive"].filter((l) => l !== tab).map((l) => [`https://trades.roblox.com/v1/trades/${l}?*`, none])),
  "https://trades.roblox.com/v2/trades/*": async (q) => ({ json: v2(T[Number(q.url().split("/").at(-1))]) }), ...usual,
});
const RULES = { "roxtra.tradeRules@10": { rules: { autoDeclineInbound: true, blockedUserIds: [21, 23] }, audit: [], evaluated: [] } };

await run("trades", { settings: { "trades.rules": true, "trades.live": true } }, async (b, check, step) => {
  await store(b, RULES);
  const T = world(), sent = []; T[3].offers[0].bundles = [knight];
  const page = await b.page("/trades", pageOf(T), routes(T, sent));
  const ask = page.getByRole("alertdialog");
  // Roblox's own view
  await step("Roblox's own view", async () => {
  const chip = (id) => page.locator(`.trade-row[data-id="${id}"] [data-rx-tn=chip]`);
  await chip(1).waitFor(); await chip(2).waitFor();
  check("each row has its own trade's result", await chip(1).getAttribute("data-verdict") === "loss" && await chip(2).getAttribute("data-verdict") === "win" && await chip(1).getAttribute("data-trade") === "1");
  check("a line per item with Rolimons' value", /R\$ 1,500/.test(await page.locator(".trade-item-card").first().innerText()));
  const res = page.locator("[data-rx-tn=res]"); await res.scrollIntoViewIfNeeded(); await res.getByText(/-R\$ 600/).first().waitFor(); check("the card says the difference", true);
  const places = () => page.evaluate(() => { const r = (e) => e.getBoundingClientRect(), one = (s) => document.querySelector(s), box = r(one("[data-rx-tn=res]")), sides = [...document.querySelectorAll(".trade-list-detail-offer")].map(r);
    return { above: box.top - sides[1].bottom, below: r(one(".trade-buttons")).top - box.bottom, wider: box.width - sides[0].width, lines: [...document.querySelectorAll(".trade-item-card")].map((c) => { const l = c.querySelector("[data-rx-tn=item]"), a = r(l), p = r(c.querySelector(".item-card-price")), end = (s) => r(c.querySelector(s)).bottom - a.bottom; return { text: l.textContent, under: a.top - p.bottom, left: a.left - p.left, card: end(".item-card-container"), picture: end(".item-card-thumb-container"), cut: l.scrollWidth > l.clientWidth, height: r(c).height }; }) }; });
  const wide = await places(); await shot(page, "opened-wide"); await page.setViewportSize({ width: 700, height: 900 }); await page.waitForTimeout(500); const slim = await places(); await res.scrollIntoViewIfNeeded(); await shot(page, "opened-narrow"); await page.setViewportSize({ width: 1280, height: 900 });
  check("the line stands right under Roblox's price, inside the card", wide.lines.length === 2 && wide.lines.every((l) => l.under === 0 && l.left === 0 && l.card >= 0 && l.height === 240), wide);
  check("too little room for all of it: the number keeps its word", /^ValueR\$ 1,500/.test(wide.lines[0].text) && !/→/.test(wide.lines[0].text) && wide.lines.every((l) => !l.cut), wide);
  check("no room in the card: over the foot of the picture, and nothing grows", slim.lines.length === 2 && slim.lines.every((l) => Math.abs(l.picture) < 0.5 && l.height === 194), slim);
  check("the result is as wide as Roblox's sides, 16 px from them and from its buttons", [wide, slim].every((s) => s.above === 16 && s.below === 16 && Math.abs(s.wider) < 0.5), { wide, slim });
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
  await go.click(); const link = ask.getByRole("link", { name: "Big Knight" }); await link.waitFor(); check("the question names the bundle you give, with its page", /You give the bundle Big Knight/.test(await ask.innerText()) && await link.getAttribute("href") === "/bundles/555/", await ask.innerText()); await shot(page, "decline-bundle");
  await answer(ask, "Cancel"); await page.waitForTimeout(300); check("Cancel sends nothing", sent.length === 0);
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
// The second result, the risk and the dollars on the card, dark and light. Item 2 falls (Lowering) and has no short name; item 4 is projected.
const DAY = 86_400_000, sale = (value) => Array.from({ length: 180 }, (_, i) => ({ value: value + (i % 3), date: new Date(Date.now() - (180 - i) * DAY).toISOString() }));
const cid = (id) => `0000000${id}-0000-4000-8000-000000000000`;
const market = (asked, resale) => ({ "https://catalog.roblox.com/v1/catalog/items/details*": async (q) => ({ json: { data: (q.postDataJSON()?.items ?? []).map(({ id }) => ({ id, itemType: "Asset", name: `Item ${id}`, collectibleItemId: cid(id), lowestResalePrice: 900 })) } }),
  "https://apis.roblox.com/marketplace-sales/v1/item/*/resale-data": async (q) => { asked.push(q.url()); return resale; } });
const steady = { json: { recentAveragePrice: 900, priceDataPoints: sale(900), volumeDataPoints: sale(5) } };
await run("trade card", {}, async (b, check, step) => {
  const open = async ({ light = false, tab = "Inbound", resale = steady, T = world(), words } = {}) => {
    const asked = [], page = await b.page("/trades", pageOf(T, { tab, light, words }), { ...market(asked, resale), ...routes(T, [], undefined, tab) }), res = page.locator("[data-rx-tn=res]"); await res.waitFor({ state: "attached" }); await res.scrollIntoViewIfNeeded(); await res.getByText("You give").first().waitFor();
    return { page, res, asked, ck: res.locator("[data-check]"), risk: res.locator("[data-risk]") };
  };
  const second = (page) => page.locator('.trade-row[data-id="2"]').scrollIntoViewIfNeeded(); // only a row on the screen gets its chip, and open() went down to the card
  for (const light of [false, true]) await step(light ? "light" : "dark", async () => {
    const { page, res, asked, ck, risk } = await open({ light }), tone = (l) => l.locator("b").first().getAttribute("data-tone");
    check("a losing trade with a falling item is bad, with its reasons", /With demand and trend: Bad trade/.test(await ck.innerText()) && /Going down: Item 2/.test(await ck.innerText()) && await tone(ck) === "bad", await ck.innerText());
    check("each reason has its bullet, which carries its colour", await ck.locator("ul").evaluate((e) => getComputedStyle(e).listStyleType) === "disc");
    await risk.getByText(/still a loss/).waitFor(); const text = await risk.innerText(); check("a low price risk is not green on a losing trade", LEVELS.slice(0, 2).some((l) => text.includes(`items you get: ${l}`)) && await tone(risk) === "info", await risk.innerText());
    check("the sales are read once, of the item you get", asked.length === 1 && asked[0].includes(cid(2)), asked);
    const words = await res.locator(".res").innerText(); check("dollars beside the value, short name and trend per item", /Value R\$ 1,500 ≈ \$18\.75/.test(words) && /R\$ 1,500 ≈ \$18\.75[\s\S]*R\$ 1,500 ≈ \$18\.75/.test(words) && /Item 1 I1/.test(words) && /↘ Lowering/.test(words), words);
    const gap = await res.locator(".two .usd").first().evaluate((e) => e.getBoundingClientRect().left - e.previousElementSibling.getBoundingClientRect().right); check("a space between the two amounts", gap > 3 && gap < 5, gap);
    check("they say that it is no sale price", /cost to buy at \$0\.0125 each\. Not a sale price/.test(await res.locator(".usd").first().getAttribute("title")));
    check("the trend is on Roblox's own card too", await page.locator(".trade-item-card [data-trend=Lowering]").count() === 1); await shot(page, `card-${light ? "light" : "dark"}`);
    await b.set({ "trades.level": "expert" }); await res.locator("table").waitFor(); check("the table keeps the same answers and asks nothing again", asked.length === 1 && await risk.getByText(/still a loss/).count() === 1); await shot(page, `card-table-${light ? "light" : "dark"}`);
    await b.set({ "trades.level": "advanced" }); await page.close();
  });
  await step("no sales to read", async () => {
    const { page, res, risk } = await open({ resale: { status: 404 } }); await res.locator("[data-risk='Not enough sales data']").waitFor(); check("nothing to score is not enough data, as in insights, never the calmest level", !(await risk.innerText()).includes(LEVELS[0]), await risk.innerText()); await page.close();
    const low = await open({ resale: { status: 404 }, T: { ...world(), 1: deal(1, 21, "Loser", [{ ...asset(1, 1100), serialNumber: 3 }], [asset(2, 900)]) } }); await low.risk.getByText(/low serial \(Item 1 #3\)/).waitFor(); check("a low serial you give counts without any sales", LEVELS.slice(2).includes(await low.risk.getAttribute("data-risk")), await low.risk.innerText()); await low.page.close();
    const reply = { status: 500 }, bad = await open({ resale: reply }); await bad.risk.getByText("Couldn't read their sales.").waitFor(); check("no answer is Unknown", await bad.risk.getAttribute("data-risk") === "Unknown"); await shot(bad.page, "card-risk-lost");
    const lost = bad.asked.length; Object.assign(reply, { status: 200 }, steady); await bad.risk.getByRole("button", { name: "Try again" }).click(); await bad.risk.getByText(/still a loss/).waitFor(); check("Try again asks once more", bad.asked.length === lost + 1, bad.asked); await bad.page.close();
  });
  await step("an item nobody has a price for", async () => { // unlisted, no RAP, no Robux: a total that is missing something never looks like a real one
    const get = async (...theirs) => { const o = await open({ T: { ...world(), 1: deal(1, 21, "Loser", [asset(1, 1100)], theirs) } }), text = await o.res.locator(".res").innerText(); await shot(o.page, `card-missing-${theirs.length}`); await o.page.close(); return text; };
    const none = await get(asset(9, 0)), some = await get(asset(9, 0), asset(2, 900));
    check("no price at all: Unknown, no R$ 0 anywhere", /Can't tell/.test(none) && /You get\s*Value Unknown\s*RAP Unknown\s*1 item without a price/.test(none) && !/R\$ 0\b/.test(none), none);
    check("one of two: at least", /You get\s*Value at least R\$ 900 ≈ \$11\.25\s*RAP at least R\$ 900/.test(some), some);
  });
  await step("a bundle", async () => { // breaks if it is left out in silence (giving it away looks like a win), its price is taken for Robux in the trade, or nothing names it
    const give = (mine, bundles = [], theirs = []) => { const t = deal(1, 21, "Loser", mine, [asset(4, 1000)]); t.offers[0].bundles = bundles; t.offers[1].bundles = theirs; return { ...world(), 1: t }; }, T = give([asset(2, 900)], [knight]);
    const { page, res } = await open({ T }), link = res.getByRole("link", { name: "Big Knight" }), chip = page.locator('.trade-row[data-id="1"] [data-rx-tn=chip]'); await link.waitFor(); const text = await res.locator(".res").innerText();
    check("no verdict by Value: at least the rest, and the whole RAP", /Can't tell/.test(text) && /You give\s*Value at least R\$ 900[^\n]*\s*RAP R\$ 5,900\s*1 bundle not on Rolimons/.test(text) && !/with R\$/.test(text), text);
    check("it is named, with its own page", await link.getAttribute("href") === "/bundles/555/", await link.getAttribute("href")); check("its row in the list can't tell either", await chip.getAttribute("data-verdict") === "unknown"); await shot(page, "card-bundle");
    await page.getByRole("button", { name: "Trade insights" }).click(); const panel = page.getByRole("dialog", { name: "Trade insights" }), mine = panel.locator('.row[data-trade="1"]'); await mine.waitFor(); await whole(mine); await mine.locator(".top").click(); await mine.getByText("This trade can't be judged: 1 bundle not on Rolimons.").waitFor();
    check("Trade insights names it too", await mine.getByRole("link", { name: "Big Knight" }).getAttribute("href") === "/bundles/555/" && /RAP R\$ 5,000/.test(await mine.innerText()), await mine.innerText()); await shot(page, "insights-bundle"); await page.keyboard.press("Escape");
    await b.set({ "trades.valueBasis": "rap" }); await res.getByText(/-R\$ 4,900/).first().waitFor(); check("by RAP it is judged with its RAP", await chip.getAttribute("data-verdict") === "loss", await res.locator(".res").innerText());
    await b.set({ "trades.preview": false, "trades.valueBasis": "value" }); await page.locator('.trade-row[data-id="1"] [data-rx-tn=chip][data-verdict=unknown]').hover(); await page.getByRole("tooltip").getByText("1 bundle not on Rolimons").waitFor(); check("the chip's tooltip says why", true); await b.set({ "trades.preview": true }); await page.close();
    const got = await open({ T: give([asset(2, 900)], [], [knight]) }); await got.risk.getByText(/1 bundle you receive can't be scored/).waitFor(); check("the risk doesn't pass for one of everything you get", !/The items you receive have stable prices/.test(await got.risk.innerText()), await got.risk.innerText()); await got.page.close();
    const alone = await open({ T: give([], [knight]) }); await alone.page.waitForTimeout(1500); const words = await alone.res.locator(".res").innerText(); check("nothing but a bundle on one side: no verdict", /Can't tell/.test(words) && /You give\s*Value Unknown/.test(words) && /1 bundle not on Rolimons/.test(words), words); await alone.page.close();
  });
  await step("from trade to trade", async () => { // breaks if a trade keeps the card of another one, or one that is gone keeps its own
    const { page, res } = await open(), verdict = (v) => page.locator(`[data-rx-tn=res][data-verdict=${v}]`), lines = () => page.locator("[data-rx-tn=item]").count(); await second(page); await page.locator('.trade-row[data-id="2"] [data-rx-tn=chip]').waitFor();
    await page.locator('.trade-row[data-id="2"]').click(); await verdict("win").waitFor(); check("another row: its own card and lines", await res.count() === 1 && await lines() === 2);
    await page.evaluate(() => roblox.take(2)); await verdict("loss").waitFor(); check("an accepted one is gone: the first that is left", await res.count() === 1); await page.evaluate(() => { roblox.take(1); roblox.take(3); }); await page.waitForTimeout(700); check("no trade: no card", await res.count() === 0);
    await page.close();
  });
  await step("in German", async () => { const { page, res } = await open({ words: DE }); await second(page); await page.locator('.trade-row[data-id="2"] [data-rx-tn=chip][data-verdict=win]').waitFor(); check("the same marks", /-R\$ 600/.test(await res.locator(".res").innerText()) && await page.locator("[data-rx-tn=item]").count() === 2); await shot(page, "card-german"); await page.close(); });
  await step("a closed trade", async () => { const { page, ck, risk, asked } = await open({ tab: "Completed" }); await page.waitForTimeout(1500); check("a finished trade has no risk and asks no sales", await risk.count() === 0 && !asked.length && await ck.count() === 1, asked); await page.close(); });
  await step("off", async () => {
    await b.set({ "trades.check": false, "trades.risk": false, "limiteds.usd": "off" }); const { page, res, ck, risk, asked } = await open(); await page.waitForTimeout(1500);
    check("off: no second result, no risk, no dollars, no request", await ck.count() + await risk.count() === 0 && !/≈/.test(await res.locator(".res").innerText()) && !asked.length, asked);
    await b.set({ "limiteds.usd": "devex" }); await res.getByText("≈ $5.70").first().waitFor(); check("the other rate, at once", true); await page.close();
  });
});
await run("trades without Rolimons", { rolimons: false }, async (b, check) => {
  const T = world(), page = await b.page("/trades", pageOf(T), routes(T, []));
  await page.getByRole("button", { name: "Trade insights" }).click(); await page.getByText(/values are not available right now/).first().waitFor();
  check("it says so, and shows no line per item", await page.locator("[data-rx-tn=item]").count() === 0);
});
