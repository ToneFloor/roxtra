// Trade insights while its settings change, rules that are read late, and the way out of its filters. See world.mjs for how to run it.
// Breaks if: the button that declines outlives the switch behind it, the Rules tab needs a second visit, Rolimons is still named or counted after it was switched off, its values
// are fetched again when it comes back, or a filter hides every trade and nothing there takes it away.
import { press, whole } from "./steps.mjs";
import { html, ME, run, shot, store, until, usual, v2 } from "./world.mjs";

const me = { id: ME, name: "me", displayName: "me" }, asset = (n, rap) => ({ id: 700 + n, assetId: n, name: `Item ${n}`, serialNumber: null, recentAveragePrice: rap, originalPrice: 0, assetStock: 0 });
const deal = (id, uid, name, mine, theirs) => ({ id, status: "Open", created: "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: mine, robux: 0 }, { user: { id: uid, name, displayName: name }, userAssets: theirs, robux: 0 }] });
// by Rolimons: -600, +300 and -300 with a projected item. By RAP: -200, +100 and -100
const T = { 1: deal(1, 21, "Loser", [asset(1, 1100)], [asset(2, 900)]), 2: deal(2, 22, "Winner", [asset(2, 900)], [asset(4, 1000)]), 3: deal(3, 23, "Faker", [asset(1, 1100)], [asset(4, 1000)]) };
const none = { data: [], nextPageCursor: null }, routes = (over) => ({ "https://trades.roblox.com/v1/trades/Inbound?*": { data: Object.values(T).map((t) => ({ id: t.id, user: t.offers[1].user, created: t.created, status: "Open" })), nextPageCursor: null },
  "https://trades.roblox.com/v1/trades/*": none, "https://trades.roblox.com/v2/trades/*": async (q) => ({ json: v2(T[Number(q.url().split("/").at(-1))]) }),
  "https://catalog.roblox.com/v1/catalog/items/details": { data: [1, 2, 4].map((id) => ({ id, itemType: "Asset", name: `Item ${id}` })) } /* no sales of any */, ...usual, ...over });
const RULES = { [`roxtra.tradeRules@${ME}`]: { rules: { autoDeclineInbound: true, blockedUserIds: [21], maxLossRobux: 250 }, audit: [], evaluated: [] } };

await run("insights", { settings: { "trades.rules": true, "trades.live": true } }, async (b, check, step) => {
  await store(b, RULES);
  let go; const held = new Promise((ok) => { go = ok; }), account = async () => { await held; return { json: me }; };
  const page = await b.page("/trades", html("<h1>Trades</h1>", { me: 0 }), routes({ "https://users.roblox.com/v1/users/authenticated": account })), panel = page.getByRole("dialog", { name: "Trade insights" });
  const words = () => panel.innerText(), says = (what, re) => until(page, what, async () => re.test(await words())), rows = panel.locator("[data-trade]:not([data-rx-leaving])"), loser = rows.filter({ hasText: "Loser" }), red = panel.getByRole("button", { name: /^Decline 1 flagged trade/ });
  await page.getByRole("button", { name: "Trade insights" }).click();

  await step("rules that are read late", async () => {
    const save = panel.getByRole("button", { name: "Save rules" });
    await press(panel.getByRole("tab", { name: "Rules" })); await page.waitForTimeout(1500); check("the Rules tab waits for them", !await save.count() && !/not loaded/.test(await words()), await words());
    go(); await save.waitFor(); check("and fills in by itself", await panel.getByLabel("Always flag these user IDs").inputValue() === "21"); await shot(page, "insights-rules-late");
  });
  go(); await press(panel.getByRole("tab", { name: "Received" })); await red.waitFor();

  await step("Live and the rules", async () => {
    check("live: one flagged, one left alone for its projected item", /1 trade would be declined\. 1 trade left alone/.test(await words()), await words());
    await b.set({ "trades.live": false }); await until(page, "the button is gone", async () => !await red.count());
    check("Live switched off while it is open: no button, and it says dry run", /Rules: dry run/.test(await words()) && /Would decline: Loser is on your blocked list/.test(await words()), await words());
    await b.set({ "trades.rules": false }); await until(page, "the tab is gone", async () => !await panel.getByRole("tab", { name: "Rules" }).count());
    check("the rules switched off: nothing is judged", !/Would decline|dry run|left alone/.test(await words()) && await rows.count() === 3, await words());
    await b.set({ "trades.rules": true, "trades.live": true }); await red.waitFor(); check("on again: the tab and the button are back", await panel.getByRole("tab", { name: "Rules" }).count() === 1);
  });

  await step("Rolimons", async () => {
    await press(loser.locator(".top")); await says("the opened trade has its values", /You give[\s\S]*Value R\$ 1,500/);
    await press(rows.filter({ hasText: "Faker" }).locator(".top")); await says("a risk names the projected item", /flagged as projected on Rolimons/); await shot(page, "insights-rolimons-on");
    await b.set({ "trades.rolimons": false }); await says("counted by RAP", /-R\$ 200/);
    check("Rolimons off: no word, no link, no value of it", !/rolimons|value|demand|trend|projected|left alone/i.test(await words()) && await panel.locator('a[href*="rolimons"]').count() === 0, await words()); await shot(page, "insights-rolimons-off");
    await b.set({ "trades.rolimons": true }); await says("its values count again", /-R\$ 600/);
    check("on again: words, links, values and the rule about projected items, without asking for them", /Values from Rolimons/.test(await words()) && /Value R\$ 1,500/.test(await words()) && /1 trade left alone/.test(await words()) && /flagged as projected/.test(await words()) && await panel.locator('a[href*="rolimons.com/item"]').count() === 4 && b.rol.asked === 1, [b.rol.asked, await words()]);
  });

  await step("the risk", async () => {
    const risk = loser.locator("[data-risk]"); check("an opened trade has its risk", await risk.count() === 1);
    await b.set({ "trades.risk": false }); await until(page, "no risk any more", async () => !await risk.count()); check("switched off: the trade stays open without it", await loser.getByText("You give", { exact: true }).isVisible());
    await b.set({ "trades.risk": true }); await risk.waitFor();
  });

  await step("the filters", async () => {
    const box = page.getByRole("dialog", { name: "Filters" }), clear = page.getByRole("button", { name: "Clear filters" }), search = panel.getByRole("searchbox"), filter = panel.getByRole("button", { name: /^Filter/ });
    await press(filter); await whole(box); await press(box.getByRole("button", { name: /^Result/ })); await press(page.getByRole("option", { name: "Win" })); await until(page, "one is left", async () => await rows.count() === 1);
    check("the last thing in the box takes the filters off", (await box.getByRole("button").allInnerTexts()).at(-1) === "Clear filters"); await shot(page, "insights-filter-box");
    await press(box.getByRole("button", { name: "Clear filters" })); await until(page, "all are back", async () => await rows.count() === 3);
    check("and says so in both places", await filter.innerText() === "Filter" && /Any result/.test(await box.innerText()), [await filter.innerText(), await box.innerText()]);
    await page.keyboard.press("Escape"); await box.waitFor({ state: "detached" });
    await search.fill("nobody has this"); await panel.getByText("Nothing matches", { exact: true }).waitFor(); check("nothing matches: one way out, in the message", await clear.count() === 1); await shot(page, "insights-none");
    await press(clear); await until(page, "all are back", async () => await rows.count() === 3); check("it empties the search too", await search.inputValue() === "" && !await clear.count());
    await search.fill("winner"); await until(page, "one is left", async () => await rows.count() === 1);
    await b.set({ "trades.filter": false }); await until(page, "no filter, no field", async () => await rows.count() === 3 && !await search.isVisible()); check("searching switched off: every trade shows again", true);
    await b.set({ "trades.filter": true }); await search.waitFor(); check("on again: an empty field", await search.inputValue() === "");
  });
});
