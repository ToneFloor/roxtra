// The top of a game page: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/games/overview.browser.mjs
// Breaks if: the strip pushes Play down when its numbers arrive, a feature that is off asks or draws something, Roblox's own numbers are edited,
// the friends line asks for names before it is opened, or a signed-out page asks for the viewer's data.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { checks, game, gamePage, record, ROUTES, until } from "./page.mjs";

const b = await openBrowser();
const NUMBERS = "https://games.roblox.com/v1/games?universeIds=7", PLAYED = "https://friends.roblox.com/v1/users/1/friendsWhoPlayed";
await checks(b, {
  async strip() {
    let answer; const numbers = record(() => new Promise((ok) => { answer = () => ok({ json: { data: [game()] } }); }));
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, [NUMBERS]: numbers }), top = () => p.locator("#game-details-play-button-container").evaluate((e) => e.getBoundingClientRect().top);
    await p.waitForSelector("#rx-ov"); await until(async () => numbers.sent.length, 1, "asked");
    const before = await top(); answer();
    await until(() => p.locator('[data-rx-fig="playing"] b').innerText(), "1.2K", "players now, short as in 0.8.0");
    assert.equal(await top(), before, "Play stays where it was");
    assert.match(await p.locator(".rx-ov-like").innerText(), /90\.0% liked/);
    assert.match(await p.locator(".rx-ov-meta").innerText(), /12 per server · Obby · Created .* · Updated 12 minutes ago/);
    assert.equal(numbers.sent.length, 1, "one read for the strip, the live stats and Updated");
    await p.locator("#rx-ov").hover(); await p.locator("#rx-ov-more").click();
    await until(() => p.locator("#rx-ov dl").innerText(), /Place ID\s+500\s+Universe ID\s+7/, "Details");
    assert.equal(await p.getByRole("link", { name: "Creator Hub" }).count(), 0, "not a manager");
    await p.locator("#rx-ov-more").click(); await until(() => p.locator("#rx-ov dl").isVisible().then(String), "false", "closed again");
  },
  async "Roblox's own numbers"() {
    const p = await b.page("/games/500/x", gamePage(), ROUTES), theirs = p.locator(".game-stat-container .text-lead:not(.rx-own)");
    await until(() => p.locator(".rx-live").allInnerTexts().then((x) => x.join("|")), "1,234|2,100|9.1M+", "live");
    await until(() => p.locator(".rx-upd").innerText(), "12 minutes ago", "Updated");
    const first = await theirs.first().textContent(); assert.equal(first, "100", "Roblox's text is hidden, not edited");
    await b.set({ "games.liveStats": false, "games.updatedAgo": false });
    await until(() => p.locator(".rx-own").count(), 0, "off: ours gone"); assert.equal(await theirs.first().isVisible(), true, "off: theirs back");
    await b.set({ "games.liveStats": true, "games.updatedAgo": true });
  },
  async friends() {
    const names = record({ data: [{ id: 21, name: "ann", displayName: "Ann" }, { id: 22, name: "bob", displayName: "Bob" }] });
    const p = await b.page("/games/500/x", gamePage(), { ...ROUTES, "https://users.roblox.com/v1/users": names,
      [PLAYED]: { data: [{ friendUserId: 21, lastPlayedTimestamp: "2026-01-01T00:00:00Z" }, { friendUserId: 22, lastPlayedTimestamp: "2026-05-01T00:00:00Z" }] } });
    const line = p.locator("#rx-gx-friends"); await line.waitFor(); assert.equal(await line.innerText(), "2 friends played"); assert.equal(names.sent.length, 0, "no names before the click");
    await line.hover(); await line.click();
    await until(() => p.getByRole("dialog").locator("a b").allInnerTexts().then((x) => x.join()), "Bob,Ann", "newest first");
    await p.keyboard.press("Escape"); await until(() => line.getAttribute("aria-expanded"), "false", "closed");
  },
  async "signed out"() {
    const played = record({ data: [] }), p = await b.page("/games/500/x", gamePage({ signedIn: false }), { ...ROUTES, [PLAYED]: played });
    await p.waitForSelector(".rx-live"); await p.waitForTimeout(800);
    assert.deepEqual([played.sent.length, await p.locator("#rx-gx-friends, #rx-gx-pl, #rx-gx-avnote").count()], [0, 0]);
  },
  async "avatar note, subplace line, picture description"() {
    const p = await b.page("/games/500/x", gamePage({ root: 501 }), { ...ROUTES, "https://avatar.roblox.com/v1/game-start-info*": { gameAvatarType: "MorphToR6" } });
    await until(() => p.locator("#rx-gx-avnote").innerText(), /R6/, "note above Play");
    assert.equal(await p.locator("#rx-gx-subplace").getAttribute("href"), "https://www.roblox.com/games/501");
    await p.locator(".rx-alt-btn").hover(); await p.locator(".rx-alt-btn").click();
    await until(() => p.locator(".rx-alt-text").innerText(), "A castle on a hill at night", "description");
    await p.locator(".rx-alt-btn").click(); await until(() => p.locator(".rx-alt-text").count(), 0, "closed");
  },
});
