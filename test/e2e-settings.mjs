import { chromium } from "playwright";
import * as esbuild from "esbuild";
const reg = await esbuild.build({ entryPoints: ["src/shared/settings.ts"], bundle: true, format: "esm", write: false });
const { OPTIONS } = await import("data:text/javascript;base64," + Buffer.from(reg.outputFiles[0].text).toString("base64"));
const EXPECTED_ROWS = OPTIONS.length;
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-prof-"));
const ctx = await chromium.launchPersistentContext(userDir, { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;

  // Options page: renders from registry, click-through saves to storage
  const opt = await ctx.newPage(); const errs = []; opt.on("pageerror", e => errs.push(e.message));
  await opt.goto(`chrome-extension://${id}/options/options.html`);
  await opt.waitForSelector("section .row");
  const rows = await opt.locator(".row").count();
  check("options page renders every setting", rows === EXPECTED_ROWS && rows > 0, `rows=${rows} expected=${EXPECTED_ROWS}`);
  await opt.screenshot({ path: path.join(OUT, "options.png"), fullPage: false });
  // flip AMOLED + accent + reduce motion via the real controls
  await opt.locator(".row", { hasText: "AMOLED black" }).locator("input").evaluate(i => i.click());
  await opt.locator(".row", { hasText: "Custom accent color" }).locator("input").evaluate(i => i.click());
  // ui.smoothMotion (added later) mentions "Reduce animations" in its description, so a text filter matches 2 rows; target the switch by setting id.
  await opt.locator('input[aria-labelledby="l-perf.reduceMotion"]').evaluate(i => i.click());
  await opt.locator(".row", { hasText: "Corner roundness" }).locator("select").selectOption("round");
  await opt.waitForTimeout(500);
  const stored = await opt.evaluate(() => chrome.storage.local.get("roxtra.settings"));
  const s = stored["roxtra.settings"];
  check("settings persisted", s["theme.amoled"] === true && s["theme.accentOn"] === true && s["perf.reduceMotion"] === true && s["theme.roundness"] === "round", JSON.stringify(s));
  check("options page has no errors", errs.length === 0, errs.join("|"));

  // Apply on a real Roblox page
  const page = await ctx.newPage();
  await page.goto("https://www.roblox.com/users/1/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#roxtra-global", { state: "attached", timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { document.body.classList.remove("light-theme"); document.body.classList.add("dark-theme"); });
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => {
    const cs = getComputedStyle(document.body);
    return { bg: cs.backgroundColor, surface0: cs.getPropertyValue("--color-surface-0").trim(), accent: cs.getPropertyValue("--color-system-emphasis").trim(),
      anim: getComputedStyle(document.querySelector(".btn-primary-md, button")).transitionDuration };
  });
  console.log("   ", JSON.stringify(st));
  check("AMOLED: black background in dark theme", st.bg === "rgb(0, 0, 0)" && st.surface0 === "#000");
  check("accent color applied", st.accent === "#7c5cff");
  await page.screenshot({ path: path.join(OUT, "themed-profile.png") });

  // Live update without reload: turn accent off through storage
  await opt.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...g["roxtra.settings"], "theme.accentOn": false, "theme.amoled": false } }); });
  await page.waitForTimeout(600);
  const after = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--color-system-emphasis").trim());
  check("settings update live without reload", after !== "#7c5cff", after);

  // Disabling peek must detach the listener (no card on hover)
  await opt.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...g["roxtra.settings"], "peek.enabled": false } }); });
  await page.waitForTimeout(400);
  await page.evaluate(() => { const a = document.createElement("a"); a.href = "/users/1/profile"; a.id = "t"; a.textContent = "x"; a.style.cssText = "position:fixed;top:100px;left:50px;z-index:9999;background:#fff"; document.body.append(a); });
  await page.hover("#t"); await page.waitForTimeout(900);
  check("peek disabled → no card", await page.evaluate(() => !document.querySelector("#rx-peek.rx-show")));

  // ───────────── New options app: welcome, search, nesting, presets, reset group, export/import, keyboard, a11y, About ─────────────
  const RISKY = OPTIONS.filter((o) => o.risk && o.type === "toggle"), ACTS = RISKY.filter((o) => o.risk === "acts-on-account"), BGD = RISKY.filter((o) => o.risk === "background");
  const o2 = await ctx.newPage(); const errs2 = [];
  o2.on("pageerror", (e) => errs2.push(e.message)); o2.on("console", (m) => { if (m.type() === "error") errs2.push(m.text()); });
  o2.on("dialog", (d) => d.accept());
  await o2.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await o2.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
  const url2 = `chrome-extension://${id}/options/options.html`;
  const getS = () => o2.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
  const putS = (p) => o2.evaluate(async (p) => { const g = (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {}; await chrome.storage.local.set({ "roxtra.settings": { ...g, ...p } }); }, p);
  const visibleRows = () => o2.evaluate(() => [...document.querySelectorAll(".row")].filter((r) => r.offsetParent !== null).length);
  const swc = (label) => o2.getByRole("switch", { name: label, exact: true });
  const T0 = Date.now();
  await o2.goto(url2); await o2.waitForSelector("#shell.ready");
  const buildMs = await o2.evaluate(() => performance.now());
  await o2.click("#reset"); await o2.waitForTimeout(300);
  check("first run: welcome card with 6 headline features", await o2.locator("#welcome .tile").count() === 6);
  check("renders every setting exactly once", await o2.locator(".row").count() === EXPECTED_ROWS);
  check("every setting has a visible one-line description", await o2.evaluate(() => [...document.querySelectorAll(".row")].every((r) => (r.querySelector(".short")?.textContent ?? "").length > 3)));
  check("sidebar lists groups with counts", await o2.locator("#nav .nv .ct").count() >= 17 && (await o2.locator("#nav .nv .ct").first().textContent()) === String(OPTIONS.filter((o) => o.group === "Avatar").length));
  check("badges: account-acting and background options are marked", await o2.locator(".badge.risk").count() === ACTS.length && await o2.locator(".badge.bgd").count() === BGD.length, `${await o2.locator(".badge.risk").count()}/${ACTS.length} ${await o2.locator(".badge.bgd").count()}/${BGD.length}`);
  check("risk badge text", (await o2.locator(".badge.risk").first().textContent()).includes("Acts on your account: asks before doing anything") && (await o2.locator(".badge.bgd").first().textContent()).includes("Runs in the background"));
  check("header links to Playtime and Activity still work", await o2.locator("#playtime-link").getAttribute("href") === "playtime.html" && await o2.locator("#activity-link").getAttribute("href") === "activity.html");
  await o2.screenshot({ path: path.join(OUT, "options-light.png") });
  await o2.emulateMedia({ colorScheme: "dark" }); await o2.waitForTimeout(400); await o2.screenshot({ path: path.join(OUT, "options-dark.png") }); await o2.emulateMedia({ colorScheme: "light" });

  // welcome button turns a feature on and the state shows
  await o2.locator("#welcome .tile", { hasText: "Black theme" }).locator("button").click(); await o2.waitForTimeout(250);
  check("welcome button turns the feature on", (await getS())["theme.amoled"] === true && (await o2.locator("#welcome .tile", { hasText: "Black theme" }).locator("button").textContent()).includes("On"));
  await o2.click("#welcome >> text=Got it, hide this"); await o2.reload(); await o2.waitForSelector("#shell.ready");
  check("welcome stays hidden after dismissing", await o2.locator("#welcome").count() === 0);

  // search
  await o2.fill("#q", ""); await o2.waitForTimeout(100);
  const nAll = await visibleRows();
  await o2.fill("#q", "hover"); await o2.waitForTimeout(100);
  const nHover = await visibleRows();
  // compare with the full list rather than a fixed number, so new hover options (e.g. tile buttons) don't break it
  check("search narrows the list and highlights", nHover > 0 && nHover * 4 < nAll && await o2.locator("mark").count() > 0 && await o2.locator('.row[data-id="peek.enabled"]').isVisible(), `visible=${nHover} of ${nAll}`);
  await o2.fill("#q", "zzzqqq"); await o2.waitForTimeout(100);
  check("search with no match shows the empty state", await o2.locator(".empty").isVisible() && (await o2.locator(".empty").textContent()).includes("No settings match") && await visibleRows() === 0);
  await o2.screenshot({ path: path.join(OUT, "options-noresults.png") });
  await o2.locator(".empty button").click();
  check("clear search restores everything", await o2.inputValue("#q") === "" && await visibleRows() === EXPECTED_ROWS);
  await o2.fill("#q", "night"); await o2.waitForTimeout(100);
  check("search finds by everyday keyword (night -> black theme)", await o2.locator('.row[data-id="theme.amoled"]').isVisible());
  await o2.fill("#q", "decline flagged"); await o2.waitForTimeout(100);
  check("search shows a child with its parent for context", await o2.locator('.row[data-id="trades.live"]').isVisible() && await o2.locator('.row[data-id="trades.insights"].ctx').isVisible());
  await o2.screenshot({ path: path.join(OUT, "options-search.png") });
  await o2.fill("#q", "hov"); await o2.keyboard.press("Escape"); check("Escape clears the search", await o2.inputValue("#q") === "");
  await o2.keyboard.press("Tab"); await o2.locator("body").click({ position: { x: 5, y: 5 } }); await o2.keyboard.press("/");
  check("pressing / focuses search", await o2.evaluate(() => document.activeElement?.id === "q"));
  await o2.fill("#q", ""); await o2.waitForTimeout(80);

  // nesting: child controls disabled while the parent is off
  const peekOn = swc("Hover preview on players");
  check("nested option enabled while parent is on", await o2.locator('.row[data-id="peek.delay"] input').isEnabled());
  await peekOn.focus(); await o2.keyboard.press("Space"); await o2.waitForTimeout(150);
  check("keyboard Space toggles a switch and saves", (await getS())["peek.enabled"] === false && await peekOn.isChecked() === false);
  check("child disabled when parent toggled off", await o2.locator('.row[data-id="peek.delay"] input').isDisabled() && await o2.locator('.row[data-id="peek.outfits"] input').isDisabled() && await o2.locator('.row[data-id="peek.delay"].off').count() === 1);
  check("switch has a visible focus ring", await o2.evaluate(() => { const i = document.querySelector('[data-id="peek.enabled"] input'); const t = i.nextElementSibling; return getComputedStyle(t).outlineStyle !== "none" && i.matches(":focus-visible"); }));
  await o2.keyboard.press("Space"); await o2.waitForTimeout(150);
  check("toggling the parent back on re-enables the child", await o2.locator('.row[data-id="peek.delay"] input').isEnabled() && (await getS())["peek.enabled"] === true);
  await o2.locator('.row[data-id="profile.wearing"] input').evaluate((i) => i.click()); await o2.waitForTimeout(100);
  check("grandchild disabled when grandparent off", await o2.locator('.row[data-id="outfits.cost"] input').isDisabled() && await o2.locator('.row[data-id="profile.prices"] input').isDisabled());
  await o2.locator('.row[data-id="profile.wearing"] input').evaluate((i) => i.click());
  check("select-valued parent: Streamer custom parts disabled unless preset is Custom", await o2.locator('.row[data-id="streamer.p.robux"] input').isDisabled());
  await o2.locator('.row[data-id="streamer.preset"] select').selectOption("custom"); await o2.waitForTimeout(100);
  check("...and enabled after choosing Custom", await o2.locator('.row[data-id="streamer.p.robux"] input').isEnabled());
  await o2.locator('.row[data-id="streamer.preset"] select').selectOption("off");

  // presets never turn on risky options
  const risky = Object.fromEntries(RISKY.map((o) => [o.id, true]));
  const otherRisks = RISKY.filter((o) => o.id !== "accounts.enabled");
  await putS(risky);
  // the storage event reaches the page asynchronously (Brave under load took longer than a fixed 150 ms): wait for it, at most 3 s
  const t0 = Date.now();
  await o2.waitForFunction(() => document.querySelector('.row[data-id="trades.live"] input')?.checked, null, { timeout: 3000 }).catch(() => {});
  check("watch: changes from storage show up", await o2.locator('.row[data-id="trades.live"] input').isChecked(), `${Date.now() - t0} ms`);
  for (const [btn, name] of [["#preset-recommended", "Recommended"], ["#preset-minimal", "Minimal"]]) {
    await putS(risky); await o2.waitForTimeout(100);
    await o2.click(btn); await o2.waitForTimeout(250);
    const s2 = await getS();
    check(`${name} preserves the enabled switcher`, s2["accounts.enabled"] === true);
    check(`${name} turns all other risky options off`, otherRisks.every((o) => s2[o.id] === false), otherRisks.filter((o) => s2[o.id] !== false).map((o) => o.id).join());
  }
  check("Minimal turned most things off", (await o2.locator('.row[data-id="trades.insights"] input').isChecked()) === false && await o2.locator('.row[data-id="search.enabled"] input').isChecked());
  await o2.screenshot({ path: path.join(OUT, "options-minimal.png") });
  await o2.locator("#toast button").click(); await o2.waitForTimeout(250);
  check("Undo on the preset toast restores the previous values", (await getS())["trades.live"] === true);
  await o2.click("#preset-recommended"); await o2.waitForTimeout(250);
  const sRec = await getS();
  check("Recommended: normal features on, hide banners on, switcher unchanged", sRec["trades.insights"] === true && sRec["ui.hideUpsells"] === true && sRec["accounts.enabled"] === true && otherRisks.every((o) => sRec[o.id] === false));

  // only show changed + reset group
  await o2.click("#reset"); await o2.waitForTimeout(250);
  await o2.locator('.row[data-id="theme.amoled"] input').evaluate((i) => i.click());
  await o2.locator('.row[data-id="perf.reduceMotion"] input').evaluate((i) => i.click()); await o2.waitForTimeout(250);
  await o2.check("#changed"); await o2.waitForTimeout(100);
  check("Only show changed lists just the changed settings", await visibleRows() === 2 && await o2.locator('.row[data-id="theme.amoled"]').isVisible(), `visible=${await visibleRows()}`);
  await o2.uncheck("#changed");
  const rg = o2.getByRole("button", { name: "Reset the Appearance group to its defaults" });
  check("Reset group enabled only where something changed", await rg.isEnabled() && await o2.getByRole("button", { name: "Reset the Layout group to its defaults" }).isDisabled());
  await rg.click(); await o2.waitForTimeout(250);
  const sg = await getS();
  check("Reset group resets that group only", sg["theme.amoled"] === false && sg["perf.reduceMotion"] === true);
  await o2.locator("#toast button").click(); await o2.waitForTimeout(200);
  check("Undo restores the group", (await getS())["theme.amoled"] === true);

  // collapse persists
  await o2.getByRole("button", { name: /^Appearance/ }).click();
  await o2.locator('.row[data-id="theme.amoled"]').waitFor({ state: "hidden", timeout: 3000 }); // the body animates shut, then turns visibility:hidden
  check("group collapses", await o2.locator('.row[data-id="theme.amoled"]').isHidden() && await o2.getByRole("button", { name: /^Appearance/ }).getAttribute("aria-expanded") === "false");
  await o2.reload(); await o2.waitForSelector("#shell.ready");
  check("collapsed state is remembered", await o2.locator('.row[data-id="theme.amoled"]').isHidden());
  await o2.getByRole("button", { name: /^Appearance/ }).click();

  // export / import round trip
  await o2.click("#reset"); await o2.waitForTimeout(200);
  await putS({ "peek.delay": 700, "theme.roundness": "round", "theme.amoled": true }); await o2.waitForTimeout(200);
  const [dl] = await Promise.all([o2.waitForEvent("download"), o2.click("#export")]);
  const expPath = path.join(userDir, "exp.json"); await dl.saveAs(expPath);
  const exported = JSON.parse(fs.readFileSync(expPath, "utf8"));
  check("export contains the settings", exported["peek.delay"] === 700 && exported["theme.roundness"] === "round" && Object.keys(exported).length >= EXPECTED_ROWS);
  await o2.click("#reset"); await o2.waitForTimeout(250);
  check("reset returns to defaults", (await getS())["peek.delay"] === undefined);
  await o2.setInputFiles("#file", expPath); await o2.waitForSelector("#imp[open]");
  await o2.waitForTimeout(250);
  const sI = await getS();
  check("import round-trip restores the settings", sI["peek.delay"] === 700 && sI["theme.roundness"] === "round" && sI["theme.amoled"] === true);
  check("import keeps the default switcher on without writing it", exported["accounts.enabled"] === true && !("accounts.enabled" in sI) && await o2.locator('.row[data-id="accounts.enabled"] input').isChecked());
  const summary = await o2.locator("#imp-body").textContent();
  check("import summary has no false warning", summary.includes("settings imported") && !summary.includes("were not turned on"));
  await o2.click("#imp-close");

  // hostile file: risky switches on, bad types, CSS
  await putS({ "accounts.enabled": false }); await o2.waitForTimeout(150);
  const evil = { ...Object.fromEntries(RISKY.map((o) => [o.id, true])), "peek.delay": "fast", "layout.width": 9999, "theme.roundness": "blob", "adv.customCss": ".rx-cancel{display:none}", "perf.reduceMotion": true };
  const evilPath = path.join(userDir, "evil.json"); fs.writeFileSync(evilPath, JSON.stringify(evil));
  const sBefore = await getS();
  await o2.setInputFiles("#file", evilPath); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250);
  const sE = await getS(); const body = await o2.locator("#imp-body").textContent();
  // a file never turns a risky option ON; the ones the owner wants on by default (Buy with its mandatory confirm, chat
  // Mark all read) keep whatever they were before the import (same rule as test/unit/settingsimport.test.mjs)
  // kept in sync with test/unit/settingsimport.test.mjs (profile.copyOutfit was owner-approved ON in the big settings merge; avatar.gridMulti/advanced/aved later)
  const ON_BY_OWNER = new Set(["accounts.enabled", "catalog.quickBuy", "chat.readAll", "profile.copyOutfit", "avatar.gridMulti", "avatar.advanced", "avatar.aved"]);
  const bad = RISKY.filter((o) => ON_BY_OWNER.has(o.id) ? sE[o.id] !== sBefore[o.id] : sE[o.id] !== false);
  check("import: risky options forced off (owner-default ones unchanged)", bad.length === 0, bad.map((o) => `${o.id}=${sE[o.id]}`).join());
  check("import: summary names what was not turned on", body.includes("were not turned on because they act on your account, run in the background or can start Roblox") && body.includes("Bulk unfriend") && body.includes("Turn them on yourself"));
  // M6 (security report 2026-12-19): a file cannot switch off a safety prompt or turn on what can start Roblox. Fails before the fix.
  await o2.click("#imp-close");
  await putS({ "games.psConfirm": true, "friends.confirmUnfriend": true, "queueJoin.enabled": false, "servers.joinMode": "roblox", "profile.copyOutfitCap": 1000 }); await o2.waitForTimeout(150);
  const weakPath = path.join(userDir, "weak.json");
  fs.writeFileSync(weakPath, JSON.stringify({ "games.psConfirm": false, "friends.confirmUnfriend": false, "queueJoin.enabled": true, "servers.joinMode": "random", "profile.copyOutfitCap": 50000, "buy.balanceAfter": false }));
  await o2.setInputFiles("#file", weakPath); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250);
  const sW = await getS(); const wBody = await o2.locator("#imp-body").textContent();
  check("M6: import keeps confirmations on, the Robux cap low, queue-to-join off and Play as Roblox's", sW["games.psConfirm"] === true && sW["friends.confirmUnfriend"] === true && sW["buy.balanceAfter"] !== false && sW["profile.copyOutfitCap"] === 1000 && sW["queueJoin.enabled"] === false && sW["servers.joinMode"] === "roblox", JSON.stringify(sW));
  check("M6: the summary says which safety prompts were kept and what was not turned on", /safety prompts were kept/.test(wBody) && wBody.includes("Ask before Unfriend on profiles") && wBody.includes("Queue to join on profiles"), wBody.slice(0, 300));
  await o2.click("#imp-close");
  await o2.setInputFiles("#file", evilPath); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250);
  check("import: bad values rejected, good values applied", sE["peek.delay"] === 700 && sE["layout.width"] === 100 && sE["theme.roundness"] === "round" && sE["perf.reduceMotion"] === true);
  check("import: CSS NOT applied, shown read-only with warning", !sE["adv.customCss"] && await o2.locator("#imp-body textarea[readonly]").inputValue() === ".rx-cancel{display:none}" && body.includes("can hide or move buttons") && await o2.locator("#imp-css").isVisible());
  await o2.screenshot({ path: path.join(OUT, "options-import.png") });
  await o2.click("#imp-css"); await o2.waitForTimeout(250);
  check("import: CSS applied only after the explicit button", (await getS())["adv.customCss"] === ".rx-cancel{display:none}");
  await o2.click("#imp-close");
  await o2.fill("#q", "custom CSS");
  await o2.fill('[data-id="adv.customCss"] textarea', "body{color:blue}");
  await o2.focus("#q");
  await o2.locator('[data-id="ui.hideAds"] input').evaluate((i) => i.click());
  await o2.waitForTimeout(600);
  check("a second setting change after blur keeps CSS edits", (await getS())["adv.customCss"] === "body{color:blue}");
  await o2.fill("#q", "");

  // About, a11y names, speed, layout shift, errors
  const ver = await o2.evaluate(() => chrome.runtime.getManifest().version);
  const about = await o2.locator("#about").textContent();
  check("About: version, licence, credits, private line", about.includes(ver) && about.includes("GPL-3.0") && about.includes("RoValra") && about.includes("RoGold") && about.includes("Private build: not for distribution"));
  check("switches have accessible names and the page has landmarks", await o2.getByRole("switch").count() >= 100 && await o2.evaluate(() => [...document.querySelectorAll("input[role=switch]")].every((i) => i.getAttribute("aria-labelledby") && document.getElementById(i.getAttribute("aria-labelledby"))?.textContent)));
  const filterMs = await o2.evaluate(async () => { const q = document.getElementById("q"); const t = performance.now(); q.value = "trade"; q.dispatchEvent(new Event("input")); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t; });
  const cls = await o2.evaluate(() => window.__cls);
  console.log(`    build ${Math.round(buildMs)} ms (to first paint of ${EXPECTED_ROWS} rows), filter ${Math.round(filterMs)} ms, layout-shift ${cls.toFixed(4)}, whole section ${Date.now() - T0} ms`);
  check("fast: page built and filtered without jank", buildMs < 1500 && filterMs < 200, `build=${Math.round(buildMs)} filter=${Math.round(filterMs)}`);
  check("no layout shift while loading", cls < 0.02, String(cls));
  await o2.fill("#q", "");
  await o2.setViewportSize({ width: 760, height: 900 }); await o2.waitForTimeout(150); await o2.screenshot({ path: path.join(OUT, "options-narrow.png") });
  check("no errors on the options page", errs2.length === 0, errs2.join(" | "));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); fs.rmSync(userDir, { recursive: true, force: true }); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
