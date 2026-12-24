// The balance line in Roblox's dialog, paid tags, a hidden item, a restricted game and the private server confirm. See world.mjs.
// Breaks if: a number is wrong or stale, a balance that can't be read is asked for without an end or kept, Roblox's Confirm is pressed by us, or a private server link starts without a yes.
import { captureLaunches, mockLaunch } from "../launch-mock.mjs";
import { answers, charts, page as doc, run, settled, still, until, world } from "./world.mjs";

await run("pages", {}, async (b, check, step) => {
  const w = world({ robux: 1250 }), all = answers(w);
  await step("the balance line", async () => {
    const dialog = (heading, price) => `<div class="unified-purchase-dialog-content" role="dialog"><div id="rbx-unified-purchase-heading"><span>Buy</span> <span class="text-robux">${heading}</span></div><div class="unified-modal-thumbnail-container"></div><div class="min-w-0"><span class="text-robux" id="price">${price}</span></div><button data-testid="purchase-confirm-button" onclick="window.yes=(window.yes||0)+1">Buy</button></div>`;
    let money = 0;
    const p = await b.page("/game-pass/555/Pass", doc("Pass", `<div style="padding:60px"><button class="PurchaseButton" data-product-id="7">Buy</button> <button id="cart">Add to Cart</button></div>`), { ...all, "https://economy.roblox.com/v1/users/10/currency": async () => { money++; return { json: { robux: w.robux } }; }, "https://apis.roblox.com/user-profile-api/*": { profileDetails: [{ userId: 10, hasRobloxSubscription: false }] } });
    const open = async (heading, price, button = ".PurchaseButton") => {
      await p.evaluate(() => document.querySelector(".unified-purchase-dialog-content")?.remove());
      await p.locator(button).click(); await p.evaluate((h) => document.body.insertAdjacentHTML("beforeend", h), dialog(heading, price));
    };
    const line = p.locator(".rx-after-main");
    await open("1,000", "250"); await line.waitFor(); check("balance after, from the heading", (await line.innerText()) === "Balance after: R$ 750", await line.innerText());
    await p.evaluate(() => { document.querySelector("#price").textContent = "900"; }); await until("the new price", async () => (await line.innerText()) === "Balance after: R$ 100"); check("the price changes: the line follows, once", await line.count() === 1);
    w.robux = undefined; await open("1.2K", "250"); await until("four tries", () => money === 4, 25_000); await still(6500);
    check("a balance that can't be read: a few tries, then an end", money === 4 && await line.count() === 0, money); w.robux = 1250;
    await open("1.2K", "250"); await line.waitFor(); check("a shortened balance is looked up", (await line.innerText()) === "Balance after: R$ 1,000", await line.innerText());
    await open("100", "250"); await line.waitFor(); check("short", /150 short/.test(await line.innerText()) && await p.locator(".rx-after.rx-warn").count() === 1);
    await open("1,000", '1.2K</span> <span class="text-robux">300'); await still(900); check("a shortened amount is passed over, never guessed from", (await line.innerText()) === "Balance after: R$ 700", await line.innerText());
    await open("1,000", "<s>250</s>200"); await line.waitFor(); check("a struck price inside the amount does not count", (await line.innerText()) === "Balance after: R$ 800", await line.innerText());
    const coin = '<span class="icon icon-regular-robux"></span>'; // Roblox's window of December 2026: the price beside the picture, the old one struck out, then the saving and the sums
    await open("1,000", `</span>${coin}<span>32</span><span style="text-decoration: line-through; opacity: 0.6;"><span>${coin}<span>35</span></span></span></div><div>Saving <span class="text-robux">3</span> with Plus<div role="region">Subtotal <span class="text-robux">35</span> Total <span class="text-robux">32</span></div><span>`);
    await line.waitFor(); check("the price with Plus counts, not the saving, the old price or the subtotal", (await line.innerText()) === "Balance after: R$ 968", await line.innerText());
    await open("1,000", "1.2K"); await still(900); check("no exact price at all: no line", await line.count() === 0);
    await p.locator(".PurchaseButton").click(); await p.evaluate((html) => { document.querySelector(".unified-purchase-dialog-content").remove(); document.body.insertAdjacentHTML("beforeend", html); }, `<div class="unified-purchase-dialog-content" role="dialog">Buy these 2 items for ${coin}<span>12</span>? Your balance after this transaction will be ${coin}<span>988</span></div>`);
    await still(900); check("the cart's last window says it itself: no line of ours", await line.count() === 0);
    await open("1,000", "250", "#cart"); await still(900); check("Add to Cart is no purchase", await line.count() === 0);
    check("Roblox's Confirm was never pressed", await p.evaluate(() => window.yes ?? 0) === 0); await p.close();
  });

  await step("paid tags", async () => {
    let infos = 0;
    const c = await b.page("/charts", charts(), { ...all, "https://games.roblox.com/v1/games?universeIds=*": async (q) => { infos++; return { json: { data: new URL(q.url()).searchParams.get("universeIds").split(",").map((id) => ({ id: +id, price: { 99: 25, 55: 400 }[id] ?? null })) } }; },
      "https://games.roblox.com/v1/games/multiget-playability-status*": [{ universeId: 99, isPlayable: false }, { universeId: 55, isPlayable: true }] });
    await c.locator(".rx-paid").first().waitFor(); await still(300);
    check("only the game you still have to pay for has a price", (await c.locator(".rx-paid").allInnerTexts()).join() === "R$ 25" && await c.locator("li").nth(0).locator(".rx-paid").count() === 1); check("one request for all cards", infos === 1, infos);
    await b.set({ "games.paidPrice": false }); await until("tags go", async () => await c.locator(".rx-paid").count() === 0); check("off, live", true); await c.close();
    // breaks when a paid game shows nothing because Roblox didn't say whether you may play, or when that guess is saved or stays after the answer
    await b.set({ "games.paidPrice": true }); let down = true;
    const d = await b.page("/charts", charts(), { ...all, "https://games.roblox.com/v1/games?universeIds=*": async (q) => ({ json: { data: new URL(q.url()).searchParams.get("universeIds").split(",").map((id) => ({ id: +id, price: { 99: 25, 55: 400 }[id] ?? null })) } }),
      "https://games.roblox.com/v1/games/multiget-playability-status*": async () => (down ? { status: 500 } : { json: [{ universeId: 99, isPlayable: false }, { universeId: 55, isPlayable: true }] }) });
    await until("both prices", async () => (await d.locator(".rx-paid").allInnerTexts()).sort().join() === "R$ 25,R$ 400"); const kept = await d.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("rx.paid")).map((k) => sessionStorage.getItem(k)).join());
    check("playability unknown: the price is shown, not saved", !kept.includes("25,") && !kept.includes("400,"), kept); down = false;
    await until("the playable game's tag goes", async () => (await d.locator(".rx-paid").allInnerTexts()).join() === "R$ 25", 45_000); check("a later answer takes the tag away", true); await d.close();
    // breaks when a price lies over a card's text: under the picture of a wide card, or on a card without a picture we know. Or when it says again what Roblox's own button says, which often comes after our tag
    const card = (uid, picture) => `<li class="list-item hover-game-tile grid-tile old-hover"><div class="featured-game-container game-card-container"><a class="game-card-link" href="https://www.roblox.com/games/11/x?placeId=11&amp;universeId=${uid}">${picture}<div class="info-container"><div class="game-card-name game-name-title">Game</div><div class="wide-game-tile-metadata"><div class="game-card-info">82%</div></div></div></a></div></li>`;
    const pic = '<div class="featured-game-icon-container"><span class="thumbnail-2d-container brief-game-icon"><img alt=""></span></div>', buy = '<button type="button" data-testid="play-purchase-button"><span class="icon icon-regular-robux size-400"></span><span class="btn-text">180</span></button>';
    const e = await b.page("/discover/?Keyword=x", doc("Search", `<ul style="padding-top:60px">${card(99, pic)}${card(55, "")}${card(300, pic + buy)}</ul>`, ".game-card-link{display:block;width:234px}.featured-game-icon-container{height:131px}"), { ...all,
      "https://games.roblox.com/v1/games?universeIds=*": { data: [{ id: 99, price: 180 }, { id: 55, price: 400 }, { id: 300, price: 180 }] }, "https://games.roblox.com/v1/games/multiget-playability-status*": [99, 55, 300].map((universeId) => ({ universeId, isPlayable: false })) });
    await e.locator(".rx-paid").first().waitFor();
    const at = await e.evaluate(() => { const [t, p] = [".rx-paid", ".featured-game-icon-container"].map((q) => document.querySelector(q).getBoundingClientRect()); return { tags: document.querySelectorAll(".rx-paid").length, inside: t.left >= p.left && t.right <= p.right && t.top >= p.top && t.bottom <= p.bottom, below: t.bottom - p.bottom }; });
    check("a wide card: the price lies inside the picture; a card without a picture, or with Roblox's own price, has none", at.inside && at.tags === 1, at);
    await e.locator("a.game-card-link").first().evaluate((a, html) => a.insertAdjacentHTML("beforeend", html), buy); check("Roblox's own price comes later: ours goes", !await e.locator(".rx-paid").first().isVisible()); await e.close();
  });

  await step("an item Roblox hides", async () => {
    const h = await b.page("/catalog/1028604/x", doc("Page not found", `<div id="content"><div class="request-error-page-content"><h3>Page Not found</h3></div></div>`), { // the first route that fits answers: these stand before the general ones
      "https://economy.roblox.com/v2/assets/1028604/details": { AssetId: 1028604, Name: "BaseballCap", Description: "", AssetTypeId: 4, IsForSale: false, Creator: { CreatorTargetId: 1, CreatorType: "User", Name: "Roblox" }, Created: "2007-05-30T00:00:00Z", Updated: "2007-05-30T00:00:00Z" },
      "https://thumbnails.roblox.com/v1/assets*": { data: [{ targetId: 1028604, state: "Blocked", imageUrl: "" }] }, ...all });
    await h.locator("#rx-hidden").waitFor(); const said = (await h.locator("#rx-hidden").innerText()).replace(/\s+/g, " ");
    check("hidden item: name, maker, type, not for sale", ["BaseballCap", "Roblox", "Mesh", "Not for sale"].every((x) => said.includes(x)), said); await h.close();
  });

  await step("a game Roblox closes", async () => {
    const g = await b.page("/games/134/x", doc("Unavailable", `<div id="game-detail-meta-data" data-place-id="134" data-universe-id="77"></div><div id="game-details-unavailable-container" style="padding:60px"><div class="flex flex-col items-center"><p>Content not accessible</p></div></div>`), {
      "https://games.roblox.com/v1/games?universeIds=77": { data: [{ id: 77, rootPlaceId: 0, name: "[TITLE UNAVAILABLE]", creator: { id: 0, name: "[UNKNOWN]" } }] }, "https://games.roblox.com/v1/games/multiget-playability-status*": [{ universeId: 77, isPlayable: false, playabilityStatus: "GameUnapproved", reasonProhibited: "Unrated" }],
      "https://economy.roblox.com/v2/assets/134/details": { AssetId: 134, Name: "Tester's Place", AssetTypeId: 9, Creator: { CreatorTargetId: 9, CreatorType: "User", Name: "tester" }, Created: "2013-10-31T00:00:00Z", Updated: "2013-10-31T00:00:00Z" }, ...all });
    await g.locator("#rx-restricted").waitFor(); const what = await g.locator("#rx-restricted").innerText();
    check("restricted game: the place's own record, never the redacted one", /Tester's Place/.test(what) && !/UNAVAILABLE|UNKNOWN/.test(what), what);
    check("Roblox's own message stays", await g.getByText("Content not accessible").isVisible()); await g.close();
  });

  // ── a private server link ──
  await b.ctx.addInitScript(captureLaunches());
  const LINK = "/games/1818/Crossroads?privateServerLinkCode=abc123", game = doc("Crossroads - Roblox", `<div class="game-title-container"><h1>Crossroads</h1></div><script>window.first=location.href</script>`);
  const s = await b.page(LINK, game, all), box = s.locator("dialog"), started = () => s.evaluate(() => window.__launch.length), join = box.getByRole("button", { name: "Join" });
  const auth = await mockLaunch(s, { handshake: false }); // after b.page: the newest route answers first
  await step("Join and Cancel", async () => {
    await box.waitFor(); check("Roblox never sees the code", !(await s.evaluate(() => window.first)).includes("abc123") && !s.url().includes("abc123"), s.url());
    await join.evaluate((e) => e.click()); await still(500); check("a scripted Join starts nothing", await started() === 0 && await box.count() === 1 && auth.tickets.length === 0);
    await box.getByRole("button", { name: "Cancel" }).click(); await box.waitFor({ state: "detached" }); check("Cancel stays on the page", await started() === 0 && !s.url().includes("abc123"));
  });
  await step("two quick Enters", async () => {
    await s.goto(`https://www.roblox.com${LINK}`); await settled(join); await join.focus(); // while it fades in, a key does not count
    await s.keyboard.press("Enter"); await s.keyboard.press("Enter");
    await until("the launch", async () => await started() > 0); await still(700); check("two quick Enters are one launch", await started() === 1, await s.evaluate(() => window.__launch.length));
  });
  await b.set({ "games.psConfirm": false }); await s.goto(`https://www.roblox.com${LINK}`); await still(1200);
  check("setting off: Roblox's own link, no question", s.url().endsWith("abc123") && await box.count() === 0, s.url());
});
