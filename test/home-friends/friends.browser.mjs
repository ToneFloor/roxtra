// Your own friends list in the built extension, everything mocked: node build.mjs --test && RX_OUT=dist-test node test/home-friends/friends.browser.mjs
// Breaks if: pins, titles or categories are lost or land on another person, a filter asks Roblox before it is used, an unknown count says 0, the page
// jumps while Roblox is asked who is online, the way to clear a filter is missing, people you removed
// come back as "no longer your friends", or a removal sends more, or other, requests than the window showed.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { answer, closeWelcome, shown as whole } from "../discover-chat/world.mjs";
import { friendRoutes, friendsPage, homeRoutes, ME, put, stored, steps, wrong } from "./mocks.mjs";

const PINS = `roxtra.friends.pins@${ME}`, CATS = `roxtra.tags.cats@${ME}`, TRACK = `roxtra.friends.track@${ME}`;
const until = (page, run, arg) => page.waitForFunction(run, arg, { timeout: 8000 });
const b = await openBrowser({ settings: { "friends.bulkUnfriend": true } });
try {
  await closeWelcome(b.ctx); // a tab over ours draws no frames, so nothing would fade in or out
  await put(b, {
    [PINS]: [110, 103], [`rx.nt.lastSeen@${ME}`]: { 106: Date.now() - 3 * 3_600_000 },
    [TRACK]: { snapshot: [{ id: 101, name: "Zed Z" }, { id: 901, name: "Old Pal" }], gone: [{ id: 902, name: "", at: Date.now() - 86_400_000 }] },
    [CATS]: { defs: [{ id: "c1", name: "Family", color: "#3d7fd9" }, { id: "c2", name: "Duo", color: "#c2410c" }, { id: "c3", name: "Trade", color: "#2e9e4f" }], assign: { 102: ["best", "c1", "c2", "c3"], 105: ["c2"] }, titles: { 101: "brother" } },
  });
  const log = [], routes = { ...homeRoutes(log, friendRoutes(log)), "https://friends.roblox.com/v1/users/*/trusted-friends": () => ({ status: 500 }) }, WHO = "https://presence.roblox.com/v1/presence/users", who = routes[WHO];
  let hold = null; routes[WHO] = async (q) => { await hold; return who(q); };
  const page = await b.page("/users/friends", friendsPage(), routes);
  const shown = () => page.evaluate(() => [...document.querySelectorAll("li.avatar-card")].filter((e) => e.getBoundingClientRect().width).sort((x, y) => x.style.order - y.style.order).map((e) => e.id).join());
  const shows = (want) => until(page, (w) => [...document.querySelectorAll("li.avatar-card")].filter((e) => e.getBoundingClientRect().width).sort((x, y) => x.style.order - y.style.order).map((e) => e.id).join() === w, want).catch(async () => assert.equal(await shown(), want));
  const bar = page.locator("#rx-fc-bar"), filter = bar.getByRole("button", { name: /^Filter/ }), card = (id) => page.locator(`li[id="${id}"]`);
  const openFilters = async () => { await whole(filter); await filter.click(); const m = page.getByRole("menu", { name: /^Filter/ }); await whole(m); return m; };
  const offered = async () => { const m = await openFilters(), all = await m.getByRole("menuitemcheckbox").evaluateAll((l) => l.map((e) => [...e.querySelectorAll("span")].map((s) => s.textContent).join(" "))); await page.keyboard.press("Escape"); await m.waitFor({ state: "detached" }); return all; };
  const choose = async (name) => { const m = await openFilters(); await m.getByRole("menuitemcheckbox", { name }).click(); };
  const { step, done } = steps("friends", b, async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(400); });

  await step("the cards and the bar", async () => {
    await shows("110,103,101,102,104,105,106,107,108,109,111,112,666");
    assert.equal(await card(101).locator(".rx-fc-title").innerText(), "brother");
    assert.deepEqual(await card(102).locator(".rx-fc-tags>span").allInnerTexts(), ["Family", "Duo", "+1"]);
    assert.match(await card(106).locator(".rx-fc-seen").innerText(), /^Seen 3h ago$/);
    await bar.getByRole("button", { name: "Select friends" }).waitFor(); // comes when the page is quiet
    assert.deepEqual(await bar.getByRole("button").evaluateAll((l) => l.filter((e) => e.offsetWidth).map((e) => e.textContent)), ["Filter", "Pinned first", "Select friends"], "no row of filters, no All of ours");
    assert.deepEqual(await offered(), ["Pinned 2", "Best friends 1", "Trusted", "Online", "In game", "Banned 1", "Family 1", "Duo 2", "Trade 1"], "Online has no number yet, never 0");
    assert.equal(log.some((l) => l.startsWith("status")), false, "nobody's status is asked before a filter needs it");
  });

  await step("organize one friend", async () => {
    await card(105).hover(); await whole(card(105).locator(".rx-fc-btn")); await card(105).locator(".rx-fc-btn").click(); await whole(page.getByRole("dialog", { name: /^Organize / }));
    await page.getByRole("checkbox", { name: "Pin to top" }).click();
    await shows("110,103,105,101,102,104,106,107,108,109,111,112,666");
    assert.deepEqual(await stored(b, PINS), [110, 103, 105]);
    await page.getByLabel(/^Title/).fill("mate"); await page.keyboard.press("Enter");
    await until(page, () => document.querySelector('li[id="105"] .rx-fc-title')?.textContent === "mate");
    await page.getByRole("button", { name: "Manage categories" }).click();
    await page.getByPlaceholder("New category").fill("School"); await page.getByRole("button", { name: "Add" }).click();
    const drop = async (name) => { await page.getByRole("button", { name: "Delete " + name }).click(); await answer(page.getByRole("alertdialog", { name: `Delete ${name}?` }), "Delete"); await tagged(name, false); }; // people are in it: asks first
    const tagged = (name, want) => until(page, ([n, w]) => [...document.querySelectorAll(".rx-fc-tags>span")].some((e) => e.textContent === n) === w, [name, want]);
    await drop("Duo");
    const cats = await stored(b, CATS);
    assert.deepEqual([cats.defs.map((d) => d.name), cats.assign[102], cats.titles], [["Family", "Trade", "School"], ["best", "c1", "c3"], { 101: "brother", 105: "mate" }], "only Duo is gone");
    await drop("Trade"); await page.getByRole("button", { name: "Undo" }).first().click(); await tagged("Trade", true);
    assert.deepEqual(await stored(b, CATS), cats, "Undo: back in its place, and at the same people");
  });

  await step("the order by who is online: the bar says that it is asked for, and nothing moves meanwhile", async () => {
    const boxes = () => page.evaluate(() => ["#rx-fc-bar", "ul.avatar-cards", "li.avatar-card"].flatMap((q) => [...document.querySelectorAll(q)]).map((e) => { const r = e.getBoundingClientRect(); return [e.id, r.x, r.y, r.width, r.height].join(" "); }));
    const order = async (name) => { const at = bar.getByRole("button", { name: /^Sort/ }); await whole(at); await at.click(); const l = page.getByRole("listbox", { name: "Sort" }); await whole(l); await l.getByRole("option", { name }).click(); }, before = await boxes();
    let go; hold = new Promise((ok) => { go = ok; });
    await order("Recently online"); await bar.getByText("Checking who is online…").waitFor(); assert.deepEqual(await boxes(), before);
    go(); await shows("101,102,103,108,104,105,110,106,107,109,111,112,666"); assert.equal(await bar.getByRole("status").isVisible(), false, "and then the line is gone");
    const asked = log.filter((l) => /^status .*,/.test(l)); assert.equal(asked.length, 1, `one request for everybody: ${asked.join(" | ")}`); // about one person: the card that opens where the pointer rests
    await order("Pinned first"); await shows("110,103,105,101,102,104,106,107,108,109,111,112,666");
  });

  await step("filters", async () => {
    assert.deepEqual((await offered()).slice(-3), ["Family 1", "Trade 1", "School 0"], "your own categories stay, also an empty one");
    await choose(/^Online/); await shows("110,103,105,101,102,104,108");
    assert.deepEqual(await bar.getByRole("button").evaluateAll((l) => l.map((e) => e.textContent)), ["Filter (1)", "Pinned first", "Select friends"], "no X beside it");
    await choose(/^Trusted/);
    await bar.getByText("Couldn't load your Trusted friends from Roblox.").waitFor();
    const clear = (await openFilters()).locator("button").last(); assert.equal(await clear.innerText(), "Clear filters", "the last thing in the menu");
    await clear.click(); await shows("110,103,105,101,102,104,106,107,108,109,111,112,666");
    assert.deepEqual([await filter.innerText(), await page.evaluate(() => document.querySelector("#rx-fc-bar").shadowRoot.activeElement?.textContent)], ["Filter", "Filter"], "cleared, and the focus is on the filter's button");
    await openFilters(); assert.equal(await page.getByRole("menuitem", { name: "Clear filters" }).count(), 0, "only while a filter is on"); await page.keyboard.press("Escape");
    await choose(/^Best friends/); await shows("102"); await choose(/^Best friends/); await shows("110,103,105,101,102,104,106,107,108,109,111,112,666");
    // nobody left in a filter: it is not offered
    const had = await stored(b, PINS); await put(b, { [PINS]: [] }); await shows("101,102,103,104,105,106,107,108,109,110,111,112,666");
    assert.equal((await offered()).some((t) => t.startsWith("Pinned")), false); await put(b, { [PINS]: had }); await shows("110,103,105,101,102,104,106,107,108,109,111,112,666");
  });

  await step("Roblox's own pills: our buttons stand at the end of that row", async () => {
    const boxes = () => page.evaluate(() => Object.fromEntries(["#rx-fc-bar", ".chip-filters-container", "#rx-fc-gone", "ul.avatar-cards"].map((q) => { const e = document.querySelector(q)?.getBoundingClientRect(); return [q, e && { y: e.y, end: e.bottom }]; })));
    await page.evaluate(() => { const p = document.querySelector(".chip-filters-container"); p.style.cssText = "display:flex;gap:8px;height:32px"; p.innerHTML = '<button aria-pressed="true">All</button><button aria-pressed="false">Trusted</button>'; });
    await until(page, () => document.querySelector(".chip-filters-container>#rx-fc-bar"));
    const at = await boxes(), ours = at["#rx-fc-bar"], row = at[".chip-filters-container"];
    assert.ok(ours.y >= row.y - 1 && ours.end <= row.end + 1, `inside their row, on one line: ${JSON.stringify(at)}`);
    assert.equal((await offered()).includes("Trusted"), false, "Roblox has that one");
    await page.evaluate(() => { document.querySelector(".chip-filters-container").replaceChildren(); });
    await until(page, () => document.querySelector("#rx-fc-bar")?.nextElementSibling?.matches("ul.avatar-cards"));
  });

  await step("no longer your friends", async () => {
    const gone = page.locator("#rx-fc-gone");
    await gone.getByRole("button", { name: /2 people are no longer your friends/ }).click();
    const dismiss = async () => { await gone.getByRole("button", { name: /^Dismiss Old/ }).click(); await gone.getByRole("button", { name: /1 person is no longer your friend/ }).waitFor(); };
    await dismiss(); await page.getByRole("button", { name: "Undo" }).first().click(); // the newest message stands first
    await gone.getByRole("button", { name: /2 people are no longer your friends/ }).waitFor(); await dismiss();
  });

  await step("removing three", async () => {
    await bar.getByRole("button", { name: "Select friends" }).click();
    await page.evaluate(() => document.querySelector('li[id="102"]').click()); // a script marks nobody
    await card(105).click(); await card(101).locator("a.avatar-name").click(); await card(107).click();
    assert.equal(new URL(page.url()).pathname, "/users/friends", "a press on a name marks the card and does not open the profile");
    await page.evaluate(() => { document.querySelector('li[id="104"] .avatar-name').textContent = "Dee"; }); // the page lies about a name
    const window_ = page.getByRole("alertdialog");
    await page.getByRole("button", { name: "Unfriend", exact: true }).click(); await window_.waitFor();
    const words = await window_.innerText();
    for (const name of ["@dee", "@zed", "@fay"]) assert.ok(words.includes(name), `${name} in: ${words}`);
    await window_.getByRole("button", { name: "Cancel" }).click(); await window_.waitFor({ state: "detached" });
    assert.equal(log.some((l) => l.includes("unfriend")), false, "Cancel sends nothing");
    await page.getByRole("button", { name: "Unfriend", exact: true }).click(); await window_.getByRole("button", { name: "Unfriend 3" }).click();
    await shows("110,103,102,104,106,108,109,111,112,666");
    await page.waitForTimeout(1500);
    assert.deepEqual(log.filter((l) => l.includes("unfriend")).sort(), ["POST unfriend 101", "POST unfriend 105", "POST unfriend 107"]);
    const track = await stored(b, TRACK);
    assert.deepEqual([track.gone.map((g) => g.id), track.snapshot.some((f) => [101, 105, 107].includes(f.id))], [[902], false], "whom you removed yourself is never listed as gone");
  });

  await step("everything off leaves nothing", async () => {
    // everything off: nothing left
    await b.set({ "friends.categorize": false }); await page.waitForTimeout(1000);
    assert.equal(await page.locator("#rx-fc-bar,#rx-fc-gone,.rx-fc-btn,.rx-fc-tags,.rx-fc-title,.rx-fc-marks,.rx-fc-sel,li[data-rx-out],ul[data-rx-pick]").count(), 0);
    assert.deepEqual(wrong(b), []);
  });
  done();
} finally { await b.close(); }
