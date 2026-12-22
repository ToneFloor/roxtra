// Events and the AI picture notice: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/games/events.browser.mjs (SHOTS=<folder> for pictures)
// Breaks if: something is asked before the tab opens, a failed list reads as "no events", Notify me sends anything without a yes, sends twice or offers a
// second try after no answer, a game without events leaves a hole in About, or the tab fights with ROXTRA's other tabs.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { checks, DAY, dress, gamePage, PICTURES, pictures, press, record, ROUTES, shot, until, whole } from "./page.mjs";

const b = await openBrowser(), at = (days) => new Date(Date.now() + days * DAY).toISOString();
const event = (id, from, to, over = {}) => ({ id, title: `Event ${id}`, subtitle: "Two weeks of new maps, double coins and a boss you only meet in this event.", eventTime: { startUtc: at(from), endUtc: at(to) }, eventCategories: [{ category: "newContent" }], thumbnails: [{ mediaId: 55 }], placeId: 500, userRsvpStatus: "none", ...over });
const EV = "https://apis.roblox.com/virtual-events", SOON = `${EV}/v1/universes/7/virtual-events*`, PAST = `${EV}/v2/universes/7/experience-events*`, RSVP = `${EV}/v1/virtual-events/102/rsvps`;
const routes = (over = {}) => ({ [`${EV}/v1/virtual-events/*/rsvps/counters`]: { counters: { going: 1234 } }, "https://apis.roblox.com/universes/v1/places/500/universe": { universeId: 7 }, ...ROUTES, ...PICTURES,
  [SOON]: { data: [event("102", 3, 4, { title: "Winter Market opens" }), event("101", -1, 2)] }, [PAST]: { data: [event("90", -9, -8)] }, ...over });
const open = async (html, over) => { const p = await b.page("/games/500/x", dress(html ?? gamePage()), routes(over)); await pictures(p); return p; };
const names = (p, at = "#rx-events") => p.locator(`${at} article b, ${at} .k-cd .in > b`).allInnerTexts().then(String);
const tab = (p) => p.locator("#tab-rx-events a").click();
const ask = (p) => p.locator("[role=alertdialog]:not([inert])"); // not the one that is fading out

await checks(b, {
  async "upcoming and past"() {
    const soon = record(routes()[SOON]), p = await open(null, { [SOON]: soon }); await p.locator("#tab-rx-events").waitFor(); await p.waitForTimeout(500); assert.equal(soon.sent.length, 0, "nothing before the tab opens");
    await tab(p); await until(() => names(p), "Event 101,Winter Market opens", "the running one first");
    const box = p.locator("#rx-events"); await until(() => box.locator(".k-cd").filter({ hasText: "1,234 going" }).count(), 2, "how many");
    assert.equal(await box.getByRole("button", { name: "Join" }).count(), 1, "Join on the running one"); assert.equal(await box.getByRole("button", { name: "Notify me" }).count(), 0, "off by default"); await shot(p, "events-dark", { fullPage: true });
    await press(box.getByRole("radio", { name: "Past" }).or(box.getByRole("button", { name: "Past" })).or(box.getByRole("tab", { name: "Past" })).first()); await until(() => names(p), "Event 90", "past"); assert.match(await box.innerText().catch(() => "") || await box.locator(".rx").innerText(), /Ended/);
  },
  async "light"() { const p = await b.page("/games/500/x", dress(gamePage(), true), routes()); await pictures(p); await b.set({ "games.eventNotify": true }); await tab(p); await until(() => names(p), /101/, "there"); await shot(p, "events-light", { fullPage: true }); await b.set({ "games.eventNotify": false }); },
  async "one list fails"() {
    const p = await open(null, { [SOON]: { data: [] }, [PAST]: () => ({ status: 500 }) }); await tab(p); await p.locator("#rx-events").getByText("No upcoming events").waitFor();
    await press(p.locator("#rx-events").getByText("Past", { exact: true })); await p.locator("#rx-events").getByText("Couldn't load past events").waitFor();
  },
  async "notify me"() {
    await b.set({ "games.eventNotify": true });
    let answer = {}; const sent = record(() => answer), p = await open(null, { [RSVP]: sent }); await tab(p); const go = p.locator("#rx-events").getByRole("button", { name: /Notify me|Stop notifying/ });
    await press(go); await ask(p).getByText("Winter Market opens").waitFor(); await shot(p, "notify-dark"); await p.keyboard.press("Escape"); await ask(p).waitFor({ state: "detached" }); assert.equal(sent.sent.length, 0, "no: nothing sent");
    const yes = async (name) => { await press(go); await whole(ask(p)); await ask(p).getByRole("button", { name, exact: true }).click(); };
    await yes("Notify me"); await until(() => go.innerText(), "Stop notifying", "done"); assert.deepEqual(sent.sent.map((x) => [x.method, x.body]), [["POST", '{"rsvpStatus":"going"}']]); await until(() => p.locator("#rx-events .k-cd").filter({ hasText: "1,235 going" }).count(), 1, "one more");
    answer = { status: 504 }; await yes("Stop notifying"); await p.getByText("it may have worked").waitFor(); await until(() => go.isDisabled().then(String), "true", "no second try"); assert.equal(sent.sent.length, 2, "never repeated");
    await b.set({ "games.eventNotify": false }); await until(() => go.count(), 0, "off: gone");
  },
  async "at the end of About"() {
    await b.set({ "games.eventsTab": false }); const SLOT = '[data-rx-slot="games/eventsabout"]';
    let p = await open(); await p.locator(SLOT).scrollIntoViewIfNeeded(); await until(() => names(p, SLOT), /Event 101/, "in About"); assert.equal(await p.locator("#tab-rx-events").count(), 0, "no tab");
    const order = await p.evaluate(() => [...document.querySelectorAll("#about > [data-rx-slot]")].map((x) => x.dataset.rxSlot)); assert.equal(order[0], "games/eventsabout", `before songs and creator: ${order}`);
    p = await open(gamePage().replace('<div id="pad">', '<a href="https://www.roblox.com/events/101/x">Roblox\'s own card</a><div id="pad">')); await p.locator(SLOT).scrollIntoViewIfNeeded(); await until(() => names(p, SLOT), "Winter Market opens", "not what Roblox lists there");
    p = await open(null, { [SOON]: { data: [] }, [PAST]: { data: [] } }); await p.locator(SLOT).scrollIntoViewIfNeeded(); await until(() => p.locator(SLOT).count(), 0, "no events, no hole"); await b.set({ "games.eventsTab": true });
  },
  async "with every other tab"() {
    await b.set({ "games.badgeTab": true, "games.tabOrder": true, "retro.compact": true }); const p = await open(); for (const id of ["rx-events", "rx-subplaces", "rx-badges"]) await p.locator(`#tab-${id}`).waitFor();
    for (const id of ["rx-events", "rx-badges", "rx-events", "store", "rx-events", "about"]) {
      await p.locator(`#tab-${id} a`).click(); await p.waitForTimeout(500);
      assert.equal(await p.evaluate(() => [...document.querySelectorAll("#horizontal-tabs > li.active")].map((x) => x.id).join()), `tab-${id}`, "one open tab");
      assert.equal(await p.locator("#rx-events").isVisible(), id === "rx-events"); assert.equal(await p.locator(".game-badges-list").isVisible(), id === "rx-badges", "badges only in theirs");
    }
    await b.set({ "games.badgeTab": false, "games.tabOrder": false, "retro.compact": false });
  },
  async "AI picture"() {
    await b.set({ "games.aiThumbNotice": true }); const seen = record((q) => ({ json: { Name: /\/2\//.test(q.url()) ? "Epic castle" : "x_Image", Created: "2026-05-01T10:00:00Z", Updated: "2026-05-01T10:00:00Z" } }));
    const p = await open(gamePage().replace('<ul class="favorite', '<div id="game-age-recommendation-container">Maturity: Mild</div><ul class="favorite'), { "https://games.roblox.com/v2/games/7/media*": { data: [1, 2, 3].map((imageId) => ({ assetType: "Image", imageId, approved: true })) }, "https://economy.roblox.com/v2/assets/*/details": seen });
    await p.getByText("Game picture probably made with Roblox's AI tools").waitFor(); assert.equal(seen.sent.length, 2, "stops at the first hit"); await shot(p, "ai-dark"); await b.set({ "games.aiThumbNotice": false });
  },
});
