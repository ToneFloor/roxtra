// The Accounts page in the built extension, all mocked: node next/build.mjs --test && node next/test/accounts/page.browser.mjs
// Breaks if: a login is stored without a passphrase or in plain text, a pasted login stays on the page or changes who is signed in, a dead login signs
// anyone out, switching loses an unsaved account without asking, an erase or export works without its word, or a script outside gets an answer, or a name can be read in Streamer mode.
// SHOTS=<folder> also saves pictures.
import assert from "node:assert/strict";
import fs from "node:fs";
import { agree, ask, LOGIN, MARKS, NAMES, openAccounts, PASS, readable, until } from "./mocks.mjs";

const b = await openAccounts(), SHOTS = process.env.SHOTS, clean = async (why) => { const all = await b.everything(); for (const [n, m] of Object.entries(MARKS)) assert.ok(!all.includes(m), `${why}: ${n}'s login is readable in storage`); };
try {
  await b.signIn("alice");
  const page = await b.own("accounts.html"), $ = (s) => page.locator(s);
  const shot = async (n) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${n}.png` }); } };
  const said = (t) => page.getByRole("status").filter({ hasText: t }).first().waitFor(), rows = () => page.locator(".ax-row").evaluateAll((r) => r.map((x) => Number(x.dataset.user)));

  // off, then on; a passphrase before anything is saved
  await $("#ax-setlock").waitFor(); await shot("1-first");
  await b.set({ "accounts.enabled": false });
  await $("#ax-enable").waitFor(); await shot("2-off");
  const asked = b.roblox.asked;
  assert.equal((await ask(page, "saveCurrent")).code, "off", "off: the worker refuses");
  assert.equal(b.roblox.asked, asked, "off: Roblox is asked nothing");
  await $("#ax-enable").click();
  await $("#ax-pass1").fill("short"); await $("#ax-pass2").fill("other"); await $("#ax-setlock").click();
  await page.getByText("The two passphrases are different.").waitFor();
  assert.equal(await b.vault(), null);
  await $("#ax-pass1").fill(PASS); await $("#ax-pass2").fill(PASS); await $("#ax-setlock").click();
  await $("#ax-current").waitFor();

  // save who is signed in
  await $("#ax-save-cur").click(); await said("Saved Alice");
  assert.deepEqual(await rows(), [101]); await page.getByText("Signed in now", { exact: true }).waitFor();
  assert.equal(await $("#ax-save-cur").isVisible(), false, "saved: the Save button is gone");
  await clean("after saving");

  // add by cookie: rubbish, dead, someone's; the browser's login is the same after each
  await page.getByRole("button", { name: "Add by cookie" }).click();
  await $("#ax-cookie").fill("rubbish"); await $("#ax-check").click(); await $("#ax-msg").waitFor(); assert.equal(await b.jar(), "alice");
  await $("#ax-cookie").fill(LOGIN.dead); await $("#ax-check").click(); await $("#ax-msg").getByText("couldn't verify").waitFor(); assert.equal(await b.jar(), "alice", "the browser's own login is back"); await shot("3-dead");
  await $("#ax-cookie").fill(LOGIN.bob); await $("#ax-check").click(); await $("#ax-preview").getByText("Bob (@bobby_b)").waitFor(); await shot("4-preview");
  assert.equal(await $("#ax-cookie").inputValue(), "", "the pasted login is gone from the page"); assert.equal(await b.jar(), "alice"); assert.deepEqual(await rows(), [101], "nothing saved before the confirm");
  await $("#ax-confirm-add").click(); await agree(page, "Cancel"); assert.deepEqual(await rows(), [101]);
  await $("#ax-confirm-add").click(); await agree(page, "It is my account. Save it"); await said("Saved Bob");
  assert.deepEqual(await rows(), [101, 102]); await clean("after adding"); await shot("5-list");
  assert.ok(!(await page.content()).includes(MARKS.bob));

  // switch, and the open Roblox tab follows
  const tab = await b.site(); await page.bringToFront();
  await $('[data-user="102"] .ax-switch').click(); await said("Switched to Bob");
  assert.equal(await b.jar(), "bob"); await tab.getByText("signed in as bobby_b").waitFor();

  // an unsaved account: asked first
  await b.signIn("carol"); await $("#ax-refresh").click(); await page.getByText("Save it before you switch").waitFor();
  await $('[data-user="101"] .ax-switch').click(); await page.getByRole("dialog").getByText("Carol (@carol_c)").waitFor(); await shot("6-ask");
  assert.equal(await b.jar(), "carol", "nothing happens before the answer");
  await page.locator("dialog[open]").last().getByRole("button", { name: "Save it, then switch" }).click(); await said("Switched to Alice");
  assert.equal(await b.jar(), "alice"); assert.deepEqual(await rows(), [101, 102, 103]);
  // somebody signed in elsewhere since the page was drawn
  await b.signIn("else"); await $('[data-user="102"] .ax-switch').click(); await page.getByRole("dialog").getByText("Someone Else").waitFor(); assert.equal(await b.jar(), "else");
  await page.locator("dialog[open]").last().getByRole("button", { name: "Switch without saving" }).click(); await page.getByRole("alertdialog").waitFor(); assert.equal(await b.jar(), "else", "the kit's confirm first"); await agree(page, "Switch without saving"); await until("Bob is signed in", async () => (await b.jar()) === "bob"); await page.locator('[data-user="102"]').getByText("Signed in now").waitFor();

  // edit, move with the keyboard, remove
  await page.getByRole("button", { name: "Edit Carol (@carol_c)" }).click(); await $('[data-user="103"] .ax-label').fill("Trading"); await page.keyboard.press("Enter");
  await until("the label is stored", async () => (await b.vault()).accounts.some((a) => a.label === "Trading")); await shot("7-edit");
  await $('[data-user="103"] .grip').focus(); await page.keyboard.press("Space"); await page.keyboard.press("ArrowUp"); await page.keyboard.press("Space");
  await until("the order is stored", async () => (await b.vault()).accounts.map((a) => a.userId).join() === "101,103,102");
  await $('[data-user="103"] .ax-remove').click(); await agree(page, "Cancel"); assert.equal((await rows()).length, 3);
  await $('[data-user="103"] .ax-remove').click(); await agree(page, "Remove it"); await until("Carol is gone", async () => (await rows()).join() === "101,102"); assert.ok(!(await b.everything()).includes("carol_c"));

  // export needs its word; erase; import brings the same accounts back
  await page.getByRole("button", { name: "Backup and erase" }).click(); await $("#ax-export").click();
  assert.equal(await page.getByRole("button", { name: "Export the file" }).isDisabled(), true); await shot("8-export");
  const wait = page.waitForEvent("download"); await agree(page, "Export the file", "EXPORT");
  const file = await (await wait).path(), text = fs.readFileSync(file, "utf8"); assert.ok(text.includes(LOGIN.alice) && text.includes(LOGIN.bob));
  await $("#ax-wipe").click(); await agree(page, "Erase everything", "ERASE"); await $("#ax-setlock").waitFor(); assert.ok(!(await b.everything()).includes("alice_a")); assert.equal(await b.jar(), "bob", "erasing signs nobody out");
  await $("#ax-pass1").fill(PASS); await $("#ax-pass2").fill(PASS); await $("#ax-setlock").click(); await $("#ax-current").waitFor();
  await page.getByRole("button", { name: "Backup and erase" }).click(); await $("#ax-import").click();
  const pick = page.waitForEvent("filechooser"); await agree(page, "Choose the file", "IMPORT"); await (await pick).setFiles({ name: "a.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await said("Imported 2 new"); assert.deepEqual(await rows(), [101, 102]); await clean("after importing"); await shot("9-imported");

  assert.equal(await page.getByText("Not checked yet").count(), 2); await $("#ax-update-cur").click(); await said("Updated Bob"); assert.equal(await page.getByText("Not checked yet").count(), 1);

  // lock, a wrong passphrase, the right one
  await $("#ax-locknow").click(); await $("#ax-unlock-pass").waitFor(); await shot("10-locked"); await until("the names are gone", async () => (await $(".ax-row").count()) === 0);
  await $("#ax-unlock-pass").fill("not this one"); await page.keyboard.press("Enter"); await until("the field says it is wrong", async () => (await $("#ax-unlock-pass").getAttribute("aria-invalid")) === "true"); await shot("11-wrong");
  await $("#ax-unlock-pass").fill(PASS); await page.keyboard.press("Enter"); await $("#ax-current").waitFor();
  // a saved login that has died: said, and the browser's login stays
  await b.ctx.clearCookies(); await b.signIn("alice"); b.roblox.silent = true; await $('[data-user="102"] .ax-switch').click(); await $("#ax-msg").waitFor(); assert.equal(await b.jar(), "alice"); await shot("12-refused"); b.roblox.silent = false;

  // Streamer mode, turned on while the page is open: no name or picture can be read, not in the list, a confirm or a message, and the page still works
  assert.ok((await page.evaluate(readable, NAMES)).length > 4, "control: off, names can be read");
  await b.set({ "streamer.preset": "streaming" }); await $("#ax-refresh").click(); const bare = () => page.evaluate(readable, NAMES);
  await until("the messages with names are gone", async () => !(await page.getByRole("status").count()), 9000); assert.deepEqual(await bare(), []); await shot("15-streamer");
  await $('[data-user="102"] .ax-switch').click(); await said("Switched to this account"); assert.equal(await b.jar(), "bob"); assert.deepEqual(await bare(), []);
  await page.reload(); await $(".ax-row").first().waitFor(); assert.deepEqual(await bare(), [], "masked from the first drawing on");
  await page.getByRole("button", { name: "Edit this account" }).first().click(); await $('[data-user="101"] .ax-remove').click(); await page.getByRole("alertdialog").waitFor(); assert.deepEqual(await bare(), []); await agree(page, "Cancel");
  await b.set({ "streamer.preset": "off" });

  // no other page, not even another one of ours, gets an answer
  assert.equal((await ask(page, "state")).ok, true, "control"); assert.equal((await ask(await b.own("options.html"), "state")).code, "sender", "another extension page is refused");
  if (SHOTS) { await page.bringToFront(); await page.emulateMedia({ colorScheme: "dark" }); await $("#ax-refresh").click(); await shot("13-dark"); await page.setViewportSize({ width: 420, height: 800 }); await shot("14-narrow"); }
  assert.deepEqual(b.leaks.filter((l) => !/fonts|foundation/.test(l)), []); assert.deepEqual(b.errors, []);
  console.log("Accounts page: ok");
} finally { await b.close(); }
