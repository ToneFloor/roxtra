// The Plus page's two sections, and sending Robux from a profile. See world.mjs for how to run it.
// Breaks if: a script can send, Cancel sends, the amount or receiver differs from the question, a lost answer can be sent again without the user's own "It was not sent", or an unread number shows as 0.
import { shown } from "../discover-chat/world.mjs";
import { answer, html, run, shot, until, usual } from "./world.mjs";

const T = "https://apis.roblox.com/transfer/v1/robux-transfer", HISTORY = "https://apis.roblox.com/transaction-records/v1/users/10/transactions*";
const row = (ago, amount, id) => ({ id: 1, created: new Date(Date.now() - ago).toISOString(), isPending: false, currency: { amount, type: "Robux" }, details: { transferRole: "Sender", transferRequestId: id } });
const profile = (light) => html(`<div class="user-profile-header"><div class="user-profile-header-info"><h1>Bob</h1><p>@bob</p></div><div class="flex flex-nowrap" style="display:flex;gap:8px"><a class="radius-circle" href="#">28 Friends</a><a class="radius-circle" href="#">0 Followers</a></div></div><p>About</p>`, { light, css: `#content{max-width:900px;margin:24px auto}.radius-circle{display:inline-flex;align-items:center;height:32px;box-sizing:border-box;padding:0 12px;border-radius:99px;background:${light ? "#e4e5ea" : "#333"};color:inherit;font:600 14px sans-serif;text-decoration:none}` }), plus = (light) => html(`<div id="roblox-subscription-container"><h1>Roblox Plus</h1><p>Your subscription</p></div>`, { light, css: "#content{max-width:900px;margin:24px auto}" });
const limits = { dailyLimit: 500, monthlyLimit: 2000, perTransferLimit: 300 }, bob = { data: [{ id: 42, name: "bob", displayName: "Bob" }] };
const world = (o = {}) => { const w = { posts: [], history: [], ...o }; w.routes = { "https://trades.roblox.com/v1/users/42/can-trade-with": { canTrade: true }, "https://users.roblox.com/v1/users": bob, [`${T}/user-transfer-limit`]: limits, [HISTORY]: async () => ({ json: { data: w.history, nextPageCursor: null } }),
  [`${T}/initiate-transfer`]: async (q) => { w.posts.push(["begin", q.postDataJSON()]); return { json: { transferRequestId: "req-1" } }; }, [`${T}/process-transfer/*`]: async (q) => { w.posts.push([q.url().split("/").at(-1), q.postDataJSON()]); return w.end ?? { json: {} }; }, ...usual }; return w; };

await run("Plus page", {}, async (b, check, step) => {
  const routes = { "https://apis.roblox.com/roblox-subscriptions/v1/roblox-plus/benefits": { robuxSavedWithPlus: 1234, itemsBoughtWithPlusDiscount: 5, robuxSentToFriends: 50 }, ...world({ history: [row(3600e3, -100, "a"), row(40 * 3600e3, -250, "b")] }).routes };
  for (const light of [false, true]) await step(light ? "light" : "dark", async () => {
    const p = await b.page("/plus", plus(light), routes), saved = p.getByRole("region", { name: "Your savings with Plus" }), left = p.getByRole("region", { name: "Robux you can still send" });
    await saved.getByText("R$ 1,234 saved").waitFor(); check("a number Roblox did not give is unknown, not 0", /Free private servers\s*Unknown/.test(await saved.innerText()), await saved.innerText());
    await left.waitFor(); const words = await left.innerText(); check("what is left in 24 hours and 30 days", /R\$ 400 left of R\$ 500/.test(words) && /R\$ 1,650 left of R\$ 2,000/.test(words), words); await shot(p, `plus-${light ? "light" : "dark"}`); await p.close();
  });
  await step("unreadable history", async () => { const p = await b.page("/plus", plus(false), { ...routes, [HISTORY]: { data: [{ created: "x", currency: { amount: -5 } }], nextPageCursor: null } }); const left = p.getByRole("region", { name: "Robux you can still send" }); await left.getByText(/what is left is unknown/).waitFor(); check("no invented rest", !/left of/.test(await left.innerText())); await p.close(); });
});
await run("send Robux", { settings: { "plus.sendRobux": true, "profile.sendTrade": true, "money.mode": "buy", "bar.groupFunds": true } }, async (b, check, step) => {
  const go = async (p, n) => { const win = p.getByRole("dialog", { name: "Send Robux" }); await p.getByRole("button", { name: "Send Robux" }).click(); await win.getByText(/You have R\$ 12,345/).waitFor(); await win.getByLabel("Robux to send").fill(n); const review = win.getByRole("button", { name: "Review" }); await shown(review); await review.click(); return win; };
  for (const light of [false, true]) await step(light ? "light" : "dark", async () => {
    const w = world(), p = await b.page("/users/42/profile", profile(light), w.routes); await p.getByRole("button", { name: "Send Robux" }).waitFor(); await p.locator("[data-rx=trade]").waitFor(); await shot(p, `send-button-${light ? "light" : "dark"}`);
    const pills = await p.locator(".user-profile-header .flex-nowrap>*").evaluateAll((l) => l.map((e) => [e.textContent.trim(), e.getBoundingClientRect()]).sort((x, y) => x[1].x - y[1].x).map(([t, r]) => [t, r.y, r.height]));
    check("a pill between Trade and Explore, on the line of the friend counts", /^28 Friends,0 Followers,Trade,Send Robux,Explore$/.test(pills.map((x) => x[0]).join()) && pills.every((x) => Math.abs(x[1] - pills[0][1]) < 2 && Math.abs(x[2] - pills[0][2]) < 2), pills);
    await p.getByRole("button", { name: "Send Robux" }).evaluate((e) => e.click()); await p.waitForTimeout(500); check("a script's click opens nothing", await p.getByRole("dialog", { name: "Send Robux" }).count() === 0);
    const win = await go(p, "1.5"); await win.getByText(/whole number/).waitFor(); check("half a Robux is refused", true); await shot(p, `send-window-${light ? "light" : "dark"}`);
    await win.getByLabel("Robux to send").fill("25"); await win.getByRole("button", { name: "Review" }).click(); const ask = p.getByRole("alertdialog"); await ask.getByText(/user 42/).waitFor(); await shot(p, `send-ask-${light ? "light" : "dark"}`);
    await answer(ask, "Cancel"); await p.waitForTimeout(400); check("Cancel sends nothing", w.posts.length === 0, w.posts);
    await win.getByRole("button", { name: "Review" }).click(); await answer(ask, "Send R$ 25"); await p.getByText("Robux sent").waitFor();
    check("one transfer, to the page's user, for the amount asked", JSON.stringify(w.posts) === JSON.stringify([["begin", { transferOrigin: 1, recipientId: 42 }], ["req-1", { robuxAmount: 25 }]]), w.posts); await p.close();
  });
  await step("closed during the checks", async () => {
    const w = world(); let asked = 0; w.routes[`${T}/user-transfer-limit`] = async () => { if (asked++) await new Promise((r) => setTimeout(r, 1500)); return { json: limits }; };
    const p = await b.page("/users/42/profile", profile(false), w.routes), win = await go(p, "25"); await p.keyboard.press("Escape"); await win.waitFor({ state: "detached" }); await p.waitForTimeout(2500);
    check("a closed window asks and sends nothing", asked > 1 && await p.getByRole("alertdialog").count() === 0 && w.posts.length === 0, [asked, w.posts]); await p.close();
  });
  await step("no answer", async () => {
    const w = world({ end: { status: 504 } }), p = await b.page("/users/42/profile", profile(false), w.routes), win = await go(p, "30"); await answer(p.getByRole("alertdialog"), "Send R$ 30");
    await win.getByText(/it may have been sent/).waitFor(); await shot(p, "send-unknown"); check("sent once", w.posts.length === 2, w.posts); await p.close();
    const v = world(), q = await b.page("/users/42/profile", profile(false), v.routes); await q.getByRole("button", { name: "Send Robux" }).click(); const again = q.getByRole("dialog", { name: "Send Robux" }); await again.getByText(/it may have been sent/).waitFor();
    check("after a reload it is still blocked", await again.getByRole("button", { name: "Review" }).count() === 0 && await again.getByLabel("Robux to send").isDisabled()); v.history = [row(0, -30, "other")]; await again.getByRole("button", { name: "Check again" }).click(); await q.waitForTimeout(500);
    check("the same amount in another transfer settles nothing, and it is too early to say it never went", await again.getByText(/it may have been sent/).isVisible() && !await again.getByRole("button", { name: "It was not sent" }).isVisible()); v.history = [row(0, -30, "req-1")]; await again.getByRole("button", { name: "Check again" }).click();
    await q.getByText(/R\$ 30 to @bob was sent/).waitFor(); check("Roblox's history settles it, nothing more is sent", v.posts.length === 0, v.posts); await q.close();
  });
  for (const light of [false, true]) await step(`it was not sent, ${light ? "light" : "dark"}`, async () => {
    const w = world({ end: { status: 504 } }), p = await b.page("/users/42/profile", profile(light), w.routes), win = await go(p, "40"), lost = win.getByRole("button", { name: "It was not sent" }), ask = p.getByRole("alertdialog"); await ask.waitFor().catch(async (e) => { await shot(p, "send-lost-stuck"); throw e; }); await answer(ask, "Send R$ 40"); await win.getByText(/it may have been sent/).waitFor();
    await b.worker.evaluate(async () => { const k = "mcp.jobs", all = (await chrome.storage.local.get(k))[k]; for (const j of Object.values(all)) if (j.state === "unknown") j.at -= 20 * 60_000; await chrome.storage.local.set({ [k]: all }); });
    await win.getByRole("button", { name: "Check again" }).click(); await lost.waitFor(); await shot(p, `send-lost-${light ? "light" : "dark"}`); await lost.evaluate((e) => e.click()); await p.waitForTimeout(400); check("a script can't press it", await ask.count() === 0);
    await b.set({ "streamer.preset": "streaming" }); await p.waitForTimeout(600); const have = win.getByText(/You have R\$/); check("streamer mode: my balance can't be read", !await have.evaluate((e) => { const c = getComputedStyle(e); return c.filter === "none" && c.visibility === "visible" && c.color !== "rgba(0, 0, 0, 0)"; }));
    const which = win.getByText("R$ 40 to @bob", { exact: true }); check("streamer mode: nor which transfer is unclear, while the rest of the line can be read", await which.evaluate((e) => getComputedStyle(e).filter !== "none" && getComputedStyle(e.parentElement).filter === "none")); await shot(p, `send-lost-streamer-${light ? "light" : "dark"}`);
    await lost.click(); await ask.getByText(/sending again pays twice/).waitFor(); const words = await ask.innerText(); check("the question: who, how much, when, and nothing about my balance", /R\$ 40 to @bob, .*20\d\d/.test(words) && !/12,345/.test(words), words); await p.waitForTimeout(300); await shot(p, `send-lost-ask-${light ? "light" : "dark"}`);
    await answer(ask, "Cancel"); check("Cancel: still in the way", await win.getByText(/it may have been sent/).isVisible() && await win.getByLabel("Robux to send").isDisabled());
    await lost.click(); await answer(ask, "It was not sent"); await win.getByRole("button", { name: "Review" }).waitFor(); check("after my yes I can type again, and nothing was sent by it", await win.getByLabel("Robux to send").isEnabled() && !await lost.isVisible() && w.posts.length === 2, w.posts);
    await b.set({ "streamer.preset": "off" }); await p.close();
  });
  await step("my own profile", async () => { const p = await b.page("/users/10/profile", profile(false), world().routes); await p.waitForTimeout(1200); check("no button on my own profile", await p.getByRole("button", { name: "Send Robux" }).count() === 0); await p.close(); });
});
