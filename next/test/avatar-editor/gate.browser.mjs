// What the editor must not do. Breaks if: Roblox's editor stays away after a failure, a frame made by a page script gets answers, a covered Save goes
// through, another account is written to, a change from another tab is lost, or the switch in the settings does nothing.
//   node next/build.mjs --test && RX_OUT=dist-next-test node next/test/avatar-editor/gate.browser.mjs
import { checks, frameOf, ITEMS, ME, openEditorPage, ready, robloxShown, until } from "./mocks.mjs";

const b = await openEditorPage();
try { await checks("editor gate", async (check) => {
  const { w } = b, save = (f) => f.getByRole("button", { name: "Save", exact: true }), wear = async (f) => { await f.locator(".main").filter({ hasText: "Red Fedora" }).click(); await f.getByText("1 change not saved").waitFor(); };

  await b.set({ "avatar.studio": false }); let page = await b.open(); await page.waitForTimeout(1500);
  check("switched off: Roblox's editor as it is", await robloxShown(page) && !frameOf(page) && await page.locator("#rx-avapp").count() === 0); await page.close(); await b.set({ "avatar.studio": true });

  w.shown = 0; w.me = 0; page = await b.open(); await until("signed out: Roblox's page comes back", () => robloxShown(page), 10_000); check("signed out: no editor", !frameOf(page)); await page.close(); w.shown = w.me = ME;

  // ── a page script frames our page itself ──
  page = await b.open(); await ready(page); const address = frameOf(page).url();
  await page.evaluate((src) => { const i = document.createElement("iframe"); i.id = "evil"; i.src = src; document.body.append(i); i.onload = () => i.contentWindow.postMessage({ rxEditor: "open", token: "0".repeat(32), me: 10, theme: "dark", tester: false }, "*"); }, address);
  await page.waitForTimeout(3000); const evil = page.frames().filter((x) => x.url().includes("/avatar/page/")).at(-1);
  check("a frame made by a page script never learns what is worn", evil === frameOf(page) || !/Everything is saved|Cool Cap/.test(await evil.evaluate(() => { const t = []; const go = (r) => { for (const e of r.querySelectorAll("*")) { t.push(e.getAttribute("aria-label") ?? "", e.childElementCount ? "" : e.textContent); if (e.shadowRoot) go(e.shadowRoot); } }; go(document); return t.join(" "); })));
  await page.close();

  // ── something lies over the frame ──
  page = await b.open(); let f = await ready(page); await wear(f); await page.waitForTimeout(700);
  await page.evaluate(() => { const d = document.createElement("div"); d.id = "cover"; d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#fff;opacity:.95;pointer-events:none"; document.body.append(d); }); await page.waitForTimeout(700);
  await save(f).click(); await page.waitForTimeout(1200); check("Save under something else sends nothing", w.sent.length === 0, w.sent);
  await page.evaluate(() => document.getElementById("cover").remove()); await page.waitForTimeout(900);

  // ── another account signed in meanwhile ──
  w.me = 11; await save(f).click(); await page.waitForTimeout(2000); check("another account is signed in: nothing is sent", w.sent.length === 0, w.sent); w.me = ME;

  // ── a hat put on in another tab stays on ──
  w.worn = { ...w.worn, assets: [...w.worn.assets, { id: 104, name: ITEMS[104][2], assetType: { id: 11, name: "Shirt" }, currentVersionId: 1 }] };
  await save(f).click(); await until("saved", () => w.sent.length === 1); check("what another tab put on stays on", w.worn.assets.map((a) => a.id).sort().join() === "101,104,201", w.worn.assets);

  // ── Roblox says no, then does not answer ──
  await f.getByText("Everything is saved").waitFor(); await f.locator(".main").filter({ hasText: "Red Fedora" }).click(); await f.getByText("1 change not saved").waitFor(); await page.waitForTimeout(6000); // the message is gone, Save is free
  w.next = { status: 400, json: { errors: [{ code: 3, message: "Not today" }] } }; await save(f).click(); await until("refused", () => w.sent.length === 2); await page.waitForTimeout(1500); check("refused: still unsaved, not sent again", await f.getByText("1 change not saved").isVisible() && w.sent.length === 2);

  // ── the frame is thrown out by the page ──
  await page.evaluate(() => document.getElementById("rx-avapp").remove()); await until("it is put back", () => page.evaluate(() => !!document.getElementById("rx-avapp"))); f = await ready(page); check("the editor comes back when the page throws it out", !!f);
  await f.getByText(/Last time you left/).waitFor(); check("and offers the unsaved change", true); await page.close();

  // ── the avatar can't be read ──
  w.broken = true; page = await b.open(); await page.waitForSelector("#rx-avapp[data-state=ready]", { state: "attached" }); f = frameOf(page); await f.getByText(/could not be loaded, so nothing can be changed/).waitFor();
  check("unreadable avatar: it says so, and Save stays off", await save(f).isDisabled()); w.broken = false; await page.close();

  check("no change went anywhere unknown", !b.leaks.some((l) => !l.startsWith("GET")), b.leaks);
}); } finally { await b.close(); }
