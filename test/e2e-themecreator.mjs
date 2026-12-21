// Theme creator end to end (headless Chromium, extension pages only: no roblox.com). Options page > Appearance > Theme packs >
// "Create a theme": the lazy module loads, a click on the preview's top bar selects it, a typed colour re-draws the preview, the
// dark palette is edited separately, Undo steps back, Apply stores the compiled pack; the Classic mode lists every colour; the
// creator's own chrome is neutral (no blue/purple) and its preview and side panel never overlap, in light and dark.
// Build first: node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-themecreator.mjs  (SHOTS=<dir>)
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, deepPages, overColour, parts, press, settled, soon } from "../next/test/look/page.mjs";
import path from "node:path"; import fs from "node:fs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots/themecreator"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-tcreator-", { channel: "chromium", headless: true, viewport: { width: 1366, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const rgb = (c) => (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
const step = parts(check, ctx);
// blue/purple = hue 200..300 with real saturation
const bluish = (c) => { const [r, g, b] = rgb(c).map((x) => x / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn < 0.15) return false;
  let hh = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; hh *= 60; if (hh < 0) hh += 360; return hh >= 200 && hh <= 300; };

try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  await closeWelcome(ctx); await deepPages(ctx);
  const opt = await ctx.newPage(); const errs = []; opt.on("pageerror", (e) => errs.push(e.message));
  await opt.goto(`chrome-extension://${id}/options/options.html#g-Appearance`);
  await opt.waitForSelector("#rx-themepacks", { timeout: 15000 });
  const btn = (name) => opt.getByRole("button", { name, exact: true });
  check("creator module not loaded before the click", await opt.evaluate(() => !document.querySelector("#rx-theme-creator") && !performance.getEntriesByType("resource").some((r) => /creator/.test(r.name))));
  await press(btn("Create a theme"));
  const tc = opt.locator("#rx-theme-creator"), part = (name) => tc.locator(`[data-part="${name}"]`).first(), field = (key) => tc.locator(`[data-field="${key}"]`);
  const bg = (loc) => loc.evaluate((e) => getComputedStyle(e).backgroundColor), bgIs = async (loc, want) => rgb(await soon(() => bg(loc), (c) => rgb(c).join() === want)).join() === want;
  const box = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }), near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
  const top = part("topBar"), picker = tc.locator("button[aria-haspopup=listbox]").first();
  const setText = async (key, val) => { const t = field(key).locator("input:not([type=color]):not([type=range])"); await t.waitFor(); await settled(t); await t.fill(val); await t.press("Enter"); };
  const closeBtn = tc.getByRole("button", { name: /^(Close|Discard changes)$/ });
  const now = opt.locator("#rx-themepacks .pp-now");
  await tc.waitFor();
  check("creator opens in Visual mode (preview is clickable)", await tc.locator(".pc-view[data-visual]").count() === 1);

  await step("click and hover", async () => {
    // click the top bar (its left end, not the search box inside it)
    await press(top, { position: { x: 8, y: 8 } });
    const marked = await soon(async () => near(await box(tc.locator(".pc-mark")), await box(top)));
    check("click selects the top bar", /Top bar/.test(await soon(() => picker.innerText(), (t) => /Top bar/.test(t))) && marked, `marked=${marked}`);
    const hover = await tc.locator(".pc-tag").evaluate((e) => e.textContent);
    await part("panel").hover({ position: { x: 4, y: 4 } });
    const named = await soon(async () => await tc.locator(".pc-hot:not([hidden])").count() === 1 ? tc.locator(".pc-tag").innerText() : "", (t) => t === "Panel");
    check("hover outlines a part and names it", named === "Panel" && await soon(async () => near(await box(tc.locator(".pc-hot")), await box(part("panel")))), `before=${hover} now=${named}`);
  });

  await step("light colours", async () => {
    await setText("topBar", "#2a6b3c");
    check("typed colour re-draws the preview (light)", await bgIs(top, "42,107,60"));
    const ratioText = await soon(() => field("topBarText").innerText(), (t) => /:1 on top bar/.test(t));
    check("text field shows its contrast on the top bar", /:1 on top bar/.test(ratioText), ratioText);
    await opt.locator("#rx-theme-creator").screenshot({ path: path.join(OUT, "visual-light.png") });
  });

  await step("dark colours", async () => {
    await press(tc.getByRole("radio", { name: "Edit dark" }));
    const darkDefault = await soon(() => bg(top), (c) => rgb(c).join() === "25,26,31");
    check("dark preview starts from Roblox's dark top bar", rgb(darkDefault).join() === "25,26,31", darkDefault);
    await press(top, { position: { x: 8, y: 8 } });
    await setText("topBar", "#101010");
    check("dark palette edited separately", await bgIs(top, "16,16,16"));
    await opt.locator("#rx-theme-creator").screenshot({ path: path.join(OUT, "visual-dark.png") });
    await press(tc.getByRole("button", { name: "Undo", exact: true }));
    check("Undo restores the dark default", await bgIs(top, "25,26,31"), await bg(top));
    await press(tc.getByRole("radio", { name: "Edit light" }));
    check("light edit kept", await bgIs(top, "42,107,60"));
  });

  await step("size", async () => {
    // radius slider on the panel, from 8 to 2 with the keyboard
    await press(part("panel"), { position: { x: 4, y: 4 } });
    const radius = field("radius").locator("input[type=range]"); await radius.waitFor(); await settled(radius); await radius.focus();
    for (let i = 0; i < 6; i++) await opt.keyboard.press("ArrowLeft");
    check("size slider re-draws corners", await soon(() => part("panel").evaluate((e) => getComputedStyle(e).borderRadius), (v) => v === "2px") === "2px");
  });

  await step("apply", async () => {
    await tc.getByLabel("Name", { exact: true }).fill("Forest test");
    await press(tc.getByRole("button", { name: "Apply to Roblox", exact: true }));
    await soon(() => opt.evaluate(() => chrome.storage.local.get("roxtra.themeCss").then((g) => !!g["roxtra.themeCss"])));
    const st = await opt.evaluate(() => chrome.storage.local.get(["roxtra.themeCss", "roxtra.themePack"]));
    check("Apply stores the compiled pack", st["roxtra.themeCss"].css.includes("#2a6b3c") && st["roxtra.themeCss"].css.includes("--rxt-radius:2px") && st["roxtra.themePack"].pack.name === "Forest test" && st["roxtra.themePack"].source === "creator");
  });

  await step("look", async () => {
    // look: neutral chrome, no overlap, light and dark
    for (const scheme of ["light", "dark"]) {
      await opt.emulateMedia({ colorScheme: scheme });
      await opt.waitForTimeout(250);
      const look = await opt.evaluate(() => {
        const q = (s) => document.querySelector(s) ?? rxDeep.all().find((e) => e.matches(s)), creator = q("#rx-theme-creator");
        const a = q(".pc-view").getBoundingClientRect(), b = q(".pc-work > .pc-side").getBoundingClientRect();
        const overlap = !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
        const bar = [...q(".pc-bar").children].map((e) => e.getBoundingClientRect());
        let barOverlap = false;
        for (let i = 0; i < bar.length; i++) for (let j = i + 1; j < bar.length; j++) { const x = bar[i], y = bar[j]; if (x.width && y.width && !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top)) barOverlap = true; }
        // every colour of the creator itself: not the preview and not the colour wells, those show the theme
        const own = rxDeep.all(creator).filter((e) => e.getClientRects().length && !e.closest(".pk-pic") && !e.matches("input[type=color]"));
        const colors = [...new Set(own.flatMap((e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor, c.borderTopColor, c.outlineColor, ...(c.boxShadow.match(/rgba?\([^)]*\)/g) ?? [])]; }))].filter((c) => !/^rgba\(.*, 0\)$/.test(c));
        return { overlap, barOverlap, n: own.length, colors };
      });
      const blue = look.colors.filter((c) => bluish(overColour(c, scheme === "dark" ? "rgb(18, 18, 21)" : "rgb(255, 255, 255)")));
      check(`${scheme}: creator chrome is neutral (no blue/purple)`, blue.length === 0 && look.n > 10 && look.colors.length > 2, JSON.stringify({ blue, n: look.n }));
      check(`${scheme}: preview, side panel and toolbar do not overlap`, !look.overlap && !look.barOverlap);
      await opt.locator("#rx-theme-creator").screenshot({ path: path.join(OUT, `chrome-${scheme}.png`) });
    }
  });

  await step("narrow window", async () => {
    await opt.emulateMedia({ colorScheme: "light" });
    await opt.setViewportSize({ width: 760, height: 900 });
    await opt.waitForTimeout(200);
    const narrow = await soon(async () => { const a = await box(tc.locator(".pc-view")), b = await box(tc.locator(".pc-work > .pc-side")); return b[1] >= a[3] - 1; });
    check("narrow window: side panel moves under the preview", narrow);
  });

  await step("close", async () => {
    // Close with unsaved changes asks twice
    await opt.setViewportSize({ width: 1366, height: 900 });
    await setText("surface", "#336633");
    await press(closeBtn);
    check("Close with unsaved changes asks again", /discard/i.test(await soon(() => closeBtn.innerText(), (t) => /discard/i.test(t))) && await tc.count() === 1);
    await press(closeBtn);
    check("second click closes", await soon(() => tc.count(), (n) => n === 0) === 0);
    check("panel shows it as active, with Edit", /Forest test/.test(await soon(() => now.innerText(), (t) => /Forest test/.test(t))) && await now.getByRole("button", { name: "Edit", exact: true }).count() === 1);
  });

  await step("classic mode", async () => {
    // Classic mode: every colour listed, preview not clickable
    await opt.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "theme.creatorMode": "classic" } }); });
    await opt.reload(); await opt.waitForSelector("#rx-themepacks", { timeout: 15000 });
    await press(btn("Create a theme"));
    await tc.waitFor(); await tc.locator("[data-field]").first().waitFor();
    const fields = await tc.locator(".pc-side [data-field]").count();
    check("Classic: side lists every colour and size", fields >= 33 && await tc.locator(".pc-view[data-visual]").count() === 0, `${fields} fields`);
    await setText("accent", "#c8161d");
    check("Classic: edit re-draws the preview", await bgIs(part("primary"), "200,22,29"));
    await opt.locator("#rx-theme-creator").screenshot({ path: path.join(OUT, "classic.png") });
  });

  check("options page has no errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e); results.push(false); } finally {
  await ctx.close();
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
