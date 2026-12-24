// The window where a trade is made: the warning inside Roblox's own confirm box. See world.mjs for how to run it.
// Breaks if: an unread item gives a verdict, the warning presses, covers or moves Roblox's buttons, another box of the page
// gets it, or old prices decide without a word about their age.
import { CSS, makingPage, tradesPage } from "./tradespage.mjs";
import { html, ROLIMONS, run, shot, store, usual, v2 } from "./world.mjs";

const it = (n, rap, more) => ({ id: 700 + n, assetId: n, name: `Item ${n}`, serialNumber: null, recentAveragePrice: rap, ...more });
/** Items 1 and 2 for item 4. `robux`: typed on Bob's side. `theirs`: what stands there instead. `late`: ms until Roblox's window comes. */
const page = (robux, light, { theirs = [it(4, 1000)], late } = {}) => html(makingPage({ userAssets: [it(1, 1100), it(2, 900)] }, { userAssets: theirs, robux }, { late }), { light, css: CSS });
const BOX = ".foundation-web-dialog-content", ok = `${BOX} .gap-x-small button:first-child`, no = `${BOX} .gap-x-small button:last-child`;

await run("trade window", {}, async (b, check, step) => {
  const box = (p) => p.locator(`${BOX} [role=status]`);
  for (const light of [false, true]) await step(light ? "light" : "dark", async () => {
    const p = await b.page("/users/42/trade", page("", light), usual);
    await p.waitForTimeout(800); await p.locator("#make").click(); await box(p).getByText(/This trade is a loss for you/).waitFor();
    const words = await box(p).innerText();
    check("both sides, by Value with RAP where there is none", /R\$ 2,400/.test(words) && /R\$ 1,200/.test(words) && /-50/.test(words), words); // 1500 + 900 (no Value: its RAP) against 1200
    check("Roblox's buttons are free and nothing was pressed", await p.locator(ok).isVisible() && await p.evaluate(() => window.sent) === 0);
    await shot(p, `confirm-${light ? "light" : "dark"}`);
    await p.locator(ok).click(); check("Send stays Roblox's", await p.evaluate(() => window.sent) === 1);
    await p.locator("#other").click(); await p.waitForTimeout(600); check("another window gets nothing", await box(p).count() === 0); await p.close();
  });
  await step("not everything is known", async () => {
    const p = await b.page("/users/42/trade", page("", false, { theirs: [{ name: "?" }] }), usual);
    await p.waitForTimeout(800); await p.locator("#make").click(); await box(p).getByText("Can't tell").waitFor(); check("a slot nobody can read: no verdict", /Not judged: 1 item without a price\. Check both sides yourself\. Values from Rolimons, updated /.test(await box(p).innerText()) && /You get\s*Unknown/.test(await box(p).innerText()), await box(p).innerText()); await shot(p, "confirm-unknown"); await p.close();
    const q = await b.page("/users/42/trade", page("1.5k", false), usual);
    await q.waitForTimeout(800); await q.locator("#make").click(); await box(q).getByText("Can't tell").waitFor(); check("Robux that can't be read: no verdict", true); await q.close();
  });
  await step("a slow window", async () => { // breaks if a click on nothing forgets the press, a slow computer leaves the window without its text, another button's window gets it, or a press inside a window counts
    const p = await b.page("/users/42/trade", page("", false, { late: 3000 }), usual); await p.waitForTimeout(800);
    await p.locator("#make").click(); await p.locator("h1").click(); await box(p).getByText(/This trade is a loss for you/).waitFor(); check("a click on the page in between changes nothing", true);
    check("above the whole row of buttons", await p.locator(`${BOX} .gap-x-small`).evaluate((f) => f.children.length === 2 && !!f.previousElementSibling?.shadowRoot));
    await p.locator(ok).click(); await p.locator("#other").click(); await p.waitForTimeout(600); check("the window's own button is no new press", await p.locator(BOX).count() === 1 && await box(p).count() === 0);
    await p.locator(no).click(); await p.locator("#make").click(); await p.locator("#other").click(); await p.waitForTimeout(600); check("another button's window, while the slow one is on its way, gets nothing", await p.locator(BOX).count() === 1 && await box(p).count() === 0); await p.close();
  });
  await step("the trades page", async () => { // breaks if Decline or Counter gets the verdict, or the page's own words are taken where only Roblox's record knows
    const me = { id: 10, name: "me", displayName: "me" }, them = { id: 42, name: "bob", displayName: "Bob" }, created = "2026-12-01T00:00:00Z";
    const lot = (id, give, get, robux, bundles) => ({ id, status: "Open", created, offers: [{ user: me, userAssets: give, robux: 0, bundles }, { user: them, userAssets: get, robux }] });
    /** `trades`: on the page. `answers`: Roblox's records, when they aren't the same. */
    const show = (trades, { tab = "Inbound", answers = {}, ...how } = {}) => b.page("/trades", html(tradesPage({ [tab]: trades }, { open: tab, ...how }), { css: CSS }), { [`https://trades.roblox.com/v1/trades/${tab}?*`]: { data: trades.map((t) => ({ id: t.id, user: them, created, status: "Open" })), nextPageCursor: null }, "https://trades.roblox.com/v1/trades/*?*": { data: [], nextPageCursor: null },
      ...Object.fromEntries(trades.map((t) => [`https://trades.roblox.com/v2/trades/${t.id}`, answers[t.id] ?? v2(t)])), "https://catalog.roblox.com/v1/catalog/items/details*": async (q) => ({ json: { data: (q.postDataJSON()?.items ?? []).map(({ id }) => ({ id, itemType: "Asset", name: `Item ${id}`, collectibleItemId: `0000000${id}-0000-4000-8000-000000000000` })) } }), "https://apis.roblox.com/marketplace-sales/v1/item/*/resale-data": { recentAveragePrice: 700, priceDataPoints: [], volumeDataPoints: [] }, ...usual });
    const press = async (p, n) => { await p.locator(".trade-buttons button").nth(n).click(); }, win = lot(5, [it(2, 900)], [it(4, 1000)], 1001);
    const p = await show([win]); await p.locator("[data-rx-tn=chip]").waitFor(); await press(p, 0); await box(p).getByText(/This trade is a win for you/).waitFor(); const words = await box(p).innerText();
    check("Robux come from Roblox's record, and count after the fee", /R\$ 1,900/.test(words) && /after Roblox's 30% fee/.test(words), words); await shot(p, "confirm-trades"); // 1200 + 700
    for (const n of [1, 2]) { await p.locator(no).click(); await press(p, n); await p.waitForTimeout(600); check(`button ${n + 1} asks something else: nothing`, await p.locator(BOX).count() === 1 && await box(p).count() === 0); } await p.close();
    const out = await show([win], { tab: "Outbound" }); await out.locator("[data-rx-tn=chip]").waitFor(); await press(out, 0); await out.waitForTimeout(600); check("canceling an outgoing one: nothing", await out.locator(BOX).count() === 1 && await box(out).count() === 0); await out.close();
    const big = lot(5, [it(2, 900)], [it(4, 1000)], 1000, [{ ...it(555, 5000), name: "Big bundle" }]);
    for (const [basis, says] of [["value", /Can't tell\s*You give\s*at least R\$ 900\s*RAP R\$ 5,900[\s\S]*Not judged: 1 bundle not on Rolimons\. Check both sides yourself\./], ["rap", /This trade is a loss for you: -R\$ 4,200 \(-71%\)\s*You give\s*R\$ 5,900/]]) {
      await b.set({ "trades.valueBasis": basis }); const r = await show([big]); await r.locator("[data-rx-tn=chip]").waitFor(); await press(r, 0); await box(r).getByText(/Can't tell|This trade/).waitFor();
      check(`a bundle, by ${basis}`, says.test(await box(r).innerText()), await box(r).innerText()); await shot(r, `confirm-bundle-${basis}`); await r.close();
    }
    await b.set({ "trades.valueBasis": "value" });
    const rap = await show([lot(6, [it(2, 900)], [it(9, 0)], 1000)]); await rap.locator("[data-rx-tn=chip]").waitFor(); await press(rap, 0); await box(rap).getByText(/This trade is a win for you/).waitFor(); check("an item without a price here or at Rolimons: its RAP comes from Roblox", /R\$ 1,400/.test(await box(rap).innerText()), await box(rap).innerText()); await rap.close(); // 700 + 700 against 900
    // breaks if a trade that is only like the open one decides, or if nobody looks for the trade while the marks on the page are off
    const older = lot(4, [it(1, 1100)], [it(4, 1000)], 100), now = lot(5, [it(1, 1100)], [it(4, 1000)], 10_000);
    for (const native of [true, false]) { await b.set({ "trades.native": native }); const q = await show([now, older], { words: undefined }); await q.waitForTimeout(1500); await press(q, 0); await box(q).getByText(/This trade is a win for you/).waitFor(); check(`the open trade's own Robux, not the old trade's 100 (marks ${native ? "on" : "off"})`, /R\$ 8,200/.test(await box(q).innerText()), await box(q).innerText()); await q.close(); } // 1200 + 7000 against 1500
    const lost = await show([now, older], { answers: { 5: async () => ({ status: 500 }) } }); await lost.waitForTimeout(1500); await press(lost, 0); await box(lost).getByText("Not checked").waitFor(); check("its own record doesn't come: no verdict from another trade", !/R\$/.test(await box(lost).innerText()), await box(lost).innerText()); await lost.close();
    await b.set({ "trades.native": true });
  });
  await step("old prices", async () => {
    await store(b, { "rx.rol.items": ROLIMONS, "rx.rol.meta": { etag: null, fetchedAt: Date.now() - 3 * 3_600_000, lastAttempt: Date.now(), backoffUntil: 0, failed: true } });
    const p = await b.page("/users/42/trade", page("1000", false), usual); await p.waitForTimeout(800); await p.locator("#make").click(); const at = () => p.locator(ok).evaluate((e) => e.getBoundingClientRect().top); await box(p).waitFor(); const was = await at();
    await box(p).getByText(/This trade is a loss for you/).waitFor(); const words = await box(p).innerText(), now = await at(); await shot(p, "confirm-old-prices");
    check("beside the verdict: how old the prices are, and that Rolimons didn't answer", /Values from Rolimons, updated 3h ago \(Rolimons couldn't be reached, showing older values\)/.test(words), words);
    check("Roblox's buttons stay where they are when the verdict comes", now === was, { was, now }); await p.close();
  });
  await step("off", async () => { await b.set({ "trades.confirm": false }); const p = await b.page("/users/42/trade", page("", false), usual); await p.waitForTimeout(800); await p.locator("#make").click(); await p.waitForTimeout(600); check("off: nothing", await box(p).count() === 0); await p.close(); });
});
