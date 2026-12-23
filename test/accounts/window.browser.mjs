// "Switch Accounts" on www.roblox.com in the built extension, all mocked: node build.mjs --test && node test/accounts/window.browser.mjs
// Breaks if: Roblox's own switcher opens too, a script's click or an invisible item opens ours, a frame made by the page gets the names or can switch,
// a removed window still answers, a window the page covered still switches, a name can be read in Streamer mode, a held Enter switches, an unsaved account is lost, or the setting off leaves something behind.
import assert from "node:assert/strict";
import { agree, ask, enter, NAMES, openAccounts, PASS, press, readable, solid, until } from "./mocks.mjs";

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
  const open = async () => { await gear(); await site.click("#sw"); await win.locator("#manage").waitFor(); await solid(win.locator("#manage")); await site.waitForTimeout(1500); /* still sliding in: a press then asks first */ }, gone = () => site.locator(WIN).waitFor({ state: "detached" });
  /** One press switches. On a busy computer the window can't be sure what was on the screen and asks first: then no, a moment of rest, and once more. */
  const goes = async (where) => {
    const loaded = site.waitForEvent("load", { timeout: 60_000 }).then(() => true);
    for (let i = 0; i < 5; i++) { await press(where); if (await Promise.race([loaded, win.getByRole("alertdialog").waitFor().then(() => false)])) return; await agree(win, "Cancel"); await site.waitForTimeout(1500); }
    assert.fail("a press on it never switched");
  };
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
  await gear(); await site.focus("#sw"); await site.keyboard.press("Enter"); await win.locator("#manage").waitFor(); assert.equal(await native(), 0, "Enter opens ours"); assert.equal(await b.jar(), "alice"); await win.locator("#manage").focus(); await site.keyboard.press("Escape"); await gone();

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
  await goes(win.getByRole("button", { name: /Save.*switch/ })); assert.equal(await b.jar(), "alice"); assert.equal((await b.vault()).accounts.length, 3);
  await open(); await b.signIn("else"); await press(win.locator('[data-user="102"]')); await win.getByText("Someone Else").first().waitFor(); assert.equal(await b.jar(), "else");
  await press(win.locator("#root").getByRole("button", { name: "Switch without saving" })); await Promise.all([site.waitForEvent("load"), agree(win, "Switch without saving")]); assert.equal(await b.jar(), "bob");
  // Streamer mode: names and pictures are masked inside, nothing is laid on the frame, and it still works. Carol and Alice are saved, Bob is signed in
  await b.signIn("else"); await site.reload(); await open(); await win.locator("#save").waitFor(); const inner = () => frames()[0], bare = () => inner().evaluate(readable, NAMES);
  assert.ok((await bare()).length > 4, "control: off, names can be read");
  await b.set({ "streamer.preset": "streaming" }); await until("the window masks its names while it is open", async () => !(await bare()).length); await shot("streamer");
  assert.equal(await site.evaluate((w) => { let bad = 0; for (let e = document.querySelector(w).shadowRoot.querySelector("iframe"); e; e = e.parentElement ?? e.getRootNode().host) { const c = getComputedStyle(e); if (c.filter !== "none" || c.opacity !== "1") bad++; } return bad; }, WIN), 0, "no blur or fade on the frame (decision 44)");
  await win.locator("#manage").focus(); await site.keyboard.press("Escape"); await gone(); await open(); await win.locator('[data-user="102"]').waitFor(); assert.deepEqual(await bare(), [], "masked from the first drawing on");
  await press(win.locator('[data-user="102"]')); await win.getByRole("button", { name: "Save and switch" }).waitFor(); assert.deepEqual(await bare(), [], "the question too"); await shot("streamer-ask");
  await press(win.locator("#root").getByRole("button", { name: "Switch without saving" })); await shot("confirm"); assert.deepEqual(await bare(), [], "and the confirm");
  await agree(win, "Cancel"); assert.equal(await b.jar(), "else", "no is no");
  await press(win.locator("#root").getByRole("button", { name: "Switch without saving" })); await Promise.all([site.waitForEvent("load"), agree(win, "Switch without saving")]); assert.equal(await b.jar(), "bob");
  await b.set({ "streamer.preset": "off" });
  // the page lays something over the window that lets the press through (fading its parent does nothing: a dialog is drawn on its own layer)
  await site.reload(); await open(); await win.locator('[data-user="101"]').waitFor(); await site.waitForTimeout(500);
  await site.evaluate(() => { const c = document.createElement("div"); c.popover = "manual"; c.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;margin:0;border:0;background:#123;pointer-events:none"; document.body.append(c); c.showPopover(); }); await site.waitForTimeout(1500);
  const at = await win.locator('[data-user="101"]').boundingBox(); await site.mouse.click(at.x + 60, at.y + 20); await win.getByRole("alertdialog").waitFor(); await site.waitForTimeout(1000);
  assert.equal(await b.jar(), "bob", "a covered window asks first and switches nobody"); assert.equal(await win.locator("dialog[open]").last().getByRole("button", { name: /^Switch to/ }).isDisabled(), true, "and the covered confirm stays asleep");
  await site.reload();
  // the page zooms the window to nothing. Once: it is back at full size and works like always. In every frame: neither a switch nor a yes counts
  const drawn = () => site.evaluate((w) => { const r = document.querySelector(w).shadowRoot.querySelector("iframe").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; }, WIN);
  await open(); await win.locator('[data-user="101"]').waitFor(); await site.evaluate(() => document.documentElement.style.setProperty("zoom", ".05", "important")); await site.waitForTimeout(1500);
  assert.ok((await drawn()).w > 370, `zoomed out by the page, the window is still at full size: ${(await drawn()).w}`);
  await site.evaluate((w) => { const x = document.querySelector(w), again = () => { x.style.setProperty("zoom", "1", "important"); requestAnimationFrame(again); }; again(); }, WIN); await site.waitForTimeout(700);
  /** A press in the middle of something inside, where it is drawn now. */
  const tiny = async (sel) => { const f = await drawn(), q = await frames()[0].evaluate((s) => { const all = [...document.querySelectorAll("*")].flatMap((e) => e.shadowRoot ? [...e.shadowRoot.querySelectorAll(s)] : []).at(-1).getBoundingClientRect(); return [(all.left + all.width / 2) / innerWidth, all.top + all.height / 2]; }, sel), k = f.w / await frames()[0].evaluate(() => innerWidth); await site.mouse.click(f.x + q[0] * f.w, f.y + q[1] * k); };
  assert.ok((await drawn()).w < 40, "control: now the page keeps it small"); await tiny('[data-user="101"]'); await win.getByRole("alertdialog").waitFor(); assert.equal(await b.jar(), "bob", "too small to see: it asks first");
  await site.waitForTimeout(1200); await tiny("dialog[open] footer button:last-child"); await site.waitForTimeout(1200); assert.equal(await b.jar(), "bob", "and a yes nobody could read switches nobody"); assert.equal(await win.getByRole("alertdialog").count(), 1, "it asks again");
  await site.reload();
  // it stops for a moment again and again: what is on screen then, nobody can say
  await open(); await win.locator('[data-user="101"]').waitFor(); await site.waitForTimeout(700); const row = await win.locator('[data-user="101"]').boundingBox();
  await site.evaluate(() => { const go = () => { const t = performance.now(); while (performance.now() - t < 200); requestAnimationFrame(() => setTimeout(go)); }; go(); }); await site.waitForTimeout(600); await site.mouse.click(row.x + 60, row.y + 20); await win.getByRole("alertdialog").waitFor(); assert.equal(await b.jar(), "bob", "a page that stands still: it asks first");
  await site.reload();

  // add an account: signed out here only, the old login still saved. Then the setting off: Roblox's own is back at once
  await open(); await press(win.locator("#add")); await until("signed out here", async () => (await b.jar()) === null); assert.ok((await b.vault()).accounts.some((a) => a.userId === 102));
  await b.signIn("bob"); const plain = await b.site(); await plain.bringToFront(); await b.set({ "accounts.enabled": false }); await plain.waitForTimeout(400);
  await plain.hover("#navbar-settings button"); await plain.waitForTimeout(400); await plain.click("#navbar-settings button"); await plain.click("#sw"); await plain.waitForTimeout(300);
  assert.equal(await plain.evaluate(() => window.native), 1); assert.equal(await plain.locator(WIN).count(), 0);
  assert.deepEqual(b.leaks.filter((l) => !/fonts|foundation/.test(l)), []); assert.deepEqual(b.errors, []);
  console.log("Switch Accounts window: ok");
} finally { await b.close(); }
