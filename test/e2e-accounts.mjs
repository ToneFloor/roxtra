// The account switcher, end to end, all mocked (test/accounts/mocks.mjs: a throwaway Chromium, made-up logins, a Roblox that reads the jar).
// Only what test/accounts/ does not check. The page's main flows (first passphrase, save, add by cookie, switch, edit, move, remove, export, erase,
// lock) are in test/accounts/page.browser.mjs; the window's (focus, Escape, scripts, covered or tiny, unsaved, streamer) in window.browser.mjs;
// playtime per account in test/servers/playtime-bg.test.mjs and playtime.browser.mjs.
// Run: node build.mjs chrome --test, then RX_OUT=dist-test node test/e2e-accounts.mjs
import fs from "node:fs"; import path from "node:path";
import { agree, ask, enter, LOGIN, MARKS, openAccounts, PASS, press, readable, until } from "./accounts/mocks.mjs";

const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const b = await openAccounts(), WIN = "#rx-acct-switcher", OLD = { alice: 101, bob: 102 };
b.ctx.setDefaultTimeout(20_000);
const session = () => b.worker.evaluate(async () => JSON.stringify(await chrome.storage.session.get(null)));
const windows = async () => (await b.worker.evaluate(async () => Object.keys(await chrome.storage.session.get(null)))).filter((k) => k.startsWith("rx.accounts.window."));
const readableLogin = async () => { const all = await b.everything(); return Object.values(MARKS).some((m) => all.includes(m)); };
const store = (accounts, lock = true) => b.worker.evaluate(async ([list, keep]) => { const v = (await chrome.storage.local.get("rx.accounts"))["rx.accounts"]; if (!keep) delete v.lock; await chrome.storage.local.set({ "rx.accounts": { ...v, accounts: list } }); }, [accounts, lock]);
const jarIs = async (n) => { await until("signed in as " + n, async () => (await b.jar()) === n, 8000).catch(() => {}); return (await b.jar()) === n; };

try {
  const manifest = JSON.parse(fs.readFileSync(path.join(path.resolve(process.env.RX_OUT ?? "dist-test", "chrome"), "manifest.json"), "utf8"));
  check("manifest: cookies permission + www.roblox.com host", manifest.permissions.includes("cookies") && manifest.host_permissions.includes("https://www.roblox.com/*"));
  // Fails if switcher.html is offered to more sites, or another page (like the full Accounts page) becomes frameable.
  const war = manifest.web_accessible_resources.filter((w) => w.resources.some((x) => /\*|html|^clips/.test(x)));
  check("manifest: a page gets only switcher.html, the avatar editor and the settings clips, on www.roblox.com only", war.every((w) => w.matches.join() === "https://www.roblox.com/*") && war.flatMap((w) => w.resources).filter((x) => !/^clips\/[\w.-]+\.web[mp]$/.test(x)).sort().join() === "avatar/page/index.html,options/switcher.html", JSON.stringify(war));

  // ── the Accounts page ──
  await b.signIn("alice");
  const page = await b.own("accounts.html"), $ = (s) => page.locator(s), msg = () => $("#ax-msg"), said = (t) => page.getByRole("status").filter({ hasText: t }).first().waitFor();
  const setPass = async () => { await $("#ax-pass1").fill(PASS); await $("#ax-pass2").fill(PASS); await press($("#ax-setlock")); await $("#ax-current").waitFor(); };
  await $("#ax-setlock").waitFor();
  check("the safety note: like a password, only your own accounts, never share an export", /works like a password/.test(await $("#ax-safety").innerText()) && /accounts that are yours, and never share an export/.test(await $("#ax-safety").innerText()), await $("#ax-safety").innerText());
  await setPass(); await press($("#ax-save-cur")); await said("Saved Alice");
  await b.signIn("bob"); await press($("#ax-refresh")); await page.getByText("Save it before you switch").waitFor(); await press($("#ax-save-cur")); await said("Saved Bob");
  await b.signIn("alice"); await press($("#ax-refresh")); await until("Alice is the one signed in", async () => /Alice/.test(await $("#ax-cur").innerText()));

  // a saved login that belongs to somebody else by now: refused, the browser's own login stays
  const both = (await b.vault()).accounts, { enc: _, ...plain } = both[1]; // an entry of an old version, in plain text: a stored one can't be opened under another name anyway
  await store([...both, { ...plain, cookie: LOGIN.else, id: "wrongacct01", userId: 106, name: "wrong_w", displayName: "Wrong" }]);
  await page.reload(); await press($('[data-user="106"] .ax-switch')); await msg().waitFor();
  check("a saved login that belongs to someone else: refused, nobody is signed out", /different Roblox account/.test(await msg().innerText()) && await b.jar() === "alice", await msg().innerText());
  await store(both); await page.reload(); await $('[data-user="102"]').waitFor();

  // colour and label survive export -> erase -> import
  await press(page.getByRole("button", { name: "Edit Bob (@bobby_b)" })); await $('[data-user="102"] .ax-label').fill("Alt one"); await enter($('[data-user="102"] .ax-label'));
  await until("the label is stored", async () => (await b.vault()).accounts.some((a) => a.label === "Alt one"));
  await $('[data-user="102"]').getByRole("textbox", { name: "Color, as a code" }).fill("#123456"); await $('[data-user="102"]').getByRole("textbox", { name: "Color, as a code" }).press("Enter");
  await until("the colour is stored", async () => (await b.vault()).accounts.some((a) => a.color === "#123456")); check("a new colour is saved", true);
  await press(page.getByRole("button", { name: "Backup and erase" })); await press($("#ax-export"));
  const ex = page.getByRole("alertdialog"), exportIt = ex.getByRole("button", { name: "Export the file" });
  const warned = await ex.innerText(); await ex.locator(".k-word").click(); await ex.locator(".k-word").pressSequentially("EXPOR"); await page.waitForTimeout(700);
  check("export warns about plain text, and a wrong word keeps it shut", /plain text/i.test(warned) && await exportIt.isDisabled(), warned);
  let got = null; page.on("download", (d) => { got = d; });
  await agree(page, "Cancel"); await page.waitForTimeout(400); check("export: Cancel downloads nothing", got === null);
  const wait = page.waitForEvent("download"); await press($("#ax-export")); await agree(page, "Export the file", "EXPORT");
  const text = fs.readFileSync(await (await wait).path(), "utf8"), file = JSON.parse(text);
  check("export: both logins with a warning in the file", file.format === "roxtra-accounts" && file.accounts.length === 2 && file.accounts.some((a) => a.cookie === LOGIN.alice) && file.accounts.some((a) => a.cookie === LOGIN.bob) && /plain text/i.test(file.warning), file.warning);
  const facts = async () => (await b.vault()).accounts.map((a) => [a.userId, a.label, a.color]).sort().join("|"), before = await facts();
  await press($("#ax-wipe")); await agree(page, "Erase everything", "ERASE"); await $("#ax-setlock").waitFor(); await setPass();
  const importFile = async (body) => { if (!await $("#ax-import").isVisible()) await press(page.getByRole("button", { name: "Backup and erase" })); await press($("#ax-import")); const pick = page.waitForEvent("filechooser"); await agree(page, "Choose the file", "IMPORT"); await (await pick).setFiles({ name: "a.json", mimeType: "application/json", buffer: Buffer.from(body) }); };
  await importFile(text); await said("Imported 2 new");
  check("export, erase, import: the same accounts, labels and colours", await facts() === before, `${before} -> ${await facts()}`);
  await importFile(JSON.stringify({ format: "roxtra-accounts", accounts: [{ userId: 9, cookie: "nope" }] })); await msg().waitFor();
  check("import: a file with no usable login changes nothing", (await b.vault()).accounts.length === 2, await msg().innerText());
  await press($('[data-user="102"] .ax-switch')); await said("Switched to Bob");
  await until("Bob counts as checked", async () => !/Not checked yet/.test(await $('[data-user="102"]').innerText()), 5000).catch(() => {});
  check("the first switch to an imported account checks it", await b.jar() === "bob" && !/Not checked yet/.test(await $('[data-user="102"]').innerText()));

  // entries of a very old version, saved in plain text: kept, and encrypted by the first passphrase
  await store((await b.vault()).accounts.map(({ enc, ...a }) => ({ ...a, cookie: LOGIN[Object.keys(OLD).find((n) => OLD[n] === a.userId)] })), false);
  await b.worker.evaluate(() => chrome.storage.session.remove("rx.accounts.key")); await page.reload(); await $("#ax-setlock").waitFor();
  check("(control) the old entries are in plain text", await readableLogin());
  const refused = await ask(page, "saveCurrent"); check("old plain-text entries: nothing new is saved before a passphrase", refused.ok === false && (await b.vault()).accounts.length === 2, JSON.stringify(refused));
  await setPass(); let v = await b.vault();
  check("the passphrase encrypts every old entry", v.accounts.length === 2 && v.accounts.every((a) => a.enc && !a.cookie) && !(await readableLogin()));
  check("the key is only in the session's memory, the passphrase nowhere", (await session()).includes("rx.accounts.key") && !(await b.everything()).includes(PASS));
  const bobId = v.accounts.find((a) => a.userId === 102).id;
  await b.signIn("alice"); await press($("#ax-locknow")); await $("#ax-unlock-pass").waitFor();
  const shutOut = [await ask(page, "switch", { id: bobId }), await ask(page, "saveCurrent")];
  check("locked: the key is gone, no switch and no save, the jar unchanged", !(await session()).includes("rx.accounts.key") && shutOut.every((r) => r.ok === false && r.code === "locked") && await b.jar() === "alice", JSON.stringify(shutOut));
  await $("#ax-unlock-pass").fill(PASS); await enter($("#ax-unlock-pass")); await $("#ax-current").waitFor();

  // ── Roblox's own entries open our window ──
  const site = await b.site(); await site.bringToFront(); await site.setViewportSize({ width: 1000, height: 640 });
  const win = site.frameLocator(`${WIN} iframe`), native = () => site.evaluate(() => window.native), shut = async () => { await win.locator("#manage").last().focus(); await site.keyboard.press("Escape"); await gone(); };
  const gone = () => site.locator(WIN).waitFor({ state: "detached" }), noWindow = async () => (await site.locator(WIN).count()) === 0;
  const gear = async () => { await site.hover("#navbar-settings button"); await site.waitForTimeout(1200); await site.click("#navbar-settings button"); await site.locator("#sw").waitFor(); }; // our part loads when the pointer comes near
  const open = async () => { await gear(); await site.click("#sw"); await win.locator("#manage").waitFor(); };
  /** Presses an account. On a slow computer the window can't always tell that it is plainly visible, and asks first, on purpose (window.browser.mjs checks that). */
  const choose = async (id, done) => { const asks = win.getByRole("alertdialog"); await press(win.locator(`[data-user="${id}"]`));
    await until("the press on an account did something", async () => { if (await asks.count()) await agree(win, /^Switch to/).catch(() => {}); return done(); }); }; // the page may reload under it
  const shot = async (n) => { await site.waitForTimeout(500); await site.screenshot({ path: path.join(OUT, `switcher-${n}.png`) }); };

  // the arrow beside your name in the sidebar, which can come after the page has loaded
  await site.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", `<div id="left-navigation-container"><div class="left-nav"><nav><ul><li><a href="/users/101/profile">Alice</a>
      <button id="side-switch" aria-label="Switch Accounts"><div aria-hidden="true"></div><span class="icon-regular-chevron-small-down" style="display:block;width:16px;height:16px"></span></button>
      <button id="side-more" aria-label="More"><span class="icon-regular-chevron-small-down" style="display:block;width:16px;height:16px"></span></button></li></ul></nav></div></div>`);
    document.querySelector("#side-switch").onclick = () => window.native++; document.querySelector("#side-more").onclick = () => { window.more = true; };
  });
  await site.hover("#side-switch"); await site.waitForTimeout(1200); await site.click("#side-more"); await site.waitForTimeout(200);
  check("the neighbouring arrow stays Roblox's", await site.evaluate(() => window.more === true) && await noWindow());
  for (const key of ["click", "Enter", "Space"]) {
    if (key === "click") await site.click("#side-switch span"); else await site.press("#side-switch", key);
    await win.locator("#manage").waitFor(); await shut();
    check(`sidebar ${key}: only ROXTRA opens and Escape returns the focus to the arrow`, await native() === 0 && await site.evaluate(() => document.activeElement.id === "side-switch"), `${await native()}`);
  }
  await site.locator("#left-navigation-container").evaluate((el) => el.remove());
  await gear(); await site.locator("[data-rx-gear]").waitFor(); /* our items push the others down */ const from = await site.locator("#out").boundingBox(), to = await site.locator("#sw").boundingBox();
  await site.mouse.move(from.x + 20, from.y + 8); await site.mouse.down(); await site.mouse.move(to.x + 20, to.y + 8); await site.mouse.up(); await win.locator("#manage").waitFor();
  check("press, slide onto the item, release: ours too", await native() === 0); await shut();
  await site.evaluate(() => { document.documentElement.lang = "fr"; }); await gear(); await site.evaluate(() => { document.querySelector("#sw span").textContent = "Changer de compte"; }); await site.click("#sw"); await win.locator("#manage").waitFor();
  check("other languages: the button before Logout is taken over", await native() === 0); await shut(); await site.reload();
  await site.evaluate(() => { const f = document.createElement("button"); f.id = "fake"; f.setAttribute("role", "menuitem"); f.textContent = "Switch Accounts"; f.style.cssText = "position:fixed;left:300px;top:300px;width:200px;height:40px"; document.body.append(f); });
  await site.hover("#navbar-settings button"); await site.waitForTimeout(1200); await site.click("#fake"); await site.waitForTimeout(400);
  check("a look-alike the page lays outside the gear menu never opens the window", await noWindow() && !(await windows()).length); await site.reload();

  // what must not reach the accounts. Fails if a script of ours in Roblox's page, a swapped frame or another site gets an answer
  await open();
  const cdp = await b.ctx.newCDPSession(site), worlds = [], home = page.url().split("/options/")[0];
  cdp.on("Runtime.executionContextCreated", ({ context: c }) => { if (c.origin === home && c.auxData?.type === "isolated") worlds.push(c.id); });
  await cdp.send("Runtime.enable");
  const fromScript = async (op) => (await cdp.send("Runtime.evaluate", { contextId: worlds[0], awaitPromise: true, returnByValue: true, expression: `chrome.runtime.sendMessage({ type: "rx-acct", data: { op: "${op}", id: "${bobId}" } }).then((r) => r?.value)` })).result.value;
  const told = [await fromScript("switch"), await fromScript("state"), await fromScript("exportAll")]; await cdp.detach();
  check("a script in Roblox's page, even our own: no switch, no list, no export", worlds.length > 0 && told.every((r) => r?.code === "sender") && await b.jar() === "alice", JSON.stringify(told));
  await site.evaluate((w) => { const f = document.querySelector(w).shadowRoot.querySelector("iframe"), g = document.createElement("iframe"); g.src = f.src; f.replaceWith(g); }, WIN);
  await until("the worker forgot the window", async () => !(await windows()).length, 5000).catch(() => {});
  const others = site.frames().filter((f) => f.url().includes("options/switcher.html"));
  check("the page swapping the frame inside our window gets nothing", (await Promise.all(others.map((f) => ask(f, "state")))).every((r) => r?.code === "sender") && !(await Promise.all(others.map((f) => f.evaluate(readable, ["Alice", "Bob", "alice_a", "bobby_b"])))).flat().length, `${others.length} frames, ${await windows()}`);
  await site.reload(); await open(); const tab2 = await b.site(); // the address of the frame changes per browser session; say the page learned it
  const framed = async (where, at, src) => { await where.goto(at); await where.evaluate((x) => { const f = document.createElement("iframe"); f.src = x; document.body.append(f); }, src); await where.waitForTimeout(1000); return where.frames().find((f) => f.url().includes(new URL(src).pathname)); };
  const SW = await site.evaluate((w) => document.querySelector(w).shadowRoot.querySelector("iframe").src, WIN), HOME = "https://www.roblox.com/home", inTab2 = await framed(tab2, HOME, SW);
  check("open in one tab: a frame made in another tab still gets nothing", !!inTab2 && (await ask(inTab2, "state")).code === "sender" && !(await inTab2.evaluate(readable, ["Alice", "Bob", "alice_a", "bobby_b"])).length);
  await tab2.route("https://evil.example/", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>not roblox</title>" }));
  check("another site can't frame the switcher, and nobody the Accounts page", !(await framed(tab2, "https://evil.example/", SW)) && !(await framed(tab2, HOME, b.url("accounts.html")))); await tab2.close();
  await site.bringToFront(); await site.route("https://evil.example/", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>not roblox</title>" }));
  await site.goto("https://evil.example/"); await site.goBack(); await site.waitForTimeout(500); const dead = !(await noWindow());
  await open(); await win.locator('[data-user="102"]').waitFor(); check("Back: no dead window left, and it opens again", !dead);

  // locked while the window is open (Lock now, or the browser dropped the key). Fails if a press leaves a list with no field for the passphrase
  await b.worker.evaluate(() => chrome.storage.session.remove("rx.accounts.key")); const pass = win.locator('[data-ax="pass"]'); await choose(102, () => pass.isVisible());
  check("locked while open: the passphrase field and the reason, jar unchanged", await win.getByText(/locked/i).count() > 0 && await b.jar() === "alice"); await shot("locked-while-open");
  await b.set({ "streamer.preset": "streaming" }); await pass.fill(PASS); await press(win.getByRole("button", { name: "Unlock", exact: true })); await win.locator('[data-user="102"]').waitFor();
  check("Streamer mode: the passphrase field and its button work", true);
  await Promise.all([site.waitForEvent("load"), choose(102, async () => await b.jar() === "bob")]); check("and so does a switch", await jarIs("bob")); await b.set({ "streamer.preset": "off" });

  // Roblox does not answer while another login came in elsewhere: the window says so and keeps its hands off
  await open(); await win.locator('[data-user="101"]').waitFor(); await b.signIn("else"); b.roblox.silent = true; await choose(101, () => win.getByRole("alert").first().isVisible());
  check("Roblox does not answer: it says so and nobody is signed out", await b.jar() === "else", await win.getByRole("alert").first().innerText());
  b.roblox.silent = false; await press(win.getByRole("button", { name: "Refresh accounts" })); await win.locator("#save").waitFor();
  check("Refresh shows who is signed in now", /Someone Else/.test(await win.locator("li").first().innerText())); await shut();

  // Same display name, same start of the handle. An ellipsis must not hide which account a press switches to
  const keep = (await b.vault()).accounts, handles = ["MOONWOODWORKSHOP_001", "MOONWOODWORKSHOP_002"];
  await store(keep.map((a, i) => ({ ...a, name: handles[i], displayName: "Silver Skyline", avatar: "", label: "" }))); await site.reload(); await open();
  for (const width of [320, 1000]) {
    await site.setViewportSize({ width, height: 640 }); await win.locator("#save").waitFor(); await shot("handles-" + width);
    const seen = await site.frames().find((f) => f.url().includes("options/switcher.html")).evaluate(() => { const r = document.querySelector("#root > *").shadowRoot, s = r.querySelector("#save").getBoundingClientRect(); return { names: [...r.querySelectorAll("[data-user] .who .muted")].map((n) => [n.textContent, n.scrollWidth <= n.clientWidth]), save: s.left >= 0 && s.right <= innerWidth && s.bottom <= innerHeight && s.height >= 32, foot: [...r.querySelectorAll(".foot .k-tx")].map((t) => [t.textContent, t.scrollWidth <= t.clientWidth]) }; });
    check(`handles that differ only at the end are whole, and Save can be reached, at ${width} px`, seen.save && handles.every((n) => seen.names.some(([t, whole]) => t === "@" + n && whole)), JSON.stringify(seen));
    check(`the buttons at the bottom say their whole name, at ${width} px`, seen.foot.length > 1 && seen.foot.every(([, whole]) => whole), JSON.stringify(seen.foot));
  }
  await store(keep);

  await page.close(); // an Accounts page that is already open would only be shown
  const [manage] = await Promise.all([b.ctx.waitForEvent("page"), press(win.locator("#manage"))]); await manage.waitForLoadState();
  check("Manage accounts opens the full page and closes the window", manage.url() === b.url("accounts.html"), manage.url()); await gone(); await manage.close(); await site.bringToFront();
  await open(); await b.set({ "accounts.enabled": false }); await gone(); check("switched off while it is open: the window goes", !(await windows()).length);

  check("nothing unexpected was requested", !b.leaks.filter((l) => !/ cdn\.foundation\.roblox\.com\/current\/fonts\/builder-sans\//.test(l)).length, b.leaks.join(", "));
  check("no script errors", !b.errors.length, b.errors.join(" | "));
} catch (e) { console.log("FAIL  exception:", e.stack); results.push(false); }
finally { await b.close(); }
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
