// "Switch Accounts" on www.roblox.com in the built extension, all mocked: node build.mjs --test && node test/accounts/window.browser.mjs
// Breaks if: Roblox's own switcher opens too, a script's click or an invisible item opens ours, a frame made by the page gets the names or can switch,
// a removed window still answers, a press on an account asks a second question or needs a second press (also on a slow computer or with something over the window), a name can be read in Streamer mode, a held Enter switches, an unsaved account is lost, or the setting off leaves something behind.
import assert from "node:assert/strict";
import { ask, enter, NAMES, openAccounts, PASS, press, readable, solid, until } from "./mocks.mjs";

const b = await openAccounts(), SHOTS = process.env.SHOTS, WIN = "#rx-acct-switcher";
try {
  // two saved accounts, through the page's own messages
  await b.signIn("alice");
  const page = await b.own("accounts.html");
  await page.locator("#ax-pass1").fill(PASS); await page.locator("#ax-pass2").fill(PASS); await press(page.locator("#ax-setlock")); await press(page.locator("#ax-save-cur")); await page.locator('[data-user="101"]').waitFor();
  await b.signIn("bob"); await press(page.locator("#ax-refresh")); await page.getByText("Save it before you switch").waitFor(); await press(page.locator("#ax-save-cur")); await page.locator('[data-user="102"]').waitFor();
  await b.signIn("alice");
  assert.equal((await ask(page, "state")).accounts.length, 2, "control: the same question from the right page is answered");

  const site = await b.site(); await site.bringToFront();
  const win = site.frameLocator(`${WIN} iframe`), native = () => site.evaluate(() => window.native), gear = async () => { await site.hover("#navbar-settings button"); await site.waitForTimeout(1500); await site.click("#navbar-settings button"); await site.locator("#sw").waitFor(); };
  const shot = async (n) => { if (SHOTS) { await site.waitForTimeout(500); await site.screenshot({ path: `${SHOTS}/w-${n}.png` }); } };
  const open = async () => { await gear(); await site.click("#sw"); await win.locator("#manage").waitFor(); await solid(win.locator("#manage")); }, gone = () => site.locator(WIN).waitFor({ state: "detached" });
  /** One press, no second question, and the page loads again. */
  const once = async (act) => {
    const loaded = site.waitForEvent("load", { timeout: 60_000 }), asked = win.getByRole("alertdialog").waitFor().then(() => "asked", () => loaded); loaded.catch(() => {}); await act();
    assert.notEqual(await Promise.race([loaded, asked]), "asked", "a second question");
  }, goes = (where) => once(() => press(where));
  const frames = () => site.frames().filter((f) => f.url().includes("switcher.html")), names = () => win.locator("[data-user]").evaluateAll((l) => l.map((x) => [Number(x.dataset.user), x.getAttribute("aria-current")]));

  await open(); await win.locator('[data-user="102"]').waitFor(); await shot("list");
  const src = await (await frames()[0].frameElement()).getAttribute("src"); // the address changes per browser session; say the page learned it
  assert.equal(await native(), 0, "Roblox's own switcher stays shut"); assert.equal(await site.locator("#radix-1").count(), 0, "the gear menu closed");
  assert.deepEqual(await names(), [[101, "true"], [102, null]]);
  // the window itself can't do what only the Accounts page may, and the page can't steer it
  for (const op of ["exportAll", "wipe", "remove", "setLock", "importAll", "state"]) assert.equal((await ask(frames()[0], op)).code, "sender", op); assert.equal((await b.vault()).accounts.length, 2);
  await site.evaluate(() => window.postMessage({ rxAcct: 1, close: true }, "*")); await site.waitForTimeout(200); assert.equal(await site.locator(WIN).count(), 1);
  // keyboard: nothing to press by accident, Tab stays inside, Escape gives the focus back
  assert.notEqual(await frames()[0].evaluate(() => document.activeElement.tagName), "BUTTON");
  for (let i = 0; i < 9; i++) await site.keyboard.press("Tab");
  assert.equal(await site.evaluate(() => document.activeElement.id), "rx-acct-switcher", "Tab stays inside");
  await win.locator("#manage").focus(); await site.keyboard.press("Escape"); await gone();
  assert.ok(await site.evaluate(() => document.activeElement === document.querySelector("#navbar-settings button")), "the focus is back on the gear");
  await gear(); await site.focus("#sw"); await site.keyboard.down("Enter"); await win.locator("#manage").waitFor(); assert.equal(await native(), 0, "Enter opens ours"); await win.locator('[data-user="102"]').focus(); for (let i = 0; i < 5; i++) await site.keyboard.down("Enter"); await site.waitForTimeout(300); await site.keyboard.up("Enter"); assert.equal(await b.jar(), "alice"); await win.locator("#manage").focus(); await site.keyboard.press("Escape"); await gone();

  // scripts and tricks
  await gear(); await site.evaluate(() => document.getElementById("sw").click()); await site.waitForTimeout(400);
  assert.equal(await site.locator(WIN).count(), 0, "a script's click opens nothing"); assert.equal(await native(), 1);
  await gear(); await site.evaluate(() => { document.getElementById("sw").style.opacity = "0"; }); await site.click("#sw", { force: true }); await site.waitForTimeout(400);
  assert.equal(await site.locator(WIN).count(), 0, "an invisible item opens nothing");
  await site.reload();
  const framed = async (why) => { await site.evaluate((u) => { const f = document.createElement("iframe"); f.id = "evil"; f.src = u; document.body.append(f); }, src); await site.waitForTimeout(2500); let seen = 0;
    for (const f of frames()) if (f.parentFrame() === site.mainFrame() && (await (await f.frameElement()).getAttribute("id")) === "evil") { assert.ok(!/Alice|Bob/.test(await f.evaluate(() => document.body.innerText + [...document.querySelectorAll("*")].map((e) => e.shadowRoot?.textContent ?? "").join(""))), why); assert.equal((await ask(f, "state")).code, "sender", why); seen++; }
    assert.equal(seen, 1, "the page's frame was there"); await site.evaluate(() => document.getElementById("evil")?.remove()); };
  await framed("a frame made by the page gets no names");
  await open(); await framed("nor while our window is open"); if (await site.locator(WIN).count()) { await win.locator("#manage").focus(); await site.keyboard.press("Escape"); await gone(); }
  await open(); await site.evaluate((w) => document.querySelector(w).remove(), WIN); await framed("nor after the page threw our window out");
  await open(); assert.deepEqual((await names()).length, 2, "and the real item opens a fresh one"); await win.locator("#manage").focus(); await site.keyboard.press("Escape"); await gone();

  // locked: a passphrase field, no names; then a switch
  assert.equal((await ask(page, "lockNow")).ok, true); await gear(); await site.click("#sw"); const pass = win.locator('[data-ax="pass"]'); await pass.waitFor(); await shot("locked");
  assert.equal(await win.locator("[data-user]").count(), 0);
  await pass.fill("not this one"); await enter(pass); await until("the field says it is wrong", async () => (await pass.getAttribute("aria-invalid")) === "true"); await shot("wrong");
  await pass.fill(PASS); await enter(pass); await win.locator('[data-user="102"]').waitFor();
  await goes(win.locator('[data-user="102"]'));
  assert.equal(await b.jar(), "bob"); await site.getByText("signed in as bobby_b").waitFor();

  // an unsaved account is asked about; signed in elsewhere since the list was drawn: asked too
  await b.signIn("carol"); await site.reload(); await open(); await win.locator("#save").waitFor(); await shot("unsaved"); await press(win.locator('[data-user="101"]'));
  await win.getByRole("button", { name: /Save/ }).first().waitFor(); await shot("ask"); assert.equal(await b.jar(), "carol", "nothing before the answer");
  const force = await win.getByRole("button", { name: "Switch without saving" }).boundingBox(); await site.mouse.move(force.x + 60, force.y + 20); await site.mouse.down({ clickCount: 2 }); await site.mouse.up({ clickCount: 2 }); await site.waitForTimeout(700);
  assert.equal(await b.jar(), "carol", "the second half of a double click on a row isn't an answer");
  await goes(win.getByRole("button", { name: /Save.*switch/ })); assert.equal(await b.jar(), "alice"); assert.equal((await b.vault()).accounts.length, 3);
  await open(); await b.signIn("else"); await press(win.locator('[data-user="102"]')); await win.getByText("Someone Else").first().waitFor(); assert.equal(await b.jar(), "else");
  await goes(win.getByRole("button", { name: "Switch without saving" })); assert.equal(await b.jar(), "bob");
  // Streamer mode: names and pictures are masked inside, nothing is laid on the frame, and it still works. Carol and Alice are saved, Bob is signed in
  await b.signIn("else"); await site.reload(); await open(); await win.locator("#save").waitFor(); const inner = () => frames()[0], bare = () => inner().evaluate(readable, NAMES);
  assert.ok((await bare()).length > 4, "control: off, names can be read");
  await b.set({ "streamer.preset": "streaming" }); await until("the window masks its names while it is open", async () => !(await bare()).length); await shot("streamer");
  await until("no blur or fade on the frame, once it has come in (decision 44)", () => site.evaluate((w) => { let bad = 0; for (let e = document.querySelector(w).shadowRoot.querySelector("iframe"); e; e = e.parentElement ?? e.getRootNode().host) { const c = getComputedStyle(e); if (c.filter !== "none" || c.opacity !== "1") bad++; } return !bad; }, WIN));
  await win.locator("#manage").focus(); await site.keyboard.press("Escape"); await gone(); await open(); await win.locator('[data-user="102"]').waitFor(); assert.deepEqual(await bare(), [], "masked from the first drawing on");
  await press(win.locator('[data-user="102"]')); await win.getByRole("button", { name: "Save and switch" }).waitFor(); assert.deepEqual(await bare(), [], "the question too"); await shot("streamer-ask");
  await goes(win.getByRole("button", { name: "Switch without saving" })); assert.equal(await b.jar(), "bob");
  await b.set({ "streamer.preset": "off" });
  // one press is enough whatever the browser says about the window (1.2.0 asked again and again). Something lies over it that lets the press through
  const row = async (id) => { const r = await win.locator(`[data-user="${id}"]`).boundingBox(); return () => site.mouse.click(r.x + 60, r.y + 20); };
  await open(); const over = await row(101);
  await site.evaluate(() => { const c = document.createElement("div"); c.popover = "manual"; c.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;margin:0;border:0;background:#123;pointer-events:none"; document.body.append(c); c.showPopover(); }); await site.waitForTimeout(500);
  await once(over); assert.equal(await b.jar(), "alice");
  // the page zooms the window to nothing: it is back at full size
  const drawn = () => site.evaluate((w) => document.querySelector(w).shadowRoot.querySelector("iframe").getBoundingClientRect().width, WIN);
  await open(); await site.evaluate(() => document.documentElement.style.setProperty("zoom", ".05", "important")); await site.waitForTimeout(1500);
  assert.ok(await drawn() > 370, `zoomed out by the page, the window is still at full size: ${await drawn()}`); await goes(win.locator('[data-user="102"]')); assert.equal(await b.jar(), "bob");
  // a slow computer: the page stands still again and again
  const slow = () => site.evaluate(() => { const go = () => { const t = performance.now(); while (performance.now() - t < 200); requestAnimationFrame(() => setTimeout(go)); }; go(); });
  await open(); const still = await row(101); await slow(); await site.waitForTimeout(600); await once(still); assert.equal(await b.jar(), "alice");

  // add an account, on the slow computer too: signed out here only, the old login still saved. Then the setting off: Roblox's own is back at once
  await open(); await slow(); await win.locator("#add").click(); await until("signed out here", async () => (await b.jar()) === null); assert.ok((await b.vault()).accounts.some((a) => a.userId === 101));
  await b.signIn("bob"); const plain = await b.site(); await plain.bringToFront(); await b.set({ "accounts.enabled": false }); await plain.waitForTimeout(400);
  await plain.hover("#navbar-settings button"); await plain.waitForTimeout(400); await plain.click("#navbar-settings button"); await plain.click("#sw"); await plain.waitForTimeout(300);
  assert.equal(await plain.evaluate(() => window.native), 1); assert.equal(await plain.locator(WIN).count(), 0);
  assert.deepEqual(b.leaks.filter((l) => !/fonts|foundation/.test(l)), []); assert.deepEqual(b.errors, []);
  console.log("Switch Accounts window: ok");
} finally { await b.close(); }
