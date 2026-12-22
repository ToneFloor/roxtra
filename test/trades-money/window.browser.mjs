// The window where a trade is made: the warning inside Roblox's own confirm box. See world.mjs for how to run it.
// Breaks if: an unread item gives a verdict, a copy's id is taken for an item's, the warning presses or covers Roblox's buttons, or another box of the page gets it.
import { html, run, shot, usual } from "./world.mjs";

const item = (copy, name) => `<li data-collectibleiteminstanceid="${copy}"><img width="92" height="92" alt=""><div>${name}</div></li>`;
const side = (title, items, robux) => `<div class="trade-request-window-offer"><h3>${title}</h3><ul>${items.map((i) => item(...i)).join("")}</ul><input value="${robux}"></div>`;
const page = (robux, light, more = "") => html(`<h1>Trade with Bob</h1><div class="two">${side("Your Offer", [["a", "Item 1"], ["b", "Item 2"]], "")}${side("Your Request", [["c", "Item 4"]], robux)}</div>${more}<button id="make">Make Offer</button><button id="other">Other box</button>
<script>window.sent = 0; const box = (words) => { const d = document.createElement("div"); d.className = "modal-window"; d.innerHTML = '<div><p>' + words + '</p><div class="foot"><button class="ok">Send</button><button class="no">Cancel</button></div></div>'; document.body.append(d); d.querySelector(".ok").onclick = () => { window.sent++; d.remove(); }; d.querySelector(".no").onclick = () => d.remove(); };
make.onclick = () => box("Send this trade?"); other.onclick = () => box("Delete this?");</script>`,
{ light, css: `.two{display:flex;gap:32px}.two ul{display:flex;gap:12px;list-style:none;padding:0}.modal-window{position:fixed;top:120px;left:410px;width:420px;padding:20px;border-radius:8px;background:${light ? "#fff;color:#202227;box-shadow:0 2px 24px #0004" : "#202227;color:#e6e6e6"}}.foot{display:flex;gap:12px}.foot button{flex:1;height:40px}` });
const target = (id, copy, rap, itemType = "Asset") => ({ itemTarget: { itemType, targetId: String(id) }, instances: [{ collectibleItemInstanceId: copy, recentAveragePrice: rap }] });
const routes = (theirs) => ({ "https://trades.roblox.com/v2/users/10/tradableitems*": { items: [target(1, "a", 1100), target(2, "b", 900)], nextPageCursor: null }, "https://trades.roblox.com/v2/users/42/tradableitems*": theirs, ...usual });
const bob = { items: [target(4, "c", 1000)], nextPageCursor: null };

await run("trade window", {}, async (b, check, step) => {
  const box = (p) => p.locator(".modal-window [role=status]");
  for (const light of [false, true]) await step(light ? "light" : "dark", async () => {
    const p = await b.page("/users/42/trade", page("", light), routes(bob));
    await p.waitForTimeout(800); await p.locator("#make").click(); await box(p).getByText(/You would lose/).waitFor();
    const words = await box(p).innerText();
    check("both sides, by Value with RAP where there is none", /R\$ 2,400/.test(words) && /R\$ 1,200/.test(words) && /-50/.test(words), words); // 1500 + 900 (no Value: its RAP) against 1200
    check("Roblox's buttons are free and nothing was pressed", await p.locator(".modal-window .ok").isVisible() && await p.evaluate(() => window.sent) === 0);
    await shot(p, `confirm-${light ? "light" : "dark"}`);
    await p.locator(".modal-window .ok").click(); check("Send stays Roblox's", await p.evaluate(() => window.sent) === 1);
    await p.locator("#other").click(); await p.waitForTimeout(600); check("another box gets nothing", await box(p).count() === 0); await p.close();
  });
  await step("not everything is known", async () => {
    const p = await b.page("/users/42/trade", page("", false), routes({ items: [], nextPageCursor: null }));
    await p.waitForTimeout(800); await p.locator("#make").click(); await box(p).getByText("Can't judge this trade").waitFor(); check("a copy nobody names: no verdict", /One item or amount could not be read/.test(await box(p).innerText()) && /You get\s*Unknown/.test(await box(p).innerText()), await box(p).innerText()); await shot(p, "confirm-unknown"); await p.close();
    const q = await b.page("/users/42/trade", page("1.5k", false), routes(bob));
    await q.waitForTimeout(800); await q.locator("#make").click(); await box(q).getByText("Can't judge this trade").waitFor(); check("Robux that can't be read: no verdict", true); await q.close();
    const r = await b.page("/users/42/trade", page("", false), { ...routes(bob), "https://trades.roblox.com/v2/users/42/tradableitems*": async () => ({ status: 500 }) });
    await r.waitForTimeout(800); await r.locator("#make").click(); await box(r).getByText("Not checked").waitFor(); check("Roblox does not answer: it says so", true); await r.close();
  });
  await step("off", async () => { await b.set({ "trades.confirm": false }); const p = await b.page("/users/42/trade", page("", false), routes(bob)); await p.waitForTimeout(800); await p.locator("#make").click(); await p.waitForTimeout(600); check("off: nothing", await box(p).count() === 0); await p.close(); });
});
