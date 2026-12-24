// What ROXTRA adds to the top bar and the left menu: node build.mjs --test && RX_OUT=dist-test node test/look/topbar.browser.mjs
// Breaks if: something is asked or drawn while it is off, an account change is sent without the confirm or twice, a number shows that the user hid, or
// a neighbour (Power Search's button, the age chip, the tiny menu, a saved layout) and these push each other away.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { barPage } from "./bar.mjs";
import { closeWelcome, press, until } from "./page.mjs";

const SHOTS = process.env.SHOTS ?? "test/shots/topbar", PRIVACY = "https://apis.roblox.com/user-settings-api/v1/user-settings", BETA = "https://apis.roblox.com/test-pilot-api/v1";
const b = await openBrowser({ settings: { "peek.enabled": false } });
const asked = [], sent = [], set = { verified: true, joined: "", join: 200 }, options = (l) => l.map((optionValue) => ({ option: { optionValue } }));
const get = (name, json) => () => { asked.push(name); return { json: typeof json === "function" ? json() : json }; };
const routes = {
  "https://users.roblox.com/v1/users/authenticated/age-bracket": { ageBracket: 0 }, "https://users.roblox.com/v1/users/authenticated": { id: 10, name: "mika" },
  "https://users.roblox.com/v1/users": get("person", () => ({ data: [{ id: 10, name: "mika_blocks", displayName: "Mika", hasVerifiedBadge: set.verified }] })),
  "https://friends.roblox.com/v1/user/friend-requests/count": get("requests", { count: 3 }), "https://privatemessages.roblox.com/v1/messages/unread/count": get("unread", { count: 128 }),
  [`${PRIVACY}/settings-and-options`]: get("privacy", { whoCanJoinMeInExperiences: { currentValue: "Friends", options: options(["All", "Friends", "NoOne"]) }, whoCanSeeMyOnlineStatus: { currentValue: "Friends", options: options(["AllUsers", "Friends", "NoOne"]) } }),
  [PRIVACY]: (q) => { sent.push(["privacy", JSON.parse(q.postData())]); return { json: {} }; },
  [`${BETA}/beta-programs`]: get("beta", { betaPrograms: [{ id: "p1", displayName: "New player", description: "The next version of the Roblox player." }, { id: "p2", displayName: "Studio preview", description: "Try new tools early." }] }),
  [`${BETA}/opt-in`]: (q) => { if (q.method() === "GET") return { json: { optIn: { programId: set.joined } } }; const body = JSON.parse(q.postData()); sent.push(["beta", body]); if (set.join === 200) set.joined = body.programId; return { status: set.join, json: {} }; },
  "https://*": () => ({ json: { data: [] } }),
};
const names = [], step = async (name, run) => { try { await run(); console.log(`ok   ${name}`); } catch (e) { names.push(name); console.log(`FAIL ${name}\n     ${String(e?.stack ?? e).split("\n").slice(0, 40).join("\n     ")}`); } };
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const box = (l) => l.boundingBox();
try {
  await closeWelcome(b.ctx);
  let p = await b.page("/charts", barPage(), routes);
  const bar = () => p.locator("li.rx-bar"), one = (id) => p.locator(`li.rx-bar[data-rx-key="bar:${id}"]`), mark = () => p.locator(".rx-verified");
  /** As a person sees them: left to right. */
  const order = () => bar().evaluateAll((l) => l.filter((x) => x.offsetWidth).sort((x, y) => x.getBoundingClientRect().x - y.getBoundingClientRect().x).map((x) => `${x.dataset.rxKey.slice(4)} ${x.firstElementChild.shadowRoot.querySelector(".n")?.textContent ?? ""}`.trim()).join());
  await step("off: no button, no request; the verified mark is on and asked once a day", async () => {
    await mark().waitFor();
    assert.equal(await mark().count(), 1);
    assert.equal(await bar().count(), 0);
    assert.deepEqual(asked, ["person"]);
    const [m, name] = [await box(mark()), await box(p.locator(".left-nav a>div>span>span").first())];
    assert.ok(m.y >= name.y - 2 && m.y + m.height <= name.y + name.height + 4, "on the line of the name");
    await p.close(); p = await b.page("/charts", barPage(), routes);
    await mark().waitFor();
    assert.deepEqual(asked, ["person"], "the next page asks nothing");
  });
  await step("buttons with what waits, beside Power Search's button and the age chip", async () => {
    await b.set({ "search.button": true, "bar.friendsButton": true, "bar.messagesButton": true, "bar.privacy": true, "bar.betaPrograms": true, "bar.ageGroup": true, "bar.webClient": true });
    await until(order, "friends 3,messages 99+,privacy,beta", "the four in order");
    assert.ok(!asked.includes("privacy") && !asked.includes("beta"), "a panel asks when it opens");
    await p.locator(".rx-age").waitFor(); await p.locator("#rx-ps-btn").waitFor(); await p.locator("#rx-webclient").waitFor();
    const at = await Promise.all([p.locator("#rx-ps-btn"), one("friends"), one("messages"), one("privacy"), one("beta"), p.locator(".age-bracket-label"), p.locator("#navbar-robux")].map(box));
    for (let i = 1; i < at.length; i++) assert.ok(at[i].x >= at[i - 1].x + at[i - 1].width - 1, `part ${i} of the bar does not overlap the one before`);
    assert.ok(at.slice(1, 5).every((r) => r.y >= 0 && r.y + r.height <= 41), `all inside the 40 px bar: ${JSON.stringify(at)}`);
    assert.equal(await one("friends").locator("a").getAttribute("aria-label"), "Friend requests, 3 waiting");
    await shot(p, "bar-dark");
  });
  await step("a number the user hid in the menu is hidden here too", async () => {
    await b.set({ "hide.friendCount": true });
    await until(() => one("friends").locator(".n").count(), 0, "no number");
    assert.equal(await one("friends").locator("a").getAttribute("aria-label"), "Friend requests");
    assert.equal(await one("messages").locator(".n").isVisible(), true);
    await b.set({ "hide.friendCount": false, "streamer.preset": "streaming" });
    await one("friends").locator(".n").waitFor();
    await until(() => one("friends").locator(".n").evaluate((e) => getComputedStyle(e).filter), /blur/, "masked in streamer mode");
    await b.set({ "streamer.preset": "off" });
  });
  await step("quick privacy: shows today's values, and changes one thing after the confirm", async () => {
    await press(one("privacy").locator("button"));
    const who = bar().getByRole("button", { name: "Who sees me online: Friends" });
    await who.waitFor(); await shot(p, "privacy-dark");
    await press(who); await press(bar().getByRole("menuitemcheckbox", { name: "No one" }));
    const yes = p.getByRole("button", { name: "Change", exact: true });
    await yes.waitFor(); assert.deepEqual(sent, []);
    await shot(p, "privacy-confirm-dark");
    await until(() => yes.isEnabled(), true, "awake"); await yes.click();
    await until(() => sent.length, 2, "join is narrowed with it");
    assert.deepEqual(sent.splice(0), [["privacy", { whoCanJoinMeInExperiences: "NoOne" }], ["privacy", { whoCanSeeMyOnlineStatus: "NoOne" }]]);
  });
  await step("beta programs: Cancel sends nothing, Join sends one, Leave leaves", async () => {
    await press(one("beta").locator("button"));
    const row = (id) => bar().locator(`[data-program="${id}"]`);
    await row("p1").waitFor(); await shot(p, "beta-dark");
    await press(row("p1").getByRole("button", { name: "Join" })); await press(p.getByRole("button", { name: "Cancel" }));
    assert.deepEqual(sent, []);
    await press(row("p1").getByRole("button", { name: "Join" })); // the panel stays under its own question
    const yes = p.getByRole("button", { name: "Join program" });
    await until(() => yes.isEnabled(), true, "awake"); await yes.click();
    await until(() => sent.length, 1, "sent"); assert.deepEqual(sent.splice(0), [["beta", { programId: "p1" }]]);
    await p.getByText("You joined New player").waitFor();
    await press(row("p1").getByRole("button", { name: "Leave" }));
    set.join = 500;
    const leave = p.getByRole("button", { name: "Leave program" });
    await until(() => leave.isEnabled(), true, "awake"); await leave.click();
    await p.getByText("This may have worked, Roblox did not answer.").waitFor();
    await p.waitForTimeout(500);
    assert.deepEqual(sent.splice(0), [["beta", { programId: "" }]], "an unknown outcome is not sent again");
    await p.keyboard.press("Escape");
  });
  await step("the Layout editor's saved order and a hidden button", async () => {
    await b.worker.evaluate(() => chrome.storage.local.set({ "roxtra.layout": { v: 1, sidebar: { order: [], hidden: [], links: [] }, topbar: { order: ["bar:beta", "/catalog", "bar:friends"], hidden: ["bar:privacy"], links: [] }, home: { order: [], hidden: [], links: [] } } }));
    await until(order, "beta,friends 3,messages 99+", "saved order, one hidden");
    const at = await Promise.all([one("messages"), p.locator(".age-bracket-label")].map(box));
    assert.ok(at[0].x + at[0].width <= at[1].x + 1, "still in front of Roblox's icons");
    await b.worker.evaluate(() => chrome.storage.local.remove("roxtra.layout"));
    await until(order, "friends 3,messages 99+,privacy,beta", "back");
    await b.set({ "retro.header": true });
    await until(() => one("beta").locator("button").evaluate((e) => getComputedStyle(e).color), "rgb(255, 255, 255)", "white on the blue bar");
    await shot(p, "bar-retro"); await b.set({ "retro.header": false });
  });
  await step("web client: under Communities, a plain link in a new tab, also in the tiny menu", async () => {
    const link = p.locator("#rx-webclient>a");
    assert.deepEqual(await p.locator(".left-nav li").evaluateAll((l) => l.map((x) => x.textContent.replace(/[^A-Za-z ]/g, "").trim()).slice(1)), ["Home", "Friends", "Communities", "Web Client", "Roblox Plus"]);
    assert.deepEqual([await link.getAttribute("href"), await link.getAttribute("target"), await link.getAttribute("rel")], ["https://play.roblox.com/games/start?placeId=1818", "_blank", "noopener noreferrer"]);
    // breaks when every link that matches pulls at the row: the two never stop, and the tab hangs
    const moves = await p.evaluate(async () => { const ul = document.querySelector(".left-nav ul"), li = document.createElement("li"); li.innerHTML = '<a href="https://www.roblox.com/communities">Mine</a>'; let n = 0; const o = new MutationObserver((r) => { n += r.length; }); o.observe(ul, { childList: true }); ul.append(li); await new Promise((r) => setTimeout(r, 400)); li.remove(); await new Promise((r) => setTimeout(r, 100)); o.disconnect(); return n; });
    assert.ok(moves <= 4, `the row stands still beside a second link: ${moves}`);
    await b.set({ "bar.sidebarTiny": true });
    await until(() => link.locator("span").nth(1).isVisible(), false, "no label"); assert.equal(await link.locator("svg").isVisible(), true);
    assert.equal(await mark().isVisible(), false, "the name is gone, and its mark");
    await shot(p, "tiny-dark");
    await b.set({ "bar.sidebarTiny": false });
  });
  await step("age look and label, and Roblox's own back", async () => {
    await p.close(); await b.set({ "bar.ageTheme": "kids" });
    p = await b.page("/charts", barPage({ badge: "SELECT" }), routes);
    const label = () => p.locator("#age-badge-container").evaluate((e) => e.offsetWidth ? e.innerText : ""), cls = () => p.evaluate(() => document.body.className);
    await until(label, "Kids", "the look's own name"); assert.match(await cls(), /age-kids-theme/);
    await b.set({ "bar.ageBadge": "text", "bar.ageBadgeText": "<b>builder</b>" });
    await until(label, "<b>builder</b>", "words are text"); await shot(p, "agebadge-dark");
    await b.set({ "bar.ageBadge": "hide" }); await until(label, "", "hidden");
    await b.set({ "bar.ageBadge": "", "bar.ageTheme": "" });
    await until(label, "SELECT", "Roblox's again"); assert.doesNotMatch(await cls(), /age-/);
  });
  await step("a long label lies on no link and not on the search field, and pushes nothing out of the window", async () => {
    // the site's own columns, measured signed in on 2026-12-23: they float, and in a narrow window the right part stands at a fixed place
    await p.addStyleTag({ content: `.container-fluid{display:block;height:auto;gap:0;padding:0}.rbx-navbar-header{float:left;display:flex;box-sizing:border-box;width:175px;padding:0 12px}.rbx-navbar{float:left;width:33.3%;gap:0;margin:4px auto}.rbx-navbar li{flex:1}
#right-navigation-header{display:flex;gap:8px}.navbar-search{flex:0 1 auto;min-width:0}.rbx-navbar-right{flex:none;margin-left:auto}
@media (max-width:991px){.rbx-navbar-header{width:auto;max-width:76px;margin:0 5px;padding:0}.rbx-navbar{width:100%}#right-navigation-header{position:absolute;left:100px;right:0}}` });
    const words = "Forty characters is what this label gets";
    await b.set({ "bar.ageBadge": "text", "bar.ageBadgeText": words }); await p.getByText(words).waitFor();
    for (const width of [1280, 882]) {
      await p.setViewportSize({ width, height: 900 });
      const [mine, link, search, gear] = await Promise.all([".rx-agebadge", ".rbx-navbar>li", ".navbar-search", "#navbar-settings"].map((s) => box(p.locator(s).first()))), said = `${width} px: ${JSON.stringify({ mine, link, search, gear })}`;
      for (const r of [link, search]) assert.ok(mine.x + mine.width <= r.x || mine.y + mine.height <= r.y, said);
      assert.ok(search.width > 60 && gear.x + gear.width <= width, said);
      await shot(p, `agebadge-long-${width}`);
    }
    await p.setViewportSize({ width: 1280, height: 900 }); await b.set({ "bar.ageBadge": "" });
  });
  await step("light, and everything off leaves nothing", async () => {
    await p.close(); p = await b.page("/charts", barPage({ mode: "light" }), routes);
    await one("messages").locator(".n").waitFor(); await mark().waitFor(); await shot(p, "bar-light");
    await press(one("beta").locator("button")); await bar().locator('[data-program="p2"]').waitFor(); await shot(p, "beta-light");
    await p.keyboard.press("Escape");
    await b.set(Object.fromEntries(["bar.friendsButton", "bar.messagesButton", "bar.privacy", "bar.betaPrograms", "bar.webClient", "bar.ageGroup", "ui.verifiedBadge"].map((id) => [id, false])));
    await until(() => p.locator("li.rx-bar,#rx-webclient,.rx-verified").count(), 0, "all gone");
  });
  const bad = b.errors.filter((e) => /roxtra|TypeError|ReferenceError/i.test(e));
  if (bad.length) { names.push("console"); console.log("FAIL console", bad.slice(0, 5)); }
} finally { await b.close(); }
console.log(names.length ? `${names.length} failed` : "all passed");
process.exitCode = names.length ? 1 : 0;
