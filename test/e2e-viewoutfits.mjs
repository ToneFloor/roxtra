// "View outfits" on profiles (profile.viewOutfits): the button in the Currently Wearing header, the item in the "..." menu, the dialog.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-viewoutfits.mjs   (SHOTS=<dir> for screenshots)
// Stand-in profile (fixtures/profile.mjs, live structure 2026-12-15); the "..." menu is a stand-in with Roblox's role=menu/menuitem shape.
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
import { closeWelcome, steps } from "./discover-chat/world.mjs";
import { press, routeProfiles } from "./fixtures/profile.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-vo-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(15_000); ctx.setDefaultNavigationTimeout(30_000);
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const PX = "https://tr.rbxcdn.com/px.gif" /* pictures come from Roblox's own servers only */, GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const worn = [{ id: 1000, name: "Hat", assetType: { id: 8, name: "Hat" } }];
let outfitCalls = 0;
await ctx.route("https://tr.rbxcdn.com/**", (r) => r.fulfill({ contentType: "image/gif", body: GIF }));
await routeProfiles(ctx);
await ctx.route(/^https:\/\/[a-z]+\.roblox\.com\/(?!users\/\d+\/profile)/, (r) => {
  const u = new URL(r.request().url());
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (/\/avatar\/users\/\d+\/outfits/.test(u.pathname)) { outfitCalls++; return json(r, { data: [{ id: 5, name: "Fit", isEditable: true, outfitType: "Avatar" }, { id: 6, name: "Second fit", isEditable: true, outfitType: "Avatar" }], paginationToken: "" }); }
  if (/\/v1\/users\/\d+\/avatar$/.test(u.pathname)) return json(r, { assets: worn, bodyColors: {}, scales: {}, playerAvatarType: "R15" });
  if (/catalog\/items\/details/.test(u.pathname)) return json(r, { data: [] });
  if (u.hostname.startsWith("thumbnails.")) return json(r, { data: (u.searchParams.get("assetIds") ?? u.searchParams.get("userOutfitIds") ?? u.searchParams.get("userIds") ?? "").split(",").filter(Boolean).map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: PX })) });
  return json(r, {}, 404);
});
// Roblox's "..." button and its menu (rendered only while open), as a stand-in.
const addMenu = (page) => page.evaluate(() => {
  const b = document.createElement("button"); b.id = "user-profile-header-contextual-menu-button"; b.textContent = "...";
  b.onclick = () => { if (document.getElementById("menu")) return; const m = document.createElement("div"); m.id = "menu"; m.setAttribute("role", "menu");
    m.innerHTML = '<div role="group"><a role="menuitem" class="foundation-web-menu-item text-body-large padding-x-large" href="#">Block</a><a role="menuitem" class="foundation-web-menu-item text-body-large padding-x-large" href="#">Report</a></div>';
    document.body.append(m); };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.getElementById("menu")?.remove(); });
  document.body.prepend(b);
});
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
  const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
  await closeWelcome(ctx);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const scripts = new Set(); page.on("request", (r) => { if (r.url().startsWith("chrome-extension://")) scripts.add(r.url().split("/").pop()); });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-wear .rx-wr-acts [data-rx=view-outfits]", { timeout: 15000 }).catch(() => {});
  const b = await page.evaluate(() => {
    const btn = document.querySelector("#rx-wear .rx-wr-acts [data-rx=view-outfits]"); if (!btn) return null;
    const head = btn.closest(".rx-wr-head"), h2 = head.querySelector("h2").getBoundingClientRect(), r = btn.getBoundingClientRect();
    return { right: Math.round(head.getBoundingClientRect().right - btn.parentElement.lastElementChild.getBoundingClientRect().right) /* Copy outfit (profile.copyOutfit) may follow it */, overlap: r.left < h2.right };
  });
  if (b) b.named = await page.locator("#rx-wear [data-rx=view-outfits]").getByRole("button", { name: "View outfits", exact: true }).isVisible();
  check("button in the Currently Wearing header, right side, no overlap", b?.named && b.right <= 1 && b.right >= -12 /* a quiet button's text, not its box, ends at the edge */ && !b.overlap, JSON.stringify(b));
  check("nothing loaded before the click", outfitCalls === 0 && !scripts.has("avatar-gallery.js"));
  let win, cards, focusIn;
  // the window is the kit's, in an open shadow root of a --test build: locators see into it, document.querySelector does not
  await step("the window is the kit's, in an open shadow root of a --test build: loc", async () => {
  win = page.locator("dialog", { has: page.locator("[data-rx=outfits-dialog]") }), cards = win.locator("button.tile[data-id]");
  focusIn = () => page.evaluate(() => { let a = document.activeElement; const way = []; while (a) { way.push(a.tagName); if (a.matches("dialog, dialog *")) return true; a = a.shadowRoot?.activeElement; } return way.join(" > "); });
  });
  // a press opens the window
  await step("a press opens the window", async () => {
  await press(page.locator("[data-rx=view-outfits]"));
  await cards.first().waitFor({ timeout: 10000 }).catch(() => {});
  const d = { cards: await cards.count(), title: await win.getByRole("heading", { level: 2 }).first().textContent().catch(() => null), focus: await focusIn() };
  check("click opens the Outfits dialog with the outfits (lazy module)", d.cards === 2 && d.title === "View outfits" && scripts.has("avatar-gallery.js") && outfitCalls >= 1, JSON.stringify(d));
  check("focus moves into the dialog, and Close is there", d.focus === true && await win.getByRole("button", { name: "Close", exact: true }).isVisible(), String(d.focus));
  await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, "viewoutfits-dialog.png") });
  await page.keyboard.press("Escape");
  await win.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  check("Escape closes it", await win.count() === 0);
  });

  // Roblox's own menu
  await step("Roblox's own menu", async () => {
  await addMenu(page);
  await page.click("#user-profile-header-contextual-menu-button");
  await page.waitForSelector("[data-rx=vo-item]", { timeout: 4000 }).catch(() => {}); await page.waitForSelector("[data-rx=co-item]", { timeout: 4000 }).catch(() => {});
  const mi = await page.evaluate(() => { const i = document.querySelector("[data-rx=vo-item]"); return i && { text: i.textContent, role: i.getAttribute("role"), cls: i.className, last: i.parentElement.lastElementChild === i || i.nextElementSibling?.dataset.rx === "co-item" }; });
  check("'...' menu gets a View outfits item with Roblox's item classes", mi && mi.text === "View outfits" && mi.role === "menuitem" && mi.cls.includes("foundation-web-menu-item") && mi.last, JSON.stringify(mi));
  await page.click("[data-rx=vo-item]");
  await cards.first().waitFor({ timeout: 8000 }).catch(() => {});
  check("menu item opens the dialog and Roblox's menu closes", await win.count() === 1 && await cards.count() === 2 && !(await page.$("#menu")));
  await page.waitForTimeout(500); await page.mouse.click(5, 5); // in its first 0.4 s a window stays: that press was meant for what opened it
  await win.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  check("clicking the backdrop closes it", await win.count() === 0);
  });

  // Currently Wearing switched off: the button follows Roblox's own heading
  await step("Currently Wearing switched off: the button follows Roblox's own headin", async () => {
  await setSettings({ "profile.wearing": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".profile-currently-wearing h2 + [data-rx=view-outfits]", { timeout: 10000 }).catch(() => {});
  check("without ROXTRA's Currently Wearing: button right after Roblox's heading", !!(await page.$(".profile-currently-wearing h2 + [data-rx=view-outfits]")));
  });
  // the setting off
  await step("the setting off", async () => {
  await setSettings({ "profile.wearing": true, "profile.viewOutfits": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-wear", { timeout: 10000 });
  await addMenu(page); await page.click("#user-profile-header-contextual-menu-button"); await page.waitForTimeout(600);
  check("setting off: no button, no menu item", !(await page.$("[data-rx=view-outfits]")) && !(await page.$("[data-rx=vo-item]")));
  });
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
