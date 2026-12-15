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
  await opt.locator(".row", { hasText: "Reduce animations" }).locator("input").evaluate(i => i.click());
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
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); fs.rmSync(userDir, { recursive: true, force: true }); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
