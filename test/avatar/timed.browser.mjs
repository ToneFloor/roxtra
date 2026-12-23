// The outfit for a game, and the rotator's badge. The rotator's turn itself is in rotator.test.mjs (it waits 20 seconds on a page).
//   node build.mjs --test && RX_OUT=dist-test node test/avatar/timed.browser.mjs
// Breaks if: Play starts the game or changes the avatar before the answer, a game without an outfit is held, Stop does not stop, or another account sees
// the badge.
import { press } from "../fixtures/profile.mjs";
import { ids, ME, run, until, world } from "./mocks.mjs";

const game = (me = ME) => `<!doctype html><html><head><title>Game</title><meta name="user-data" data-userid="${me}"><meta name="csrf-token" data-token="t"></head><body class="rbx-body dark-theme"><div id="content"><div id="game-detail-meta-data" data-universe-id="77" data-place-id="1818"></div>
<div id="game-details-play-button-container"><button type="button" onclick="window.plays=(window.plays||0)+1">Play</button></div></div></body></html>`;
await run("timed outfits", { "avatar.outfitPerGame": true, "avatar.rotator": true }, async (b, check, step) => {
  const put = (o) => b.worker.evaluate((x) => chrome.storage.local.set(x), o), get = (k) => b.worker.evaluate(async (x) => (await chrome.storage.local.get(x))[x], k);
  const playOf = (p) => p.locator("#game-details-play-button-container").getByRole("button", { name: "Play", exact: true }); // our dice and arrow stand beside it
  await put({ "roxtra.gameOutfits": { 1818: { default: 2002, R6: 2001 } } }); // 0.7's key: moves to the account
  const start = { "https://avatar.roblox.com/v1/game-start-info*": { gameAvatarType: "MorphToR6" } };
  await step("the outfit for a game", async () => {
    const w = world(), page = await b.page("/games/1818/x", game(), w.routes(start)), plays = () => page.evaluate(() => window.plays ?? 0), ask = page.locator("dialog").filter({ hasText: "Outfit for this game" });
    /** Play, and the question with the outfit in it. A window that is still fading out goes first. */
    const played = async () => { await ask.waitFor({ state: "detached" }); await playOf(page).click(); await ask.getByText(/Beach look/).first().waitFor(); };
    const answer = async (name) => { await press(ask.getByRole("button", { name, exact: true }), 5000); };
    await until(page, "the old list moved", async () => !!await get(`roxtra.gameOutfits@${ME}`)); await page.waitForTimeout(300);
    await step("ask and Escape", async () => {
      await played(); check("Play waits, with the outfit for R6", await plays() === 0 && w.sent.length === 0);
      await page.keyboard.press("Escape"); await page.waitForTimeout(400);
      check("Escape: no game, no change", await plays() === 0 && w.sent.length === 0);
    });
    await step("play without changing", async () => {
      const was = await plays(); await played(); await answer("Play without changing");
      await until(page, "played", async () => await plays() === was + 1); check("play without changing sends nothing", w.sent.length === 0, w.sent);
    });
    await step("Roblox draws Play anew meanwhile", async () => {
      const was = await plays(); await played(); await page.evaluate(() => { const b = document.querySelector("#game-details-play-button-container button"); b.replaceWith(b.cloneNode(true)); }); await answer("Play without changing");
      await until(page, "played", async () => await plays() === was + 1); check("the new Play is pressed", true);
    });
    await step("wear and play", async () => {
      const was = await plays(); await played(); await answer("Wear it and play");
      await until(page, "played", async () => await plays() === was + 1); check("wears it once, then plays", w.sent.length === 1 && ids(w.worn.assets) === "15,51", w.sent);
      await ask.waitFor({ state: "detached" }); await playOf(page).click();
      await until(page, "played", async () => await plays() === was + 2); check("already worn: plays at once", w.sent.length === 1, w.sent);
    });
    await page.close();
  });
  await step("a game without an outfit", async () => {
    const other = await b.page("/games/99/x", game(), world().routes(start)); await other.waitForTimeout(500); await playOf(other).click();
    check("a game without an outfit is not held", await other.evaluate(() => window.plays) === 1); await other.close();
  });

  await step("the badge", async () => {
    const on = { enabled: true, userId: ME, outfitIds: [2001, 2002], intervalMinutes: 60, lastRotatedAt: Date.now(), lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null };
    await put({ [`roxtra.outfitRotator@${ME}`]: on });
    await step("another account", async () => {
      const c = await b.page("/home", game(11), world({ me: 11 }).routes()); await c.waitForTimeout(1200);
      check("another account sees no badge", await c.locator("#rx-rot").count() === 0 || !await c.locator("#rx-rot").isVisible()); await c.close();
    });
    const a = await b.page("/home", game(), world().routes()), badge = a.locator("#rx-rot");
    await badge.getByText(/Outfit rotator is on/).waitFor(); check("the badge says it is on", true);
    await press(badge.getByRole("button", { name: "Stop" }), 5000); await until(a, "off", async () => (await get(`roxtra.outfitRotator@${ME}`)).enabled === false);
    await until(a, "the badge is gone", async () => await badge.count() === 0); check("Stop switches it off and takes the badge away", true);
  });
});
