// Quick buy on a Marketplace card. See world.mjs for how to run it. Breaks if: anything is sent without the confirm or for a scripted press, a lost
// answer can be paid again after a reload or from another tab, or the setting needs a reload.
import { answers, market, noDialog, run, settled, still, stored, until, world } from "./world.mjs";

await run("buy", {}, async (b, check, step) => {
  const w = world(), open = () => b.page("/catalog", market(), answers(w));
  const cell = (p, n) => p.locator(".catalog-item-container").nth(n), buy = (p, n) => cell(p, n).locator(".rx-qb-buy"), dialog = (p) => p.locator("dialog");
  const press = async (p, n) => { await noDialog(p); await p.mouse.move(5, 700); await cell(p, n).hover(); await (await settled(buy(p, n))).click(); };
  const p = await open(), asked = []; p.on("request", (r) => asked.push(r.url()));
  await cell(p, 0).hover(); await buy(p, 0).waitFor();
  check("a hover asks nothing about money", !asked.some((u) => /currency|is-owned|economy/.test(u)), asked);
  await buy(p, 0).evaluate((e) => { e.click(); e.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); }); await still(600);
  check("a scripted press does nothing", await dialog(p).count() === 0 && w.sent.length === 0);

  await step("the confirm", async () => {
    await press(p, 0); await dialog(p).waitFor();
    let words = ""; await until("the balance after", async () => (words = (await dialog(p).innerText()).replace(/\s+/g, " ")).includes("945")); // it rolls there from 1,000
    check("the confirm: name, seller, price, balance, balance after", ["Groove", "Maker", "55", "1,000", "945"].every((x) => words.includes(x)), words);
    check("Cancel has the focus", await p.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a?.textContent; }) === "Cancel");
    await dialog(p).getByRole("button", { name: "Buy for" }).evaluate((e) => e.click()); await still(400);
    check("a scripted confirm buys nothing", w.sent.length === 0);
    await p.keyboard.press("Escape"); await dialog(p).waitFor({ state: "detached" });
    check("Escape buys nothing", w.sent.length === 0);
  });

  await step("buy it", async () => {
    await press(p, 0); await dialog(p).getByRole("button", { name: "Buy for" }).dblclick();
    await until("one purchase", () => w.sent.length); await still(500);
    check("a double press is one purchase, at the price of the confirm", w.sent.length === 1 && w.sent[0].expectedPrice === 55 && String(w.sent[0].expectedPurchaserId) === "10", w.sent);
    await cell(p, 0).getByText("Owned").first().waitFor(); check("the card shows it at once", true);
    check("the card's link never opened", await p.evaluate(() => window.opened) === 0);
  });

  // not enough, limited, free
  await step("not enough, limited, free", async () => {
    await press(p, 1); await dialog(p).getByText("4,000 more").waitFor();
    check("short: how many, and no Buy", await dialog(p).getByRole("button", { name: "Buy for" }).count() === 0); await noDialog(p);
    await cell(p, 2).hover(); check("a Limited only offers to open its page", (await buy(p, 2).innerText()).trim() === "View");
    await cell(p, 4).hover(); check("a free one says Get", (await buy(p, 4).innerText()).trim() === "Get");
  });

  // the ownership can't be read
  await step("ownership unreadable", async () => {
    const before = w.sent.length; w.ownedFails = true; await press(p, 4); await p.getByText("Nothing was bought").first().waitFor();
    check("can't read who owns it: no confirm", await dialog(p).count() === 0 && w.sent.length === before);
  }); w.ownedFails = false;

  // no clear answer. The rest of this step needs its first half
  await step("no clear answer", async () => {
    w.buy = () => ({ status: 500 }); w.sent.length = 0;
    await p.mouse.move(5, 500); await press(p, 5); await dialog(p).getByRole("button", { name: "Buy for" }).click();
    await until("the payment", () => w.sent.length); await dialog(p).waitFor({ state: "detached" });
    await cell(p, 5).hover(); // the pointer was on the dialog: Roblox takes its cart box away, and our button with it, until the card is pointed at again
    await cell(p, 5).getByText("Not confirmed").waitFor(); check("no answer: Not confirmed, sent once", w.sent.length === 1);
    const key = w.sent[0].idempotencyKey, jobs = Object.values(await stored(b, "mcp.jobs")).filter((j) => j.state === "unknown");
    check("it stays on record", jobs.length === 1 && jobs[0].ids.target === "Asset:6", jobs);
    w.buy = world().buy;
    for (const [how, go] of [["after a reload", async () => { await p.reload(); return p; }], ["in another tab", open]]) {
      const q = await go(); // one at a time: a tab behind another one waits with its requests
      await press(q, 5); await q.getByText("Did this go through?").waitFor(); await still(300);
      check(`${how}: it asks instead of buying`, w.sent.length === 1);
      await q.getByRole("button", { name: "Check again" }).click(); await q.getByText("you don't own it").first().waitFor(); check(`${how}: looking again only reads`, w.sent.length === 1);
      if (how === "after a reload") await q.keyboard.press("Escape");
      else {
        await q.getByRole("button", { name: "It did not go through" }).click(); await dialog(q).getByRole("button", { name: "Buy for" }).click();
        await until("the second try", () => w.sent.length === 2); check("the second try has the first one's key", w.sent[1].idempotencyKey === key, w.sent);
      }
    }
  }); w.buy = world().buy;

  // bought a moment ago, and Roblox still answers "not owned"
  await step("Roblox is behind", async () => {
    await p.bringToFront(); w.sent.length = 0; w.owned.clear(); await p.reload(); await press(p, 0); await p.getByText("You paid for this a moment ago").first().waitFor();
    check("bought before the reload, and not owned says Roblox: no confirm, nothing sent", await dialog(p).count() === 0 && w.sent.length === 0, w.sent);
  }); await b.worker.evaluate(() => chrome.storage.local.remove("mcp.jobs"));

  // the account changes between the confirm and the press
  await step("another account", async () => {
    await p.bringToFront(); w.sent.length = 0; w.owned.clear(); await p.reload(); await press(p, 0); await dialog(p).getByRole("button", { name: "Buy for" }).waitFor(); w.uid = 77;
    await dialog(p).getByRole("button", { name: "Buy for" }).click(); await p.getByText("same Roblox account").first().waitFor(); check("another account: nothing is sent", w.sent.length === 0);
  }); w.uid = 10;

  // keyboard, and live settings
  await step("keyboard", async () => { await p.bringToFront(); await p.reload(); await p.mouse.move(5, 600); await cell(p, 0).locator("a").focus(); await buy(p, 0).waitFor({ timeout: 3000 }); check("Buy comes with the keyboard too", true); });
  await step("the setting", async () => {
    await b.set({ "catalog.quickBuy": false }); await until("Buy goes", async () => await p.locator(".rx-qb-buy").count() === 0); check("off, live", true);
    await b.set({ "catalog.quickBuy": true }); await p.mouse.move(6, 600); await cell(p, 0).hover(); await buy(p, 0).waitFor(); check("on again, live", true);
  });
  const out = await b.page("/catalog", market(null), { ...answers(w), "https://users.roblox.com/v1/users/authenticated": async () => ({ status: 401 }) });
  await cell(out, 0).hover(); await still(900); check("signed out: no Buy", await out.locator(".rx-qb-buy").count() === 0);
});
