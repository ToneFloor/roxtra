// Theme creator end to end (headless Chromium, extension pages only: no roblox.com). Options page > Appearance > Theme packs >
// "Create a theme": the lazy module loads, a click on the preview's top bar selects it, a typed colour re-draws the preview, the
// dark palette is edited separately, Undo steps back, Apply stores the compiled pack; the Classic mode lists every colour; the
// creator's own chrome is neutral (no blue/purple) and its preview and side panel never overlap, in light and dark.
// Build first: RX_OUT=dist-rgmisc-t npm run build, then RX_OUT=dist-rgmisc-t node test/e2e-themecreator.mjs  (SHOTS=<dir>)
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots/themecreator"); fs.mkdirSync(OUT, { recursive: true });
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-prof-"));
const ctx = await chromium.launchPersistentContext(userDir, { channel: "chromium", headless: true, viewport: { width: 1366, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const rgb = (c) => (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
// blue/purple = hue 200..300 with real saturation
const bluish = (c) => { const [r, g, b] = rgb(c).map((x) => x / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn < 0.15) return false;
  let hh = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; hh *= 60; if (hh < 0) hh += 360; return hh >= 200 && hh <= 300; };

try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  const opt = await ctx.newPage(); const errs = []; opt.on("pageerror", (e) => errs.push(e.message));
  await opt.goto(`chrome-extension://${id}/options/options.html#g-Appearance`);
  await opt.click("#theme-packs > summary");
  await opt.waitForSelector("#rx-themepacks");
  check("creator module not loaded before the click", await opt.evaluate(() => !document.querySelector("#rx-theme-creator") && !performance.getEntriesByType("resource").some((r) => r.name.includes("themecreator-ui"))));
  await opt.locator("#rx-themepacks button", { hasText: "Create a theme" }).click();
  const tc = opt.locator("#rx-theme-creator");
  await tc.waitFor();
  check("creator opens in Visual mode (preview is clickable)", await tc.locator(".tc-canvas[data-visual]").count() === 1);

  // click the top bar (its left end, not the search box inside it)
  const top = tc.locator(".tm-top");
  await top.click({ position: { x: 8, y: 8 } });
  check("click selects the top bar", await tc.locator(".tc-side h4").innerText() === "Top bar" && await tc.locator(".tm-top.tc-sel").count() === 1);
  const hover = await tc.locator(".tc-label").evaluate((e) => e.textContent);
  await tc.locator(".tm-panel").hover({ position: { x: 4, y: 4 } });
  check("hover outlines a part and names it", await tc.locator(".tc-hot").count() === 1 && await tc.locator(".tc-label.on").innerText() === "Panel", `before=${hover}`);

  const setText = async (key, val) => { const t = tc.locator(`.tc-f[data-field="${key}"] input[type=text]`); await t.fill(val); await t.press("Enter"); };
  await setText("topBar", "#2a6b3c");
  check("typed colour re-draws the preview (light)", rgb(await top.evaluate((e) => e.style.backgroundColor)).join() === "42,107,60");
  const ratioText = await tc.locator('.tc-f[data-field="topBarText"] small').last().innerText();
  check("text field shows its contrast on the top bar", /:1 on topBar/.test(ratioText), ratioText);
  await opt.locator("#rx-theme-creator").screenshot({ path: path.join(OUT, "visual-light.png") });

  await tc.locator(".tc-view button", { hasText: "Dark" }).click();
  const darkDefault = await top.evaluate((e) => e.style.backgroundColor);
  check("dark preview starts from Roblox's dark top bar", rgb(darkDefault).join() === "25,26,31", darkDefault);
  await top.click({ position: { x: 8, y: 8 } });
  await setText("topBar", "#101010");
  check("dark palette edited separately", rgb(await top.evaluate((e) => e.style.backgroundColor)).join() === "16,16,16");
  await opt.locator("#rx-theme-creator").screenshot({ path: path.join(OUT, "visual-dark.png") });
  await tc.locator("button", { hasText: "Undo" }).click();
  check("Undo restores the dark default", rgb(await top.evaluate((e) => e.style.backgroundColor)).join() === "25,26,31", await tc.locator(".tc-hist").innerText());
  await tc.locator(".tc-view button", { hasText: "Light" }).click();
  check("light edit kept", rgb(await top.evaluate((e) => e.style.backgroundColor)).join() === "42,107,60");

  // radius slider on the panel
  await tc.locator(".tm-panel").click({ position: { x: 4, y: 4 } });
  await tc.locator('.tc-f[data-field="radius"] input[type=range]').fill("2");
  check("size slider re-draws corners", await tc.locator(".tm-panel").evaluate((e) => e.style.borderRadius) === "2px");

  await tc.locator(".tc-bar input[type=text]").fill("Forest test");
  await tc.locator("button", { hasText: "Apply to Roblox" }).click();
  await opt.waitForFunction(() => chrome.storage.local.get("roxtra.themeCss").then((g) => !!g["roxtra.themeCss"]));
  const st = await opt.evaluate(() => chrome.storage.local.get(["roxtra.themeCss", "roxtra.themePack"]));
  check("Apply stores the compiled pack", st["roxtra.themeCss"].css.includes("#2a6b3c") && st["roxtra.themeCss"].css.includes("--rxt-radius:2px") && st["roxtra.themePack"].pack.name === "Forest test" && st["roxtra.themePack"].source === "creator");
  check("panel shows it as active with Edit in creator", /Forest test/.test(await opt.locator("#rx-themepacks .tp-active").innerText()) && await opt.locator("#rx-themepacks .tp-active button", { hasText: "Edit in creator" }).count() === 1);

  // look: neutral chrome, no overlap, light and dark
  for (const scheme of ["light", "dark"]) {
    await opt.emulateMedia({ colorScheme: scheme });
    await opt.waitForTimeout(250);
    const look = await opt.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const pressed = getComputedStyle(q("#rx-theme-creator .tc-seg button[aria-pressed=true]")).backgroundColor;
      const sel = getComputedStyle(q("#rx-theme-creator .tc-sel")).outlineColor;
      const a = q("#rx-theme-creator .tc-canvas").getBoundingClientRect(), b = q("#rx-theme-creator .tc-side").getBoundingClientRect();
      const overlap = !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
      const bar = [...document.querySelectorAll("#rx-theme-creator .tc-bar > *")].map((e) => e.getBoundingClientRect());
      let barOverlap = false;
      for (let i = 0; i < bar.length; i++) for (let j = i + 1; j < bar.length; j++) { const x = bar[i], y = bar[j]; if (x.width && y.width && !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top)) barOverlap = true; }
      return { pressed, sel, overlap, barOverlap, bg: getComputedStyle(q("#rx-theme-creator")).backgroundColor };
    });
    check(`${scheme}: creator chrome is neutral (no blue/purple)`, !bluish(look.pressed) && !bluish(look.sel) && !bluish(look.bg), JSON.stringify(look));
    check(`${scheme}: preview, side panel and toolbar do not overlap`, !look.overlap && !look.barOverlap);
    await opt.locator("#rx-theme-creator").screenshot({ path: path.join(OUT, `chrome-${scheme}.png`) });
  }
  await opt.emulateMedia({ colorScheme: "light" });
  await opt.setViewportSize({ width: 760, height: 900 });
  await opt.waitForTimeout(200);
  const narrow = await opt.evaluate(() => { const a = document.querySelector("#rx-theme-creator .tc-canvas").getBoundingClientRect(), b = document.querySelector("#rx-theme-creator .tc-side").getBoundingClientRect(); return b.top >= a.bottom - 1; });
  check("narrow window: side panel moves under the preview", narrow);
  await opt.setViewportSize({ width: 1366, height: 900 });

  // Close with unsaved changes asks twice
  await tc.locator(".tc-side .tc-f input[type=text]").first().fill("#336633");
  await tc.locator(".tc-side .tc-f input[type=text]").first().press("Enter");
  const closeBtn = tc.locator(".tc-bar button").last();
  await closeBtn.click();
  check("Close with unsaved changes asks again", /discard/i.test(await closeBtn.innerText()) && await opt.locator("#rx-theme-creator").count() === 1);
  await closeBtn.click();
  check("second click closes", await opt.locator("#rx-theme-creator").count() === 0);

  // Classic mode: every colour listed, preview not clickable
  await opt.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "theme.creatorMode": "classic" } }); });
  await opt.reload(); await opt.click("#theme-packs > summary"); await opt.waitForSelector("#rx-themepacks");
  await opt.locator("#rx-themepacks button", { hasText: "Create a theme" }).click();
  await opt.locator("#rx-theme-creator").waitFor();
  const fields = await opt.locator("#rx-theme-creator .tc-side .tc-f").count();
  check("Classic: side lists every colour and size", fields >= 33 && await opt.locator("#rx-theme-creator .tc-canvas[data-visual]").count() === 0, `${fields} fields`);
  await opt.locator('#rx-theme-creator .tc-f[data-field="accent"] input[type=text]').fill("#c8161d");
  await opt.locator('#rx-theme-creator .tc-f[data-field="accent"] input[type=text]').press("Enter");
  check("Classic: edit re-draws the preview", rgb(await opt.locator("#rx-theme-creator [data-part=primary]").evaluate((e) => e.style.backgroundColor)).join() === "200,22,29");
  await opt.locator("#rx-theme-creator").screenshot({ path: path.join(OUT, "classic.png") });
  check("options page has no errors", errs.length === 0, errs.join(" | "));
} finally {
  await ctx.close();
  fs.rmSync(userDir, { recursive: true, force: true });
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
