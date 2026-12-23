// The window where a trade is made: the warning inside Roblox's own confirm box. See world.mjs for how to run it.
// Breaks if: an unread item gives a verdict, a copy's id is taken for an item's, the warning presses, covers or moves Roblox's buttons, another box of the page
// gets it, or old prices decide without a word about their age.
import { html, ROLIMONS, run, shot, store, usual, v2 } from "./world.mjs";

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
    await p.waitForTimeout(800); await p.locator("#make").click(); await box(p).getByText(/This trade is a loss for you/).waitFor();
    const words = await box(p).innerText();
    check("both sides, by Value with RAP where there is none", /R\$ 2,400/.test(words) && /R\$ 1,200/.test(words) && /-50/.test(words), words); // 1500 + 900 (no Value: its RAP) against 1200
    check("Roblox's buttons are free and nothing was pressed", await p.locator(".modal-window .ok").isVisible() && await p.evaluate(() => window.sent) === 0);
    await shot(p, `confirm-${light ? "light" : "dark"}`);
    await p.locator(".modal-window .ok").click(); check("Send stays Roblox's", await p.evaluate(() => window.sent) === 1);
    await p.locator("#other").click(); await p.waitForTimeout(600); check("another box gets nothing", await box(p).count() === 0); await p.close();
  });
  await step("not everything is known", async () => {
    const p = await b.page("/users/42/trade", page("", false), routes({ items: [], nextPageCursor: null }));
    await p.waitForTimeout(800); await p.locator("#make").click(); await box(p).getByText("Can't tell").waitFor(); check("a copy nobody names: no verdict", /Not judged: 1 item without a price\. Check both sides yourself\. Values from Rolimons, updated /.test(await box(p).innerText()) && /You get\s*Unknown/.test(await box(p).innerText()), await box(p).innerText()); await shot(p, "confirm-unknown"); await p.close();
    const q = await b.page("/users/42/trade", page("1.5k", false), routes(bob));
    await q.waitForTimeout(800); await q.locator("#make").click(); await box(q).getByText("Can't tell").waitFor(); check("Robux that can't be read: no verdict", true); await q.close();
    const r = await b.page("/users/42/trade", page("", false), { ...routes(bob), "https://trades.roblox.com/v2/users/42/tradableitems*": async () => ({ status: 500 }) });
    await r.waitForTimeout(800); await r.locator("#make").click(); await box(r).getByText("Not checked").waitFor(); check("Roblox does not answer: it says so", true); await r.close();
  });
  await step("a slow box, with a spinner in its button row", async () => { // breaks if a click on nothing forgets the press, a slow connection leaves the box without its text, another button's box gets it, the text lands between the buttons, or a press inside a box counts
    const p = await b.page("/users/42/trade", page("", false).replace('make.onclick = () => box("Send this trade?")', `make.onclick = () => setTimeout(() => { box("Send this trade?"); document.querySelector(".foot").insertAdjacentHTML("beforeend", '<i class="spin"><img width="16" height="16" alt=""></i>'); }, 5000)`), routes(bob)); await p.waitForTimeout(800);
    await p.locator("#make").click(); await p.locator("h1").click(); await box(p).getByText(/This trade is a loss for you/).waitFor(); check("a click on the page in between changes nothing", true);
    check("above the whole row of buttons", await p.locator(".foot").evaluate((f) => f.children.length === 3 && !!f.previousElementSibling?.shadowRoot)); await shot(p, "confirm-spinner");
    await p.locator(".modal-window .ok").click(); await p.locator("#other").click(); await p.waitForTimeout(600); check("Send inside a box is no new press", await p.locator(".modal-window").count() === 1 && await box(p).count() === 0);
    await p.locator(".modal-window .no").click(); await p.locator("#make").click(); await p.locator("#other").click(); await p.waitForTimeout(600); check("another button's box, while the slow one is on its way, gets nothing", await p.locator(".modal-window").count() === 1 && await box(p).count() === 0); await p.close();
  });
  await step("the trades page", async () => { // breaks if the page's own words are taken where Roblox's record is there, or a bundle goes unsaid
    const me = { id: 10, name: "me", displayName: "me" }, them = { id: 42, name: "bob", displayName: "Bob" }, it = (n, rap) => ({ id: 700 + n, assetId: n, name: `Item ${n}`, serialNumber: null, recentAveragePrice: rap });
    const deal = { id: 5, status: "Open", created: "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: [it(2, 900)], robux: 0 }, { user: them, userAssets: [it(4, 1000)], robux: 1000 }] }, link = (n) => `<li><a href="https://www.roblox.com/catalog/${n}/x"><img width="92" height="92" alt=""></a><div>Item ${n}</div></li>`;
    const half = (title, n, robux) => `<section><h3>${title}</h3><ul>${link(n)}</ul>${robux}</section>`, view = html(`<div><div role="tablist">${["Inbound", "Outbound", "Completed", "Inactive"].map((n) => `<button role="tab" aria-selected="${n === "Inbound"}">${n}</button>`).join("")}</div><div class="x-row"><a href="https://www.roblox.com/users/42/profile"><img width="40" height="40" alt=""></a><div><span>Bob</span><span>Pending</span></div><span>Dec 1, 2026</span></div>${half("Items you will give", 2, "")}${half("Items you will receive", 4, '<div><span>Robux Offered</span> <span><span class="icon-robux-16x16"></span><span>1K</span></span></div>')}<button id="yes">Accept</button></div>
      <script>yes.onclick = () => { const d = document.createElement("div"); d.setAttribute("role", "dialog"); d.className = "modal-window"; d.innerHTML = "<p>Accept?</p><button>Accept</button><button>Cancel</button>"; document.body.append(d); };</script>`, { css: ".modal-window{position:fixed;top:120px;left:410px;width:420px;padding:20px;background:#202227}" });
    const none = { data: [], nextPageCursor: null }, data = { "https://trades.roblox.com/v1/trades/Inbound?*": { data: [{ id: 5, user: them, created: deal.created, status: "Open" }], nextPageCursor: null }, "https://trades.roblox.com/v2/trades/5": v2(deal), "https://trades.roblox.com/v1/trades/*?*": none, ...usual }, p = await b.page("/trades", view, data);
    await p.waitForTimeout(2500); await p.locator("#yes").click(); await box(p).getByText(/This trade is a win for you/).waitFor(); const words = await box(p).innerText();
    check("Robux the page cuts short come from Roblox's record, after the fee", /R\$ 1,900/.test(words) && /after Roblox's 30% fee/.test(words), words); await shot(p, "confirm-trades"); await p.close(); // 1200 + 700
    const q = await b.page("/trades", view.replace("Items you will give</h3><ul>", '$&<li><a href="https://www.roblox.com/bundles/555/x"></a><div>Big bundle</div></li>'), data); await q.waitForTimeout(2500); await q.locator("#yes").click(); await box(q).getByText(/Can't tell|This trade/).waitFor();
    check("a bundle that Roblox's record leaves out: no verdict", /Can't tell/.test(await box(q).innerText()) && /You give\s*at least R\$ 900/.test(await box(q).innerText()), await box(q).innerText()); await q.close();
    const named = { ...data, "https://trades.roblox.com/v2/trades/5": v2({ ...deal, offers: [{ ...deal.offers[0], bundles: [{ ...it(555, 5000), name: "Big bundle" }] }, deal.offers[1]] }) };
    for (const [basis, says] of [["value", /Can't tell\s*You give\s*at least R\$ 900\s*RAP R\$ 5,900[\s\S]*Not judged: 1 bundle not on Rolimons\. Check both sides yourself\./], ["rap", /This trade is a loss for you: -R\$ 4,200 \(-71%\)\s*You give\s*R\$ 5,900/]]) {
      await b.set({ "trades.valueBasis": basis }); const r = await b.page("/trades", view.replace("Items you will give</h3><ul>", '$&<li><a href="https://www.roblox.com/bundles/555/x"></a><div>Big bundle</div></li>'), named); await r.waitForTimeout(2500); await r.locator("#yes").click(); await box(r).getByText(/Can't tell|This trade/).waitFor();
      check(`a bundle in Roblox's record, by ${basis}`, says.test(await box(r).innerText()), await box(r).innerText()); await shot(r, `confirm-bundle-${basis}`); await r.close();
    }
    await b.set({ "trades.valueBasis": "value" });
  });
  await step("a trade like another one", async () => { // breaks if an older trade's Robux, or a price that is only missing on the page, decide about the one that is open
    const me = { id: 10, name: "me", displayName: "me" }, them = { id: 42, name: "bob", displayName: "Bob" }, it = (n) => ({ id: 700 + n, assetId: n, name: `Item ${n}`, serialNumber: null, recentAveragePrice: 1000 }), created = "2026-12-01T00:00:00Z", none = { data: [], nextPageCursor: null };
    const lot = (id, give, get, robux) => ({ id, status: "Open", created, offers: [{ user: me, userAssets: [it(give)], robux: 0 }, { user: them, userAssets: [it(get)], robux }] }), list = (...ids) => ({ data: ids.map((id) => ({ id, user: them, created, status: "Open" })), nextPageCursor: null });
    const half = (title, n, robux) => `<section><h3>${title}</h3><ul><li><a href="https://www.roblox.com/catalog/${n}/x"><img width="92" height="92" alt=""></a><div>Item ${n}</div></li></ul>${robux}</section>`;
    const view = (tab, give, get, says) => html(`<div><div role="tablist">${["Inbound", "Outbound", "Completed", "Inactive"].map((n) => `<button role="tab" aria-selected="${n === tab}">${n}</button>`).join("")}</div><div>Trade with Bob</div>${half("Items you will give", give, "")}${half("Items you will receive", get, `<div><span class="icon-robux-16x16"></span><span id="says">${says}</span></div>`)}<button id="yes">Accept</button></div>
      <script>yes.onclick = () => { const d = document.createElement("div"); d.className = "modal-window"; d.innerHTML = "<p>Accept?</p><button>Accept</button><button>Cancel</button>"; document.body.append(d); };
      for (const t of document.querySelectorAll("[role=tab]")) t.onclick = () => { for (const x of t.parentElement.children) x.setAttribute("aria-selected", x === t); says.textContent = "10K+"; };</script>`, { css: ".modal-window{position:fixed;top:120px;left:410px;width:420px;padding:20px;background:#202227}" });
    for (const answers of [true, false]) {
      let go; const wait = new Promise((r) => { go = r; }), p = await b.page("/trades", view("Completed", 1, 4, "100"), { "https://trades.roblox.com/v1/trades/Completed?*": list(4), "https://trades.roblox.com/v1/trades/Inbound?*": list(5), "https://trades.roblox.com/v2/trades/4": v2(lot(4, 1, 4, 100)), "https://trades.roblox.com/v2/trades/5": async () => { await wait; return { json: v2(lot(5, 1, 4, 10_000)) }; }, "https://trades.roblox.com/v1/trades/*?*": none, ...usual });
      await p.locator("[data-rx-tn=res]").getByText("You give").first().waitFor(); await p.getByRole("tab", { name: "Inbound" }).click(); await p.waitForTimeout(1200); await p.locator("#yes").click(); await box(p).getByText("Checking both sides").waitFor();
      if (answers) { go(); await box(p).getByText(/This trade is a win for you/).waitFor(); check("the open trade's own Robux, not the old trade's 100", /R\$ 8,200/.test(await box(p).innerText()), await box(p).innerText()); await shot(p, "confirm-like-an-old-one"); } // 1200 + 7000 against 1500
      else { await box(p).getByText("Not checked").waitFor(); check("its own record doesn't come: no verdict from another trade", !/R\$/.test(await box(p).innerText()), await box(p).innerText()); go(); }
      await p.close();
    }
    const p = await b.page("/trades", view("Inbound", 2, 9, "1,000"), { "https://trades.roblox.com/v1/trades/Inbound?*": list(6, 7), "https://trades.roblox.com/v2/trades/6": v2(lot(6, 2, 9, 1000)), "https://trades.roblox.com/v2/trades/7": v2(lot(7, 2, 9, 1000)), "https://trades.roblox.com/v1/trades/*?*": none,
      "https://catalog.roblox.com/v1/catalog/items/details*": async (q) => ({ json: { data: (q.postDataJSON()?.items ?? []).map(({ id }) => ({ id, itemType: "Asset", name: `Item ${id}`, collectibleItemId: `0000000${id}-0000-4000-8000-000000000000` })) } }), "https://apis.roblox.com/marketplace-sales/v1/item/*/resale-data": { recentAveragePrice: 700, priceDataPoints: [], volumeDataPoints: [] }, ...usual });
    await p.waitForTimeout(2500); await p.locator("#yes").click(); await box(p).getByText(/This trade is a win for you/).waitFor(); const words = await box(p).innerText();
    check("two trades alike, and an item Rolimons doesn't know: its RAP comes from Roblox and stands in for a value, as on the trade card", /R\$ 900/.test(words) && /R\$ 1,400/.test(words) && /or RAP where there is none/.test(words), words); await shot(p, "confirm-rap"); await p.close(); // 700 + 700 against 900
  });
  await step("old prices", async () => {
    await store(b, { "rx.rol.items": ROLIMONS, "rx.rol.meta": { etag: null, fetchedAt: Date.now() - 3 * 3_600_000, lastAttempt: Date.now(), backoffUntil: 0, failed: true } });
    let go; const wait = new Promise((r) => { go = r; }), p = await b.page("/users/42/trade", page("1000", false), { ...routes(bob), "https://trades.roblox.com/v2/users/42/tradableitems*": async () => { await wait; return { json: bob }; } });
    await p.waitForTimeout(800); await p.locator("#make").click(); await box(p).getByText("Checking both sides").waitFor(); await p.waitForTimeout(400); const at = () => p.locator(".modal-window .ok").evaluate((e) => e.getBoundingClientRect().top), was = await at();
    go(); await box(p).getByText(/This trade is a loss for you/).waitFor(); const words = await box(p).innerText(), now = await at(); await shot(p, "confirm-old-prices");
    check("beside the verdict: how old the prices are, and that Rolimons didn't answer", /Values from Rolimons, updated 3h ago \(Rolimons couldn't be reached, showing older values\)/.test(words), words);
    check("Roblox's buttons stay where they are when the verdict comes", now === was, { was, now }); await p.close();
  });
  await step("off", async () => { await b.set({ "trades.confirm": false }); const p = await b.page("/users/42/trade", page("", false), routes(bob)); await p.waitForTimeout(800); await p.locator("#make").click(); await p.waitForTimeout(600); check("off: nothing", await box(p).count() === 0); await p.close(); });
});
