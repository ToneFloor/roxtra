// The profile page: header lines, Currently Wearing, friends row, communities, Inventory with Outfits, About and the private note.
//   node build.mjs --test && RX_OUT=dist-test node test/profile/profile.browser.mjs
// Breaks if: anything below the screen is asked early, names or roles are read as HTML, a bad link gets through, a second friends row shows, a script's
// click opens or stores something, a setting flipped with About open does nothing or redraws the rest, a note leaves the browser or is lost, or a feature that is off still asks Roblox.
import { carousel, ME, profilePage, profileRoutes, put, run, stored, THEM, until } from "./mocks.mjs";

const PROFILE = `/users/${THEM}/profile`, NOTES = `roxtra.profile.notes@${ME}`;
const order = (page) => page.$$eval(".profile-content>*", (es) => es.filter((e) => e.offsetHeight).map((e) => [e.id || e.className, e.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).map((e) => e[0]));

// Limiteds, the tags under the name and the hover card ask Roblox the same questions as Inventory and About ("may he see it", "who is this"). They are other areas' parts
// with checks of their own. Off here, so every question in the log is one of ours.
const NEIGHBOURS = { "profile.limiteds": false, "completion.enabled": false, "tags.profile": false, "peek.enabled": false };
/** Until nothing in it fades or slides any more: a press on something still half visible does not count (the kit's rule). */
const still = (page, sel) => until(page, `${sel} stands still`, () => page.locator(sel).evaluate((e) => e.getAnimations({ subtree: true }).length === 0));

// Collections, Favorites, Store, Games and Badges in tabs. Breaks if: two show at once, a hidden carousel measures nothing, a late one takes what someone picked or moves the page, a link is lost, or off leaves something behind.
async function tabs(b, check) {
  const KINDS = ".profile-content>:is(.profile-collections,.profile-favorite-experiences,.profile-store,.profile-experiences,.profile-carousel)";
  const open = async (made) => { const p = await b.page(PROFILE, profilePage({ made }), profileRoutes()); return { p, tab: p.locator("#rx-ptabs [role=tab]"), link: p.locator("#rx-ptabs a") }; };
  const shown = (p) => p.$$eval(KINDS, (es) => es.filter((e) => e.offsetHeight && getComputedStyle(e).visibility === "visible").map((e) => e.querySelector("h2").textContent).join());
  const top = (p, title) => p.locator(".row", { hasText: title }).evaluate((e) => Math.round(e.getBoundingClientRect().top - document.querySelector(".profile-communities").getBoundingClientRect().bottom));
  const late = (p, title) => p.evaluate((html) => document.querySelector(".profile-communities").insertAdjacentHTML("beforebegin", html), carousel(title));
  const focused = (tab) => tab.evaluate((e) => e.getRootNode().activeElement === e);
  /** Where Roblox's sections stand, counted from the first of the tabs (above it, others were switched too), and every attribute of them. */
  const all = (p) => p.evaluate((k) => JSON.stringify([[...document.querySelectorAll(".profile-content>*")].filter((e) => !e.id && !e.matches(".profile-currently-wearing")).map((e) => [e.className, Math.round(e.getBoundingClientRect().top - document.querySelector(k).getBoundingClientRect().top), e.offsetHeight]), [...document.querySelectorAll(k)].map((e) => [...e.attributes].map((a) => a.name + a.value))]), KINDS);

  const { p, tab, link } = await open(["Store", "Games", "Favorites", "Collections", "Badges"]);
  await tab.nth(4).waitFor();
  check("five tabs in our order, Collections chosen", (await tab.allTextContents()).join() === "Collections,Favorites,Store,Games,Badges" && await shown(p) === "Collections", await shown(p));
  check("its heading gave way to the tab, its link stands at the right", !await p.getByRole("heading", { name: "Collections" }).count() && /\/users\/42\/inventory\/$/.test(await link.evaluate((a) => a.href)));
  await p.waitForTimeout(900); const fit = await p.$$eval(`${KINDS} .row`, (es) => es.map((e) => e.dataset.fit)); check("hidden carousels measured the full width", fit.length === 5 && fit.every((n) => n === "5"), fit);
  await tab.nth(2).click();
  check("Store alone, with its own link", await shown(p) === "Store" && /\/catalog\?CreatorName=target/.test(await link.evaluate((a) => a.href)), await shown(p));
  await p.keyboard.press("ArrowRight");
  check("the arrow key goes to Games, which has no link", await shown(p) === "Games" && await link.count() === 0 && await focused(tab.nth(3)), await shown(p));
  const row = (after, before) => p.evaluate(([a, z]) => { const y = (s) => document.querySelector(s).getBoundingClientRect().top; return y(a) < y("#rx-ptabs") && y("#rx-ptabs") <= y(".profile-experiences") && y(".profile-experiences") < y(z); }, [after, before]);
  await b.set({ "completion.enabled": true }); await tab.nth(4).click(); const done = p.getByRole("button", { name: "Game completion" }); await done.waitFor();
  check("Badges: Game completion can be pressed through the row, and stands left of See all", await done.click({ trial: true, timeout: 3000 }).then(() => true, () => false) && await done.evaluate((e) => e.getBoundingClientRect().right) <= await link.evaluate((a) => a.getBoundingClientRect().left)); const size = p.viewportSize(); await p.setViewportSize({ width: 480, height: 900 }); check("in a narrow window the tabs end before Game completion", await done.click({ trial: true, timeout: 3000 }).then(() => true, () => false)); if (size) await p.setViewportSize(size); await tab.nth(0).click(); await p.waitForTimeout(400); check("another tab: Game completion is gone with its part", !await done.isVisible()); await b.set({ "completion.enabled": false }); await tab.nth(3).click();
  await p.waitForTimeout(400); check("the block stands under the communities", await row(".profile-communities", "#rx-pinv"));
  await b.set({ "profile.wearing": false, "profile.friendsRow": false }); await p.waitForTimeout(600);
  check("without our order of the page the block stays together, where Roblox has it", await row(".profile-currently-wearing", ".profile-communities"));
  await b.set({ "profile.sectionTabs": false }); await p.locator("#rx-ptabs").waitFor({ state: "detached" });
  const off = await all(p); await p.reload(); await p.locator(KINDS).first().waitFor(); await p.waitForTimeout(800); const never = await all(p);
  check("switched off: the page as it is without the tabs", off === never && await shown(p) === "Store,Games,Favorites,Collections,Badges" && await p.locator("#rx-ptabs").count() === 0, [off, never]);
  await b.set({ "profile.sectionTabs": true, "profile.wearing": true, "profile.friendsRow": true }); await p.close();

  const two = await open(["Games"]); await two.p.waitForTimeout(700);
  check("one section: no tabs, Roblox's own heading", await two.tab.count() === 0 && await two.p.getByRole("heading", { name: "Games" }).isVisible());
  const y = await top(two.p, "Games"); await late(two.p, "Favorites"); await two.tab.nth(1).waitFor(); await still(two.p, ".profile-favorite-experiences");
  check("a late one in front is chosen, in the same place, as long as nobody picked", (await two.tab.allTextContents()).join() === "Favorites,Games" && await shown(two.p) === "Favorites" && await top(two.p, "Favorites") === y, [y, await shown(two.p)]);
  await two.tab.nth(1).click(); await late(two.p, "Store"); await two.tab.nth(2).waitFor(); await still(two.p, ".profile-experiences");
  check("a third keeps the picked one, the place and the focus", (await two.tab.allTextContents()).join() === "Favorites,Store,Games" && await shown(two.p) === "Games" && await top(two.p, "Games") === y && await focused(two.tab.nth(2)), [y, await top(two.p, "Games"), await shown(two.p)]);
  await two.p.evaluate(() => document.querySelectorAll(".profile-store,.profile-experiences").forEach((e) => e.remove())); await two.p.locator("#rx-ptabs").waitFor({ state: "detached" });
  check("back to one: its heading is back", await shown(two.p) === "Favorites" && await two.p.getByRole("heading", { name: "Favorites" }).isVisible());
  await two.p.close();
}
await run("profile", NEIGHBOURS, async (b, check) => {
  await put(b, { "roxtra.profile.notes@77": { [THEM]: "the other account's note" } });
  const log = [], page = await b.page(PROFILE, profilePage(), profileRoutes(log)), count = (w) => log.filter((l) => l === w).length;

  // header
  await page.locator(".rx-social a").first().waitFor();
  const links = await page.$$eval(".rx-social a", (as) => as.map((a) => [a.textContent.trim(), a.href, a.target, a.rel.includes("noopener")]));
  check("social links: known sites first, a javascript: link dropped", JSON.stringify(links) === JSON.stringify([["Target TV", "https://www.youtube.com/@target", "_blank", true], ["target", "https://www.twitch.tv/target", "_blank", true]]), links);
  await page.locator('[data-rx="follows"]').waitFor();
  const pill = page.locator('[data-rx="friends"]');
  check("Friends for 1y 1m, with the date on hover", /1y 1m/.test(await pill.innerText()) && /^Friends since /.test(await pill.getAttribute("title")), await pill.innerText());

  // Currently Wearing
  await page.locator("#rx-wear .rx-wr-limited").waitFor();
  const wear = await page.evaluate(() => ({ cards: document.querySelectorAll("#rx-wear .item-card").length, tabs: [...document.querySelector("#rx-wear .rx-cats").shadowRoot.querySelectorAll("button")].map((x) => x.textContent), roblox: document.querySelector(".profile-currently-wearing>.profile-carousel").offsetHeight,
    prices: [...document.querySelectorAll("#rx-wear .item-card-price")].map((x) => x.textContent), cost: document.querySelector("#rx-wear .rx-wr-cost").textContent }));
  check("six cards in Roblox's place, Roblox's own row hidden but there", wear.cards === 6 && wear.roblox === 0, wear);
  check("the Limited shows its resale price, the scarf Off sale", wear.prices.includes((25000).toLocaleString()) && wear.prices.includes("Off sale"), wear.prices);
  check("the look has a price", /\d/.test(wear.cost), wear.cost);
  await page.locator("#rx-wear .rx-cats button", { hasText: "Clothing" }).click();
  check("a tab shows its own items only", await page.locator("#rx-wear .item-card").count() === 2);

  // friends, where Roblox shows none
  await page.locator("#rx-friends .rx-fr-tile").first().waitFor();
  check("our friends row, named by id, 20 at first", await page.locator("#rx-friends .rx-fr-tile").count() === 20 && await page.locator("#rx-friends .rx-fr-tile").first().innerText() === "Friend 500");
  await page.evaluate(() => { const d = document.createElement("div"); d.className = "react-friends-carousel-container"; d.textContent = "Friends (Roblox, late)"; document.querySelector(".profile-content").append(d); });
  await until(page, "ours goes when Roblox's comes late", () => page.locator("#rx-friends").isHidden());
  const at = await order(page), pos = (s) => at.findIndex((x) => x.includes(s));
  check("order: wearing, friends, communities, favorites, inventory last", pos("wearing") < pos("friends") && pos("friends") < pos("communities") && pos("communities") < pos("favorite") && at.at(-1) === "rx-pinv", at);

  // roles
  await page.locator(".profile-communities").scrollIntoViewIfNeeded();
  await page.locator(".rx-crole").nth(1).waitFor();
  check("roles as text, never HTML, and not where Roblox says it itself", (await page.locator(".rx-crole").allTextContents()).join() === "Boss <b>x</b>,Member" && await page.locator(".rx-crole b").count() === 0);

  // Inventory
  check("closed Inventory asks nothing", count("inventory") === 0 && count("may-see") === 0 && count("outfits") === 0, log);
  await page.evaluate(() => document.querySelector("#rx-pinv .rx-pi-tg").click());
  await page.waitForTimeout(300);
  check("a script's click does not open it", await page.locator("#rx-pinv-body").count() === 0 && await stored(b, "profileInventoryOpen") !== true);
  await page.locator("#rx-pinv .rx-pi-tg").click();
  await page.locator("#rx-pinv .rx-pi-card").nth(24).waitFor();
  check("25 items, names as text", await page.locator("#rx-pinv .rx-pi-name").first().innerText() === "Owned <b>0</b>" && await stored(b, "profileInventoryOpen") === true);
  await page.locator('#rx-pinv [aria-label="Next page"]').click();
  await until(page, "page 2 has 3 items", async () => await page.locator("#rx-pinv .rx-pi-card").count() === 3);
  check("the last page has no next", await page.locator('#rx-pinv [aria-label="Next page"]').isDisabled() && await page.locator("#rx-pinv .rx-pi-pager").innerText() === "Page 2");

  // About
  check("About asks nothing before somebody points at it", ["verified", "made"].every((w) => !count(w)), log);
  await page.locator(".more-btn").click();
  const about = page.locator("#rx-about"), row = (key) => about.locator(`[data-rx="${key}"]`);
  await row("creator").waitFor(); await row("together").waitFor(); await row("note").waitFor(); await about.locator("#rx-idv").waitFor();
  const now = () => about.locator("[data-rx]:visible").evaluateAll((es) => es.map((e) => e.dataset.rx));
  await until(page, "all eight sections", async () => (await now()).length === 8);
  const keys = await now();
  check("sections in their fixed order", keys.join() === "joined,online,mutual,age,together,creator,note,verified", keys);
  check("mutual friends as text", (await row("mutual").innerText()).includes("Amy <i>A</i>") && (await row("mutual").innerText()).includes("bo"));
  check("creator line", /200 playing now · 1\.2M visits · 2 games · owns 1 community \(1\.2K members\)/.test(await row("creator").innerText()), await row("creator").innerText());
  check("the other account's note is nowhere", !(await page.locator("body").innerText()).includes("other account's note"));

  // the note
  await still(page, "#rx-about"); await row("note").locator(".rx-note").click();
  await row("note").locator("textarea").fill("met in Tower Climb <3");
  await page.locator("#close").click(); // closing keeps what was typed
  await until(page, "the note is stored for this account", async () => (await stored(b, NOTES))?.[THEM] === "met in Tower Climb <3");
  check("the other account's note is untouched", (await stored(b, "roxtra.profile.notes@77"))[THEM] === "the other account's note");
  await page.locator(".more-btn").click();
  await row("note").getByText("met in Tower Climb <3").waitFor();
  // a setting flipped while the dialog is open: its own section goes or comes, the others and a note being typed stay
  await until(page, "all eight sections again", async () => (await now()).length === 8);
  await still(page, "#rx-about"); await row("note").locator(".rx-note").click();
  await row("note").locator("textarea").fill("half a note");
  const had = await row("creator").elementHandle();
  await b.set({ "profile.idVerified": false, "profileExtras.friends": false });
  await until(page, "two sections go", async () => (await now()).join() === "joined,online,age,together,creator,note");
  check("two switched off: the others are the same, the note is still being typed", await had.evaluate((e) => e.isConnected) && await row("note").locator("textarea").inputValue() === "half a note" && await page.locator("#rx-idv").count() === 0);
  await b.set({ "profile.idVerified": true, "profileExtras.friends": true });
  await until(page, "both come back in their place", async () => (await now()).join() === keys.join());
  check("...and still is when they come back", await row("note").locator("textarea").inputValue() === "half a note");
  await b.set({ "profileExtras.notes": false });
  await until(page, "switching notes off keeps what was typed", async () => (await stored(b, NOTES))?.[THEM] === "half a note");
  await b.set({ "profileExtras.notes": true });
  await row("note").locator(".rx-note", { hasText: "half a note" }).waitFor();
  // a save that fails, then one that works: the first text must not come back over the second
  const lines = await stored(b, NOTES), box = row("note").locator("textarea"), away = () => about.locator("h3").first().click();
  await still(page, "#rx-about"); await row("note").locator(".rx-note").click(); await box.fill("first try");
  await put(b, { [NOTES]: "unreadable" }); await away(); await row("note").getByText("Not saved.").waitFor();
  await put(b, { [NOTES]: lines }); await box.fill("second try"); await away();
  await until(page, "the second try is stored", async () => (await stored(b, NOTES))?.[THEM] === "second try");
  await page.locator("#close").click(); await page.locator(".more-btn").click();
  await row("note").locator(".rx-note", { hasText: "second try" }).waitFor(); check("a failed text does not come back after a good save", await box.count() === 0);
  // a save that fails as About closes keeps its text; another tab can store a newer note meanwhile, and that one must stay
  const open = async () => { await page.locator(".more-btn").click(); await row("note").waitFor(); await still(page, "#rx-about"); }, leave = () => page.locator("#close").click();
  const lose = async (words, then) => {
    await row("note").locator(".rx-note").click(); await box.fill(words); await put(b, { [NOTES]: "unreadable" }); await leave();
    await page.getByText(words ? "Your private note is not saved." : "Your private note is not removed.").last().waitFor(); await page.waitForTimeout(300); await put(b, { [NOTES]: then });
  };
  await lose("lost one", { ...lines, [THEM]: "from another tab" }); await open();
  await row("note").locator(".rx-note", { hasText: "from another tab" }).waitFor(); check("the newer note stands there, the kept text only beside it", await box.count() === 0 && (await row("note").locator(".rx-kept").innerText()).includes("lost one"));
  await leave(); await page.waitForTimeout(300); check("closing leaves the newer note alone", (await stored(b, NOTES))[THEM] === "from another tab");
  await open(); await row("note").getByRole("button", { name: "Use this text" }).click(); check("a press takes the kept text", await box.inputValue() === "lost one"); await away();
  await until(page, "and it is stored then", async () => (await stored(b, NOTES))?.[THEM] === "lost one");
  await lose("lost two", { ...lines, [THEM]: "lost one" }); await open();
  check("nothing changed meanwhile: the text is back in the box", await box.inputValue() === "lost two" && await row("note").locator(".rx-kept").count() === 0); await leave();
  await until(page, "and it can be saved", async () => (await stored(b, NOTES))?.[THEM] === "lost two");
  // another tab stores a newer note while a box is open: that one stays, the text is offered, and a press saves it over the newer one
  const offers = () => row("note").locator(".rx-kept").allInnerTexts(), told = page.getByText("Your private note is not saved.");
  const clash = async (what, words, go) => { // `words` are in the box
    await put(b, { [NOTES]: { ...lines, [THEM]: "newer" } }); await go();
    await row("note").locator(".rx-note", { hasText: "newer" }).waitFor(); check(`${what}: the newer note stays and shows, the text is offered`, (await stored(b, NOTES))[THEM] === "newer" && (await offers()).join().includes(`“${words}”`), await offers());
    await row("note").getByRole("button", { name: "Use this text" }).click(); await away(); await until(page, `${what}: a press saves it`, async () => (await stored(b, NOTES))?.[THEM] === words);
  };
  await open(); await row("note").locator(".rx-note").click(); await box.fill("one"); await clash("typed", "one", async () => { await away(); await row("note").getByText("Another tab changed this note meanwhile.").waitFor(); });
  await row("note").locator(".rx-note").click(); await box.fill("two"); await until(page, "older messages go", async () => await told.count() === 0);
  await clash("typed, then About closed", "two", async () => { await page.locator("#close").hover(); await page.mouse.down(); await told.waitFor(); await page.mouse.up(); await open(); }); // the save answers while the button is still down: what About says is gone at once
  await lose("three", { ...lines, [THEM]: "two" }); await open(); await box.waitFor(); await clash("back in the box by itself, not touched", "three", async () => { await leave(); await page.waitForTimeout(300); await open(); }); await leave();
  // two that fail, with a newer one stored between them; then one that was to be removed
  await open(); await lose("A", { ...lines, [THEM]: "B" }); await open(); await lose("C", { ...lines, [THEM]: "B" }); await open();
  const both = await offers(); check("both are offered, oldest first", both.length === 2 && both[0].includes("“A”") && both[1].includes("“C”") && await box.count() === 0, both);
  await row("note").locator(".rx-note").click(); await box.fill("lost two"); await leave(); await until(page, "set back by hand", async () => (await stored(b, NOTES))?.[THEM] === "lost two");
  await open(); check("still only offers", await box.count() === 0 && (await offers()).length === 2, await offers()); await leave(); await page.waitForTimeout(300);
  check("closing saves none of them", (await stored(b, NOTES))[THEM] === "lost two");
  await open(); await lose("", { ...lines, [THEM]: "lost two" }); await open();
  check("a removal that failed is said in words", (await offers()).at(-1).includes("You wanted to remove this note, but that wasn't saved."), await offers());
  await row("note").getByRole("button", { name: "Remove the note" }).click(); await until(page, "removed now", async () => (await stored(b, NOTES))?.[THEM] === undefined);
  check("nothing about the note was sent", !b.leaks.some((l) => /note/i.test(l)));
  await page.close();

  // Roblox's own Friends section, still empty as it is at first: no second one, and no request for it. Ours stood there for half a second on nearly every profile, then everything below moved
  const log2 = [], two = await b.page(PROFILE, profilePage({ friends: true }).replace("react-friends-carousel-container", "friends-carousel-0-friends"), profileRoutes(log2));
  await two.locator("#rx-wear").waitFor(); await two.waitForTimeout(1500);
  check("Roblox has a place for friends: ours stays away", await two.locator("#rx-friends").count() === 0 && !log2.includes("friends"));
  await two.close();

  // private, and unreadable, are two different things
  const shut = await b.page(PROFILE, profilePage(), profileRoutes([], { [`https://inventory.roblox.com/v1/users/${THEM}/can-view-inventory`]: { canView: false } }));
  await shut.locator("#rx-pinv").scrollIntoViewIfNeeded();
  await shut.getByText("Their inventory is private.").waitFor(); await shut.close();
  let tries = 0; const down = await b.page(PROFILE, profilePage(), profileRoutes([], { [`https://inventory.roblox.com/v2/users/${THEM}/inventory*`]: () => { tries++; return { status: 500 }; } }));
  await down.locator("#rx-pinv").scrollIntoViewIfNeeded();
  await down.getByText("Couldn't load this list.").waitFor(); const before = tries; await still(down, "#rx-pinv-body"); await down.getByRole("button", { name: "Try again" }).click(); await until(down, "Try again asks again", async () => tries > before); await down.close();
  check("private and unreadable are told apart", true);

  await tabs(b, check);

  // everything of ours off
  await b.set(Object.fromEntries(["profileExtras.enabled", "profile.idVerified", "profile.wearing", "profile.friendsRow", "profile.inventory", "profile.socialLinks", "profile.followsYou", "profile.communityRoles", "profile.copyOutfit", "friends.categorize"].map((k) => [k, false])));
  const log3 = [], off = await b.page(PROFILE, profilePage(), profileRoutes(log3));
  await off.locator(".more-btn").hover(); await off.waitForTimeout(2500);
  const asked = log3.filter((w) => ["social", "follows", "friends", "roles", "inventory", "worn", "insights", "verified", "made"].includes(w));
  check("all off: nothing drawn, nothing asked", asked.length === 0 && await off.locator("#rx-wear,#rx-friends,#rx-pinv,#rx-about,.rx-social,.rx-crole").count() === 0, asked);
  await off.close();

  // Outfits, last: the avatar area draws them, so a fault there hides nothing above
  await b.set({ "profile.inventory": true });
  await put(b, { profileInventoryOpen: true });
  const log4 = [], fits = await b.page(PROFILE, profilePage(), profileRoutes(log4));
  await fits.locator("#rx-pinv").scrollIntoViewIfNeeded();
  await fits.locator("#rx-pinv .rx-pi-card").first().waitFor();
  check("outfits wait for their tab", !log4.includes("outfits"));
  await still(fits, "#rx-pinv-body"); await fits.locator("#rx-pinv .rx-cats button", { hasText: "Outfits" }).click();
  await fits.getByText("Beach Fit").first().waitFor();
  check("the Outfits tab lists them", log4.includes("outfits"));
  await fits.close();
  // the link names one outfit: that one must be open, and still be open when the list has come too
  await put(b, { profileInventoryOpen: false });
  const link = await b.page(`${PROFILE}#rx-outfit-5`, profilePage(), profileRoutes());
  await link.getByRole("heading", { name: "Beach Fit" }).waitFor(); await link.waitForTimeout(1000);
  check("an outfit link opens that outfit, even with the section closed", await link.getByRole("heading", { name: "Beach Fit" }).isVisible());
  const late = () => link.evaluate(() => { const box = document.querySelector("#rx-pinv"); box.before(Object.assign(document.createElement("div"), { style: "height:1500px" })); return new Promise((r) => setTimeout(() => r(Math.round(box.getBoundingClientRect().top)), 200)); });
  let place = await late(); check("a part that comes late above it does not push it out of sight", place > 0 && place < 600, place);
  await link.keyboard.press("Shift"); place = await late(); check("after the person did something it does not pull them back", place > 1000, place);
  await link.close();
});
