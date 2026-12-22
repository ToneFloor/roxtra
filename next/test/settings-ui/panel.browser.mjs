// The panel in Roblox's settings page: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/settings-ui/panel.browser.mjs
// Breaks if: more than the header loads before ROXTRA is opened, a script-made click or key saves something, the panel offers an account
// action, half-typed Roblox text is lost, Roblox replacing its menu closes the panel, or switching the setting off leaves something behind.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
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
  await sw("peek.enabled").click(); await p.waitForTimeout(300);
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
  assert.match(await p.locator("#root").textContent(), /in full Roxtra settings/);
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
