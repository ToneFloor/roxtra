// What the editor must not do. Breaks if: Roblox's editor stays away after a failure, a frame made by a page script gets answers, a covered Save goes
// through, another account is written to, a change from another tab is lost, the switch in the settings does nothing, or one deleted item takes the whole 3D view away.
//   node build.mjs --test && RX_OUT=dist-test node test/avatar-editor/gate.browser.mjs
import { chat, checks, frameOf, ITEMS, ME, openEditorPage, ready, robloxShown, TWO_LINES, until } from "./mocks.mjs";

// the page's own script gets hold of our frame the only way there is: from a message the frame sends
const b = await openEditorPage({ script: 'addEventListener("message", (e) => { if (e.data?.rxEditor) window.frameSeen = e.source; })' });
try { await checks("editor gate", b, async (check) => {
  const { w } = b, save = (f) => f.getByRole("button", { name: "Save", exact: true }), wear = async (f) => { await f.locator(".main").filter({ hasText: "Red Fedora" }).click(); await f.getByText("1 change not saved").waitFor(); };

  await b.set({ "avatar.studio": false }); let page = await b.open(); await page.waitForTimeout(1500);
  check("switched off: Roblox's editor as it is", await robloxShown(page) && !frameOf(page) && await page.locator("#rx-avapp").count() === 0); await page.close(); await b.set({ "avatar.studio": true });

  w.shown = 0; w.me = 0; page = await b.open(); await until("signed out: Roblox's page comes back", () => robloxShown(page), 10_000); check("signed out: no editor", !frameOf(page)); await page.close(); w.me = w.mark = ME;
  page = await b.open(); await ready(page); check("a page that says who it is for on <html>: the editor opens", !await robloxShown(page)); await page.close(); w.mark = 0; w.shown = ME;

  // ── a page script frames our page itself ──
  page = await b.open(); await ready(page); const address = frameOf(page).url();
  await page.evaluate((src) => { const i = document.createElement("iframe"); i.id = "evil"; i.src = src; document.body.append(i); i.onload = () => i.contentWindow.postMessage({ rxEditor: "open", token: "0".repeat(32), me: 10, theme: "dark", tester: false }, "*"); }, address);
  await page.waitForTimeout(3000); const evil = page.frames().filter((x) => x.url().includes("/avatar/page/")).at(-1);
  check("a frame made by a page script never learns what is worn", evil === frameOf(page) || !/Everything is saved|Cool Cap/.test(await evil.evaluate(() => { const t = []; const go = (r) => { for (const e of r.querySelectorAll("*")) { t.push(e.getAttribute("aria-label") ?? "", e.childElementCount ? "" : e.textContent); if (e.shadowRoot) go(e.shadowRoot); } }; go(document); return t.join(" "); })));
  await page.close();

  // ── something lies over the frame ──
  page = await b.open(); let f = await ready(page); await wear(f); await page.waitForTimeout(700);
  await page.evaluate(() => { const d = document.createElement("div"); d.id = "cover"; d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#fff;opacity:.95;pointer-events:none"; document.body.append(d); }); await page.waitForTimeout(700);
  await save(f).click(); await f.getByText(/covered or moved it/).waitFor(); await page.waitForTimeout(700); check("Save under something else sends nothing, and says why", w.sent.length === 0, w.sent);
  // only over Save now, and the page's own script says "look at that free place instead", as if it were the frame, and "it can be seen", as if it were us
  await page.evaluate((origin) => { document.getElementById("cover").style.cssText += ";inset:auto auto 0 0;width:300px;height:200px"; for (let id = 0; id < 40; id++) { dispatchEvent(new MessageEvent("message", { data: { rxEditor: "bar", id, at: [700, 300, 60, 40] }, source: frameSeen, origin })); frameSeen.postMessage({ rxEditor: "seen", token: "0".repeat(32), id, ok: true }, "*"); } }, new URL(address).origin);
  await page.waitForTimeout(6000); await save(f).click(); await f.getByText(/covered or moved it/).waitFor(); await page.waitForTimeout(700); check("a page script can't say that Save is visible", w.sent.length === 0, w.sent);
  await page.evaluate(() => document.getElementById("cover").remove()); await page.waitForTimeout(900);
  // Break: a page that pushes the frame so that Save lands under the pointer.
  await page.evaluate(() => { document.getElementById("rx-avapp").style.transform = "translateY(-30px)"; }); await save(f).click(); await page.waitForTimeout(900); check("Save on a frame that just moved sends nothing", w.sent.length === 0, w.sent);
  await page.evaluate(() => { document.getElementById("rx-avapp").style.transform = ""; });

  // ── another account signed in meanwhile ──
  w.me = 11; await page.waitForTimeout(6000); await save(f).click(); await f.getByText(/You switched accounts/).waitFor(); await page.waitForTimeout(700); check("another account is signed in: nothing is sent, and it says why", w.sent.length === 0, w.sent); w.me = ME;

  // ── a hat put on in another tab stays on ──
  w.worn = { ...w.worn, assets: [...w.worn.assets, { id: 104, name: ITEMS[104][2], assetType: { id: 11, name: "Shirt" }, currentVersionId: 1 }] };
  const under = await chat(page, true); await page.waitForTimeout(900);
  await save(f).click(); await until("saved, with a chat window open", () => w.sent.length === 1); check("a chat window over the frame, not over Save: Save goes through", under > 0, under); const bar = await chat(page, false); check("what another tab put on stays on", w.worn.assets.map((a) => a.id).sort().join() === "101,104,201", w.worn.assets);

  // ── Roblox says no, then does not answer ──
  await f.getByText("Everything is saved").waitFor(); await f.locator(".main").filter({ hasText: "Red Fedora" }).click(); await f.getByText("1 change not saved").waitFor(); await page.waitForTimeout(6000); // the message is gone, Save is free
  w.next = { status: 400, json: { errors: [{ code: 3, message: "Not today" }] } }; await save(f).click(); await until("refused", () => w.sent.length === 2); check("and it goes through with only the chat bar there", bar > 0, bar); await page.waitForTimeout(1500); check("refused: still unsaved, not sent again", await f.getByText("1 change not saved").isVisible() && w.sent.length === 2);

  // ── the frame is thrown out by the page ──
  await page.evaluate(() => document.getElementById("rx-avapp").remove()); await until("it is put back", () => page.evaluate(() => !!document.getElementById("rx-avapp"))); f = await ready(page); check("the editor comes back when the page throws it out", !!f);
  await f.getByText(/Last time you left/).waitFor(); check("and offers the unsaved change", true); await page.close();

  // ── the avatar can't be read any more while the editor is open: the draft stays ──
  page = await b.open(); f = await ready(page); await wear(f); await page.waitForTimeout(6000); const n = w.sent.length; w.broken = true; await save(f).click(); await f.getByText(/nothing was changed/).first().waitFor();
  check("a later read fails: the editor and the draft stay, nothing is sent", !!frameOf(page) && await f.getByText("1 change not saved").isVisible() && w.sent.length === n, w.sent.length); await page.close();

  // ── it can't be read at the start: Roblox's editor, and why ──
  page = await b.open(); await until("the avatar can't be read, also not at the third try: Roblox's editor comes back", () => robloxShown(page), 40_000); const line = page.locator("[data-rx=avapp-note] .n"); await line.waitFor();
  const left = await page.locator("#rx-avapp").count(); await until("the frame is gone too", () => !frameOf(page), 2000); // Playwright hears of that a moment after the page
  check("unreadable avatar: no editor of ours, and one line saying why", left === 0 && /couldn't load your avatar.*error \(500\)/.test(await line.textContent()), await line.textContent());
  w.broken = false; await line.getByRole("button", { name: "Open the ROXTRA editor" }).click(); f = await ready(page); check("and it opens again when Roblox answers", !!f); await page.close();

  // ── an item that Roblox deleted; the shirt from above has a file that is no shirt ──
  w.gone = 101; page = await b.open(); f = await ready(page); await f.getByText(/Not shown.*Cool Cap, Old Shirt/).waitFor(); check("one deleted item and one with a broken file: the rest is still drawn in 3D, and nothing to try again", await f.evaluate(() => performance.getEntriesByName("rx-avatar-shown").length === 1) && await f.locator(".status").getByRole("button").count() === 0); w.gone = 0; await page.close();

  // ── the window that asks for an outfit's name sends too ──
  page = await b.open(); f = await ready(page); const were = w.sent.length, naming = async () => { await f.getByRole("button", { name: "Save as outfit" }).click(); const box = f.getByRole("dialog").getByRole("textbox"); await box.waitFor(); return box; };
  await f.getByRole("button", { name: "Avatars", exact: true }).first().click(); await f.getByRole("button", { name: "Creations", exact: true }).click(); await page.waitForTimeout(700);
  let name = await naming(); await name.press("Enter"); await name.press("Escape"); await page.waitForTimeout(2000); check("closed right after Enter: no outfit is made", w.sent.length === were, w.sent.slice(were));
  name = await naming(); await page.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#fff;opacity:.95;pointer-events:none"; document.body.append(d); }); await page.waitForTimeout(1500);
  await name.press("Enter"); await f.getByRole("dialog").getByText(/covered or moved it/).waitFor(); await page.waitForTimeout(700); check("under something else it makes no outfit, and says why", w.sent.length === were, w.sent.slice(were)); await page.close();

  // ── a small window with Roblox's header in two lines: Save can be pressed as it stands ──
  w.header = TWO_LINES; page = await b.open(); await page.setViewportSize({ width: 882, height: 593 }); f = await ready(page); await wear(f); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(900);
  const spot = await save(f).boundingBox(), before = w.sent.length; await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2); await page.waitForTimeout(1500);
  check("882 x 593: a press on Save counts without scrolling", w.sent.length === before + 1 && await page.evaluate(() => scrollY) === 0, { spot, sent: w.sent.length - before }); await page.close();

  check("no change went anywhere unknown", !b.leaks.some((l) => !l.startsWith("GET")), b.leaks);
}); } finally { await b.close(); }
