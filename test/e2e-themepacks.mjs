// Theme packs end to end (headless Chromium, live logged-out roblox.com): the Appearance > Theme packs panel imports, previews,
// applies and removes packs; the stored CSS is in the page before DOMContentLoaded (no flash); a light pack (Paper) and a dark
// pack (Midnight Red, which also switches Roblox to dark) re-colour charts, catalog, a game, a profile and the login page with
// no page errors and main text at >= 4.5:1. Screenshots: SHOTS=<dir> (default test/shots/themepacks).
// Build first: RX_OUT=dist-theme npm run build, then RX_OUT=dist-theme node test/e2e-themepacks.mjs
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots/themepacks"); fs.mkdirSync(OUT, { recursive: true });
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-prof-"));
const ctx = await chromium.launchPersistentContext(userDir, { channel: "chromium", headless: true, viewport: { width: 1366, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const PAGES = { charts: "https://www.roblox.com/charts", catalog: "https://www.roblox.com/catalog", game: "https://www.roblox.com/games/920587237/Adopt-Me",
  profile: "https://www.roblox.com/users/1/profile", login: "https://www.roblox.com/home" };
// main text: headings, names and body copy that a theme must keep readable
const MAIN_TEXT = "h1, h2, h3, .game-card-name, .item-card-name, .text-title-medium, .text-title-large, .games-list-header, .game-description, .profile-about-content-text, .user-profile-header h1, label, .text-body-medium, p";

async function contrastReport(page) {
  return page.evaluate((sel) => {
    const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; };
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
    const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
    const bgOf = (el) => { // up to the nearest opaque background, then lay the translucent ones on top; a picture on the way = not judged
      const layers = [];
      for (let e = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e), c = parse(cs.backgroundColor);
        if (c && c[3] > 0) layers.push(c);
        if (c && c[3] >= 1) break;
        if (/url\(/.test(cs.backgroundImage)) return null;
      }
      let bg = [255, 255, 255, 1];
      for (const c of layers.reverse()) bg = over(c, bg);
      return bg;
    };
    const rows = [];
    for (const el of document.querySelectorAll(sel)) {
      if (el.closest("[id^='rx-'],.rxs,#header,footer,.modal,[role='dialog'],[aria-hidden='true']")) continue;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight * 2 || cs.visibility === "hidden" || cs.display === "none" || +cs.opacity < 0.5) continue;
      if (!el.textContent.trim()) continue;
      const bg = bgOf(el); if (!bg) continue; // text on a picture: not judged here
      const fg = parse(cs.color); if (!fg) continue;
      const f = over(fg, bg), x = lum(f), y = lum(bg);
      rows.push({ t: el.tagName + "." + String(el.className).split(" ")[0], text: el.textContent.trim().slice(0, 30), ratio: +((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(2), fg: cs.color, bg: `rgb(${bg.slice(0, 3).map(Math.round)})` });
      if (rows.length >= 60) break;
    }
    return rows;
  }, MAIN_TEXT);
}

try {
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;

  // ── options page: the panel, preview of a pasted pack, injection cases, built-in apply ──
  const opt = await ctx.newPage(); const optErrs = []; opt.on("pageerror", (e) => optErrs.push(e.message));
  await opt.goto(`chrome-extension://${id}/options/options.html#g-Appearance`);
  await opt.click("#theme-packs > summary");
  await opt.waitForSelector("#rx-themepacks");
  const inAppearance = await opt.locator("#tabs [aria-current]").innerText();
  check("Theme packs use the full Appearance width", inAppearance === "Appearance"
    && await opt.locator("#theme-packs").evaluate(p => p.clientWidth >= document.querySelector(".settings-panes").clientWidth));
  check("four built-in packs listed", await opt.locator("#rx-themepacks .tp-card").count() >= 4);
  // a hostile pasted pack: imported with the dangerous parts removed and explained
  const hostile = { roxtraTheme: 1, name: "Bad <b>pack</b>", mode: "dark", colors: { background: "#000", textStrong: "#fff", text: "red;}*{display:none" },
    images: { pageBackground: "https://evil.example/a.png" }, icons: { navHome: "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'><script>alert(1)</script><path d='M0 0' fill='currentColor'/></svg>" },
    css: "@import url(https://evil.example/x.css); #rx-confirm{display:none}" };
  await opt.locator("#rx-themepacks button", { hasText: "Paste JSON" }).click();
  await opt.locator("#rx-themepacks textarea").fill(JSON.stringify(hostile));
  await opt.locator("#rx-themepacks button", { hasText: "Check this pack" }).click();
  const notes = await opt.locator("#rx-themepacks .tp-prev").innerText();
  check("hostile pack: removed parts are explained", /pageBackground/.test(notes) && /css was removed/.test(notes) && /text:/.test(notes), notes.slice(0, 200).replace(/\n/g, " | "));
  await opt.locator("#rx-themepacks .tp-prev button", { hasText: "Apply" }).click();
  await opt.waitForTimeout(300);
  const stored = await opt.evaluate(() => chrome.storage.local.get(["roxtra.themeCss", "roxtra.themePack"]));
  const hostileCss = stored["roxtra.themeCss"]?.css ?? "";
  const decoded = [...hostileCss.matchAll(/base64,([A-Za-z0-9+/=]+)/g)].map((m) => Buffer.from(m[1], "base64").toString("utf8")).join(" ");
  check("hostile pack: stored CSS has no import, foreign URL, script or handler", hostileCss.length > 0 && !/@import|evil\.example|display:none|rx-confirm/.test(hostileCss) && !/script|onload/i.test(decoded), `${hostileCss.length} bytes`);
  check("hostile pack: name stripped of markup", stored["roxtra.themePack"]?.pack?.name === "Bad bpack/b", stored["roxtra.themePack"]?.pack?.name);

  // the worked example from docs/THEMING.md, pasted as a user would, with its extra CSS allowed
  const example = fs.readFileSync("docs/THEMING.md", "utf8").match(/<!-- example-start -->\s*```json\s*([\s\S]*?)```/)[1];
  await opt.locator("#rx-themepacks textarea").isVisible() || await opt.locator("#rx-themepacks button", { hasText: "Paste JSON" }).click();
  await opt.locator("#rx-themepacks textarea").fill(example);
  await opt.locator("#rx-themepacks button", { hasText: "Check this pack" }).click();
  const exNotes = await opt.locator("#rx-themepacks .tp-prev").innerText();
  check("worked example: previews with light and dark pictures and no warnings", await opt.locator("#rx-themepacks .tp-mock").count() === 2 && !/below the 4.5|ignored|removed/.test(exNotes), exNotes.slice(0, 160).replace(/\n/g, " | "));
  await opt.locator("#rx-themepacks").screenshot({ path: path.join(OUT, "options-themepacks-preview.png") });
  await opt.locator("#rx-themepacks .tp-chk input").check();
  await opt.locator("#rx-themepacks .tp-prev button", { hasText: "Apply" }).click();
  await opt.waitForTimeout(300);
  const ex = await opt.evaluate(() => chrome.storage.local.get("roxtra.themeCss"));
  check("worked example applied with its extra CSS (user ticked it)", ex["roxtra.themeCss"].mode === "" && ex["roxtra.themeCss"].css.includes(".game-card-name { font-weight: 700 }"));

  async function applyBuiltin(name) {
    await opt.locator("#rx-themepacks .tp-card", { hasText: name }).locator("button", { hasText: "Preview" }).click();
    await opt.locator("#rx-themepacks .tp-prev button", { hasText: "Apply" }).click();
    await opt.waitForTimeout(300);
    return (await opt.evaluate(() => chrome.storage.local.get("roxtra.themeCss")))["roxtra.themeCss"];
  }

  // no-flash probe: was <style id="roxtra-pack"> in the DOM by DOMContentLoaded?
  await ctx.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.rxPackAtDcl = String(!!document.getElementById("roxtra-pack")); }); });

  for (const [packName, want] of [["Paper", "light"], ["Midnight Red", "dark"]]) {
    const s = await applyBuiltin(packName);
    check(`${packName}: stored (${s?.css.length} bytes CSS, mode ${s?.mode})`, s?.mode === want && s.css.includes(`ROXTRA theme pack: ${packName}`));
    for (const [key, url] of Object.entries(PAGES)) {
      const page = await ctx.newPage(); const errs = [];
      page.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack ?? "") && !/Maximum call stack/.test(e.message)) errs.push(e.message); });
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
        await page.waitForTimeout(5000);
        const st = await page.evaluate(() => ({ dcl: document.documentElement.dataset.rxPackAtDcl, body: document.body.className, pack: document.getElementById("roxtra-pack")?.textContent.length ?? 0,
          bg: getComputedStyle(document.body).backgroundColor, surf: getComputedStyle(document.body).getPropertyValue("--color-surface-0").trim() }));
        check(`${packName} ${key}: pack CSS in the page before DOMContentLoaded`, st.dcl === "true" && st.pack > 500, `dcl=${st.dcl}`);
        check(`${packName} ${key}: Roblox in ${want} mode`, st.body.includes(`${want}-theme`), st.body);
        check(`${packName} ${key}: page background is the pack's`, st.surf === (want === "light" ? "#f5f1e8" : "#0e0c0d"), `${st.surf} ${st.bg}`);
        const rows = await contrastReport(page);
        const low = rows.filter((r) => r.ratio < 4.5);
        check(`${packName} ${key}: main text >= 4.5:1 (${rows.length} checked)`, rows.length > 0 && low.length === 0, low.slice(0, 4).map((r) => `${r.t} "${r.text}" ${r.ratio} ${r.fg} on ${r.bg}`).join(" | "));
        check(`${packName} ${key}: no page errors`, errs.length === 0, errs.slice(0, 2).join(" | "));
        await page.screenshot({ path: path.join(OUT, `${want}-${packName.replace(/\s+/g, "-").toLowerCase()}-${key}.png`) });
      } catch (e) { check(`${packName} ${key}: loaded`, false, String(e).slice(0, 160)); }
      await page.close();
    }
  }

  // live remove: the open page loses the pack without a reload
  const live = await ctx.newPage();
  await live.goto(PAGES.charts, { waitUntil: "domcontentloaded" }); await live.waitForTimeout(3000);
  await opt.locator("#rx-themepacks .tp-active button", { hasText: "Remove" }).click();
  const after = await opt.evaluate(() => chrome.storage.local.get(["roxtra.themeCss", "roxtra.themePack"]));
  const gone = await live.waitForFunction(() => !(document.getElementById("roxtra-pack")?.textContent ?? ""), null, { timeout: 5000 }).then(() => 0, () => live.evaluate(() => document.getElementById("roxtra-pack")?.textContent.length));
  check("Remove clears storage and the open page's pack CSS", gone === 0 && !after["roxtra.themeCss"] && !after["roxtra.themePack"], `left=${gone} stored=${Object.keys(after)}`);
  check("options page has no errors", optErrs.length === 0, optErrs.join(" | "));
} finally {
  await ctx.close();
  fs.rmSync(userDir, { recursive: true, force: true });
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed. Screenshots: ${OUT}`);
process.exit(failed ? 1 : 0);
