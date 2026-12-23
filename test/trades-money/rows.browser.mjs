// The card beside a trade row, its quick links and the proof picture, with every other trade feature on. See world.mjs for how to run it.
// Breaks if: a row gets two tips, a trade is read again at each hover, the open insights row repeats itself in a card, or a picture is made for a trade that isn't completed.
import fs from "node:fs";
import { whole } from "./steps.mjs";
import { html, ME, run, shot, SHOTS, until, usual, v2 } from "./world.mjs";

const me = { id: ME, name: "me", displayName: "me" }, asset = (n, rap, serialNumber = null) => ({ id: 700 + n, assetId: n, name: `Item ${n}`, serialNumber, recentAveragePrice: rap });
const deal = (id, uid, name, mine, theirs, status) => ({ id, status, created: "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: mine, robux: 0 }, { user: { id: uid, name, displayName: name }, userAssets: theirs, robux: 100 }] });
const T = { 1: deal(1, 21, "Loser", [asset(1, 1100, 7)], [asset(2, 900)], "Open"), 2: deal(2, 22, "Winner", [asset(2, 900)], [asset(4, 1000)], "Completed") };
T[2].offers[0].bundles = [{ ...asset(555, 5000, 12), name: "Big Knight", bundle: true }]; // the finished trade: its card, its picture
const card = (a) => `<li><a href="https://www.roblox.com/${a.bundle ? "bundles" : "catalog"}/${a.assetId}/x"><img width="92" height="92" alt=""></a><div>${a.name}</div></li>`;
const side = (title, o) => `<section><h3>${title}</h3><ul class="x-cards">${[...o.userAssets, ...o.bundles ?? []].map(card).join("")}</ul><div><span>Robux Offered</span> <span><span class="icon-robux-16x16"></span><span>${o.robux}</span></span></div></section>`;
const pageOf = (t, tab, light) => html(`<h1>Trades</h1><div class="x-wrap"><div class="x-left"><div role="tablist">${["Inbound", "Outbound", "Completed", "Inactive"].map((n) => `<button role="tab" aria-selected="${n === tab}">${n}</button>`).join("")}</div>
  <div class="x-row" data-id="${t.id}"><a href="https://www.roblox.com/users/${t.offers[1].user.id}/profile"><img width="40" height="40" alt=""></a><div><span>${t.offers[1].user.name}</span><span>Pending</span></div><span>Dec 1, 2026</span></div></div><div>${side("Items you will give", t.offers[0])}${side("Items you will receive", t.offers[1])}</div></div>`,
  { light, css: ".x-wrap{display:flex;gap:24px}.x-left{width:340px}.x-row{display:flex;gap:8px;padding:8px}.x-cards{display:flex;gap:12px;list-style:none;padding:0}" });
const asked = [], list = (t) => ({ data: [{ id: t.id, user: t.offers[1].user, created: t.created, status: t.status }], nextPageCursor: null }), none = { data: [], nextPageCursor: null };
const routes = { "https://trades.roblox.com/v1/trades/Inbound?*": list(T[1]), "https://trades.roblox.com/v1/trades/Completed?*": list(T[2]), "https://trades.roblox.com/v1/trades/Outbound?*": none, "https://trades.roblox.com/v1/trades/Inactive?*": none,
  "https://trades.roblox.com/v2/trades/*": async (q) => { asked.push(q.url()); return { json: v2(T[Number(q.url().split("/").at(-1))]) }; }, ...usual };

await run("trade rows", { settings: { "trades.rules": true, "trades.live": true, "trades.blockUser": true, "money.mode": "buy" } }, async (b, check, step) => {
  for (const light of [false, true]) await step(light ? "light" : "dark", async () => {
    asked.length = 0;
    const p = await b.page("/trades", pageOf(T[1], "Inbound", light), routes), row = p.locator(".x-row"), tip = p.locator(".k-pp:visible:not([inert])");
    await row.locator("[data-rx-tn=chip]").waitFor(); await row.hover(); await tip.getByText("You give").waitFor();
    const words = await tip.innerText(); check("both sides with their worth", /R\$ 1,500/.test(words) && /R\$ 970/.test(words) && /#7/.test(words) && /-35/.test(words), words); // 900 (its RAP) + 70 after the fee
    check("one panel, and the result's own tip is gone", await tip.count() === 1 && !(await row.locator("[data-rx-tn=chip]").getAttribute("title")));
    check("the partner's links", (await tip.getByRole("link").evaluateAll((l) => l.map((a) => new URL(a.href).pathname))).join() === "/users/21/profile,/users/21/trade,/player/21", await tip.getByRole("link").evaluateAll((l) => l.map((a) => a.href)));
    await shot(p, `card-${light ? "light" : "dark"}`);
    await p.mouse.move(900, 800); await until(p, "the card leaves", async () => await tip.count() === 0); const n = asked.length; await row.hover(); await tip.getByText("You give").waitFor(); check("the next hover asks nothing", asked.length === n, asked);
    await p.mouse.move(900, 800); await until(p, "it leaves", async () => await tip.count() === 0); await row.locator("a").hover(); await p.waitForTimeout(1600); check("on the partner's link no trade card: the player card opens there", await tip.count() === 0); await shot(p, `player-${light ? "light" : "dark"}`);
    await row.getByText("Pending").hover(); await tip.getByText("You give").waitFor(); check("back on the row: the trade card", await tip.count() === 1);
    await p.mouse.move(900, 800); check("no proof on an open trade", await p.getByRole("button", { name: "Save proof picture" }).count() === 0);
    if (!light) { // the same trade in Trade insights
      await p.getByRole("button", { name: "Trade insights" }).click(); const panel = p.getByRole("dialog", { name: "Trade insights" }), mine = panel.locator(".row").first(); await mine.waitFor(); await whole(mine);
      await mine.hover(); await tip.getByText("You give").waitFor(); check("insights opens the same card", true);
      await p.mouse.move(5, 895); await until(p, "it leaves", async () => await tip.count() === 0); await mine.click(); await p.waitForTimeout(700); check("no card over the row that is open", await tip.count() === 0); await shot(p, "insights-open");
    }
    await p.close();
  });
  await step("proof", async () => {
    const p = await b.page("/trades", pageOf(T[2], "Completed", false), routes), save = p.getByRole("button", { name: "Save proof picture" }); await p.locator("[data-rx-tn=res]").getByRole("button", { name: "Save proof picture" }).waitFor(); check("one button, in the result card", await save.count() === 1); await save.scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await shot(p, "proof-button");
    const [file] = await Promise.all([p.waitForEvent("download"), save.first().click()]); check("named after the trade", file.suggestedFilename() === "roxtra-trade-2.png", file.suggestedFilename());
    const png = fs.readFileSync(await file.path()); check("a PNG, twice as sharp", png.readUInt32BE(0) === 0x89504e47 && png.readUInt32BE(16) === 1920, png.length); if (SHOTS) fs.writeFileSync(`${SHOTS}/proof.png`, png);
    await p.locator(".x-row").hover(); const tip = p.locator(".k-pp:visible:not([inert])"); await tip.getByRole("button", { name: "Save proof picture" }).waitFor(); check("also on its row", true);
    check("the card beside the row names the bundle, with its RAP, and can't tell", /Can't tell/.test(await tip.innerText()) && /at least R\$ 900\s*RAP R\$ 5,900/.test(await tip.innerText()) && /Big Knight\s*#12\s*RAP R\$ 5,000/.test(await tip.innerText()), await tip.innerText()); await shot(p, "card-bundle"); await p.close();
  });
  await step("a trade that can't be read", async () => { // breaks if it is asked for in a circle while the pointer rests, or never again
    let up = false, tries = 0; const p = await b.page("/trades", pageOf(T[1], "Inbound", false).replace("Pending", "Waiting"), { "https://trades.roblox.com/v2/trades/1": async () => { tries++; return up ? { json: v2(T[1]) } : { status: 400 }; }, ...routes }), row = p.locator(".x-row"), tip = p.locator(".k-pp:visible:not([inert])");
    await p.evaluate(() => sessionStorage.clear()); await p.reload(); await row.waitFor(); await p.waitForTimeout(1500); await row.hover(); await p.waitForTimeout(1200); const n = tries; await p.waitForTimeout(2500); check("no card, and not asked in a circle", await tip.count() === 0 && n > 0 && tries === n, [n, tries]);
    up = true; await p.mouse.move(900, 800); await p.waitForTimeout(400); await row.hover(); await tip.getByText("You give").waitFor(); check("the next visit of the pointer asks again", tries > n, [n, tries]); await p.close();
  });
  await step("streamer mode", async () => { await b.set({ "streamer.preset": "streaming" }); const p = await b.page("/trades", pageOf(T[1], "Inbound", false), routes); await p.waitForTimeout(1500); await p.locator(".x-row").hover(); await p.waitForTimeout(1200); await shot(p, "card-streamer"); const t = p.locator(".k-pp:visible:not([inert])"); check("no amount is readable in the card", !await t.count() || await t.getByText("R$ 1,500").count() === 0 || await t.locator(".tp").evaluate((e) => { const c = getComputedStyle(e); return c.filter !== "none" || c.visibility === "hidden"; })); await p.close(); await b.set({ "streamer.preset": "off" }); });
  check("nothing was accepted, declined or sent", !b.leaks.some((l) => /^POST .*trades/.test(l)), b.leaks);
});
