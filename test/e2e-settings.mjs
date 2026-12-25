// The settings page of the built extension: what is set is saved and shown, by hand, by preset and by file, and a newer edit always wins, also one from another
// tab. That every setting can be reached, the first load, "/", Back, the clip that plays and the theme packs: settings-ui/pages.browser.mjs.
// One part looks at a real Roblox page, logged out. Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-settings.mjs   (SHOTS=<dir> for screenshots)
import path from "node:path"; import fs from "node:fs";
import { launchTempContext, makeTempProfile } from "./temp-profile.mjs";
import { HIGHLIGHTS, SETTINGS as OPTIONS, arrow, changedCount, choose, closeImport, closeInstallTab, focused, go, isOn, picker, putFile, report, row, sayReset, search, show, shownRows, slider, still, sw as swOf, undo, undoButton, until } from "./settings-ui/page.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const files = makeTempProfile("rx-set-files-"); // exports and files to import; removed with the profile
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(10_000); ctx.setDefaultNavigationTimeout(45_000); // one step that stops costs 10 seconds, not 30
const { check, part, end } = report();
try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
  const url = `chrome-extension://${new URL(sw.url()).host}/options/options.html`;
  await closeInstallTab(ctx);
  const getS = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
  const putS = (p) => sw.evaluate(async (p) => { const g = (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {}; await chrome.storage.local.set({ "roxtra.settings": { ...g, ...p } }); }, p);

  const errs = [], watched = async () => { const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); }); return p; };
  const opt = await watched();
  await opt.goto(url); await opt.locator("#shell.ready").waitFor();
  await part("first settings", async () => {
    // via the real controls, in two groups: two switches, a list, and a switch further down
    await show(opt, "theme.amoled");
    await swOf(opt, "theme.amoled").click();
    await swOf(opt, "theme.accentOn").click();
    await choose(opt, "theme.roundness", "round");
    await show(opt, "perf.reduceMotion");
    await swOf(opt, "perf.reduceMotion").click();
    await opt.waitForTimeout(500);
    const s = await getS();
    check("settings persisted", s["theme.amoled"] === true && s["theme.accentOn"] === true && s["perf.reduceMotion"] === true && s["theme.roundness"] === "round", JSON.stringify(s));
  });

  await part("a real Roblox page", async () => {
    await putS({ "theme.accentOn": true, "theme.amoled": true });
    const page = await ctx.newPage();
    await page.goto("https://www.roblox.com/users/1/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#roxtra-global", { state: "attached", timeout: 15000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { document.body.classList.remove("light-theme"); document.body.classList.add("dark-theme"); });
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => {
      const cs = getComputedStyle(document.body);
      return { bg: cs.backgroundColor, surface0: cs.getPropertyValue("--color-surface-0").trim(), accent: cs.getPropertyValue("--color-system-emphasis").trim() };
    });
    check("AMOLED: black background in dark theme", st.bg === "rgb(0, 0, 0)" && st.surface0 === "#000", JSON.stringify(st));
    check("accent color applied", st.accent === "#7c5cff", JSON.stringify(st));
    await page.screenshot({ path: path.join(OUT, "themed-profile.png") });

    // Live update without reload: turn accent off through storage
    await putS({ "theme.accentOn": false, "theme.amoled": false });
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--color-system-emphasis").trim());
    check("settings update live without reload", after !== "#7c5cff", after);

    // Disabling peek must detach the listener (no card on hover)
    await putS({ "peek.enabled": false });
    await page.waitForTimeout(400);
    await page.evaluate(() => { const a = document.createElement("a"); a.href = "/users/1/profile"; a.id = "t"; a.textContent = "x"; a.style.cssText = "position:fixed;top:100px;left:50px;z-index:9999;background:#fff"; document.body.append(a); });
    await page.hover("#t"); await page.waitForTimeout(900);
    check("peek disabled → no card", await page.evaluate(() => !document.querySelector("#rx-peek")));
    await page.close();
  });

  const RISKY = OPTIONS.filter((o) => o.risk && o.type === "toggle");
  const o2 = await watched();
  await o2.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  // waitForFunction treats an async predicate's Promise as truthy before storage has changed.
  async function waitForSave(id, value) {
    if (await until(async () => (await getS())[id], (v) => v === value, 2500) !== value) throw new Error("Setting did not save: " + id);
  }
  const clear = () => sw.evaluate(() => chrome.storage.local.remove("roxtra.settings")), visibleRows = () => shownRows(o2);
  const nameOf = (id) => row(o2, id, " .lbl").innerText(), stageTitle = () => o2.locator(".stage h2").last().innerText(); // the one before it may still fade out
  /** The stage beside the list is about this setting, now or in a moment. */
  const onStage = async (id) => { const name = await nameOf(id); return await until(stageTitle, (t) => t === name) === name; };
  /** Resetting everything asks first. Then: nothing is stored any more. */
  const resetAll = async () => { if (!Object.keys(await getS()).length) return; await go(o2, "manage"); await o2.click("#reset"); await sayReset(o2); await until(getS, (s) => !Object.keys(s).length); await o2.waitForTimeout(150); };
  const groupReset = (group) => o2.locator(`.grp[data-group="${group}"] .gh .k-btn`); // at once, with an Undo
  const cap = "profile.copyOutfitCap", capSlider = slider(o2, cap), expPath = path.join(files, "exp.json");
  // Hold a newer edit ahead of the next action, before it reaches storage or the UI.
  const holdEdit = patch => o2.evaluate(patch => new Promise(held => {
    void navigator.locks.request("roxtra.settings", async () => {
      await new Promise(release => { window.finishEdit = release; held(); });
      const data = (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {};
      if (patch) await chrome.storage.local.set({ "roxtra.settings": { ...data, ...patch } });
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
    await clear();
    await o2.bringToFront(); await o2.setViewportSize({ width: 1280, height: 900 }); await o2.emulateMedia({ colorScheme: "light" });
    await o2.goto(url); await o2.locator("#shell.ready").waitFor();
  };
  await o2.goto(url); await o2.waitForSelector("#shell.ready");
  const buildMs = await o2.evaluate(() => performance.now());

  await part("Highlights", async () => {
    await resetAll();
    check("reset clears the change count", await changedCount(o2) === 0);
    await go(o2, "start");
    const cards = o2.locator("#start .hl");
    const named = await cards.getByRole("switch", { name: /\S/ }).count() + await cards.locator("[aria-haspopup=listbox]").and(cards.getByRole("combobox", { name: /\S/ }).or(cards.getByRole("button", { name: /\S/ }))).count();
    check("every Highlight has a named switch or choice", HIGHLIGHTS.length > 0 && await cards.count() === HIGHLIGHTS.length && named === HIGHLIGHTS.length, `${named} of ${HIGHLIGHTS.length}`);
    await o2.screenshot({ path: path.join(OUT, "options-light.png") });
    await o2.emulateMedia({ colorScheme: "dark" }); await o2.waitForTimeout(400); await o2.screenshot({ path: path.join(OUT, "options-dark.png") }); await o2.emulateMedia({ colorScheme: "light" });
    await o2.locator('.hl[data-id="peek.enabled"] [role=switch]').click(); await waitForSave("peek.enabled", false);
    await show(o2, "peek.enabled");
    check("a Highlight's switch saves, and the setting's own row shows it", !await isOn(o2, "peek.enabled"));
  }, tidy);

  await part("the clip and words beside the list", async () => {
    await show(o2, "peek.groups");
    await row(o2, "peek.groups").hover();
    const there = await onStage("peek.groups"), film = await o2.locator(".stage video").last().boundingBox(), line = await row(o2, "peek.groups").boundingBox();
    check("the clip stands beside the setting it shows", there && film && line && film.width > 300 && film.x >= line.x + line.width && film.y < line.y + line.height);
    // Focus further down scrolls the list away under a pointer that rests: the stage stays with the keyboard.
    await o2.setViewportSize({ width: 1280, height: 560 });
    await show(o2, "discover.tileServers");
    await row(o2, "discover.quickPlay").evaluate((el) => el.scrollIntoView({ block: "end" })); await still(o2); // the other one stands below the window now
    await row(o2, "discover.quickPlay").hover();
    const pointed = await onStage("discover.quickPlay"), from = await o2.evaluate(() => scrollY);
    await swOf(o2, "discover.tileServers").focus(); await o2.waitForTimeout(500);
    check("keyboard scrolling keeps the stage on the focused setting", pointed && await o2.evaluate(() => scrollY) !== from && await stageTitle() === await nameOf("discover.tileServers") && await row(o2, "discover.tileServers", ".on").isVisible(), `pointed=${pointed} from=${from} to=${await o2.evaluate(() => scrollY)} ${await stageTitle()}`);
    await o2.setViewportSize({ width: 1280, height: 900 });
    // All of them at once: changed, so "Your changes" lists them.
    await putS(Object.fromEntries(RISKY.map((o) => [o.id, !o.default]))); await go(o2, "changed"); await until(visibleRows, (n) => n >= RISKY.length);
    const unsaid = [];
    for (const o of RISKY) {
      await row(o2, o.id).hover();
      const there = await onStage(o.id), notes = (await o2.locator(".stage .words").last().locator(".notes").allInnerTexts()).join();
      if (!there || !(o.risk === "background" ? /Works in the background/ : o.risk === "launches" ? /Can launch Roblox/ : /\S/).test(notes)) unsaid.push(`${o.id}: ${there ? notes || "no words" : `shown is ${await stageTitle()}`}`);
    }
    check("account actions, background work and what can start Roblox say so", RISKY.length > 40 && !unsaid.length, unsaid.join(", "));
    await clear();
  }, tidy);

  await part("search", async () => {
    await go(o2, "games");
    const before = await visibleRows();
    await search(o2, "hover");
    const nHover = await visibleRows();
    // compare with the full list rather than a fixed number, so new hover options (e.g. tile buttons) don't break it
    check("search narrows the list and highlights", nHover > 0 && nHover * 4 < OPTIONS.length && (await row(o2, "peek.enabled", ":visible .lbl mark").allInnerTexts()).join() === "Hover", `visible=${nHover} of ${OPTIONS.length}`);
    await search(o2, "zzzqqq");
    check("search with no match shows the empty state", await o2.locator(".empty").isVisible() && (await o2.locator(".empty").innerText()).includes("No settings match") && await visibleRows() === 0);
    const beside = await o2.locator(".stage").isVisible() ? await o2.locator(".stage").innerText() : "";
    check("...and no setting is described beside it", !beside.trim(), beside);
    await o2.screenshot({ path: path.join(OUT, "options-noresults.png") });
    await o2.locator(".empty button").click(); await still(o2);
    check("Clear search goes back to the open section", await o2.inputValue("#q") === "" && await o2.locator("h1").innerText() === "Games" && await visibleRows() === before);
    for (const [term, id] of [["Verdana", "theme.font"], ["Roblox chooses", "servers.joinMode"]]) {
      await search(o2, term);
      check(`search shows the matching choice for ${term}`, (await row(o2, id, ":not(.ctx) .line").innerText()).includes(term));
    }
    await search(o2, "decline flagged");
    check("search shows a child with its parent for context", await row(o2, "trades.live", ":not(.ctx)").isVisible() && await row(o2, "trades.insights", ".ctx").isVisible());
    await o2.screenshot({ path: path.join(OUT, "options-search.png") });
    await search(o2, "");
  }, tidy);

  await part("settings that hang on another one", async () => {
    // nesting: child controls disabled while the parent is off
    await putS({ "peek.enabled": true });
    await show(o2, "peek.delay"); const hover = swOf(o2, "peek.enabled"), delay = slider(o2, "peek.delay");
    check("nested option enabled while parent is on", await until(() => delay.isEnabled()));
    await hover.focus(); await o2.keyboard.press("Space"); await until(async () => (await getS())["peek.enabled"], (v) => v === false);
    check("keyboard Space toggles a switch and saves", (await getS())["peek.enabled"] === false && !await isOn(o2, "peek.enabled"));
    check("child disabled when parent toggled off", await delay.isDisabled() && await swOf(o2, "peek.outfits").isDisabled() && await row(o2, "peek.delay", ".off").count() === 1);
    check("switch has a visible focus ring", await hover.evaluate((b) => getComputedStyle(b).outlineStyle !== "none" && parseFloat(getComputedStyle(b).outlineWidth) > 0 && b.matches(":focus-visible")));
    await o2.keyboard.press("Space"); await waitForSave("peek.enabled", true);
    check("toggling the parent back on re-enables the child", await until(() => delay.isEnabled()));
    await show(o2, "outfits.cost");
    await swOf(o2, "profile.wearing").click(); await until(() => swOf(o2, "outfits.cost").isDisabled());
    check("grandchild disabled when grandparent off", await swOf(o2, "outfits.cost").isDisabled() && await swOf(o2, "profile.prices").isDisabled());
    await swOf(o2, "profile.wearing").click();
  }, tidy);

  await part("the way to what a setting needs", async () => {
    await show(o2, "search.enabled");
    await swOf(o2, "search.enabled").click(); await waitForSave("search.enabled", false);
    await search(o2, "Continue in Power Search");
    check("a search puts the found setting on the stage, not the one it hangs on", await onStage("search.navPower"), await stageTitle());
    await row(o2, "search.navPower", " .need").click(); await still(o2);
    check("the search footer points to its missing Power Search switch, without changing it", await swOf(o2, "search.navPower").isDisabled() && await focused(swOf(o2, "search.enabled")) && !await isOn(o2, "search.enabled"));
    await o2.keyboard.press("Space"); await waitForSave("search.enabled", true);
    check("...and Space there clears the way", await until(() => swOf(o2, "search.navPower").isEnabled()) && !await row(o2, "search.navPower", " .need").isVisible());
  }, tidy);

  await part("a slider in two tabs", async () => {
    await show(o2, cap);
    // The first tab keeps focus on a slider while the other tab changes it.
    await capSlider.focus();
    await opt.bringToFront(); await show(opt, cap);
    await slider(opt, cap).press("ArrowLeft");
    await o2.bringToFront();
    await until(() => capSlider.inputValue(), (v) => v === "900");
    check("a focused slider follows another tab without losing focus", await focused(capSlider) && await capSlider.inputValue() === "900" &&
      await capSlider.getAttribute("aria-valuetext") === "R$ 900" && await row(o2, cap, " .val").innerText() === "R$ 900");
    // Hold the thumb at the midpoint until the external reset has reached this tab.
    const changed = await changedCount(o2);
    await capSlider.hover();
    await o2.mouse.down();
    const draft = await capSlider.inputValue();
    await putS({ [cap]: 1000 });
    const arrived = await until(() => changedCount(o2), (n) => n === changed - 1) === changed - 1;
    check("a storage update does not interrupt a slider drag", arrived && Number(draft) > 1000 && await capSlider.inputValue() === draft, `${changed} changed, thumb at ${draft}`);
    await o2.mouse.up();
  }, tidy);

  await part("streamer mode", async () => {
    await show(o2, "streamer.p.robux");
    check("the disabled row names the required choice", await swOf(o2, "streamer.p.robux").isDisabled() && (await row(o2, "streamer.p.robux", " .need").innerText()).includes("Custom"));
    await choose(o2, "streamer.preset", "custom"); await until(() => swOf(o2, "streamer.p.robux").isEnabled());
    check("...and enabled after choosing Custom", await swOf(o2, "streamer.p.robux").isEnabled());
    for (const v of ["recording", "streaming", "off"]) await choose(o2, "streamer.preset", v);
    await waitForSave("streamer.preset", "off");
    check("the shortcut remembers the last preset chosen in settings", (await getS())["streamer.last"] === "streaming");
  }, tidy);

  await part("presets", async () => {
    // presets never turn on risky options. Rows are made when first shown: these, and Trade insights above the first, are read below
    for (const id of ["trades.live", "search.enabled"]) await show(o2, id);
    await go(o2, "manage");
    const risky = Object.fromEntries(RISKY.map((o) => [o.id, true]));
    const otherRisks = RISKY.filter((o) => o.id !== "accounts.enabled");
    await putS(risky);
    // the storage event reaches the page asynchronously (Brave under load took longer than a fixed 150 ms): wait for it, at most 3 s
    const t0 = Date.now();
    check("watch: changes from storage show up", await until(() => isOn(o2, "trades.live"), Boolean, 3000), `${Date.now() - t0} ms`);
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
    await resetAll();
    const mine = { "theme.amoled": true, "theme.roundness": "round", "perf.reduceMotion": true };
    await putS(mine); await until(() => changedCount(o2), (n) => n === 3);
    await go(o2, "changed");
    check("Your changes lists just the changed settings", await visibleRows() === 3 && (await Promise.all(Object.keys(mine).map((id) => row(o2, id).isVisible()))).every(Boolean), `visible=${await visibleRows()}`);
    const rg = o2.getByRole("button", { name: "Reset the Theme group to its defaults" });
    check("Reset group only offered where something changed", await rg.isEnabled() && await o2.getByRole("button", { name: /^Reset the .* group/ }).count() === 2);
    await rg.click(); await waitForSave("theme.amoled", false);
    const sg = await getS();
    check("Reset group resets that group only", sg["theme.amoled"] === false && sg["theme.roundness"] === "default" && sg["perf.reduceMotion"] === true);
    await undo(o2); await until(async () => (await getS())["theme.amoled"], (v) => v === true);
    check("Undo restores the group", (await getS())["theme.amoled"] === true && (await getS())["theme.roundness"] === "round");
  }, tidy);

  await part("Your changes: an old Undo never wins over a newer edit", async () => {
    await go(o2, "changed");
    const reset = groupReset("profiles/quick-look"), delay = slider(o2, "peek.delay");
    await putS({ "peek.delay": 700 });
    await delay.waitFor(); await still(o2);
    await reset.click();
    await undoButton(o2).first().waitFor();
    await waitForSave("peek.delay", 350);
    await putS({ "peek.delay": 900 });
    await delay.waitFor(); await still(o2);
    check("a later edit invalidates the earlier Undo", await until(() => undoButton(o2).count(), (n) => n === 0) === 0 && (await getS())["peek.delay"] === 900);
    await reset.click();
    await waitForSave("peek.delay", 350);
    await holdEdit({ "peek.delay": 800 });
    await undo(o2);
    await finishEdit();
    check("queued Undo cannot replace a newer saved value", (await getS())["peek.delay"] === 800);
  }, tidy);

  await part("Your changes: a slider", async () => {
    await go(o2, "changed");
    const delay = slider(o2, "peek.delay");
    await putS({ "peek.delay": 400 });
    await until(() => delay.inputValue(), (v) => v === "400");
    await still(o2);
    await delay.focus();
    await o2.keyboard.press("ArrowLeft");
    await o2.keyboard.press("ArrowLeft");
    await waitForSave("peek.delay", 300);
    check("Your changes keeps focus across a slider default", await focused(delay) && await delay.inputValue() === "300");
    await o2.keyboard.press("ArrowRight");
    await o2.locator("#q").focus();
    await waitForSave("peek.delay", 350);
    await delay.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
    check("the default slider leaves Your changes on blur", await delay.isHidden());
  }, tidy);

  await part("Your changes: a text", async () => {
    await go(o2, "changed");
    await putS({ "home.greeting": true, "home.greetingSource": "mine", "home.greetingMine": "Hello" });
    const greeting = row(o2, "home.greetingMine", " textarea");
    await greeting.waitFor(); await still(o2);
    await greeting.fill("");
    await waitForSave("home.greetingMine", "");
    check("Your changes keeps an empty greeting editable after autosave", await focused(greeting));
    const s = await getS(), changed = OPTIONS.filter((o) => s[o.id] !== undefined && s[o.id] !== o.default).length;
    check("a focused default is excluded from the total", changed >= 2 && await changedCount(o2) === changed && (await o2.locator("#status").innerText()).startsWith(`${changed} of ${OPTIONS.length} `), `${changed}, ${await o2.locator("#status").innerText()}`);
    await o2.keyboard.type("Welcome");
    await o2.locator("#q").focus();
    await waitForSave("home.greetingMine", "Welcome");
    check("the replacement greeting survives blur", await greeting.inputValue() === "Welcome" && await greeting.isVisible());
    await holdEdit(null);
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
    await go(o2, "changed");
    await putS({ "trades.insights": true, "trades.rolimons": true, "trades.native": true, "trades.level": "expert" });
    const level = picker(o2, "trades.level");
    await level.waitFor(); await still(o2);
    await level.focus();
    await arrow(o2, "ArrowUp");
    await waitForSave("trades.level", "advanced"); // the default
    check("Reset group is off once the group is back at its defaults", await o2.getByRole("button", { name: "Reset the Trades group to its defaults" }).isDisabled());
    await arrow(o2, "ArrowUp");
    await waitForSave("trades.level", "beginner");
    check("Your changes keeps focus across a dropdown default", await focused(level) && /: Verdict and totals$/.test(await level.getAttribute("aria-label")), `focused=${await focused(level)} ${await level.getAttribute("aria-label")}`);
  }, tidy);

  await part("export and import", async () => {
    await resetAll();
    await go(o2, "manage");
    await putS({ "peek.delay": 700, "theme.roundness": "round", "theme.amoled": true }); await until(() => changedCount(o2), (n) => n === 3);
    const [dl] = await Promise.all([o2.waitForEvent("download"), o2.click("#export")]);
    await dl.saveAs(expPath);
    const exported = JSON.parse(fs.readFileSync(expPath, "utf8"));
    check("export contains the settings", exported["peek.delay"] === 700 && exported["theme.roundness"] === "round" && Object.keys(exported).length >= OPTIONS.length);
    await resetAll();
    await putFile(o2, expPath); await o2.waitForSelector("#imp[open]");
    await o2.waitForTimeout(250);
    const sI = await getS(), summary = await o2.locator("#imp-body").textContent();
    check("import round-trip restores the settings", sI["peek.delay"] === 700 && sI["theme.roundness"] === "round" && sI["theme.amoled"] === true, JSON.stringify(sI));
    check("import summary has no false warning", summary.includes("settings imported") && !await o2.locator("#imp-body li").count(), summary);
    await closeImport(o2);
    await show(o2, "accounts.enabled");
    check("import keeps the default switcher on without writing it", exported["accounts.enabled"] === true && !("accounts.enabled" in sI) && await isOn(o2, "accounts.enabled"));
  }, tidy);

  await part("an import that has to wait", async () => {
    await putS({ [cap]: 1000 });
    await show(o2, cap); await until(() => capSlider.inputValue(), (v) => v === "1000");
    await go(o2, "manage");
    await holdEdit({ [cap]: 100 });
    fs.writeFileSync(expPath, JSON.stringify({ [cap]: 500 }));
    await putFile(o2, expPath);
    await until(() => capSlider.inputValue(), (v) => v === "500");
    await finishEdit();
    await o2.waitForSelector("#imp[open]");
    check("a queued import cannot raise a newer purchase limit",
      (await getS())[cap] === 100 && await capSlider.inputValue() === "100" && await o2.locator('#imp-body [role="alert"]').isVisible());
    await closeImport(o2);
  }, tidy);

  await part("a hostile file", async () => {
    // risky switches on, bad types, CSS. The names in the report are the ones on the page
    const names = {};
    for (const id of ["friends.bulkUnfriend", "friends.confirmUnfriend", "servers.joinMode"]) { await show(o2, id); names[id] = await row(o2, id, " .lbl").innerText(); }
    await go(o2, "manage");
    const load = async (name, data) => { const f = path.join(files, name); fs.writeFileSync(f, JSON.stringify(data)); await putFile(o2, f); await o2.waitForSelector("#imp[open]"); await o2.waitForTimeout(250); return [await getS(), await o2.locator("#imp-body").textContent()]; };
    const evil = { ...Object.fromEntries(RISKY.map((o) => [o.id, true])), "peek.delay": "fast", "layout.width": 9999, "theme.roundness": "blob", "adv.customCss": ".rx-cancel{display:none}", "perf.reduceMotion": true };
    await putS({ "accounts.enabled": false, "peek.delay": 700, "theme.roundness": "round" }); await o2.waitForTimeout(150);
    const sBefore = await getS(), [sE, body] = await load("evil.json", evil);
    // The unit test checks which risky switches default on. Import must preserve those and leave all others off.
    // What a file leaves as it is, is not written any more: so look at the value that counts, stored or default.
    const now = (s, id) => s[id] ?? OPTIONS.find((o) => o.id === id).default;
    const bad = RISKY.filter((o) => o.default === true ? now(sE, o.id) !== now(sBefore, o.id) : now(sE, o.id) !== false);
    check("import: risky options forced off (owner-default ones unchanged)", bad.length === 0, bad.map((o) => `${o.id}=${sE[o.id]}`).join());
    check("import: blocked settings use their visible names", body.includes(names["friends.bulkUnfriend"]), body.slice(0, 300));
    check("import: bad values rejected, good values applied", sE["peek.delay"] === 700 && now(sE, "layout.width") === 100 && sE["theme.roundness"] === "round" && sE["perf.reduceMotion"] === true);
    await closeImport(o2);
    // M6 (security report 2026-12-19): a file cannot switch off a safety prompt or turn on what can start Roblox. Fails before the fix.
    await putS({ "games.psConfirm": true, "friends.confirmUnfriend": true, "servers.joinMode": "roblox", [cap]: 1000 }); await o2.waitForTimeout(150);
    const [sW, wBody] = await load("weak.json", { "games.psConfirm": false, "friends.confirmUnfriend": false, "servers.joinMode": "random", [cap]: 50000, "buy.balanceAfter": false });
    check("M6: import keeps confirmations on, the Robux cap low and Play as Roblox's", sW["games.psConfirm"] === true && sW["friends.confirmUnfriend"] === true && sW["buy.balanceAfter"] !== false && sW[cap] === 1000 && sW["servers.joinMode"] === "roblox", JSON.stringify(sW));
    check("M6: the summary names the preserved and blocked settings", ["friends.confirmUnfriend", "servers.joinMode"].every(id => names[id] && wBody.includes(names[id])), wBody.slice(0, 300));
    await closeImport(o2);
    await load("evil.json", evil);
    check("import: CSS NOT applied, shown read-only with warning", !sE["adv.customCss"] && await o2.locator("#imp-body textarea[readonly]").inputValue() === ".rx-cancel{display:none}" && body.includes("can hide or move buttons") && await o2.locator("#imp-css").isVisible());
    await o2.screenshot({ path: path.join(OUT, "options-import.png") });
    await still(o2); // the window must be fully there before this button works
    await o2.click("#imp-css"); await until(async () => (await getS())["adv.customCss"]);
    check("import: CSS applied only after the explicit button", (await getS())["adv.customCss"] === ".rx-cancel{display:none}");
    await closeImport(o2);
  }, tidy);

  await part("custom CSS by hand", async () => {
    await search(o2, "custom CSS");
    await row(o2, "adv.customCss", " textarea").fill("body{color:blue}");
    await o2.focus("#q");
    await search(o2, "Hide ads");
    await swOf(o2, "ui.hideAds").click();
    await o2.waitForTimeout(600);
    check("a second setting change after blur keeps CSS edits", (await getS())["adv.customCss"] === "body{color:blue}");
    await search(o2, "");
  }, tidy);

  await part("About and speed", async () => {
    await go(o2, "manage");
    const ver = await o2.evaluate(() => chrome.runtime.getManifest().version), about = await o2.locator("#about").textContent();
    check("About: version, licence, credits, private line", about.includes(ver) && about.includes("GPL-3.0") && about.includes("RoGold") && about.includes("Private build: not for distribution"));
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
    check("fast: page built and filtered without jank", buildMs < 1500 && filterMs < 200, `build=${Math.round(buildMs)} filter=${Math.round(filterMs)}`);
    await search(o2, "");
  }, tidy);

  await part("a narrow window", async () => {
    await o2.setViewportSize({ width: 760, height: 900 }); await o2.waitForTimeout(150);
    await o2.click("#browse"); await still(o2); await show(o2, "peek.enabled");
    const info = row(o2, "peek.enabled", " .info"), film = row(o2, "peek.enabled", " .about video");
    await info.click(); await film.waitFor(); await still(o2);
    await o2.screenshot({ path: path.join(OUT, "options-narrow.png") });
    check("a narrow window shows one clip and its words, under the row", await until(() => film.evaluate((v) => v.videoWidth > 600)) && await o2.locator("video").evaluateAll((all) => all.filter((v) => v.checkVisibility()).length) === 1
      && await row(o2, "peek.enabled", " .about .lead").isVisible() && await o2.locator(".stage").isHidden());
    await info.click(); await film.waitFor({ state: "hidden" });
    check("...and the same button puts them away", await info.getAttribute("aria-expanded") === "false");
  }, tidy);

  check("no errors on the two settings pages", errs.length === 0, errs.join(" | "));
} catch (e) { check("the script itself", false, e.stack ?? e.message); }
finally { await ctx.close(); }
process.exit(end());
