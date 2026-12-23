// The panel in Roblox's settings page: node build.mjs --test && RX_OUT=dist-test node test/settings-ui/panel.browser.mjs
// Breaks if: more than the header loads before ROXTRA is opened, a script-made click or key saves something, the panel offers an account
// action, half-typed Roblox text is lost, Roblox replacing its menu closes the panel, switching the setting off leaves something behind, or the two sides
// of the switch differ in where the title, the menu rows and the card are, or in how they look.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { press } from "../look/page.mjs"; // waits until it has faded in: before that a press does not count
import { ACCOUNT, LAYOUT, TABS } from "./account.mock.mjs";

const b = await openBrowser();
// a new install opens the settings in a tab of its own, over ours: a covered tab draws no frames
for (let i = 0, t; i < 80 && !t; i++) { t = b.ctx.pages().find((x) => /options\.html/.test(x.url())); await (t ? t.close() : new Promise((r) => setTimeout(r, 100))); }
const stored = () => b.worker.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
try {
  const files = []; b.ctx.on("request", (r) => { const f = r.url().split("/f/")[1]; if (f && r.url().startsWith("chrome-extension:")) files.push(f); });
  const p = await b.page("/my/account", ACCOUNT), row = (id) => p.locator(`#roxtra-panel [data-id="${id}"]`), sw = (id) => row(id).locator("[role=switch]");
  await p.locator("#roxtra-panel #bar").waitFor();
  assert.deepEqual([...new Set(files.filter((f) => /settings/.test(f)))], [], "the header comes with the page, the rest waits");
  assert.equal(await p.locator("[data-rx-group]").count(), 3); assert.equal(await p.locator(".rx-section-icon").count(), TABS.length);
  await p.locator("#draft").fill("half typed");

  await p.locator("#roxtra").click(); await sw("peek.enabled").waitFor();
  assert.ok(await p.locator("#draft").isHidden(), "Roblox's form is hidden, not removed");
  assert.equal(await p.locator("#roxtra").getAttribute("aria-pressed"), "true");
  await press(sw("peek.enabled")); for (let i = 0; i < 50 && !("peek.enabled" in await stored()); i++) await p.waitForTimeout(100);
  assert.deepEqual(await stored(), { "peek.enabled": false }, "one changed value is stored, no defaults");

  // hostile page: made-up events change nothing
  await p.evaluate(() => {
    const all = []; const go = (r) => { for (const e of r.querySelectorAll("*")) { all.push(e); if (e.shadowRoot) go(e.shadowRoot); } }; go(document.querySelector("#roxtra-panel").shadowRoot);
    for (const e of all.filter((x) => x.matches("[role=switch],[data-id] button,#nav button"))) { e.click(); e.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, composed: true })); }
  });
  await p.waitForTimeout(300);
  assert.deepEqual(await stored(), { "peek.enabled": false }, "script-made presses save nothing");
  assert.equal(await p.locator("#root h1").textContent(), "Quick settings");

  // one search for both
  await p.locator("#q").fill("privacy"); await p.locator("#site-results button").first().waitFor();
  assert.deepEqual(await p.locator("#site-results button").allTextContents(), ["Privacy & content restrictions"]);
  await p.locator("#q").fill("quick buy"); await p.waitForTimeout(400);
  assert.equal(await row("catalog.quickBuy").count(), 0, "account actions are not offered");
  assert.match(await p.locator("#root").textContent(), /in All settings/);
  await p.locator("#q").fill("privacy"); await p.locator("#site-results button").first().click();
  assert.equal(await p.evaluate(() => location.hash), "#!/privacy");
  assert.equal(await p.locator("#draft").inputValue(), "half typed");

  // React replaces everything around the menu while the panel is open
  await p.locator("#roxtra").click(); await p.locator("#nav-changed").click();
  await p.evaluate((html) => { document.querySelector("#settings-container").innerHTML = html; }, LAYOUT); await p.waitForTimeout(400);
  assert.equal(await p.locator("#roxtra-panel").count(), 1); assert.equal(await p.locator("#root h1").textContent(), "Your changes");
  assert.equal(await p.locator(".rx-section-icon").count(), TABS.length);
  await row("peek.enabled").getByRole("button", { name: /^Reset/ }).click(); await p.waitForTimeout(400);
  assert.equal((await stored())["peek.enabled"], false, "the first press only asks");
  await p.getByRole("button", { name: "Reset", exact: true }).click(); await p.waitForTimeout(400);
  assert.deepEqual((await stored())["peek.enabled"] ?? true, true);
  await p.getByRole("button", { name: "Undo" }).click(); await p.waitForTimeout(400);
  assert.equal((await stored())["peek.enabled"], false);

  // flipping the switch changes the content only
  await b.set({ "peek.enabled": true });
  const flat = await b.page("/my/account", ACCOUNT);
  await flat.locator("#roxtra").click(); await flat.locator("#roxtra-panel .row").first().waitFor();
  const looks = async (side, menu, title, card, item, name, text) => {
    await flat.locator(side).click(); await flat.locator(title).first().waitFor(); await flat.mouse.move(2, 700); await flat.waitForTimeout(500);
    const at = (sel, n, ...css) => flat.locator(sel).nth(n).evaluate((e, k) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [r.x, r.y, ...k.map((x) => (x in r ? r[x] : s[x]))]; }, css), font = ["fontSize", "lineHeight", "fontWeight", "color"];
    return { row1: await at(menu, 0, "width", "height", ...font), row2: await at(menu, 1, "width", "height", "fontSize", "lineHeight", "fontWeight"), icon: await at(`${menu} svg`, 0, "width", "color"), title: await at(title, 0, "height", ...font),
      card: await at(card, 0, "borderTopLeftRadius", "borderTopWidth", "borderTopColor", "borderLeftWidth", "backgroundColor"), space: await at(item, 0, "paddingTop", "paddingLeft"), name: (await at(name, 0, ...font)).slice(1), text: (await at(text, 0, ...font)).slice(1) };
  };
  for (const mode of ["dark", "light"]) for (const width of [2554, 1440, 1100]) {
    await flat.evaluate((m) => { document.body.className = `rbx-body ${m}-theme`; }, mode); await flat.setViewportSize({ width, height: 800 });
    const roblox = await looks("#roblox", ".menu-option-content", ".settings-v2-header h2", "[role=list]", "[role=listitem]", "[role=listitem] b", "[role=listitem] span");
    const roxtra = await looks("#roxtra", "#nav .k-btn", "#root h1", "#roxtra-panel .row", "#roxtra-panel .row", "#roxtra-panel .row .lbl", "#roxtra-panel .row .short");
    // our padding starts at the card's own edge, Roblox's one line further in
    roblox.space = roblox.space.slice(2); roxtra.space = roxtra.space.slice(2);
    assert.deepEqual(roxtra, roblox, `${mode}, ${width} wide`);
  }
  // one card: round at both ends, a line between the rows; and a card per group in a search
  const ends = () => flat.locator("#roxtra-panel .row").evaluateAll((l) => l.filter((e) => e.checkVisibility()).map((e) => { const s = getComputedStyle(e); return [parseInt(s.borderTopLeftRadius), parseInt(s.borderBottomLeftRadius)]; }));
  const quick = await ends(); assert.ok(quick.length > 2); assert.deepEqual([quick[0], ...quick.slice(1, -1).flat(), quick.at(-1)], [[16, 0], ...quick.slice(1, -1).flat().map(() => 0), [0, 16]]);
  await flat.locator("#q").fill("trade"); await flat.waitForTimeout(600);
  const cards = await ends(), groups = await flat.locator("#roxtra-panel .grp").evaluateAll((l) => l.filter((e) => e.checkVisibility()).length);
  assert.ok(groups > 1); assert.deepEqual([cards.filter((c) => c[0]).length, cards.filter((c) => c[1]).length], [groups, groups]);
  // 800 px of room: Roblox still has two columns there, and no button for the topics
  await flat.locator("#q").fill(""); await flat.setViewportSize({ width: 830, height: 800 }); await flat.waitForTimeout(300);
  assert.ok(await flat.locator("#nav").isVisible() || await flat.locator("#browse").isVisible(), "the topics can be reached");
  await flat.close();
  await b.set({ "peek.enabled": false });

  // narrow: the topics open from a button, Escape closes them
  await p.setViewportSize({ width: 600, height: 800 }); await p.locator("#browse").click();
  assert.ok(await p.locator("#nav").isVisible()); await p.keyboard.press("Escape"); assert.ok(await p.locator("#nav").isHidden());
  await p.setViewportSize({ width: 1280, height: 900 });

  await b.set({ "settings.inRoblox": false }); await p.waitForTimeout(800);
  assert.deepEqual(await p.evaluate(() => [document.querySelector("#roxtra-panel"), document.querySelector("[data-rx-account],[data-rx-view],[data-rx-group],.rx-section-icon"), document.querySelector("#draft").offsetWidth > 0]), [null, null, true], "nothing is left");
  await b.set({ "settings.inRoblox": true });

  const deep = await b.page("/my/account?roxtra=settings#!/info", ACCOUNT); await deep.locator("#root h1").waitFor();
  assert.equal(await deep.evaluate(() => location.href), "https://www.roblox.com/my/account#!/info", "the address is clean again, the hash is Roblox's");
  // this page does not say who is signed in, so only that is asked
  assert.deepEqual([[...new Set(b.leaks)], b.errors.filter((e) => !/net::ERR/.test(e))], [["GET https://users.roblox.com/v1/users/authenticated"], []]);
  console.log("PASS panel");
} finally { await b.close(); }
