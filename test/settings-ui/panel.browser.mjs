// The panel in Roblox's settings page: node build.mjs --test && RX_OUT=dist-test node test/settings-ui/panel.browser.mjs
// Breaks if: more than the header loads before ROXTRA is opened, a script-made click or key saves something, a page that covers the panel gets an account
// action switched on, half-typed Roblox text is lost, Roblox replacing its menu closes the panel, switching the setting off leaves something behind, or the
// two sides of the switch differ in where the menu, the title and the content are.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { press } from "../look/page.mjs"; // waits until it has faded in: before that a press does not count
import { ACCOUNT, LAYOUT, TABS } from "./account.mock.mjs";
import { show } from "./page.mjs";

const b = await openBrowser();
// a new install opens the settings in a tab of its own, over ours: a covered tab draws no frames
for (let i = 0, t; i < 80 && !t; i++) { t = b.ctx.pages().find((x) => /options\.html/.test(x.url())); await (t ? t.close() : new Promise((r) => setTimeout(r, 100))); }
const stored = () => b.worker.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
try {
  const files = []; b.ctx.on("request", (r) => { const f = r.url().split(/\/f[\d.]+\//)[1]; if (f && r.url().startsWith("chrome-extension:")) files.push(f); });
  const p = await b.page("/my/account", ACCOUNT), row = (id) => p.locator(`#roxtra-panel .row[data-id="${id}"]`), sw = (id) => row(id).locator("[role=switch]");
  await p.locator("#roxtra-panel #bar").waitFor();
  assert.deepEqual([...new Set(files.filter((f) => /settings/.test(f)))], [], "the header comes with the page, the rest waits");
  assert.equal(await p.locator("[data-rx-group]").count(), 3); assert.equal(await p.locator(".rx-section-icon").count(), TABS.length);
  await p.locator("#draft").fill("half typed");

  await p.locator("#roxtra").click(); await press(p.locator("#nav-profiles")); await sw("peek.enabled").waitFor();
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
  assert.equal(await p.locator("#root h1").textContent(), "Profiles");

  // a page that lays a picture of its own over the panel: what acts on the account and custom CSS take a press in plain sight
  const fade = (o) => p.evaluate((v) => { document.querySelector("#roxtra-panel").style.opacity = v; }, o);
  await show(p, "catalog.quickBuy"); await fade("0.8"); await sw("catalog.quickBuy").click(); await p.waitForTimeout(400);
  assert.deepEqual(await stored(), { "peek.enabled": false }, "a faded panel changes nothing that acts on the account");
  await fade(""); await press(sw("catalog.quickBuy")); for (let i = 0; i < 50 && !("catalog.quickBuy" in await stored()); i++) await p.waitForTimeout(100);
  assert.equal((await stored())["catalog.quickBuy"], false, "in plain sight it is a switch like any other");
  await press(p.locator("#nav-changed")); for (const back of [".gh .k-btn", "[data-id='catalog.quickBuy'] .k-btn"].map((x) => p.locator(".grp:has([data-id='catalog.quickBuy'])").locator(x).filter({ hasText: "Reset" }))) { await fade("0.8"); await back.click(); await p.waitForTimeout(500); }
  assert.equal((await stored())["catalog.quickBuy"], false, "nor does a reset on a faded panel switch it on again"); await fade(""); await show(p, "catalog.quickBuy"); await press(sw("catalog.quickBuy")); await p.waitForTimeout(400);
  await show(p, "adv.customCss"); const css = row("adv.customCss").locator("textarea"); await css.click(); await fade("0.8"); await p.keyboard.type("a{}"); await p.waitForTimeout(800);
  assert.deepEqual([await css.inputValue(), "adv.customCss" in await stored()], ["", false], "nor does it take CSS"); await fade("");

  // one search for both
  await p.locator("#q").fill("privacy"); await p.locator("#site-results button").first().waitFor();
  assert.deepEqual(await p.locator("#site-results button").allTextContents(), ["Privacy & content restrictions"]);
  await p.locator("#q").fill("zzzzqqq"); await p.getByText("No settings match").waitFor(); await p.waitForTimeout(500);
  assert.equal(await p.locator("aside.stage h2, aside.stage video").count(), 0, "nothing found: no old preview beside it");
  await p.locator("#q").fill("quick buy"); await row("catalog.quickBuy").waitFor();
  await p.locator("#q").fill("time before a card opens"); await p.locator(".row.ctx[data-id='peek.enabled']").waitFor(); await p.waitForTimeout(500);
  assert.equal(await p.locator("aside.stage h2").textContent(), "Time before a card opens", "the big preview is about what was found, not about the grey row it hangs on");
  await p.locator("#q").fill("privacy"); await p.locator("#site-results button").first().click();
  assert.equal(await p.evaluate(() => location.hash), "#!/privacy");
  assert.equal(await p.locator("#draft").inputValue(), "half typed");

  // React replaces everything around the menu while the panel is open
  await p.locator("#roxtra").click(); await press(p.locator("#nav-changed"));
  await p.evaluate((html) => { document.querySelector("#settings-container").innerHTML = html; }, LAYOUT); await p.waitForTimeout(400);
  assert.equal(await p.locator("#roxtra-panel").count(), 1); assert.equal(await p.locator("#root h1").textContent(), "Your changes");
  assert.equal(await p.locator(".rx-section-icon").count(), TABS.length);
  await row("peek.enabled").getByRole("button", { name: /^Reset/ }).click(); await p.waitForTimeout(400);
  assert.deepEqual((await stored())["peek.enabled"] ?? true, true, "a reset is done at once, with an Undo");
  await p.getByRole("button", { name: "Undo" }).click(); await p.waitForTimeout(400);
  assert.equal((await stored())["peek.enabled"], false);

  // flipping the switch changes the content only
  await b.set({ "peek.enabled": true });
  const flat = await b.page("/my/account", ACCOUNT);
  await flat.locator("#q").fill("quick buy"); await flat.locator("[data-id='catalog.quickBuy']").waitFor(); assert.equal(await flat.locator("#q").inputValue(), "quick buy", "a search typed before the panel is there opens it with the results"); await flat.locator("#q").fill("");
  await flat.locator("#roxtra").click(); await flat.locator("#root h1").waitFor();
  const looks = async (side, menu, title, content) => {
    await flat.locator(side).click(); await flat.locator(title).first().waitFor(); await flat.mouse.move(2, 700); await flat.waitForTimeout(500);
    const at = (sel, ...css) => flat.locator(sel).first().evaluate((e, k) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [Math.round(r.x), Math.round(r.width), ...k.map((x) => (x in r ? Math.round(r[x]) : s[x]))]; }, css), font = ["fontSize", "lineHeight", "fontWeight", "color"];
    return { menu: await at(menu, "fontWeight"), title: (await at(title, "y", "height", ...font)).filter((_, i) => i !== 1), content: await at(content) };
  };
  for (const mode of ["dark", "light"]) for (const width of [2554, 1440, 1100]) {
    await flat.evaluate((m) => { document.body.className = `rbx-body ${m}-theme`; }, mode); await flat.setViewportSize({ width, height: 800 });
    const roblox = await looks("#roblox", ".menu-option-content", ".settings-v2-header h2", ".tab-content.rbx-tab-content"), roxtra = await looks("#roxtra", "#nav .k-btn", "#root h1", "#root");
    assert.deepEqual(roxtra, roblox, `${mode}, ${width} wide`);
    if (width > 2000) assert.ok(roxtra.content[1] > 1500, `a wide window is used: ${roxtra.content[1]} px`);
  }
  // 800 px of room: Roblox still has two columns there, and no button for the sections
  await flat.locator("#q").fill(""); await flat.setViewportSize({ width: 830, height: 800 }); await flat.waitForTimeout(300);
  assert.ok(await flat.locator("#nav").isVisible() || await flat.locator("#browse").isVisible(), "the sections can be reached");
  await flat.close();
  await b.set({ "peek.enabled": false });

  // narrow: the sections open from a button, Escape closes them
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
