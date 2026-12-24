// What the look settings and a worn theme pack do to a page: node build.mjs --test && RX_OUT=dist-test node test/look/appearance.browser.mjs
// Breaks if: a default is missing at the first paint, a change needs a reload, the order (settings, pack, own CSS) turns round, or a pack
// leaves Roblox in the wrong light or dark mode.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { load } from "../kit.mjs";
import { checks, closeWelcome, no, sitePage, store, stored, style, until } from "./page.mjs";

const T = await load("features/look/pack/pack.shared.ts");
const b = await openBrowser(), body = (p) => p.locator("body"), token = (p, n) => body(p).evaluate((e, k) => getComputedStyle(e).getPropertyValue(k).trim(), n);
b.ctx.setDefaultTimeout(5000);
const HTML = sitePage({ content: `<div class="ads-container">Ad</div><button class="btn-primary-md">Buy</button><button class="btn-control-md">Follow</button><img id="ph" src="https://tr.rbxcdn.com/GameIcon3/150/150/Image/Png"><div class="game-home-page-container"><div><div data-testid="home-page-game-grid">First</div><div data-testid="home-page-game-grid">Last</div></div></div>` });
const IMG = { "https://tr.rbxcdn.com/*": {} };
const wear = (name) => { const pack = T.validatePack(T.BUILTIN_PACKS.find((x) => x.id === name).pack, { svg: () => null }).pack; return store(b, { "roxtra.themePack": { pack, source: `builtin:${name}`, allowCss: true, revision: name }, "roxtra.themeCss": T.storedCss(pack, true) }); };
await closeWelcome(b.ctx);
await checks(() => b.close(), {
  async "defaults: no ads, Home's last list drawn late, nothing else"() {
    const p = await b.page("/x", HTML, IMG); await until(() => p.locator(".ads-container").isVisible(), false, "no ads"); const grids = p.getByTestId("home-page-game-grid"); await until(() => style(grids.last(), "content-visibility"), "auto", "drawn late"); assert.equal(await style(grids.first(), "content-visibility"), "visible", "the first one keeps its real height");
    await b.set({ "ui.hideAds": false }); await until(() => p.locator(".ads-container").isVisible(), true, "live"); await b.set({ "ui.hideAds": true }); await p.close();
  },
  async "accent, corners, font, width and AMOLED, live and readable"() {
    const p = await b.page("/x", HTML, IMG), buy = p.locator(".btn-primary-md");
    await b.set({ "theme.accentOn": true, "theme.accent": "#ffee00", "theme.roundness": "round", "theme.font": "mono", "theme.amoled": true });
    await until(() => style(buy, "background-color"), "rgb(255, 238, 0)", "accent"); assert.equal(await style(buy, "color"), "rgb(0, 0, 0)", "black on yellow"); assert.equal(await style(buy, "border-radius"), "18px"); assert.match(await style(buy, "font-family"), /monospace/);
    assert.match(await token(p, "--color-surface-0"), /^#0{3,6}$/);
    await b.set({ "theme.accentOn": false, "theme.roundness": "default", "theme.font": "default", "theme.amoled": false }); await until(() => style(buy, "border-radius"), "0px", "Roblox's own again"); await p.close();
  },
  async "a pack is worn before the page is drawn, turns the mode, and gives it back"() {
    await wear("paper"); await b.ctx.addInitScript(() => { addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.dcl = getComputedStyle(document.body).backgroundColor; }); });
    // like the real site, the page has a script in its head to wait for; ours has that long
    const slow = { "https://js.rbxcdn.com/head.js": async () => { await new Promise((r) => setTimeout(r, 150)); return { headers: { "content-type": "text/javascript" }, json: 0 }; } };
    const p = await b.page("/x", HTML.replace("<head>", '<head><script src="https://js.rbxcdn.com/head.js"></script>'), { ...IMG, ...slow }); assert.equal(await p.evaluate(() => document.documentElement.dataset.dcl), "rgb(245, 241, 232)"); await until(() => body(p).getAttribute("class"), /light-theme/, "light");
    await b.set({ "adv.customCss": "body.rbx-body{background-color:rgb(1, 2, 3)!important}" }); await until(() => style(body(p), "background-color"), "rgb(1, 2, 3)", "own CSS wins"); await b.set({ "adv.customCss": "" });
    await b.worker.evaluate(() => chrome.storage.local.remove(["roxtra.themePack", "roxtra.themeCss"])); await until(() => body(p).getAttribute("class"), /dark-theme/, "Roblox's own mode is back"); await p.close();
  },
  async "a pack from 0.8.0 is refreshed once"() {
    const pack = { roxtraTheme: 1, name: "Old", author: "me", version: "1.0", mode: "dark", colors: { accent: "#ffee00", accentText: "#ffffff" }, sizes: {}, fonts: {}, images: {}, icons: {} };
    await store(b, { "roxtra.themePack": { pack, source: "import", allowCss: false }, "roxtra.themeCss": { css: "/* ROXTRA theme pack: Old */\nbody.rbx-body .btn-primary-md{background-color:#ffee00!important;color:#ffffff!important}", mode: "dark", name: "Old" } });
    const p = await b.page("/x", HTML, IMG); await until(() => style(p.locator(".btn-primary-md"), "color"), "rgb(0, 0, 0)", "readable now"); assert.ok(T.isCurrent((await stored(b, "roxtra.themeCss")).css)); await p.close();
    await b.worker.evaluate(() => chrome.storage.local.remove(["roxtra.themePack", "roxtra.themeCss"]));
  },
  async "classic icons only replace Roblox's placeholders; calm beats smooth"() {
    await b.set({ "ui.classicPlaceIcons": true, "ui.smoothMotion": true, "perf.reduceMotion": true });
    const p = await b.page("/x", HTML, IMG); await until(() => style(p.locator("#ph"), "content"), /^url\("data:image/, "icon"); assert.equal(await p.locator("html").getAttribute("data-rx-still") !== null, true);
    await b.set({ "ui.classicPlaceIcons": false, "ui.smoothMotion": false, "perf.reduceMotion": false }); await until(() => p.locator("html").getAttribute("data-rx-still"), null, "live"); await p.close();
  },
  async [no]() { assert.deepEqual(b.leaks, []); },
});
