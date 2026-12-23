// Past events and the AI picture notice: node build.mjs --test && RX_OUT=dist-test node test/games/events.browser.mjs (SHOTS=<folder> for pictures)
// Breaks if: an event Roblox shows is there twice, ROXTRA adds an Events tab or asks for upcoming events, the button moves the page, or a game without
// past events gets a button or a hole in About.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { checks, DAY, dress, gamePage, PICTURES, pictures, press, record, ROUTES, shot, until } from "./page.mjs";

const b = await openBrowser(), at = (days) => new Date(Date.now() + days * DAY).toISOString();
const event = (id, from, to, over = {}) => ({ id, title: `Event ${id}`, subtitle: "Two weeks of new maps, double coins and a boss you only meet in this event.", eventTime: { startUtc: at(from), endUtc: at(to) }, eventCategories: [{ category: "newContent" }], thumbnails: [{ mediaId: 55 }], ...over });
const EV = "https://apis.roblox.com/virtual-events", PAST = `${EV}/v2/universes/7/experience-events*`, SLOT = '[data-rx-slot="games/events"]', HEAD = "#about .virtual-event-game-details-container > .container-header";
// the running one and one that Roblox still lists are in the answer too: neither may come a second time
const routes = (over = {}) => ({ [`${EV}/v1/virtual-events/*/rsvps/counters`]: { counters: { going: 1234 } }, ...ROUTES, ...PICTURES, [PAST]: { data: [event("89", -30, -29), event("101", -1, 2), event("90", -9, -8), event("91", -3, -1)] }, ...over });
const BLOCK = '<div class="virtual-event-game-details-container"><div class="container-header" style="height:33px"><h3 style="float:left;margin:0">Events</h3></div><a href="https://www.roblox.com/events/101">Event 101</a> <a href="https://www.roblox.com/events/91">Event 91</a></div>';
const withBlock = () => gamePage().replace('<div class="game-about-tab-container">', `$&${BLOCK}`);
const open = async (html, over) => { const p = await b.page("/games/500/x", dress(html), routes(over)); await pictures(p); return p; };
const button = (p, where) => p.locator(where).getByRole("button", { name: "Past events" }), names = (p) => p.getByRole("dialog").locator(".in > b").allInnerTexts().then(String);

await checks(b, {
  async "beside Roblox's own events"() {
    const past = record(routes()[PAST]), p = await open(withBlock(), { [PAST]: past }), stats = () => p.locator(".game-stat-container").evaluate((e) => e.getBoundingClientRect().top), top = await stats();
    await button(p, HEAD).waitFor(); assert.equal(await stats(), top, "nothing below it moved"); assert.equal(past.sent.length, 1);
    await p.locator("#tab-rx-subplaces").waitFor(); assert.equal(await p.locator("#tab-rx-events").count(), 0, "no tab of ours"); await shot(p, "events-dark");
    await press(button(p, HEAD)); await until(() => names(p), "Event 90,Event 89", "over, the latest first, and nothing Roblox shows itself");
    await until(() => p.getByRole("dialog").getByText("1,234 went").count(), 2, "how many went"); assert.equal(await p.getByText("Event 101", { exact: true }).count(), 1, "an upcoming event is on the page once"); assert.equal(await p.getByRole("dialog").locator(".in > p").first().evaluate((e) => e.offsetHeight), 36, "both lines of its text fit in the card"); await shot(p, "events-open-dark");
    await p.keyboard.press("Escape"); await p.getByRole("dialog").waitFor({ state: "detached" });
    await p.evaluate(() => { const old = document.querySelector(".virtual-event-game-details-container"), again = old.cloneNode(true); again.querySelector("#rx-pastevents")?.remove(); old.replaceWith(again); });
    await button(p, HEAD).waitFor(); assert.equal(await p.locator("#rx-pastevents").count(), 1, "Roblox drew it again: one button");
    assert.deepEqual(b.leaks.filter((u) => u.includes("virtual-events")), [], "nothing else is asked about events");
  },
  async "no events of Roblox's"() {
    const p = await open(gamePage()); await p.locator(SLOT).scrollIntoViewIfNeeded(); await button(p, SLOT).waitFor(); await shot(p, "events-end-dark");
    const order = await p.evaluate(() => [...document.querySelectorAll("#about > [data-rx-slot]")].map((x) => x.dataset.rxSlot)); assert.equal(order[0], "games/events", `before songs and creator: ${order}`);
    await press(button(p, SLOT)); await until(() => names(p), "Event 91,Event 90,Event 89", "the past ones");
  },
  async "nothing to show"() {
    for (const answer of [{ data: [] }, () => ({ status: 500 })]) { const p = await open(gamePage(), { [PAST]: answer }); await p.locator(SLOT).scrollIntoViewIfNeeded(); await until(() => p.locator(SLOT).count(), 0, "no hole"); assert.equal(await p.locator("#rx-pastevents").count(), 0); await p.close(); }
    b.errors.splice(0, b.errors.length, ...b.errors.filter((e) => !/games\/events ApiError: 500/.test(e))); // the refusal above
  },
  async "AI picture"() {
    await b.set({ "games.aiThumbNotice": true }); const seen = record((q) => ({ json: { Name: /\/2\//.test(q.url()) ? "Epic castle" : "x_Image", Created: "2026-05-01T10:00:00Z", Updated: "2026-05-01T10:00:00Z" } }));
    const p = await open(gamePage().replace('<ul class="favorite', '<div id="game-age-recommendation-container">Maturity: Mild</div><ul class="favorite'), { "https://games.roblox.com/v2/games/7/media*": { data: [1, 2, 3].map((imageId) => ({ assetType: "Image", imageId, approved: true })) }, "https://economy.roblox.com/v2/assets/*/details": seen });
    await p.getByText("Game picture probably made with Roblox's AI tools").waitFor(); assert.equal(seen.sent.length, 2, "stops at the first hit"); await shot(p, "ai-dark"); await b.set({ "games.aiThumbNotice": false });
  },
});
