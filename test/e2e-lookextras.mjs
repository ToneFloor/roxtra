// MOCK ONLY: the setting-gated stylesheets global.ts @imports (RoGold ports): "Classic default place icons" (ui.classicPlaceIcons ->
// content/classicicons.css), "Lighter visuals" (perf.lighter -> content/lighter.css) and "Hide the Buy Robux bonus banner"
// (ui.hideRobuxBonus -> content/robuxbonus.css). A stub /upgrades/robux page (only the always-on scripts run there; no Roblox request
// leaves the browser). Off (default): no @import at all and nothing changes. On: each rule does its one job and leaves the rest alone.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-lx-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const URL_ = "https://www.roblox.com/upgrades/robux";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const PAGE = `<!doctype html><html><head><title>Robux</title><style>.glass{backdrop-filter:blur(12px);width:100px;height:40px}.fx{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}</style></head>
<body class="light-theme rbx-body"><div id="robux-redesign-page">
<div data-section-type="PAYMENTS_PRODUCT_SECTION_TYPE_PERSONALIZED_BONUS"><div class="light-theme" id="bonus-banner">Play Some Game for bonus items</div><div class="light-theme" id="bonus-packs"><button data-product-id="1">400 Robux</button></div></div>
<div data-section-type="PAYMENTS_PRODUCT_SECTION_TYPE_PRODUCTS_LIST"><div class="light-theme" id="packages">no product ids here</div></div></div>
<ul class="game-cards"><li><img id="def3" src="https://tr.rbxcdn.com/180DAY-a/150/150/GameIcon3/Webp/noFilter"></li><li><img id="def11" src="https://tr.rbxcdn.com/180DAY-a/150/150/GameIcon11/Webp/noFilter"></li><li><img id="real" src="https://tr.rbxcdn.com/180DAY-b/150/150/Image/Webp/noFilter"></li></ul>
<div class="glass" id="glass"></div><div class="name-effect-rainbow fx" id="fx"></div><div class="rx-spin fx" id="spinner"></div></body></html>`;
async function open() {
  const p = await ctx.newPage();
  await p.route(/^https:\/\/tr\.rbxcdn\.com\//, (r) => r.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await p.route(/^https:\/\/(?!www\.|tr\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => r.fulfill({ status: 404, body: "{}" }));
  await p.route("https://www.roblox.com/**", (r) => r.request().url() === URL_ ? r.fulfill({ status: 200, contentType: "text/html", body: PAGE }) : r.fulfill({ status: 404, body: "" }));
  await p.goto(URL_, { waitUntil: "load" });
  await p.waitForTimeout(600);
  return p;
}
const probe = (p) => p.evaluate(() => {
  const cs = (id) => getComputedStyle(document.getElementById(id));
  return { imports: [...(document.getElementById("roxtra-global")?.textContent ?? "").matchAll(/content\/(\w+)\.css/g)].map((m) => m[1]),
    def3: cs("def3").content, def11: cs("def11").content, real: cs("real").content, glass: cs("glass").backdropFilter, fx: cs("fx").animationPlayState, spinner: cs("spinner").animationPlayState,
    lite: getComputedStyle(document.documentElement).getPropertyValue("--rx-lite").trim(), banner: cs("bonus-banner").display, packs: cs("bonus-packs").display, packages: cs("packages").display };
});
try {
  let p = await open();
  let r = await probe(p);
  check("off (default): nothing imported, page untouched", r.imports.length === 0 && r.def3 === "normal" && r.glass === "blur(12px)" && r.fx === "running" && r.banner !== "none" && r.lite === "", JSON.stringify(r));
  await p.close();

  await setSettings({ "ui.classicPlaceIcons": true });
  p = await open(); r = await probe(p);
  check("classic icons: only that sheet is imported", JSON.stringify(r.imports) === '["classicicons"]', JSON.stringify(r.imports));
  check("classic icons: default placeholder shows a classic icon", /^url\("data:image\/webp;base64,/.test(r.def3), r.def3.slice(0, 60));
  check("classic icons: GameIcon11 maps to a classic icon too, different from GameIcon3", /^url\("data:image\/webp/.test(r.def11) && r.def11 !== r.def3);
  check("classic icons: a real game icon is left alone", r.real === "normal", r.real.slice(0, 40));
  const drawn = await p.$eval("#def3", (i) => i.getBoundingClientRect().width > 0);
  check("classic icons: the image still has its box", drawn);
  await setSettings({ "ui.classicPlaceIcons": false, "perf.lighter": true });
  await p.waitForTimeout(400); r = await probe(p);
  check("lighter: switches live, classic sheet gone", JSON.stringify(r.imports) === '["lighter"]' && r.def3 === "normal", JSON.stringify(r.imports));
  check("lighter: no backdrop blur", r.glass === "none", r.glass);
  check("lighter: cosmetic effect held still, Roxtra's own spinner keeps going", r.fx === "paused" && r.spinner === "running", JSON.stringify([r.fx, r.spinner]));
  check("lighter: --rx-lite is set for the 3D viewer", r.lite === "1", r.lite);
  await setSettings({ "perf.lighter": false, "ui.hideRobuxBonus": true });
  await p.waitForTimeout(400); r = await probe(p);
  check("robux bonus: the banner in the bonus section is hidden", r.banner === "none", r.banner);
  check("robux bonus: the bonus packages and the normal package list stay", r.packs !== "none" && r.packages !== "none", JSON.stringify([r.packs, r.packages]));
  await setSettings({ "ui.hideRobuxBonus": false, "ui.smoothMotion": true, "ui.classicPlaceIcons": true });
  await p.waitForTimeout(400); r = await probe(p);
  check("several sheets at once (with Smoother animations)", r.imports.sort().join() === "classicicons,motion", JSON.stringify(r.imports));
  await setSettings({ "perf.reduceMotion": true });
  await p.waitForTimeout(400); r = await probe(p);
  check("Reduce animations still drops motion.css, keeps the others", r.imports.join() === "classicicons", JSON.stringify(r.imports));
  await setSettings({ "perf.reduceMotion": false, "ui.smoothMotion": false, "ui.classicPlaceIcons": false });
  await p.close();
} finally { await ctx.close(); }
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
