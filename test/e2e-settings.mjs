// The settings page of the built extension: every setting drawn, saved, searched, reset, exported and imported, and two pages open at once.
// The first part looks at a real Roblox page, logged out. Run: node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-settings.mjs   (SHOTS=<dir> for screenshots)
import path from "node:path"; import fs from "node:fs";
import { launchTempContext, makeTempProfile } from "./temp-profile.mjs";
import { SETTINGS as OPTIONS, arrow, changedCount, choose, closeImport, closeInstallTab, focused, go, isOn, picker, putFile, report, row, sayReset, search, shownRows, slider, still, sw as swOf, tab, undo, undoButton, until } from "../next/test/settings-ui/page.mjs";
const EXPECTED_ROWS = OPTIONS.length;
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const files = makeTempProfile("rx-set-files-"); // exports and files to import; removed with the profile
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(10_000); ctx.setDefaultNavigationTimeout(45_000); // one step that stops costs 10 seconds, not 30
const { check, part, end } = report();
try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  await closeInstallTab(ctx);

  // Options page: renders from registry, click-through saves to storage
  const opt = await ctx.newPage(); const errs = []; opt.on("pageerror", e => errs.push(e.message));
  await opt.goto(`chrome-extension://${id}/options/options.html`);
  await opt.locator("#shell.all").waitFor();
  const rows = await opt.locator(".row").count();
  check("options page renders every setting", rows === EXPECTED_ROWS && rows > 0, `rows=${rows} expected=${EXPECTED_ROWS}`);
  await opt.screenshot({ path: path.join(OUT, "options.png"), fullPage: false });
  async function reduceMotion(page) {
    await go(page, "#nav-g-Search");
    await tab(page, "Performance");
    await swOf(page, "perf.reduceMotion").click();
  }
  await part("first settings", async () => {
    // flip AMOLED + accent + reduce motion via the real controls
    await still(opt);
    await swOf(opt, "theme.amoled").click();
    await go(opt, "#nav-g-Home");
    await tab(opt, "Appearance");
    await swOf(opt, "theme.accentOn").click();
    await choose(opt, "theme.roundness", "round");
    await reduceMotion(opt);
    await opt.waitForTimeout(500);
    const stored = await opt.evaluate(() => chrome.storage.local.get("roxtra.settings"));
    const s = stored["roxtra.settings"];
    check("settings persisted", s["theme.amoled"] === true && s["theme.accentOn"] === true && s["perf.reduceMotion"] === true && s["theme.roundness"] === "round", JSON.stringify(s));
    check("options page has no errors", errs.length === 0, errs.join("|"));
  });

  await part("a real Roblox page", async () => {
    await opt.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...g["roxtra.settings"], "theme.accentOn": true, "theme.amoled": true } }); });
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
    check("peek disabled → no card", await page.evaluate(() => !document.querySelector("#rx-peek")));
  });

  // Settings navigation, search, nesting, presets, reset group, export/import, keyboard, a11y, About
  const RISKY = OPTIONS.filter((o) => o.risk && o.type === "toggle"), ACTS = RISKY.filter((o) => o.risk === "acts-on-account"), BGD = RISKY.filter((o) => o.risk === "background");
  const o2 = await ctx.newPage(); const errs2 = [];
  o2.on("pageerror", (e) => errs2.push(e.message)); o2.on("console", (m) => { if (m.type() === "error") errs2.push(m.text()); });
  await o2.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await o2.addInitScript(() => { window.__cls = 0; window.__moved = []; const at = (r) => [r.x, r.y, r.width, r.height].map(Math.round).join(","); new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__moved.push(`${Math.round(e.startTime)} ms ${e.value.toFixed(3)} ${e.sources.slice(0, 2).map((s) => `${at(s.previousRect)} > ${at(s.currentRect)}`).join(" + ")}`); } }).observe({ type: "layout-shift", buffered: true }); });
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
  const visibleRows = () => shownRows(o2);
  /** Every reset asks first now. Then: nothing is stored any more. */
  const resetAll = async () => { if (!Object.keys(await getS()).length) return; await o2.click("#reset"); await sayReset(o2); await until(getS, (s) => !Object.keys(s).length); await o2.waitForTimeout(150); };
  const resetGroup = async (button) => { await button.click(); await sayReset(o2); };
  const swc = (label) => o2.getByRole("switch", { name: label, exact: true });
  const capSlider = slider(o2, "profile.copyOutfitCap"), expPath = path.join(files, "exp.json");
  // Hold a newer edit ahead of the next action, before it reaches storage or the UI.
  const holdEdit = patch => o2.evaluate(patch => new Promise(held => {
    void navigator.locks.request("roxtra.settings", async () => {
      await new Promise(release => { window.finishEdit = release; held(); });
      const data = await chrome.storage.local.get("roxtra.settings");
      Object.assign(data["roxtra.settings"], patch);
      await chrome.storage.local.set(data);
    });
  }), patch);
  // The page asks the worker to save. Let the held edit go only when the worker's saves stand in line behind it: that order is the test.
  const inLine = () => o2.evaluate(async () => (await navigator.locks.query()).pending.filter(l => l.name === "roxtra.settings").length);
  const letGo = () => o2.evaluate(() => { window.finishEdit(); return navigator.locks.request("roxtra.settings", () => {}); });
  const finishEdit = async (saves = 1) => { if (await until(inLine, (n) => n >= saves) < saves) throw new Error("a save did not wait its turn"); await letGo(); };
  // After a part that stopped: a new page (a lock it held goes with the old one), nothing changed, no dialog, no search.
  const tidy = async () => {
    await o2.mouse.up().catch(() => {});
    await o2.goto("about:blank");
    await opt.evaluate(() => chrome.storage.local.remove("roxtra.settings"));
    await o2.bringToFront(); await o2.setViewportSize({ width: 1280, height: 900 }); await o2.emulateMedia({ colorScheme: "light" });
    await o2.goto(url2); await o2.locator("#shell.all").waitFor(); await go(o2, "#nav-quick");
  };
  let cls = NaN; const moved = []; // what moved while loading: when, how much, from and to (x, y, width, height)
  const T0 = Date.now();
  await o2.goto(url2); await o2.waitForSelector("#shell.ready");
  const buildMs = await o2.evaluate(() => performance.now());
  // Measure each load before the scripted changes. Reload resets the page's observer.
  const loadShift = async (where) => {
    await o2.locator("#shell.all").waitFor();
    await o2.locator(".example-dock img").first().waitFor();
    await o2.locator("img").evaluateAll(async images => { await document.fonts.ready; await Promise.all(images.filter(image => image.complete || image.loading !== "lazy").map(image => image.decode())); });
    await still(o2); // the theme packs come a moment later
    const load = await o2.evaluate(async () => {
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      return { sum: window.__cls, moved: window.__moved };
    });
    moved.push(...load.moved.map((m) => `${where} ${m}`));
    return load.sum;
  };
  await part("Quick settings", async () => {
    cls = await loadShift("Quick");
    await go(o2, "#nav-manage-settings");
    await resetAll();
    await go(o2, "#nav-quick");
    const quickCount = await visibleRows();
    check("every Quick setting has a named switch", quickCount > 0 && await o2.getByRole("switch", { name: /\S/ }).count() === quickCount);
    check("reset clears the change count", await changedCount(o2) === 0);
    check("badges: account-acting and background options are marked", await o2.locator(".row .risk").count() === ACTS.length && await o2.locator(".row .bgd").count() === BGD.length, `${await o2.locator(".row .risk").count()}/${ACTS.length} ${await o2.locator(".row .bgd").count()}/${BGD.length}`);
    await o2.screenshot({ path: path.join(OUT, "options-light.png") });
    await o2.emulateMedia({ colorScheme: "dark" }); await o2.waitForTimeout(400); await o2.screenshot({ path: path.join(OUT, "options-dark.png") }); await o2.emulateMedia({ colorScheme: "light" });
  }, tidy);

  await part("previews beside the settings", async () => {
    // The preview and its real controls come from one registry row, even after changing topics.
    await swc("Black background").click();
    await o2.click('[data-id="peek.enabled"] .disclosure');
    await o2.locator(".outfit .s-foot").first().waitFor();
    const pictures = () => o2.locator(".outfit img").evaluateAll(images => images.length === 9 && images.every(i => i.naturalWidth > 0));
    if (!await until(pictures, Boolean, 30_000)) throw new Error("the outfit example has not its nine pictures");
    const sample = await o2.locator(".outfit").first().boundingBox();
    const delay = await o2.locator('[data-id="peek.delay"]').boundingBox();
    check("the outfit example sits beside its controls", sample && delay && sample.x >= delay.x + delay.width && sample.y < delay.y + delay.height);
    await o2.locator('[data-id="peek.groups"]').hover();
    await o2.locator(".example-dock").getByText("Trail Club").waitFor();
    await swOf(o2, "peek.enabled").focus();
    await o2.locator(".example-dock .outfit").first().waitFor({ timeout: 5000 }).catch(() => {});
    check("keyboard focus changes the preview back to the player", await o2.locator(".outfit").first().isVisible());
    await o2.click('[data-id="peek.enabled"] .disclosure');
    await go(o2, "#nav-g-Home");
    await tab(o2, "Appearance");
    await o2.locator(".appearance.black").first().waitFor({ timeout: 5000 }).catch(() => {});
    check("quick switch saves and reflects on the topic", (await getS())["theme.amoled"] === true && await swc("Black background").isChecked() && await o2.locator(".appearance.black").first().isVisible());
    await o2.reload(); await o2.waitForSelector("#shell.ready");
    cls = Math.max(cls, await loadShift("Appearance"));
    check("the selected tab survives a reload", await o2.locator(".appearance").isVisible());
  }, tidy);

  await part("search", async () => {
    await go(o2, "#nav-quick");
    const quickCount = await visibleRows();
    const nAll = EXPECTED_ROWS;
    await search(o2, "hover");
    const nHover = await visibleRows();
    // compare with the full list rather than a fixed number, so new hover options (e.g. tile buttons) don't break it
    check("search narrows the list and highlights", nHover > 0 && nHover * 4 < nAll && await o2.locator("mark").count() > 0 && await o2.locator('.row[data-id="peek.enabled"]').isVisible(), `visible=${nHover} of ${nAll}`);
    await search(o2, "zzzqqq");
    check("search with no match shows the empty state", await o2.locator(".empty").isVisible() && (await o2.locator(".empty").textContent()).includes("No settings match") && await visibleRows() === 0);
    await o2.screenshot({ path: path.join(OUT, "options-noresults.png") });
    await o2.locator(".empty button").click();
    check("clear search restores Quick settings", await o2.inputValue("#q") === "" && await visibleRows() === quickCount);
    await o2.fill("#q", "Power Search");
    await o2.locator('[data-id="search.enabled"] mark').first().waitFor();
    await o2.press("#q", "Escape");
    check("clearing a matching search restores the current shortcut", await o2.locator('[data-id="search.enabled"] .short kbd').count() === 2);
    await o2.fill("#q", "magnifying glass");
    await row(o2, "search.enabled", ".ctx").waitFor();
    await swOf(o2, "search.enabled").click();
    await until(async () => (await getS())["search.enabled"], (v) => v === false);
    check("a disabled prerequisite never advertises the Quick settings shortcut", await o2.locator('[data-id="search.enabled"] .short kbd').count() === 0);
    await swOf(o2, "search.enabled").click();
    await search(o2, "night");
    check("search finds by everyday keyword (night -> black theme)", await o2.locator('.row[data-id="theme.amoled"]').isVisible());
    for (const [term, id] of [["Verdana", "theme.font"], ["Roblox chooses", "servers.joinMode"]]) {
      await o2.fill("#q", term);
      const result = o2.locator(`[data-id="${id}"]:not(.ctx)`);
      await result.waitFor();
      check(`search shows the matching choice for ${term}`, (await result.locator(".short").innerText()).includes(term));
    }
    await search(o2, "decline flagged");
    check("search shows a child with its parent for context", await o2.locator('.row[data-id="trades.live"]').isVisible() && await o2.locator('.row[data-id="trades.insights"].ctx').isVisible());
    await o2.screenshot({ path: path.join(OUT, "options-search.png") });
    await search(o2, "hov"); await o2.keyboard.press("Escape"); check("Escape clears the search", await o2.inputValue("#q") === "");
    await o2.keyboard.press("Tab"); await o2.locator("body").click({ position: { x: 5, y: 5 } }); await o2.keyboard.press("/");
    check("pressing / focuses search", await focused(o2.locator("#q")));
    await search(o2, "");
  }, tidy);

  await part("settings that hang on another one", async () => {
    // nesting: child controls disabled while the parent is off
    await go(o2, "#nav-g-Avatar");
    const peekOn = swc("Hover cards");
    check("nested option enabled while parent is on", await slider(o2, "peek.delay").isEnabled());
    await peekOn.focus(); await o2.keyboard.press("Space"); await until(async () => (await getS())["peek.enabled"], (v) => v === false);
    check("keyboard Space toggles a switch and saves", (await getS())["peek.enabled"] === false && await peekOn.isChecked() === false);
    check("child disabled when parent toggled off", await slider(o2, "peek.delay").isDisabled() && await swOf(o2, "peek.outfits").isDisabled() && await o2.locator('.row[data-id="peek.delay"].off').count() === 1);
    await until(() => o2.locator(".example-dock .is-off .outfit .s-foot").first().isVisible());
    check("the preview keeps the saved Show outfits choice while the parent is off", await o2.locator(".example-dock .is-off .outfit .s-foot").first().isVisible());
    check("switch has a visible focus ring", await peekOn.evaluate((b) => getComputedStyle(b).outlineStyle !== "none" && parseFloat(getComputedStyle(b).outlineWidth) > 0 && b.matches(":focus-visible")));
    await still(o2);
    await o2.locator('[data-id="peek.groups"]').getByRole("button", { name: "Turn on Hover cards" }).click();
    check("dependency links focus the blocking switch without changing it", await focused(peekOn) && !await isOn(o2, "peek.enabled"));
    await still(o2); // the row it went to fades in; a press on something half visible is refused
    await o2.keyboard.press("Space"); await until(async () => (await getS())["peek.enabled"], (v) => v === true);
    check("toggling the parent back on re-enables the child", await slider(o2, "peek.delay").isEnabled() && (await getS())["peek.enabled"] === true);
    await swOf(o2, "profile.wearing").click(); await until(() => swOf(o2, "outfits.cost").isDisabled());
    check("grandchild disabled when grandparent off", await swOf(o2, "outfits.cost").isDisabled() && await swOf(o2, "profile.prices").isDisabled());
    await swOf(o2, "profile.wearing").click();
  }, tidy);

  await part("a slider in two tabs", async () => {
    await go(o2, "#nav-g-Avatar");
    // The first tab keeps focus on a slider while the other tab changes it.
    const cap = '[data-id="profile.copyOutfitCap"]';
    await capSlider.focus();
    await opt.bringToFront();
    await go(opt, "#nav-g-Avatar");
    await slider(opt, "profile.copyOutfitCap").scrollIntoViewIfNeeded();
    await slider(opt, "profile.copyOutfitCap").press("ArrowLeft");
    await o2.bringToFront();
    await o2.locator(cap + ".changed").waitFor();
    check("a focused slider follows another tab without losing focus", await capSlider.evaluate(el =>
      el.getRootNode().activeElement === el && el.value === "900" && el.getAttribute("aria-valuetext") === "900 R$") &&
      await o2.locator(cap + " .val").innerText() === "900 R$");
    // Hold the thumb at the midpoint until the external reset has reached this tab.
    await capSlider.hover();
    await o2.mouse.down();
    const draft = await capSlider.inputValue();
    await putS({ "profile.copyOutfitCap": 1000 });
    await o2.locator(cap + ":not(.changed)").waitFor();
    check("a storage update does not interrupt a slider drag", Number(draft) > 1000 && await capSlider.inputValue() === draft);
    await o2.mouse.up();
  }, tidy);

  await part("streamer mode", async () => {
    await go(o2, "#nav-g-Accounts");
    await tab(o2, "Privacy");
    check("the disabled row names the required choice", await swOf(o2, "streamer.p.robux").isDisabled() && (await o2.locator('[data-id="streamer.p.robux"] .requires').innerText()).includes("Custom"));
    await choose(o2, "streamer.preset", "custom"); await until(() => swOf(o2, "streamer.p.robux").isEnabled());
    check("...and enabled after choosing Custom", await swOf(o2, "streamer.p.robux").isEnabled());
    await picker(o2, "streamer.preset").focus();
    await choose(o2, "streamer.preset", "recording");
    const transactions = o2.locator(".example-dock .s-line").filter({ hasText: "Transactions" }).first();
    await transactions.waitFor();
    const recording = await until(() => transactions.innerText(), (t) => /\d/.test(t));
    await choose(o2, "streamer.preset", "streaming");
    check("Streaming hides the transaction amount shown in Recording", /\d/.test(recording) && !/\d/.test(await until(() => transactions.innerText(), (t) => !/\d/.test(t))));
    await choose(o2, "streamer.preset", "off");
    await waitForSave("streamer.preset", "off");
    check("the shortcut remembers the last preset chosen in settings", (await getS())["streamer.last"] === "streaming");
  }, tidy);

  await part("search points to what a setting needs", async () => {
    await go(o2, "#nav-g-Search");
    await swc("Power Search").click();
    const shortcut = o2.locator('[data-id="search.navPower"]');
    await o2.fill("#q", "Continue in Power Search");
    await shortcut.locator("mark").first().waitFor();
    check("search previews the matching shortcut instead of its prerequisite", await shortcut.evaluate(el => el.classList.contains("previewing")) &&
      await o2.locator(".example-dock .s-foot").first().isVisible());
    await still(o2);
    await shortcut.locator(".requires").click();
    check("the search footer points to its missing Power Search switch", await swOf(o2, "search.navPower").isDisabled() &&
      await focused(swc("Power Search")) && !await isOn(o2, "search.enabled"));
    await still(o2);
    await swc("Power Search").click();
    await search(o2, "");
  }, tidy);

  await part("presets", async () => {
    // presets never turn on risky options
    await go(o2, "#nav-manage-settings");
    const risky = Object.fromEntries(RISKY.map((o) => [o.id, true]));
    const otherRisks = RISKY.filter((o) => o.id !== "accounts.enabled");
    await putS(risky);
    // the storage event reaches the page asynchronously (Brave under load took longer than a fixed 150 ms): wait for it, at most 3 s
    const t0 = Date.now();
    await until(() => isOn(o2, "trades.live"), Boolean, 3000);
    check("watch: changes from storage show up", await isOn(o2, "trades.live"), `${Date.now() - t0} ms`);
    for (const [btn, name] of [["#preset-recommended", "Recommended"], ["#preset-minimal", "Minimal"]]) {
      await putS(risky); await until(() => isOn(o2, "trades.live")); await o2.waitForTimeout(100);
      await o2.click(btn); await waitForSave("trades.live", false); await o2.waitForTimeout(250);
      const s2 = await getS();
      check(`${name} preserves the enabled switcher`, s2["accounts.enabled"] === true);
      check(`${name} turns all other risky options off`, otherRisks.every((o) => s2[o.id] === false), otherRisks.filter((o) => s2[o.id] !== false).map((o) => o.id).join());
    }
    check("Minimal turned most things off", !await isOn(o2, "trades.insights") && await isOn(o2, "search.enabled"));
    await o2.screenshot({ path: path.join(OUT, "options-minimal.png") });
    await undo(o2); await until(async () => (await getS())["trades.live"], (v) => v === true);
    check("Undo on the preset toast restores the previous values", (await getS())["trades.live"] === true);
    await o2.click("#preset-recommended"); await waitForSave("trades.live", false);
    const sRec = await getS();
    check("Recommended: normal features on, hide banners on, switcher unchanged", sRec["trades.insights"] === true && sRec["ui.hideUpsells"] === true && sRec["accounts.enabled"] === true && otherRisks.every((o) => sRec[o.id] === false));
  }, tidy);

  await part("Your changes: the list and a group reset", async () => {
    // only show changed + reset group
    await go(o2, "#nav-manage-settings");
    await resetAll();
    await go(o2, "#nav-quick");
    await swOf(o2, "theme.amoled").click();
    await reduceMotion(o2);
    await waitForSave("perf.reduceMotion", true);
    await go(o2, "#nav-changed");
    check("Only show changed lists just the changed settings", await visibleRows() === 2 && await o2.locator('.row[data-id="theme.amoled"]').isVisible(), `visible=${await visibleRows()}`);
    const rg = o2.getByRole("button", { name: "Reset the Appearance group to its defaults" });
    check("Reset group only offered where something changed", await rg.isEnabled() && await o2.locator("#g-Layout .gres").isHidden());
    await resetGroup(rg); await waitForSave("theme.amoled", false);
    const sg = await getS();
    check("Reset group resets that group only", sg["theme.amoled"] === false && sg["perf.reduceMotion"] === true);
    await undo(o2); await until(async () => (await getS())["theme.amoled"], (v) => v === true);
    check("Undo restores the group", (await getS())["theme.amoled"] === true);
  }, tidy);

  await part("Your changes: an old Undo never wins over a newer edit", async () => {
    await go(o2, "#nav-changed");
    await putS({ "peek.delay": 700 });
    await slider(o2, "peek.delay").waitFor(); await still(o2);
    await resetGroup(o2.locator("#g-Avatar .gres"));
    await undoButton(o2).first().waitFor();
    await waitForSave("peek.delay", 350);
    await putS({ "peek.delay": 900 });
    await slider(o2, "peek.delay").waitFor(); await still(o2);
    check("a later edit invalidates the earlier Undo", await until(() => undoButton(o2).count(), (n) => n === 0) === 0 && (await getS())["peek.delay"] === 900);
    await resetGroup(o2.locator("#g-Avatar .gres"));
    await waitForSave("peek.delay", 350);
    await holdEdit({ "peek.delay": 800 });
    await undo(o2);
    await finishEdit();
    check("queued Undo cannot replace a newer saved value", (await getS())["peek.delay"] === 800);
  }, tidy);

  await part("Your changes: a slider", async () => {
    await go(o2, "#nav-changed");
    const delaySlider = slider(o2, "peek.delay");
    await putS({ "peek.delay": 400 });
    await until(() => delaySlider.inputValue(), (v) => v === "400");
    await still(o2);
    await delaySlider.focus();
    await o2.keyboard.press("ArrowLeft");
    await o2.keyboard.press("ArrowLeft");
    await waitForSave("peek.delay", 300);
    check("Your changes keeps focus across a slider default", await delaySlider.evaluate(el => el.getRootNode().activeElement === el && el.value === "300"));
    await o2.keyboard.press("ArrowRight");
    await o2.locator("#q").focus();
    await waitForSave("peek.delay", 350);
    await delaySlider.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
    check("the default slider leaves Your changes on blur", await delaySlider.isHidden());
  }, tidy);

  await part("Your changes: a text", async () => {
    await go(o2, "#nav-changed");
    await putS({ "home.greeting": true, "home.greetingSource": "mine", "home.greetingMine": "Hello" });
    const greeting = o2.locator('[data-id="home.greetingMine"] textarea');
    await greeting.waitFor(); await still(o2);
    await greeting.fill("");
    await waitForSave("home.greetingMine", "");
    check("Your changes keeps an empty greeting editable after autosave", await focused(greeting));
    check("a focused default is excluded from the group total", await o2.locator(".grp:not([hidden]) .gc").evaluateAll(all =>
      all.reduce((total, el) => total + Number(el.textContent), 0)) === await changedCount(o2));
    await o2.keyboard.type("Welcome");
    await o2.locator("#q").focus();
    await waitForSave("home.greetingMine", "Welcome");
    check("the replacement greeting survives blur", await greeting.inputValue() === "Welcome" && await greeting.isVisible());
    await o2.evaluate(() => new Promise(held => {
      void navigator.locks.request("roxtra.settings", () => new Promise(release => { window.finishEdit = release; held(); }));
    }));
    await greeting.fill("");
    await undo(o2);
    await finishEdit(2); // the emptied text, then the Undo
    await until(() => greeting.inputValue(), (v) => v === "Welcome");
    check("Undo during autosave restores both the visible greeting and the stored text",
      await greeting.inputValue() === "Welcome" && (await getS())["home.greetingMine"] === "Welcome");
    await greeting.fill("Saved here");
    await waitForSave("home.greetingMine", "Saved here");
    await putS({ "home.greetingMine": "Newer message" });
    await o2.locator("#q").focus();
    await o2.evaluate(() => navigator.locks.request("roxtra.settings", () => {}));
    await until(() => greeting.inputValue(), (v) => v === "Newer message");
    check("blur after autosave keeps the other tab's greeting",
      (await getS())["home.greetingMine"] === "Newer message" && await greeting.inputValue() === "Newer message");
  }, tidy);

  await part("Your changes: a list", async () => {
    await go(o2, "#nav-changed");
    await putS({ "trades.insights": true, "trades.rolimons": true, "trades.native": true, "trades.level": "expert" });
    const level = picker(o2, "trades.level");
    await level.waitFor(); await still(o2);
    await level.focus();
    await arrow(o2, "ArrowUp");
    await waitForSave("trades.level", "advanced"); // the default
    await arrow(o2, "ArrowUp");
    await waitForSave("trades.level", "beginner");
    check("Your changes keeps focus across a dropdown default", await focused(level) && /: Verdict and totals$/.test(await level.getAttribute("aria-label")), `focused=${await focused(level)} ${await level.getAttribute("aria-label")}`);
  }, tidy);

  await part("the preview follows the keyboard", async () => {
    await go(o2, "#nav-g-Games");
    await tab(o2, "Discover");
    await o2.locator('[data-id="discover.tileButtons"]').hover();
    await swOf(o2, "discover.tileServers").focus();
    await o2.waitForTimeout(200);
    check("keyboard scrolling keeps the preview on the focused setting", await o2.locator('[data-id="discover.tileServers"].previewing').isVisible());
  }, tidy);

  await part("every setting is reachable", async () => {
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
  }, tidy);

  await part("export and import", async () => {
    // export / import round trip
    await go(o2, "#nav-manage-settings");
    await resetAll();
    await putS({ "peek.delay": 700, "theme.roundness": "round", "theme.amoled": true }); await o2.waitForTimeout(200);
    const [dl] = await Promise.all([o2.waitForEvent("download"), o2.click("#export")]);
    await dl.saveAs(expPath);
    const exported = JSON.parse(fs.readFileSync(expPath, "utf8"));
    check("export contains the settings", exported["peek.delay"] === 700 && exported["theme.roundness"] === "round" && Object.keys(exported).length >= EXPECTED_ROWS);
    await resetAll();
    check("reset returns to defaults", (await getS())["peek.delay"] === undefined);
    await putFile(o2, expPath); await o2.waitForSelector("#imp[open]");
    await o2.waitForTimeout(250);
    const sI = await getS();
    check("import round-trip restores the settings", sI["peek.delay"] === 700 && sI["theme.roundness"] === "round" && sI["theme.amoled"] === true);
    check("import keeps the default switcher on without writing it", exported["accounts.enabled"] === true && !("accounts.enabled" in sI) && await isOn(o2, "accounts.enabled"));
    const summary = await o2.locator("#imp-body").textContent();
    check("import summary has no false warning", summary.includes("settings imported") && !await o2.locator("#imp-body li").count());
    await closeImport(o2);
  }, tidy);

  await part("an import that has to wait", async () => {
    await go(o2, "#nav-manage-settings");
    await putS({ "profile.copyOutfitCap": 1000 }); // holdEdit adds to what is stored, so something must be
    await until(() => capSlider.inputValue(), (v) => v === "1000");
    await holdEdit({ "profile.copyOutfitCap": 100 });
    fs.writeFileSync(expPath, JSON.stringify({ "profile.copyOutfitCap": 500 }));
    await putFile(o2, expPath);
    await until(() => capSlider.inputValue(), (v) => v === "500");
    await finishEdit();
    await o2.waitForSelector("#imp[open]");
    check("a queued import cannot raise a newer purchase limit",
      (await getS())["profile.copyOutfitCap"] === 100 && await capSlider.inputValue() === "100" && await o2.locator('#imp-body [role="alert"]').isVisible());
    await closeImport(o2);
  }, tidy);

  await part("a hostile file", async () => {
    // hostile file: risky switches on, bad types, CSS
    await go(o2, "#nav-manage-settings");
    await putS({ "accounts.enabled": false, "peek.delay": 700, "theme.roundness": "round" }); await o2.waitForTimeout(150);
    const evil = { ...Object.fromEntries(RISKY.map((o) => [o.id, true])), "peek.delay": "fast", "layout.width": 9999, "theme.roundness": "blob", "adv.customCss": ".rx-cancel{display:none}", "perf.reduceMotion": true };
    const evilPath = path.join(files, "evil.json"); fs.writeFileSync(evilPath, JSON.stringify(evil));
    const sBefore = await getS();
    await putFile(o2, evilPath); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250);
    const sE = await getS(); const body = await o2.locator("#imp-body").textContent();
    // The unit test checks which risky switches default on. Import must preserve those and leave all others off.
    // What a file leaves as it is, is not written any more: so look at the value that counts, stored or default.
    const now = (s, id) => s[id] ?? OPTIONS.find((o) => o.id === id).default;
    const bad = RISKY.filter((o) => o.default === true ? now(sE, o.id) !== now(sBefore, o.id) : now(sE, o.id) !== false);
    check("import: risky options forced off (owner-default ones unchanged)", bad.length === 0, bad.map((o) => `${o.id}=${sE[o.id]}`).join());
    const blockedName = await o2.locator('[data-id="friends.bulkUnfriend"] .lbl').textContent();
    check("import: blocked settings use their visible names", blockedName && body.includes(blockedName));
    // M6 (security report 2026-12-19): a file cannot switch off a safety prompt or turn on what can start Roblox. Fails before the fix.
    await closeImport(o2);
    await putS({ "games.psConfirm": true, "friends.confirmUnfriend": true, "queueJoin.enabled": false, "servers.joinMode": "roblox", "profile.copyOutfitCap": 1000 }); await o2.waitForTimeout(150);
    const weakPath = path.join(files, "weak.json");
    fs.writeFileSync(weakPath, JSON.stringify({ "games.psConfirm": false, "friends.confirmUnfriend": false, "queueJoin.enabled": true, "servers.joinMode": "random", "profile.copyOutfitCap": 50000, "buy.balanceAfter": false }));
    await putFile(o2, weakPath); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250);
    const sW = await getS(); const wBody = await o2.locator("#imp-body").textContent();
    check("M6: import keeps confirmations on, the Robux cap low, queue-to-join off and Play as Roblox's", sW["games.psConfirm"] === true && sW["friends.confirmUnfriend"] === true && sW["buy.balanceAfter"] !== false && sW["profile.copyOutfitCap"] === 1000 && sW["queueJoin.enabled"] === false && sW["servers.joinMode"] === "roblox", JSON.stringify(sW));
    const warningNames = await Promise.all(["friends.confirmUnfriend", "queueJoin.enabled"].map(id => o2.locator(`[data-id="${id}"] .lbl`).textContent()));
    check("M6: the summary names the preserved and blocked settings", warningNames.every(name => name && wBody.includes(name)), wBody.slice(0, 300));
    await closeImport(o2);
    await putFile(o2, evilPath); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250);
    check("import: bad values rejected, good values applied", sE["peek.delay"] === 700 && now(sE, "layout.width") === 100 && sE["theme.roundness"] === "round" && sE["perf.reduceMotion"] === true);
    check("import: CSS NOT applied, shown read-only with warning", !sE["adv.customCss"] && await o2.locator("#imp-body textarea[readonly]").inputValue() === ".rx-cancel{display:none}" && body.includes("can hide or move buttons") && await o2.locator("#imp-css").isVisible());
    await o2.screenshot({ path: path.join(OUT, "options-import.png") });
    await still(o2); // the window must be fully there before this button works
    await o2.click("#imp-css"); await until(async () => (await getS())["adv.customCss"]);
    check("import: CSS applied only after the explicit button", (await getS())["adv.customCss"] === ".rx-cancel{display:none}");
    await closeImport(o2);
  }, tidy);

  await part("custom CSS by hand", async () => {
    await search(o2, "custom CSS");
    await o2.fill('[data-id="adv.customCss"] textarea', "body{color:blue}");
    await o2.focus("#q");
    await search(o2, "Hide ads");
    await swOf(o2, "ui.hideAds").click();
    await o2.waitForTimeout(600);
    check("a second setting change after blur keeps CSS edits", (await getS())["adv.customCss"] === "body{color:blue}");
    await search(o2, "");
  }, tidy);

  await part("About and speed", async () => {
    await go(o2, "#nav-manage-settings");
    await o2.locator("#about").waitFor({ state: "attached" });
    // About, a11y names, speed, layout shift, errors
    const ver = await o2.evaluate(() => chrome.runtime.getManifest().version);
    const about = await o2.locator("#about").textContent();
    check("About: version, licence, credits, private line", about.includes(ver) && about.includes("GPL-3.0") && about.includes("RoValra") && about.includes("RoGold") && about.includes("Private build: not for distribution"));
    await search(o2, "theme"); await search(o2, ""); // the word list is there, as after the searches above
    // From the letter to the painted list. The page only answers real typing, and waits 120 ms on purpose for the next letter.
    await o2.locator("#q").evaluate((q) => {
      window.filtered = new Promise((done) => q.addEventListener("input", () => {
        const t = performance.now(), status = q.getRootNode().querySelector("#status");
        const seen = new MutationObserver(() => { if (!/match/.test(status.textContent)) return; seen.disconnect(); requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - t - 120))); });
        seen.observe(status, { childList: true, characterData: true, subtree: true });
      }, { once: true, capture: true }));
    });
    await o2.fill("#q", "trade");
    const filterMs = await o2.evaluate(() => Promise.race([window.filtered, new Promise((r) => setTimeout(r, 5000, 5000))]));
    console.log(`    build ${Math.round(buildMs)} ms (to first paint of ${EXPECTED_ROWS} rows), filter ${Math.round(filterMs)} ms, layout-shift ${cls.toFixed(4)}, whole section ${Date.now() - T0} ms`);
    check("fast: page built and filtered without jank", buildMs < 1500 && filterMs < 200, `build=${Math.round(buildMs)} filter=${Math.round(filterMs)}`);
    check("no layout shift while loading", cls < 0.02, `${cls} ${moved.join(" | ")}`);
    await search(o2, "");
  }, tidy);

  await part("a narrow window", async () => {
    await o2.setViewportSize({ width: 760, height: 900 }); await o2.waitForTimeout(150); await o2.screenshot({ path: path.join(OUT, "options-narrow.png") });
    await o2.click("#browse"); await still(o2); await go(o2, "#nav-g-Avatar");
    await row(o2, "peek.enabled", " .peek-b").click();
    await o2.locator(".peek-in .outfit").waitFor();
    check("the narrow layout uses a single inline example", await o2.locator(".example-dock").isHidden() && await o2.locator(".outfit").count() === 1);
  }, tidy);

  check("no errors on the options page", errs2.length === 0, errs2.join(" | "));
} catch (e) { check("the script itself", false, e.stack ?? e.message); }
finally { await ctx.close(); }
process.exit(end());
