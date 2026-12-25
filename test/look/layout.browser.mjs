// Menus, the Layout editor, game rows and the two labels: node build.mjs --test && RX_OUT=dist-test node test/look/layout.browser.mjs
// Breaks if: a saved order is lost or jumps after the first paint, a hidden row flashes, two tabs erase each other's edit, a page script can change
// the layout, or the editor covers up that a save failed.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { checks, closeWelcome, no, settled, sitePage, store, stored, style, until } from "./page.mjs";

const VOICE = "https://voice.roblox.com/v1/settings", AGE = "https://users.roblox.com/v1/users/authenticated/age-bracket";
const b = await openBrowser({ settings: { "settings.gearItem": false, "creator.gearItem": false } });
b.ctx.setDefaultTimeout(5000);
const list = (o = {}) => ({ order: [], hidden: [], links: [], ...o }), layout = (o) => ({ v: 1, sidebar: list(), topbar: list(), home: list(), ...o });
/** The menu as a person sees it: top to bottom, without what is hidden. */
const seen = (p, box = "#left-navigation-container nav>ul", axis = "y") => p.locator(`${box}>li`).evaluateAll((l, a) => l.filter((x) => x.offsetHeight).sort((x, y) => x.getBoundingClientRect()[a] - y.getBoundingClientRect()[a]).map((x) => x.textContent.trim()).join(), axis);
const editor = (p) => p.locator("#rx-lay"), open = async (p) => { await p.hover("#navbar-settings"); await p.waitForTimeout(400); await p.click("#navbar-settings button"); await p.locator("[data-rx-gear-layout]").click(); await editor(p).getByRole("tab", { name: "Sidebar" }).waitFor(); };
const saved = () => stored(b, "roxtra.layout");
const HOME = sitePage({ content: `<div class="game-home-page-container"><div id="wrap"><div class="friend-carousel-container">Friends row</div>
${["Recommended", "Continue", "Favorites"].map((n) => `<div class="s" style="height:60px"><a data-testid="section-header-title-subtitle-container" href="/charts/v2/${n}" aria-label="${n}">${n}</a></div>`).join("")}</div></div>` });

await closeWelcome(b.ctx);
await checks(() => b.close(), {
  async "a saved order is there from the first paint, also for a row Roblox draws later"() {
    await store(b, { "roxtra.layout": layout({ sidebar: list({ order: ["/trades", "/home", "/late"], hidden: ["/users/friends"], links: [{ key: "custom:1", label: "Hub", url: "https://www.roblox.com/hub" }] }), topbar: list({ order: ["/create", "/charts"] }) }) });
    const p = await b.page("/x", sitePage());
    await until(() => seen(p), /^me,Trade,Home,/, "order"); assert.ok(!(await seen(p)).includes("Friends")); assert.match(await seen(p), /Hub/);
    await until(() => seen(p, "#header ul.rbx-navbar", "x"), /^Create,Charts/, "top bar");
    const first = await p.evaluate(() => new Promise((ok) => { const ul = document.querySelector("#left-navigation-container nav>ul"), li = document.createElement("li"); li.innerHTML = '<a href="/late">Late</a>'; ul.append(li); requestAnimationFrame(() => requestAnimationFrame(() => ok([li.getAttribute("data-rx-key"), li.getBoundingClientRect().y < ul.querySelector('a[href="/my/avatar"]').getBoundingClientRect().y]))); }));
    assert.deepEqual(first, ["/late", true]); await p.close();
  },
  async "the editor: hide, move by keyboard, add a link, undo, reset"() {
    await store(b, { "roxtra.layout": layout() });
    const p = await b.page("/x", sitePage()); await p.locator("nav>ul a[href*='/friends']").first().evaluate((a) => a.insertAdjacentHTML("beforeend", "<span><div><span>3</span></div></span>")); await open(p); const e = editor(p);
    await e.getByRole("switch", { name: "Show Friends", exact: true }).click(); // not "Friends3": the count is no part of the name
    await until(() => seen(p), (s) => !s.includes("Friends"), "hidden at once"); await until(async () => (await saved()).sidebar.hidden, ["/users/friends"], "saved");
    await e.getByRole("button", { name: "Move Trade" }).focus(); await p.keyboard.press("Space"); for (let i = 0; i < 3; i++) await p.keyboard.press("ArrowUp"); await p.keyboard.press("Space");
    await until(async () => { const o = (await saved()).sidebar.order; return o.indexOf("/trades") < o.indexOf("/my/avatar"); }, true, "moved"); assert.ok((await saved()).sidebar.hidden.includes("/users/friends"), "still hidden");
    await e.getByRole("button", { name: "Add your own link" }).click(); await settled(e.getByLabel("Link name")); await e.getByLabel("Link name").fill("Bad"); await e.getByLabel("Link address").fill("javascript:alert(1)"); await e.getByRole("button", { name: "Add link", exact: true }).click();
    await e.getByRole("alert").waitFor(); assert.equal((await saved()).sidebar.links.length, 0);
    await e.getByLabel("Link name").fill("Groups"); await e.getByLabel("Link address").fill("/groups"); await e.getByRole("button", { name: "Add link", exact: true }).click(); await until(() => seen(p), /Groups/, "link in the menu");
    await e.getByRole("button", { name: "Reset sidebar" }).click(); const ask = p.getByRole("alertdialog"); await ask.getByText(/The link you added goes too/).waitFor(); assert.match(await seen(p), /Groups/, "nothing is reset before the answer");
    await ask.getByRole("button", { name: "Reset", exact: true }).click(); await until(() => seen(p), "me,Home,Friends3,Avatar,Trade,Plus", "Roblox's own order");
    await p.getByRole("button", { name: "Undo" }).last().click(); await until(() => seen(p), /Groups/, "undone"); await p.close();
  },
  async "an own link stands like Roblox's rows, with an icon, also in the small menu"() {
    await store(b, { "roxtra.layout": layout({ sidebar: list({ links: [{ key: "custom:1", label: "Hub", url: "https://www.roblox.com/hub" }] }) }) });
    const p = await b.page("/x", sitePage()), hub = p.locator("li[data-rx-custom]>a"), home = p.locator('#left-navigation-container a[href="/home"]'); await hub.waitFor();
    const x = (a) => a.locator(":scope>span").nth(1).evaluate((e) => e.getBoundingClientRect().x); assert.ok(await x(hub) > await x(home) - 1 && await hub.locator("svg").isVisible(), "the name behind an icon");
    await b.set({ "bar.sidebarTiny": true }); await until(() => hub.locator(":scope>span").nth(1).isVisible(), false, "no name"); assert.equal(await hub.locator("svg").isVisible(), true, "the icon stays"); await b.set({ "bar.sidebarTiny": false }); await p.close();
  },
  async "scripts can't: a fake click on the switch or the menu item changes nothing"() {
    await store(b, { "roxtra.layout": layout() });
    const p = await b.page("/x", sitePage()); await open(p); const was = JSON.stringify(await saved());
    await editor(p).getByRole("switch", { name: "Show Home" }).evaluate((x) => x.click()); await p.waitForTimeout(300); assert.equal(JSON.stringify(await saved()), was);
    await editor(p).getByRole("button", { name: "Close" }).click(); await until(() => editor(p).count(), 0, "closed");
    await p.locator("#navbar-settings button").click(); await p.locator("[data-rx-gear-layout]").evaluate((x) => x.click()); await p.waitForTimeout(400); assert.equal(await editor(p).count(), 0); await p.close();
  },
  async "two tabs: both edits stay"() {
    await store(b, { "roxtra.layout": layout() });
    const [p, q] = [await b.page("/x", sitePage()), await b.page("/y", sitePage())]; await p.bringToFront(); await open(p); await editor(p).getByRole("switch", { name: "Show Friends" }).click();
    await q.bringToFront(); await open(q); await editor(q).getByRole("switch", { name: "Show Trade" }).click();
    await until(async () => (await saved()).sidebar.hidden.sort(), ["/trades", "/users/friends"], "both"); await p.bringToFront(); await until(() => seen(p), (s) => !/Trade|Friends/.test(s), "the first tab follows"); await p.close(); await q.close();
  },
  async "Home: sections, and a section that is not here today is remembered"() {
    await store(b, { "roxtra.layout": layout({ home: list({ order: ["sort:gone", "friends"], hidden: ["sort:gone"] }) }) });
    const p = await b.page("/home", HOME); await open(p); await editor(p).getByRole("tab", { name: "Home" }).click(); const e = editor(p);
    await e.getByText("Favorites", { exact: true }).waitFor(); await e.getByText(/not on this page right now/).waitFor(); await e.getByRole("switch", { name: "Show Continue" }).click();
    await until(async () => (await saved()).home.hidden.sort(), ["sort:continue", "sort:gone"], "kept"); assert.ok((await saved()).home.order.includes("sort:gone")); await p.close();
  },
  async "small menu, own menu button, pinned"() {
    await store(b, { "roxtra.layout": layout() }); await b.set({ "bar.sidebarTiny": true });
    const p = await b.page("/x", sitePage()), home = p.locator('#left-navigation-container a[href="/home"]'); await until(() => home.getAttribute("title"), "Home", "names as tips");
    await b.set({ "bar.sidebarTiny": false, "bar.sidebarToggle": true }); await until(() => home.getAttribute("title"), null, "no tip any more");
    const btn = p.locator(".menu-button"); await until(() => btn.getAttribute("aria-expanded"), "true", "open"); await btn.click(); await until(() => btn.getAttribute("aria-expanded"), "false", "closed");
    await until(async () => (await stored(b, "roxtra.settings"))["bar.sidebarHidden"], true, "remembered"); await btn.evaluate((x) => x.click()); await p.waitForTimeout(300); assert.equal(await btn.getAttribute("aria-expanded"), "false", "a script can't");
    await b.set({ "bar.sidebarToggle": false, "bar.sidebarHidden": false }); await p.close();
  },
  async "Messages and Avatar have the menu without a box around it: the same order, small and closed there too"() {
    await store(b, { "roxtra.layout": layout({ sidebar: list({ order: ["/trades", "/home"], hidden: ["/users/friends"] }) }) }); await b.set({ "bar.sidebarTiny": true, "bar.sidebarToggle": true });
    const p = await b.page("/x", sitePage({ bare: true })), nav = p.locator(".left-nav"), left = () => p.locator("#container-main").evaluate((e) => e.getBoundingClientRect().x);
    await until(() => p.locator("main nav>ul>li").evaluateAll((l) => l.filter((x) => x.offsetHeight).sort((x, y) => x.getBoundingClientRect().y - y.getBoundingClientRect().y).map((x) => x.querySelector("a").getAttribute("href")).join()), "/users/profile,/trades,/home,/my/avatar,/plus", "order");
    await until(async () => [await nav.evaluate((e) => e.offsetWidth), await left()], [73, 73], "small, and the page moves up to it");
    const btn = p.locator(".menu-button"); await until(() => btn.getAttribute("aria-expanded"), "true", "open"); await btn.click(); await until(async () => [await style(nav, "visibility"), await left()], ["hidden", 0], "closed, and the page has its room");
    await b.set({ "bar.sidebarTiny": false, "bar.sidebarToggle": false, "bar.sidebarHidden": false }); await until(left, 289, "Roblox's own again"); await p.close();
  },
  async "game rows: size and lock"() {
    await b.set({ "list.cardSize": "compact", "list.lockScroll": true });
    const p = await b.page("/home", sitePage({ content: `<div id="scroll" style="overflow-x:auto;width:300px"><div id="row" style="display:flex;width:900px"><div id="collection-carousel-item" style="width:150px;height:90px">Game</div></div></div>` }));
    await until(() => p.locator("[data-rx-gl]").first().evaluate((e) => Number(getComputedStyle(e).zoom)), (z) => z > 0.5 && z < 1, "smaller"); await until(() => p.locator("[data-rx-lock]").first().evaluate((e) => getComputedStyle(e).overflowX), "hidden", "locked");
    await b.set({ "list.cardSize": "", "list.lockScroll": false }); await until(() => p.locator("[data-rx-gl],[data-rx-lock]").count(), 0, "gone again"); await p.close();
  },
  async "age and voice: shown when Roblox says so, silent when it does not, masked while streaming"() {
    await b.set({ "bar.ageGroup": true, "bar.voiceBan": true });
    const p = await b.page("/x", sitePage(), { [VOICE]: { isBanned: true, bannedUntil: { Seconds: Date.now() / 1000 + 86_400 } }, [AGE]: { ageBracket: 0 } });
    await p.locator(".rx-age", { hasText: "13+" }).waitFor(); await p.locator(".rx-vb", { hasText: /\d{4}/ }).waitFor();
    await b.set({ "streamer.preset": "streaming" }); await until(() => style(p.locator(".rx-vb"), "filter"), /opacity\(0\)/, "masked"); await b.set({ "streamer.preset": "off" }); await p.close();
    const q = await b.page("/x", sitePage(), { [VOICE]: () => ({ status: 500 }), [AGE]: { ageBracket: 7 } }); await q.waitForTimeout(1500); assert.equal(await q.locator(".rx-age,.rx-vb").count(), 0); await q.close();
    const out = await b.page("/x", sitePage({ signedIn: false }), { "https://users.roblox.com/v1/users/authenticated": () => ({ status: 401 }) }); await out.waitForTimeout(1200); assert.equal(await out.locator(".rx-age,.rx-vb").count(), 0, "signed out"); await out.close();
  },
  async [no]() { assert.deepEqual(b.leaks, []); },
});
