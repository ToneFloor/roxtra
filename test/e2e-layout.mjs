// Layout editor + retro touches. Real logged-out roblox.com/charts (one load) for the top bar and header;
// the logged-in sidebar is a mock injected into Roblox's real #left-navigation-container.
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, deepPages, press, settled, soon } from "../next/test/look/page.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 820 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx); await deepPages(ctx);
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const setLayout = (v) => sw.evaluate(async (v) => chrome.storage.local.set({ "roxtra.layout": v }), v);
const getLayout = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.layout"))["roxtra.layout"]);
// Mirrors the real logged-in sidebar (docs/port/specs/live-selectors.md): utility classes, absolute hrefs,
// relative profile row first, "/users/profile" and "/plus" each twice. Inline flex = Roblox's computed style.
const R = "https://www.roblox.com";
const SIDEBAR = `<div class="left-nav" style="position:fixed;top:60px;left:0;width:180px;background:var(--color-surface-100,#fff);z-index:5;padding:6px"><div><div><div><nav>
<ul class="flex flex-col gap-small" style="display:flex;flex-direction:column;gap:6px;list-style:none;margin:0;padding:0">${[["/users/profile", "Me"], [R + "/home", "Home"], [R + "/users/profile", "Profile"],
  [R + "/my/messages/#!/inbox", "Messages"], [R + "/users/friends", "Friends"], [R + "/my/avatar", "Avatar"], [R + "/users/inventory", "Inventory"], [R + "/trades", "Trade"],
  [R + "/communities", "Communities"], [R + "/plus", "Plus"], ["https://blog.roblox.com/", "Blog"], [R + "/giftcards-us", "Gift Cards"], ["/plus", "Get Plus"]]
  .map(([u, t]) => `<li><a class="flex items-center gap-small padding-small radius-medium text-body-medium" href="${u}"><span>${t}</span></a></li>`).join("")}
</ul></nav></div></div></div></div>`;
try {
  const page = await ctx.newPage();
  await page.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#header ul.rbx-navbar > li", { timeout: 20000 });
  // Logged out there is no gear menu: a stand-in with Roblox's shape (button#navbar-settings + a Radix-style menu that exists only while open)
  await page.evaluate(() => {
    const nav = document.createElement("div"); nav.id = "navbar-settings"; nav.style.cssText = "position:fixed;right:8px;top:70px;z-index:9000";
    const btn = document.createElement("button"); btn.setAttribute("aria-controls", "radix-9"); btn.setAttribute("data-state", "closed"); btn.textContent = "\u2699"; nav.append(btn); document.body.append(nav);
    let w = null;
    btn.addEventListener("click", () => { if (w) { w.remove(); w = null; btn.setAttribute("data-state", "closed"); return; }
      setTimeout(() => { w = document.createElement("div"); w.style.cssText = "position:fixed;right:8px;top:100px;z-index:9000;background:#fff";
        w.innerHTML = '<div id="radix-9" role="dialog"><div role="menu"><a role="menuitem" href="https://www.roblox.com/my/account"><span>Settings</span></a><a role="menuitem" href="https://www.roblox.com/help"><span>Help</span></a></div></div>';
        document.body.append(w); btn.setAttribute("data-state", "open"); }, 40); });
  });
  const menuItems = () => page.$$eval("#radix-9 [role=menuitem]", (a) => a.map((x) => x.textContent.trim()));
  let gearItems = [];
  const lay = page.locator("#rx-lay"), tab = (name) => lay.getByRole("tab", { name, exact: true }), show = (name) => lay.getByRole("switch", { name: `Show ${name}`, exact: true });
  const css = (id) => page.evaluate((i) => document.getElementById(i)?.textContent ?? "", id);
  const openEditor = async () => { await page.click("#navbar-settings button"); await page.waitForSelector("#radix-9 [data-rx-gear-layout]", { timeout: 4000 }); gearItems = await menuItems();
    await page.click("#radix-9 [data-rx-gear-layout]"); await tab("Sidebar").waitFor({ timeout: 8000 }); await settled(tab("Sidebar")); };
  check("no floating Layout pill on the page", (await page.locator(".rx-lay-btn").count()) === 0 && (await page.locator("#rx-lay").count()) === 0);
  const headerBg = () => page.evaluate(() => getComputedStyle(document.querySelector("#header.rbx-header")).backgroundColor);
  const before = await headerBg();
  const styles = [await css("roxtra-layout-topbar"), await css("roxtra-layout-sidebar")], global = await css("roxtra-global"); // the retro touches live in the one appearance sheet now
  check("defaults inject no layout/retro CSS", styles.every((s) => s === "") && !/#0074bd|1px solid rgba\(0,0,0,\.35\)|min-height:0!important/i.test(global), JSON.stringify([...styles.map((s) => s.length), global.length]));

  // Which retro selectors match anything on this real logged-out page (for the report)
  const matchInfo = await page.evaluate(() => Object.fromEntries(Object.entries({
    header: "#header.rbx-header", navLinks: "#header .rbx-navbar>li>a", rightNav: "#header .rbx-navbar-right a", buttons: ".btn-primary-md,.btn-secondary-md,.btn-control-md,.btn-cta-md,.btn-growth-md,.foundation-web-button",
    cards: ".game-card-thumb-container,.thumbnail-2d-container,.card", radiusUtil: "[class*='radius-']", containerHeader: ".container-header", grid: ".game-carousel,.game-grid",
  }).map(([k, s]) => [k, document.querySelectorAll(s).length])));
  console.log("    retro selector matches on /charts:", JSON.stringify(matchInfo));

  // ── Top bar via the editor UI (moved with the keyboard) ──
  const topX = () => page.evaluate(() => [...document.querySelector("#header ul.rbx-navbar").children].filter((li) => getComputedStyle(li).display !== "none")
    .sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((li) => li.textContent.trim()));
  const orig = await topX();
  await openEditor();
  check("gear menu: Layout item is present and after Settings (real menu has more items)", gearItems.includes("Settings") && gearItems.includes("Layout") && gearItems.indexOf("Layout") > gearItems.indexOf("Settings"), JSON.stringify(gearItems));
  await press(tab("Top bar"));
  const grip = lay.getByRole("button", { name: "Move Marketplace", exact: true });
  await grip.waitFor(); await settled(grip); await grip.focus(); for (const key of ["Space", "ArrowUp", "Space"]) { await page.keyboard.press(key); await page.waitForTimeout(150); }
  let now = await soon(topX, (l) => l[0] === "Marketplace");
  check("Marketplace moved before Charts (visual order)", now[0] === "Marketplace" && now[1] === "Charts", JSON.stringify(orig) + " -> " + JSON.stringify(now));
  check("focus stays on the moved control", await grip.evaluate((el) => el.getRootNode().activeElement === el));
  await press(show("Create"));
  now = await soon(topX, (l) => !l.includes("Create"));
  check("Create hidden", !now.includes("Create"), JSON.stringify(now));
  const nodesMoved = await page.evaluate(() => [...document.querySelector("#header ul.rbx-navbar").children].map((li) => li.textContent.trim()).slice(0, 2).join(","));
  check("Roblox DOM nodes not moved", nodesMoved === "Charts,Marketplace", nodesMoved);

  // javascript: link refused in the UI
  await press(lay.getByRole("button", { name: "Add your own link" }));
  const linkName = lay.getByLabel("Link name"), linkUrl = lay.getByLabel("Link address"), addLink = lay.getByRole("button", { name: "Add link", exact: true });
  await linkName.waitFor(); await settled(linkName);
  await linkName.fill("Evil"); await linkUrl.fill("javascript:alert(1)"); await press(addLink);
  const err = await soon(() => lay.getByRole("alert").allTextContents().then((l) => l.join(" ")), (t) => /https/i.test(t));
  check("javascript: link refused with message", /only https/i.test(err) && !(await getLayout()).topbar.links.length, err);
  await linkUrl.fill("/trades"); await linkName.fill("Trades"); await press(addLink);
  await page.waitForSelector("#header ul.rbx-navbar > li[data-rx-custom] a[href='/trades']", { timeout: 5000 });
  now = await soon(topX, (l) => l[l.length - 1] === "Trades");
  check("custom top-bar link shown last", now[now.length - 1] === "Trades", JSON.stringify(now));

  // ── Sidebar: stored config incl. a smuggled javascript: link, then mock list appears ──
  await setLayout({ ...(await getLayout()), sidebar: { order: ["/trades", "/home", "/gone", "custom:1", "/plus#2"], hidden: ["/my/avatar", "/plus"],
    links: [{ key: "custom:1", label: "Create hub", url: "https://create.roblox.com/" }, { key: "custom:2", label: "XSS", url: "javascript:alert(1)" }] } });
  await setSettings({ "retro.header": true, "theme.roundness": "square", "theme.font": "verdana" }); // square corners and Verdana now live in the theme selects
  await page.waitForTimeout(300);
  await page.evaluate((html) => document.getElementById("left-navigation-container").insertAdjacentHTML("beforeend", html), SIDEBAR);
  const SIDE = ["Me", "Trade", "Home", "Create hub", "Get Plus", "Profile", "Messages", "Friends", "Inventory", "Communities", "Blog", "Gift Cards"];
  const side = await soon(() => page.evaluate(() => [...document.querySelectorAll("#left-navigation-container nav > ul > li")].filter((li) => getComputedStyle(li).display !== "none")
    .sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y).map((li) => li.textContent.trim())), (l) => JSON.stringify(l) === JSON.stringify(SIDE));
  check("sidebar order: profile row pinned, saved first (absolute hrefs matched), 2nd Plus distinct, new live after", JSON.stringify(side) === JSON.stringify(SIDE), JSON.stringify(side));
  const hiddenNow = await page.evaluate(() => [...document.querySelectorAll("#left-navigation-container nav > ul > li")].filter((li) => getComputedStyle(li).display === "none").map((li) => li.textContent.trim()));
  check("hiding '/plus' hides only the first Plus row and Avatar", JSON.stringify(hiddenNow) === JSON.stringify(["Avatar", "Plus"]), JSON.stringify(hiddenNow));
  await press(tab("Sidebar"));
  const rows = await soon(() => lay.locator("[data-key] > b").allTextContents().then((l) => l.map((t) => t.trim())), (l) => l.includes("Profile"));
  check("editor lists both Profile rows? no: pinned 'Me' row not editable", !rows.includes("Me") && rows.includes("Profile") && rows.filter((r) => /Plus/.test(r)).length === 2, JSON.stringify(rows));
  check("no javascript: href anywhere in the page", await page.evaluate(() => ![...document.querySelectorAll("a[href]")].some((a) => /^\s*javascript:/i.test(a.getAttribute("href")) && a.closest("[data-rx-custom]"))));
  const bg = await soon(headerBg, (c) => c === "rgb(0, 116, 189)");
  check("retro header blue", bg === "rgb(0, 116, 189)", `${before} -> ${bg}`);
  await page.screenshot({ path: path.join(OUT, "layout.png") });
  check("Square corners and Verdana font apply from the theme selects", await page.evaluate(() => /Verdana/.test(getComputedStyle(document.body).fontFamily) && /--rx-radius:\s*0/.test(document.getElementById("roxtra-global")?.textContent ?? "")));
  await setSettings({ "retro.header": false, "theme.roundness": "default", "theme.font": "default" });
  check("retro off restores Roblox header", (await soon(headerBg, (c) => c === before)) === before, await headerBg());
  // layout.editor off: no gear item, and the open panel's holder goes away
  await setSettings({ "layout.editor": false });
  await page.waitForFunction(() => !document.getElementById("rx-lay"), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  if (!(await page.locator("#radix-9").count())) await page.click("#navbar-settings button"); // pressing it again would close it
  await page.waitForSelector("#radix-9 [role=menuitem]", { timeout: 3000 }); await page.waitForTimeout(600);
  const offItems = await menuItems();
  check("layout.editor off: no Layout gear item (Settings still there), no panel", offItems.includes("Settings") && !offItems.includes("Layout") && (await page.locator("#rx-lay").count()) === 0, JSON.stringify(offItems));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
