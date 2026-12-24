// The communities' Robux in ROXTRA's group in the top bar, beside its neighbours there and the balance with its tip. See world.mjs for how to run it.
// Breaks if: a community that can't be read counts as 0 without a word, a page change asks again, streamer mode shows an amount, the two tips open over each other, or a page that stays
// open keeps the sum from hours ago.
import { inExtension } from "../items/old.mjs";
import { barPage } from "../look/bar.mjs";
import { run, shot, until, usual } from "./world.mjs";

const role = (id, name, rank) => ({ group: { id, name, memberCount: 5, owner: { userId: rank === 255 ? 10 : 9 } }, role: { id, name: "r", rank } });
const world = () => { const w = { asked: 0, robux: 7000 }; w.routes = { "https://groups.roblox.com/v1/users/10/groups/roles*": { data: [role(5, "Mine", 255), role(6, "Also mine", 255), role(7, "Not mine", 1)] },
  "https://economy.roblox.com/v1/groups/5/currency": async () => { w.asked++; return w.down ? { status: 503 } : { json: { robux: w.robux } }; }, "https://economy.roblox.com/v1/groups/6/currency": async () => { w.asked++; return w.down ? { status: 503 } : { json: { robux: 550 } }; }, "https://economy.roblox.com/v1/groups/7/currency": async () => { w.asked++; return { status: 403, json: { errors: [{ code: 3, message: "no" }] } }; },
  "https://economy.roblox.com/v1/groups/*/revenue/summary/day": { recurringRobuxStipend: 0, itemSaleRobux: 100, purchasedRobux: 0, tradeSystemRobux: 0, pendingRobux: 40, groupPayoutRobux: 0, individualToGroupRobux: 0 }, ...usual }; return w; };

const home = (light = false) => barPage({ mode: light ? "light" : "dark", content: "<h1>Home</h1>" }).replace("1,234", "12K+"), KEY = 'li.rx-bar[data-rx-key="bar:funds"]', SHOWN = (l) => { const n = l.locator(".n"); return n.innerText({ timeout: 500 }).catch(() => ""); };
await run("community funds", { settings: { "bar.friendsButton": true, "bar.messagesButton": true, "bar.privacy": true, "bar.groupFunds": true, "money.mode": "buy", "money.style": "italic" } }, async (b, check, step) => {
  for (const light of [false, true]) await step(light ? "light" : "dark", async () => {
    const w = world(), p = await b.page("/home", home(light), w.routes), mine = p.locator(KEY);
    await until(p, "the total", async () => /^R\$ 7\.55?K$/.test(await SHOWN(mine))); check("the two I own, not the third", w.asked === 2, w.asked);
    await p.locator("#rx-navbal").waitFor(); check("read out with the exact number", await mine.getByRole("button").getAttribute("aria-label") === "Community funds, R$ 7,550", await mine.innerHTML());
    const at = []; for (const id of ["friends", "messages", "funds", "privacy"]) at.push(await p.locator(`li.rx-bar[data-rx-key="bar:${id}"]`).boundingBox()); at.push(await p.locator(".age-bracket-label").boundingBox(), await p.locator("#navbar-robux").boundingBox());
    check("friends, messages, funds, privacy, my name, my Robux: in that order, inside the bar", at.every((r, i) => r && r.y >= -1 && r.y + r.height <= 41 && (!i || r.x >= at[i - 1].x + at[i - 1].width - 1)), at);
    await p.locator("#navbar-robux").hover(); const tip = p.getByRole("tooltip"); await tip.getByText(/Worth/).waitFor(); check("money.style: the worth is in italics", await tip.locator("i").innerText() === "$154.31", await tip.innerHTML()); await shot(p, `tip-${light ? "light" : "dark"}`);
    await mine.getByRole("button").click(); const panel = p.getByRole("dialog", { name: "Community funds" }); await panel.getByText("R$ 40 pending").nth(1).waitFor(); const words = await panel.innerText(); check("each community, and the total with my own", /R\$ 7,550/.test(words) && /R\$ 19,895 with your own R\$ 12,345/.test(words), words);
    await p.waitForTimeout(300); check("the tip is gone", await tip.count() === 0 || !await tip.first().isVisible()); await shot(p, `funds-${light ? "light" : "dark"}`);
    await p.reload(); await until(p, "the total, kept", async () => /7\.5/.test(await SHOWN(mine))); check("the next page asks nothing", w.asked === 2, w.asked); await p.close();
  });
  await step("back after a while", async () => {
    const w = world(), p = await b.page("/home", home(), w.routes), mine = p.locator(KEY), back = async () => { await inExtension(p, "{ const now = Date.now; Date.now = () => now() + 360_000; }"); await p.evaluate(() => { dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); }); };
    await until(p, "the total", async () => /^R\$ 7\.55?K$/.test(await SHOWN(mine))); w.robux = 9000; await back(); await until(p, "the total of now", async () => /^R\$ 9\.55?K$/.test(await SHOWN(mine)));
    w.down = true; const n = w.asked; await back(); await until(p, "both asked, three times each", async () => w.asked >= n + 6, 20_000); await p.waitForTimeout(700); check("no answer: the number stays", /^R\$ 9\.55?K$/.test(await SHOWN(mine)), await SHOWN(mine)); await p.close();
  });
  await step("named communities", async () => {
    await b.set({ "bar.groupFundsIds": "5, 7" }); const w = world(), p = await b.page("/home", home(), w.routes), mine = p.locator(KEY); await until(p, "at least", async () => await SHOWN(mine) === "R$ 7K+");
    await mine.getByRole("button").click(); const panel = p.getByRole("dialog", { name: "Community funds" }); await panel.getByText("Your role can't see its funds").waitFor(); await panel.getByText(/with your own/).waitFor(); check("the one I may not see is unknown, not 0", /At least R\$ 7,000/.test(await panel.innerText()) && /At least R\$ 19,345 with your own/.test(await panel.innerText()), await panel.innerText()); await shot(p, "funds-unknown"); await p.keyboard.press("Escape");
    await b.set({ "streamer.preset": "streaming" }); await p.waitForTimeout(800); await shot(p, "funds-streamer"); check("streamer mode: no amount to read", !await mine.locator(".n").evaluate((e) => { const c = getComputedStyle(e); return c.filter === "none" && c.visibility === "visible" && c.color !== "rgba(0, 0, 0, 0)" && /\d/.test(e.textContent); }));
    await b.set({ "streamer.preset": "off", "bar.groupFunds": false }); await until(p, "off, live", async () => await mine.count() === 0); check("off: gone without a reload", true); await p.close();
  });
});
