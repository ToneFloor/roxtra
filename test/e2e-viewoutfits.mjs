// "View outfits" on profiles (profile.viewOutfits): the button in the Currently Wearing header, the item in the "..." menu, the dialog.
// Stand-in profile (fixtures/profile.mjs, live structure 2026-12-15); the "..." menu is a stand-in with Roblox's role=menu/menuitem shape.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { routeProfiles } from "./fixtures/profile.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-vo-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const PX = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const worn = [{ id: 1000, name: "Hat", assetType: { id: 8, name: "Hat" } }];
let outfitCalls = 0;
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
  for (let i = 0; i < 50 && !ctx.pages().some((p) => p.url().startsWith("chrome-extension:")); i++) await new Promise((r) => setTimeout(r, 100));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const scripts = new Set(); page.on("request", (r) => { if (r.url().startsWith("chrome-extension://")) scripts.add(r.url().split("/").pop()); });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-wear .rx-wr-head [data-rx=view-outfits]", { timeout: 15000 }).catch(() => {});
  const b = await page.evaluate(() => {
    const btn = document.querySelector("#rx-wear .rx-wr-head [data-rx=view-outfits]"); if (!btn) return null;
    const h2 = btn.parentElement.querySelector("h2").getBoundingClientRect(), r = btn.getBoundingClientRect();
    return { text: btn.textContent, right: Math.round(btn.parentElement.getBoundingClientRect().right - btn.parentElement.lastElementChild.getBoundingClientRect().right) /* Copy outfit (profile.copyOutfit) may follow it */, overlap: r.left < h2.right, cls: btn.className };
  });
  check("button in the Currently Wearing header, right side, no overlap", b && b.text === "View outfits" && b.right <= 1 && !b.overlap && b.cls.includes("btn-control-xs"), JSON.stringify(b));
  check("nothing loaded before the click", outfitCalls === 0 && !scripts.has("viewoutfits-ui.js"));
  await page.click("[data-rx=view-outfits]");
  await page.waitForSelector("[data-rx=outfits-dialog] .rx-ocard", { timeout: 10000 }).catch(() => {});
  const d = await page.evaluate(() => ({ cards: document.querySelectorAll("[data-rx=outfits-dialog] .rx-ocard").length, title: document.querySelector("[data-rx=outfits-dialog] h2")?.textContent, focus: document.activeElement?.getAttribute("aria-label") }));
  check("click opens the Outfits dialog with the outfits (lazy module)", d.cards === 2 && d.title === "Outfits" && scripts.has("viewoutfits-ui.js") && outfitCalls >= 1, JSON.stringify(d));
  check("focus moves to the dialog's Close", d.focus === "Close");
  await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, "viewoutfits-dialog.png") });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-rx=outfits-dialog]"), null, { timeout: 3000 }).catch(() => {});
  check("Escape closes it", !(await page.$("[data-rx=outfits-dialog]")));

  await addMenu(page);
  await page.click("#user-profile-header-contextual-menu-button");
  await page.waitForSelector("[data-rx=vo-item]", { timeout: 4000 }).catch(() => {});
  const mi = await page.evaluate(() => { const i = document.querySelector("[data-rx=vo-item]"); return i && { text: i.textContent, role: i.getAttribute("role"), cls: i.className, last: i.parentElement.lastElementChild === i || i.nextElementSibling?.dataset.rx === "co-item" }; });
  check("'...' menu gets a View outfits item with Roblox's item classes", mi && mi.text === "View outfits" && mi.role === "menuitem" && mi.cls.includes("foundation-web-menu-item") && mi.last, JSON.stringify(mi));
  await page.click("[data-rx=vo-item]");
  await page.waitForSelector("[data-rx=outfits-dialog] .rx-ocard", { timeout: 8000 }).catch(() => {});
  check("menu item opens the dialog and Roblox's menu closes", !!(await page.$("[data-rx=outfits-dialog]")) && !(await page.$("#menu")));
  await page.click("[data-rx=outfits-dialog]", { position: { x: 5, y: 5 } });
  await page.waitForTimeout(400);
  check("clicking the backdrop closes it", !(await page.$("[data-rx=outfits-dialog]")));

  // Currently Wearing switched off: the button follows Roblox's own heading
  await setSettings({ "profile.wearing": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".profile-currently-wearing h2 + [data-rx=view-outfits]", { timeout: 10000 }).catch(() => {});
  check("without ROXTRA's Currently Wearing: button right after Roblox's heading", !!(await page.$(".profile-currently-wearing h2 + [data-rx=view-outfits]")));
  await setSettings({ "profile.wearing": true, "profile.viewOutfits": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-wear", { timeout: 10000 });
  await addMenu(page); await page.click("#user-profile-header-contextual-menu-button"); await page.waitForTimeout(600);
  check("setting off: no button, no menu item", !(await page.$("[data-rx=view-outfits]")) && !(await page.$("[data-rx=vo-item]")));
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
