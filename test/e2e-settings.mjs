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
  await opt.locator('[data-id="theme.amoled"] input').click();
  await opt.click("#nav-g-Home");
  await opt.getByRole("button", { name: "Appearance", exact: true }).click();
  await opt.locator('[data-id="theme.accentOn"] input').click();
  await opt.locator('[data-id="theme.roundness"] select').selectOption("round");
  async function reduceMotion(page) {
    await page.click("#nav-g-Search");
    await page.getByRole("button", { name: "Performance", exact: true }).click();
    await page.locator('[data-id="perf.reduceMotion"] input').click();
  }
  await reduceMotion(opt);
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

  // Settings navigation, search, nesting, presets, reset group, export/import, keyboard, a11y, About
  const RISKY = OPTIONS.filter((o) => o.risk && o.type === "toggle"), ACTS = RISKY.filter((o) => o.risk === "acts-on-account"), BGD = RISKY.filter((o) => o.risk === "background");
  const o2 = await ctx.newPage(); const errs2 = [];
  o2.on("pageerror", (e) => errs2.push(e.message)); o2.on("console", (m) => { if (m.type() === "error") errs2.push(m.text()); });
  o2.on("dialog", (d) => d.accept());
  await o2.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await o2.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
  const url2 = `chrome-extension://${id}/options/options.html`;
  const getS = () => o2.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
  const putS = (p) => o2.evaluate(async (p) => { const g = (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {}; await chrome.storage.local.set({ "roxtra.settings": { ...g, ...p } }); }, p);
  // waitForFunction treats an async predicate's Promise as truthy before storage has changed.
  async function waitForSave(id, value) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if ((await getS())[id] === value) return;
      await o2.waitForTimeout(25);
    }
    throw new Error("Setting did not save: " + id);
  }
  const visibleRows = () => o2.evaluate(() => [...document.querySelectorAll(".row")].filter((r) => r.offsetParent !== null).length);
  const swc = (label) => o2.getByRole("switch", { name: label, exact: true });
  const T0 = Date.now();
  await o2.goto(url2); await o2.waitForSelector("#shell.ready");
  const buildMs = await o2.evaluate(() => performance.now());
  // Measure each load before the scripted changes. Reload resets the page's observer.
  const loadShift = () => o2.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    return window.__cls;
  });
  const initialShift = await loadShift();
  await o2.click("#nav-manage-settings");
  await o2.click("#reset"); await o2.waitForTimeout(300);
  await o2.click("#nav-quick");
  const quickCount = await visibleRows();
  check("every Quick setting has a named switch", quickCount > 0 && await o2.getByRole("switch", { name: /\S/ }).count() === quickCount);
  check("reset clears the change count", await o2.locator("#nav-changed .ct").textContent() === "0");
  check("badges: account-acting and background options are marked", await o2.locator(".badge.risk").count() === ACTS.length && await o2.locator(".badge.bgd").count() === BGD.length, `${await o2.locator(".badge.risk").count()}/${ACTS.length} ${await o2.locator(".badge.bgd").count()}/${BGD.length}`);
  await o2.screenshot({ path: path.join(OUT, "options-light.png") });
  await o2.emulateMedia({ colorScheme: "dark" }); await o2.waitForTimeout(400); await o2.screenshot({ path: path.join(OUT, "options-dark.png") }); await o2.emulateMedia({ colorScheme: "light" });

  // The preview and its real controls come from one registry row, even after changing topics.
  await swc("Black background").click();
  await o2.click('[data-id="peek.enabled"] .disclosure');
  await o2.locator(".outfit .sample-footer").waitFor();
  await o2.waitForFunction(() => {
    const images = [...document.querySelectorAll(".outfit img")];
    return images.length === 9 && images.every(i => i.naturalWidth > 0);
  });
  const sample = await o2.locator(".outfit").boundingBox();
  const delay = await o2.locator('[data-id="peek.delay"]').boundingBox();
  check("the outfit example sits beside its controls", sample && delay && sample.x >= delay.x + delay.width && sample.y < delay.y + delay.height);
  await o2.locator('[data-id="peek.groups"]').hover();
  await o2.locator(".example-dock").getByText("Trail Club").waitFor();
  await o2.locator('[data-id="peek.enabled"] input').focus();
  check("keyboard focus changes the preview back to the player", await o2.locator(".outfit").isVisible());
  await o2.click('[data-id="peek.enabled"] .disclosure');
  await o2.click("#nav-g-Home");
  await o2.getByRole("button", { name: "Appearance", exact: true }).click();
  check("quick switch saves and reflects on the topic", (await getS())["theme.amoled"] === true && await swc("Black background").isChecked() && await o2.locator(".appearance.black").isVisible());
  await o2.reload(); await o2.waitForSelector("#shell.ready");
  const cls = Math.max(initialShift, await loadShift());
  check("the selected tab survives a reload", await o2.locator(".appearance").isVisible());
  await o2.click("#nav-quick");

  // search
  await o2.fill("#q", ""); await o2.waitForTimeout(100);
  const nAll = EXPECTED_ROWS;
  await o2.fill("#q", "hover"); await o2.waitForTimeout(100);
  const nHover = await visibleRows();
  // compare with the full list rather than a fixed number, so new hover options (e.g. tile buttons) don't break it
  check("search narrows the list and highlights", nHover > 0 && nHover * 4 < nAll && await o2.locator("mark").count() > 0 && await o2.locator('.row[data-id="peek.enabled"]').isVisible(), `visible=${nHover} of ${nAll}`);
  await o2.fill("#q", "zzzqqq"); await o2.waitForTimeout(100);
  check("search with no match shows the empty state", await o2.locator(".empty").isVisible() && (await o2.locator(".empty").textContent()).includes("No settings match") && await visibleRows() === 0);
  await o2.screenshot({ path: path.join(OUT, "options-noresults.png") });
  await o2.locator(".empty button").click();
  check("clear search restores Quick settings", await o2.inputValue("#q") === "" && await visibleRows() === quickCount);
  await o2.fill("#q", "Power Search");
  await o2.locator('[data-id="search.enabled"] mark').first().waitFor();
  await o2.press("#q", "Escape");
  check("clearing a matching search restores the current shortcut", await o2.locator('[data-id="search.enabled"] .short kbd').count() === 2);
  await o2.fill("#q", "magnifying glass");
  await o2.locator('[data-id="search.enabled"].ctx input').click();
  check("a disabled prerequisite never advertises the Quick settings shortcut", await o2.locator('[data-id="search.enabled"] .short kbd').count() === 0);
  await o2.locator('[data-id="search.enabled"] input').click();
  await o2.fill("#q", "night"); await o2.waitForTimeout(100);
  check("search finds by everyday keyword (night -> black theme)", await o2.locator('.row[data-id="theme.amoled"]').isVisible());
  for (const [term, id] of [["Verdana", "theme.font"], ["Roblox chooses", "servers.joinMode"]]) {
    await o2.fill("#q", term);
    const result = o2.locator(`[data-id="${id}"]:not(.ctx)`);
    await result.waitFor();
    check(`search shows the matching choice for ${term}`, (await result.locator(".short").innerText()).includes(term));
  }
  await o2.fill("#q", "decline flagged"); await o2.waitForTimeout(100);
  check("search shows a child with its parent for context", await o2.locator('.row[data-id="trades.live"]').isVisible() && await o2.locator('.row[data-id="trades.insights"].ctx').isVisible());
  await o2.screenshot({ path: path.join(OUT, "options-search.png") });
  await o2.fill("#q", "hov"); await o2.keyboard.press("Escape"); check("Escape clears the search", await o2.inputValue("#q") === "");
  await o2.keyboard.press("Tab"); await o2.locator("body").click({ position: { x: 5, y: 5 } }); await o2.keyboard.press("/");
  check("pressing / focuses search", await o2.evaluate(() => document.activeElement?.id === "q"));
  await o2.fill("#q", ""); await o2.waitForTimeout(80);

  // nesting: child controls disabled while the parent is off
  await o2.click("#nav-g-Avatar");
  const peekOn = swc("Hover cards");
  check("nested option enabled while parent is on", await o2.locator('.row[data-id="peek.delay"] input').isEnabled());
  await peekOn.focus(); await o2.keyboard.press("Space"); await o2.waitForTimeout(150);
  check("keyboard Space toggles a switch and saves", (await getS())["peek.enabled"] === false && await peekOn.isChecked() === false);
  check("child disabled when parent toggled off", await o2.locator('.row[data-id="peek.delay"] input').isDisabled() && await o2.locator('.row[data-id="peek.outfits"] input').isDisabled() && await o2.locator('.row[data-id="peek.delay"].off').count() === 1);
  check("the preview keeps the saved Show outfits choice while the parent is off", await o2.locator(".example-dock.is-off .outfit .sample-footer").isVisible());
  check("switch has a visible focus ring", await o2.evaluate(() => { const i = document.querySelector('[data-id="peek.enabled"] input'); const t = i.nextElementSibling; return getComputedStyle(t).outlineStyle !== "none" && i.matches(":focus-visible"); }));
  await o2.locator('[data-id="peek.groups"]').getByRole("button", { name: "Turn on Hover cards" }).click();
  check("dependency links focus the blocking switch without changing it", await peekOn.evaluate(el => el === document.activeElement && !el.checked));
  await o2.keyboard.press("Space"); await o2.waitForTimeout(150);
  check("toggling the parent back on re-enables the child", await o2.locator('.row[data-id="peek.delay"] input').isEnabled() && (await getS())["peek.enabled"] === true);
  await o2.locator('.row[data-id="profile.wearing"] input').click(); await o2.waitForTimeout(100);
  check("grandchild disabled when grandparent off", await o2.locator('.row[data-id="outfits.cost"] input').isDisabled() && await o2.locator('.row[data-id="profile.prices"] input').isDisabled());
  await o2.locator('.row[data-id="profile.wearing"] input').click();
  // The first tab keeps focus on a slider while the other tab changes it.
  const cap = '[data-id="profile.copyOutfitCap"]';
  const capSlider = o2.locator(cap + " input");
  await capSlider.focus();
  await opt.bringToFront();
  await opt.click("#nav-g-Avatar");
  await opt.locator(cap + " input").press("ArrowLeft");
  await o2.bringToFront();
  await o2.locator(cap + ".changed").waitFor();
  check("a focused slider follows another tab without losing focus", await capSlider.evaluate(el =>
    document.activeElement === el && el.value === "900" && el.getAttribute("aria-valuetext") === "900 R$") &&
    await o2.locator(cap + " .val").innerText() === "900 R$");
  // Hold the thumb at the midpoint until the external reset has reached this tab.
  await capSlider.hover();
  await o2.mouse.down();
  const draft = await capSlider.inputValue();
  await putS({ "profile.copyOutfitCap": 1000 });
  await o2.locator(cap + ":not(.changed)").waitFor();
  check("a storage update does not interrupt a slider drag", Number(draft) > 1000 && await capSlider.inputValue() === draft);
  await o2.mouse.up();
  await o2.click("#nav-g-Accounts");
  await o2.getByRole("button", { name: "Privacy", exact: true }).click();
  check("the disabled row names the required choice", await o2.locator('[data-id="streamer.p.robux"] input').isDisabled() && (await o2.locator('[data-id="streamer.p.robux"] .requires').innerText()).includes("Custom"));
  await o2.locator('.row[data-id="streamer.preset"] select').selectOption("custom"); await o2.waitForTimeout(100);
  check("...and enabled after choosing Custom", await o2.locator('.row[data-id="streamer.p.robux"] input').isEnabled());
  const privacyMode = o2.locator('[data-id="streamer.preset"] select');
  await privacyMode.focus();
  await privacyMode.selectOption("recording");
  const transactions = o2.locator(".example-dock .sample-line").filter({ hasText: "Transactions" });
  await transactions.waitFor();
  const recording = await transactions.innerText();
  await privacyMode.selectOption("streaming");
  check("Streaming hides the transaction amount shown in Recording", /\d/.test(recording) && !/\d/.test(await transactions.innerText()));
  await privacyMode.selectOption("off");
  await waitForSave("streamer.preset", "off");
  check("the shortcut remembers the last preset chosen in settings", (await getS())["streamer.last"] === "streaming");
  await o2.click("#nav-g-Search");
  await swc("Power Search").click();
  const shortcut = o2.locator('[data-id="search.navPower"]');
  await o2.fill("#q", "Continue in Power Search");
  await shortcut.locator("mark").first().waitFor();
  check("search previews the matching shortcut instead of its prerequisite", await shortcut.evaluate(el => el.classList.contains("previewing")) &&
    await o2.locator(".example-dock .sample-footer").isVisible());
  await shortcut.locator(".requires").click();
  check("the search footer points to its missing Power Search switch", await shortcut.locator("input").isDisabled() &&
    await swc("Power Search").evaluate(el => el === document.activeElement && !el.checked));
  await swc("Power Search").click();
  await o2.fill("#q", "");

  // presets never turn on risky options
  await o2.click("#nav-manage-settings");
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
  await o2.click("#nav-quick");
  await o2.locator('[data-id="theme.amoled"] input').click();
  await reduceMotion(o2);
  await o2.waitForTimeout(250);
  await o2.click("#nav-changed");
  check("Only show changed lists just the changed settings", await visibleRows() === 2 && await o2.locator('.row[data-id="theme.amoled"]').isVisible(), `visible=${await visibleRows()}`);
  const rg = o2.getByRole("button", { name: "Reset the Appearance group to its defaults" });
  check("Reset group only offered where something changed", await rg.isEnabled() && await o2.locator("#g-Layout .gres").isHidden());
  await rg.click(); await o2.waitForTimeout(250);
  const sg = await getS();
  check("Reset group resets that group only", sg["theme.amoled"] === false && sg["perf.reduceMotion"] === true);
  await o2.locator("#toast button").click(); await o2.waitForTimeout(200);
  check("Undo restores the group", (await getS())["theme.amoled"] === true);
  await putS({ "peek.delay": 700 });
  await o2.click("#g-Avatar .gres");
  await o2.locator("#toast button").waitFor();
  await waitForSave("peek.delay", 350);
  await putS({ "peek.delay": 900 });
  await o2.locator('[data-id="peek.delay"] input').waitFor();
  check("a later edit invalidates the earlier Undo", await o2.locator("#toast button").isHidden() && (await getS())["peek.delay"] === 900);
  await o2.click("#g-Avatar .gres");
  await waitForSave("peek.delay", 350);
  // Hold a newer edit ahead of the next action, before it reaches storage or the UI.
  const holdEdit = patch => o2.evaluate(patch => new Promise(held => {
    void navigator.locks.request("roxtra.settings", async () => {
      await new Promise(release => { window.finishEdit = release; held(); });
      const data = await chrome.storage.local.get("roxtra.settings");
      Object.assign(data["roxtra.settings"], patch);
      await chrome.storage.local.set(data);
    });
  }), patch);
  const finishEdit = () => o2.evaluate(() => { window.finishEdit(); return navigator.locks.request("roxtra.settings", () => {}); });
  await holdEdit({ "peek.delay": 800 });
  await o2.click("#toast button");
  await finishEdit();
  check("queued Undo cannot replace a newer saved value", (await getS())["peek.delay"] === 800);
  const delaySlider = o2.locator('[data-id="peek.delay"] input');
  await putS({ "peek.delay": 400 });
  await o2.waitForFunction(() => document.querySelector('[data-id="peek.delay"] input').value === "400");
  await delaySlider.focus();
  await o2.keyboard.press("ArrowLeft");
  await o2.keyboard.press("ArrowLeft");
  await waitForSave("peek.delay", 300);
  check("Your changes keeps focus across a slider default", await delaySlider.evaluate(el => document.activeElement === el && el.value === "300"));
  await o2.keyboard.press("ArrowRight");
  await o2.locator("#q").focus();
  await waitForSave("peek.delay", 350);
  check("the default slider leaves Your changes on blur", await delaySlider.isHidden());
  await putS({ "home.greeting": true, "home.greetingSource": "mine", "home.greetingMine": "Hello" });
  const greeting = o2.locator('[data-id="home.greetingMine"] textarea');
  await greeting.fill("");
  await waitForSave("home.greetingMine", "");
  check("Your changes keeps an empty greeting editable after autosave", await greeting.evaluate(el => document.activeElement === el));
  check("a focused default is excluded from the group total", await o2.evaluate(() =>
    [...document.querySelectorAll(".grp:not([hidden]) .gc")].reduce((total, el) => total + Number(el.textContent), 0) === Number(document.querySelector("#nav-changed .ct").textContent)));
  await o2.keyboard.type("Welcome");
  await o2.locator("#q").focus();
  await waitForSave("home.greetingMine", "Welcome");
  check("the replacement greeting survives blur", await greeting.inputValue() === "Welcome" && await greeting.isVisible());
  await o2.evaluate(() => new Promise(held => {
    void navigator.locks.request("roxtra.settings", () => new Promise(release => { window.finishEdit = release; held(); }));
  }));
  await greeting.fill("");
  await o2.click("#toast button");
  await finishEdit();
  check("Undo during autosave restores both the visible greeting and the stored text",
    await greeting.inputValue() === "Welcome" && (await getS())["home.greetingMine"] === "Welcome");
  await greeting.fill("Saved here");
  await waitForSave("home.greetingMine", "Saved here");
  await putS({ "home.greetingMine": "Newer message" });
  await o2.locator("#q").focus();
  await o2.evaluate(() => navigator.locks.request("roxtra.settings", () => {}));
  check("blur after autosave keeps the other tab's greeting",
    (await getS())["home.greetingMine"] === "Newer message" && await greeting.inputValue() === "Newer message");
  await putS({ "trades.insights": true, "trades.rolimons": true, "trades.native": true, "trades.level": "expert" });
  const level = o2.locator('[data-id="trades.level"] select');
  await level.waitFor();
  await level.focus();
  await o2.keyboard.press("ArrowUp");
  await o2.keyboard.press("ArrowUp");
  await waitForSave("trades.level", "beginner");
  check("Your changes keeps focus across a dropdown default", await level.evaluate(el => document.activeElement === el && el.value === "beginner"));
  await o2.click("#nav-g-Games");
  await o2.getByRole("button", { name: "Discover", exact: true }).click();
  await o2.locator('[data-id="discover.tileButtons"]').hover();
  await o2.locator('[data-id="discover.tileServers"] input').focus();
  await o2.waitForTimeout(200);
  check("keyboard scrolling keeps the preview on the focused setting", await o2.locator('[data-id="discover.tileServers"].previewing').isVisible());

  // A mounted but hidden row, or a clipped summary, still leaves the option hard to find.
  const seen = new Set();
  for (const topic of await o2.locator('#nav [id^="nav-g-"]').all()) {
    await topic.click();
    for (const tab of await o2.locator("#tabs button").all()) {
      await tab.click();
      for (const id of await o2.locator(".row:not(.ctx):visible").evaluateAll(rs => rs.filter(row => {
        const summary = row.querySelector(".short");
        return summary.innerText.trim() && summary.offsetHeight && summary.scrollWidth <= summary.clientWidth + 1;
      }).map(row => row.dataset.id))) seen.add(id);
    }
  }
  check("every setting reachable through topics", OPTIONS.every(o => seen.has(o.id)), OPTIONS.filter(o => !seen.has(o.id)).map(o => o.id).join());
  await o2.click("#nav-manage-settings");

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
  check("import summary has no false warning", summary.includes("settings imported") && !await o2.locator("#imp-body li").count());
  await o2.click("#imp-close");

  await holdEdit({ "profile.copyOutfitCap": 100 });
  fs.writeFileSync(expPath, JSON.stringify({ "profile.copyOutfitCap": 500 }));
  await o2.setInputFiles("#file", expPath);
  await o2.waitForFunction(() => document.querySelector('[data-id="profile.copyOutfitCap"] input').value === "500");
  await finishEdit();
  await o2.waitForSelector("#imp[open]");
  check("a queued import cannot raise a newer purchase limit",
    (await getS())["profile.copyOutfitCap"] === 100 && await capSlider.inputValue() === "100" && await o2.locator('#imp-body [role="alert"]').isVisible());
  await o2.click("#imp-close");

  // hostile file: risky switches on, bad types, CSS
  await putS({ "accounts.enabled": false }); await o2.waitForTimeout(150);
  const evil = { ...Object.fromEntries(RISKY.map((o) => [o.id, true])), "peek.delay": "fast", "layout.width": 9999, "theme.roundness": "blob", "adv.customCss": ".rx-cancel{display:none}", "perf.reduceMotion": true };
  const evilPath = path.join(userDir, "evil.json"); fs.writeFileSync(evilPath, JSON.stringify(evil));
  const sBefore = await getS();
  await o2.setInputFiles("#file", evilPath); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250);
  const sE = await getS(); const body = await o2.locator("#imp-body").textContent();
  // The unit test checks which risky switches default on. Import must preserve those and leave all others off.
  const bad = RISKY.filter((o) => o.default === true ? sE[o.id] !== sBefore[o.id] : sE[o.id] !== false);
  check("import: risky options forced off (owner-default ones unchanged)", bad.length === 0, bad.map((o) => `${o.id}=${sE[o.id]}`).join());
  const blockedName = await o2.locator('[data-id="friends.bulkUnfriend"] .lbl').textContent();
  check("import: blocked settings use their visible names", blockedName && body.includes(blockedName));
  // M6 (security report 2026-12-19): a file cannot switch off a safety prompt or turn on what can start Roblox. Fails before the fix.
  await o2.click("#imp-close");
  await putS({ "games.psConfirm": true, "friends.confirmUnfriend": true, "queueJoin.enabled": false, "servers.joinMode": "roblox", "profile.copyOutfitCap": 1000 }); await o2.waitForTimeout(150);
  const weakPath = path.join(userDir, "weak.json");
  fs.writeFileSync(weakPath, JSON.stringify({ "games.psConfirm": false, "friends.confirmUnfriend": false, "queueJoin.enabled": true, "servers.joinMode": "random", "profile.copyOutfitCap": 50000, "buy.balanceAfter": false }));
  await o2.setInputFiles("#file", weakPath); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250);
  const sW = await getS(); const wBody = await o2.locator("#imp-body").textContent();
  check("M6: import keeps confirmations on, the Robux cap low, queue-to-join off and Play as Roblox's", sW["games.psConfirm"] === true && sW["friends.confirmUnfriend"] === true && sW["buy.balanceAfter"] !== false && sW["profile.copyOutfitCap"] === 1000 && sW["queueJoin.enabled"] === false && sW["servers.joinMode"] === "roblox", JSON.stringify(sW));
  const warningNames = await Promise.all(["friends.confirmUnfriend", "queueJoin.enabled"].map(id => o2.locator(`[data-id="${id}"] .lbl`).textContent()));
  check("M6: the summary names the preserved and blocked settings", warningNames.every(name => name && wBody.includes(name)), wBody.slice(0, 300));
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
  await o2.fill("#q", "Hide ads");
  await o2.locator('[data-id="ui.hideAds"] input').click();
  await o2.waitForTimeout(600);
  check("a second setting change after blur keeps CSS edits", (await getS())["adv.customCss"] === "body{color:blue}");
  await o2.fill("#q", "");

  // About, a11y names, speed, layout shift, errors
  const ver = await o2.evaluate(() => chrome.runtime.getManifest().version);
  const about = await o2.locator("#about").textContent();
  check("About: version, licence, credits, private line", about.includes(ver) && about.includes("GPL-3.0") && about.includes("RoValra") && about.includes("RoGold") && about.includes("Private build: not for distribution"));
  const filterMs = await o2.evaluate(async () => { const q = document.getElementById("q"); const t = performance.now(); q.value = "trade"; q.dispatchEvent(new Event("input")); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t; });
  console.log(`    build ${Math.round(buildMs)} ms (to first paint of ${EXPECTED_ROWS} rows), filter ${Math.round(filterMs)} ms, layout-shift ${cls.toFixed(4)}, whole section ${Date.now() - T0} ms`);
  check("fast: page built and filtered without jank", buildMs < 1500 && filterMs < 200, `build=${Math.round(buildMs)} filter=${Math.round(filterMs)}`);
  check("no layout shift while loading", cls < 0.02, String(cls));
  await o2.fill("#q", "");
  await o2.setViewportSize({ width: 760, height: 900 }); await o2.waitForTimeout(150); await o2.screenshot({ path: path.join(OUT, "options-narrow.png") });
  await o2.click("#browse"); await o2.click("#nav-g-Avatar");
  await o2.click('[data-id="peek.enabled"] summary');
  await o2.locator(".inline-example .outfit").waitFor();
  check("the narrow layout uses a single inline example", await o2.locator(".example-dock").isHidden() && await o2.locator(".outfit").count() === 1);
  check("no errors on the options page", errs2.length === 0, errs2.join(" | "));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); fs.rmSync(userDir, { recursive: true, force: true }); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
