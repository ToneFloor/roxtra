// Your own pictures, font and scrollbar, plain avatar pictures, names on pasted links, layout fixes, Plus ads, the 2016 page:
// node build.mjs --test && RX_OUT=dist-test node test/look/site.browser.mjs (pictures: SHOTS, or test/shots)
// Breaks if: a choice comes after the first paint or stays after it is switched off, a picture is asked from another server, one of these fights
// a neighbour (accent, AMOLED, retro, a worn pack, streamer mode), names on pasted links load for Roblox's own links or another site's, or Roblox's own requests or links are damaged.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { openBrowser } from "../browser.mjs";
import { load } from "../kit.mjs";
import { checks, closeWelcome, no, sitePage, store, style, until } from "./page.mjs";

const T = await load("features/look/pack/pack.shared.ts"), b = await openBrowser(), out = process.env.SHOTS ?? path.resolve("test/shots");
fs.mkdirSync(out, { recursive: true });
b.ctx.setDefaultTimeout(8000);
/** With a drawn picture in place of the empty answers of the mocked file server. */
const shot = async (p, name) => {
  await p.route("https://tr.rbxcdn.com/*", (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path fill="#4a8" d="M0 0h8v8H0z"/><circle cx="4" cy="4" r="2.4" fill="#fd8"/></svg>' }));
  await p.evaluate(() => Promise.all([...document.querySelectorAll(".rx-rich img")].map((i) => { i.src += "?drawn"; return i.decode().catch(() => {}); })));
  await p.screenshot({ path: `${out}/${name}.png` });
}, count = (p, s) => p.locator(s).count();
const U = "https://www.roblox.com/users/42/profile", G = "https://www.roblox.com/games/11/tower", C = "https://www.roblox.com/communities/12/b", EVIL = "https://roblox.com.evil.com/users/1/profile", INVITE = "https://www.roblox.com/games/11/x?privateServerLinkCode=77";
const link = (href, words = href) => `<a class="text-link" target="_blank" href="${href}">${words}</a>`;
const TOKENS = `.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-300:#272930;--color-content-emphasis:#f7f7f8;--color-content-default:#d5d7dd;--color-content-muted:#bcbec8}.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-300:#f7f7f8;--color-content-emphasis:#202227;--color-content-default:#494d5a;--color-content-muted:#6a6f81}
body.rbx-body{background-color:var(--color-surface-0);color:var(--color-content-emphasis);font:14px/20px Arial}#header{background:var(--color-surface-100)!important;z-index:5}#left-navigation-container{background:var(--color-surface-100)}.content{margin:0 24px 0 324px!important;padding-top:24px;min-height:560px!important}#container-main{padding-top:64px;min-height:1500px}
.icon-logo{width:118px;height:30px;background:#888}.muted{color:var(--color-content-muted)}.text-link{color:#528bff}.section-content{padding:15px;background:var(--color-surface-300);margin:12px 0}.navbar-stream{margin:0 10px}.tile{width:120px;height:120px;background:#5a7;display:inline-block;margin-right:12px}`;
const CONTENT = `<h1>Tower Climb</h1><p>Plain text on the page.</p><p class="muted">Small grey text: 12 online, 87% liked</p><div class="section-content"><h3>About</h3><p id="about">Add me ${link(U)} and play ${link(G)} with ${link(C)} or ${link(U, "my profile")}. ${link(EVIL)} ${link(INVITE)}</p></div><div class="tile"></div><div class="tile"></div><div class="tile"></div>
<div class="subscribe-upsell-container subscribe-upsell-banner"><a href="https://www.roblox.com/plus?ctx=banner">Subscribe to Plus</a></div><div id="game-instances"><div class="padding-bottom-large" id="upsell"><a href="/plus">Get Plus</a></div><div class="padding-bottom-large" id="price"><a href="/plus">Free with Plus</a><span class="create-server-banner-text"><span class="private-server-price">100 Robux</span></span></div></div><button class="btn-primary-md">Play</button>`;
const html = (mode = "dark", content = CONTENT) => sitePage({ mode, css: TOKENS, content })
  .replace("<title>", '<link rel="icon" href="https://images.rbxcdn.com/theirs.ico"><script src="https://js.rbxcdn.com/head.js"></script><title>')
  .replace('<div class="content">', '<main class="container-main" id="container-main"><div class="content" id="content">').replace('<div id="header" class="rbx-header">', '<div id="header" class="rbx-header"><span class="icon-logo"></span><div id="navbar-stream" class="navbar-stream notification-margins">Bell</div>');
const asked = [], ok = (json) => (q) => { asked.push(q.url()); return { json }; };
const pic = (t) => ({ data: [{ targetId: t, state: "Completed", imageUrl: `https://tr.rbxcdn.com/${t}.png` }] });
const API = {
  "https://js.rbxcdn.com/head.js": async () => { await new Promise((r) => setTimeout(r, 200)); return { headers: { "content-type": "text/javascript" }, json: 0 }; },
  "https://*.rbxcdn.com/*": {}, "https://fonts.googleapis.com/*": (q) => { asked.push(q.url()); return { headers: { "content-type": "text/css" }, json: 0 }; },
  "https://users.roblox.com/v1/users/7": ok({ id: 7, description: "" }), "https://avatar.roblox.com/v1/users/7/avatar": { assets: [] }, "https://trades.roblox.com/v1/users/7/can-trade-with": { canTrade: false, status: "CannotTradeWith" }, "https://users.roblox.com/v1/users": ok({ data: [{ id: 42, name: "mika", displayName: "Mika", hasVerifiedBadge: false }] }), "https://games.roblox.com/v1/games/multiget-place-details*": ok([{ placeId: 11, universeId: 111 }]),
  "https://games.roblox.com/v1/games?*": ok({ data: [{ id: 111, name: "Tower Climb" }] }), "https://groups.roblox.com/v2/groups*": ok({ data: [{ id: 12, name: "Builders" }] }),
  "https://thumbnails.roblox.com/v1/users/*": ok(pic(42)), "https://thumbnails.roblox.com/v1/games/*": ok(pic(111)), "https://thumbnails.roblox.com/v1/groups/*": ok(pic(12)),
  "https://thumbnails.roblox.com/v1/batch": { data: [] },
};
const open = (path = "/x", mode, content) => b.page(path, html(mode, content), API), look = { "theme.logo": "", "theme.background": "", "theme.favicon": "", "theme.scrollbar": "default", "theme.font": "default" };
const under = (p) => p.evaluate(() => getComputedStyle(document.body, "::before").backgroundImage);
await closeWelcome(b.ctx);
const PNG = await b.worker.evaluate(async () => {
  const c = new OffscreenCanvas(640, 400), x = c.getContext("2d"); for (let i = 0; i < 40; i++) { x.fillStyle = i % 2 ? "#fff" : `hsl(${i * 9} 90% 45%)`; x.fillRect(i * 16, 0, 16, 400); }
  return "data:image/png;base64," + btoa(String.fromCharCode(...new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer())));
});
/** What a part leaves behind when it breaks off never reaches the next one. */
const KEY = "roxtra.settings", start = await b.worker.evaluate((k) => chrome.storage.local.get(k), KEY);
const tidy = (parts) => Object.fromEntries(Object.entries(parts).map(([name, run]) => [name, async () => {
  try { await run(); } finally {
    for (const p of b.ctx.pages().slice(1)) await p.close();
    await b.worker.evaluate(async ([k, s]) => { await chrome.storage.local.remove(["roxtra.themePack", "roxtra.themeCss"]); await chrome.storage.local.set({ [k]: s[k] ?? {} }); }, [KEY, start]);
  }
}]));
await checks(() => b.close(), tidy({
  async "nothing chosen: nothing changes, and nothing of it is loaded"() {
    const p = await open(); await until(() => count(p, 'style[data-rx="look/fixes"]'), 0, "fixes only where they belong");
    assert.equal(await under(p), "none"); assert.equal(await p.locator("link[rel=icon]").getAttribute("href"), "https://images.rbxcdn.com/theirs.ico"); assert.equal(await count(p, "#roxtra-global,#roxtra-font"), 0);
    await p.close();
  },
  async "background, logo, tab icon and scrollbar are there at the first paint, and go again without a reload"() {
    await b.set({ "theme.background": PNG, "theme.logo": PNG, "theme.favicon": PNG, "theme.scrollbar": "custom", "theme.scrollbarThumb": "#ff8800" });
    await b.ctx.addInitScript(() => addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.first = getComputedStyle(document.body, "::before").backgroundImage.includes("data:image/png") + " " + (document.querySelector("link[rel=icon]")?.href.startsWith("data:")); }));
    for (const mode of ["dark", "light"]) {
      const p = await open("/x", mode); assert.equal(await p.locator("html").getAttribute("data-first"), "true true"); assert.equal(await count(p, "link[rel=icon]"), 1);
      assert.match(await style(p.locator(".icon-logo"), "background-image"), /^url\("data:image\/png/); assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement, "::-webkit-scrollbar").width), "8px");
      assert.equal(await style(p.locator(".muted"), "color"), mode === "dark" ? "rgb(213, 215, 221)" : "rgb(73, 77, 90)", "small text is stronger"); assert.notEqual(await style(p.locator("#content"), "background-color"), "rgba(0, 0, 0, 0)", "the text keeps its plate: breaks when the rule for the big boxes outweighs it"); await p.waitForTimeout(400); await shot(p, `background-${mode}`);
      if (mode === "dark") { await b.set({ "theme.backgroundBlur": 12, "theme.backgroundDim": 60 }); await until(() => p.evaluate(() => getComputedStyle(document.body, "::before").filter), "blur(12px)", "live"); await shot(p, "background-blur-dark"); await b.set({ "theme.backgroundBlur": 0, "theme.backgroundDim": 30 }); }
      else { await b.set(look); await until(() => under(p), "none", "gone"); assert.equal(await p.locator("link[rel=icon]").getAttribute("href"), "https://images.rbxcdn.com/theirs.ico"); await until(() => style(p.locator(".icon-logo"), "background-image"), "none", "logo"); }
      await p.close();
    }
  },
  async "with the neighbours on: accent, AMOLED, retro bar, a worn pack with its own pictures"() {
    const theirs = "data:image/gif;base64,R0lGODlhAQABAAAAACw=", pack = T.validatePack({ roxtraTheme: 1, name: "Mine", author: "me", version: "1.0", mode: "dark", colors: { background: "#203040", scrollbar: "#ff0000" }, fonts: { body: "Georgia, serif" }, images: { logo: { url: theirs }, pageBackground: { url: theirs } } }, { svg: () => null }).pack;
    assert.ok(pack.images.logo && pack.images.pageBackground);
    await b.set({ "theme.background": PNG, "theme.logo": PNG, "theme.amoled": true, "theme.accentOn": true, "theme.accent": "#ffee00", "retro.header": true, "retro.flat": true, "theme.font": "mono", "theme.scrollbar": "custom" });
    const p = await open(); await until(() => under(p), /data:image\/png/, "picture"); assert.equal(await style(p.locator("#container-main"), "background-color"), "rgba(0, 0, 0, 0)", "AMOLED does not cover it");
    assert.equal(await style(p.locator(".btn-primary-md"), "background-color"), "rgb(255, 238, 0)"); await shot(p, "neighbours-dark");
    await store(b, { "roxtra.themePack": { pack, source: "import", allowCss: false, revision: "m" }, "roxtra.themeCss": T.storedCss(pack, false) }); await until(() => count(p, "#roxtra-pack"), 1, "worn");
    assert.equal(await style(p.locator("body"), "background-image"), "none", "one background"); assert.match(await style(p.locator(".icon-logo"), "background-image"), /image\/png/, "your logo"); await shot(p, "neighbours-pack");
    assert.match(await style(p.locator("#about"), "font-family"), /monospace/, "your font"); assert.equal(await style(p.locator("html"), "scrollbar-color"), "auto", "your scrollbar"); await b.set({ "theme.font": "default", "theme.scrollbar": "default" }); await until(() => style(p.locator("#about"), "font-family"), /Georgia/, "the pack's font again"); assert.match(await style(p.locator("html"), "scrollbar-color"), /^rgb\(255, 0, 0\)/);
    await b.set({ "theme.background": "", "theme.logo": "" }); await until(() => style(p.locator("body"), "background-image"), /image\/gif/, "the pack's again"); assert.match(await style(p.locator(".icon-logo"), "background-image"), /image\/gif/);
    await b.worker.evaluate(() => chrome.storage.local.remove(["roxtra.themePack", "roxtra.themeCss"])); await b.set({ "theme.amoled": false, "theme.accentOn": false, "retro.header": false, "retro.flat": false }); await p.close();
  },
  async "Google font: one address, no other text, the other rules do not wait for it"() {
    asked.length = 0; await b.set({ "theme.font": "google", "theme.googleFont": "https://fonts.google.com/specimen/Open+Sans" }); const p = await open(); await until(() => style(p.locator("#about"), "font-family"), /^"Open Sans", "Builder Sans"/, "font");
    await until(() => asked.filter((u) => u.includes("google")), ["https://fonts.googleapis.com/css?family=Open+Sans:400,600,700&display=swap"], "asked once"); await b.set({ "theme.googleFont": 'x"}*{display:none}' }); await until(() => count(p, "#roxtra-font"), 0, "refused"); await b.set(look); await p.close();
  },
  async "scrollbar: matches both modes, or is gone"() {
    const p = await open(), bar = () => p.evaluate(() => innerWidth - document.documentElement.clientWidth), html = p.locator("html");
    await b.set({ "theme.scrollbar": "theme" }); await until(() => style(html, "scrollbar-color"), "rgb(125, 128, 140) rgba(0, 0, 0, 0)", "theme");
    await b.set({ "theme.scrollbar": "hidden" }); await until(() => style(html, "scrollbar-width"), "none", "hidden"); assert.equal(await bar(), 0); await b.set(look); await until(() => style(html, "scrollbar-width"), "auto", "back"); await p.close();
  },
  async "2016 page: grey with white boxes, light mode only"() {
    await b.set({ "retro.page2016": true, "retro.header": true, "retro.flat": true }); const p = await open("/x", "light"); await until(() => style(p.locator("body"), "background-color"), "rgb(227, 227, 227)", "grey"); assert.equal(await style(p.locator(".section-content"), "background-color"), "rgb(255, 255, 255)"); await shot(p, "page2016-light"); await p.close();
    const d = await open(); await until(() => count(d, "#roxtra-global"), 1, "on"); assert.equal(await style(d.locator("body"), "background-color"), "rgb(18, 18, 21)"); await d.close(); await b.set({ "retro.page2016": false, "retro.header": false, "retro.flat": false });
  },
  async "Plus ads: the sidebar link and the pages each have their switch; a price stays"() {
    const p = await open(), row = p.locator('#left-navigation-container li:has(a[href="/plus"])'), ad = p.locator(".subscribe-upsell-container"), see = async () => [await row.isVisible(), await ad.isVisible(), await p.locator("#upsell").isVisible(), await p.locator("#price").isVisible()];
    for (const [plus, all, want] of [[false, false, [true, true, true, true]], [true, false, [false, true, true, true]], [true, true, [false, false, false, true]], [false, true, [true, false, false, true]]]) { await b.set({ "bar.hidePlus": plus, "hide.plusAds": all }); await until(see, want, `${plus} ${all}`); } await b.set({ "bar.hidePlus": false, "hide.plusAds": false });
    await p.close();
  },
  async "avatar pictures: Chrome takes the rule, sends on only decorated ones, and forgets it with the switch"() {
    const at = (words) => `https://tr.rbxcdn.com/30DAY-AvatarHeadshot-7FE4004004678A9EACE8FDE2084D861F-Png${words}/150/150/AvatarHeadshot/Webp/noFilter`;
    const hit = (words) => b.worker.evaluate(async (url) => (await chrome.declarativeNetRequest.testMatchOutcome({ url, type: "image", initiator: "https://www.roblox.com" })).matchedRules.length, at(words)), see = () => Promise.all(["", "-Background", "-ProfileFrame", "-Background-ProfileFrame"].map(hit));
    assert.deepEqual(await see(), [0, 0, 0, 0]);
    for (const [background, frame, want] of [[true, false, [0, 1, 0, 1]], [true, true, [0, 1, 1, 1]], [false, true, [0, 0, 1, 1]], [false, false, [0, 0, 0, 0]]]) { await b.set({ "theme.noThumbBackground": background, "theme.noProfileFrame": frame }); await b.worker.evaluate((k) => __rxPing([k]), KEY); /* what a save on the settings page does */ await until(see, want, `${background} ${frame}`); }
  },
  async "pasted links: named once, only where the text is the address; the link stays Roblox's"() {
    asked.length = 0; const p = await open("/users/7/profile"), pills = p.locator(".rx-rich"); await until(() => pills.allInnerTexts(), ["Mika", "Tower Climb", "Builders"], "three names"); await until(() => count(p, ".rx-rich img"), 3, "pictures"); await until(() => pills.first().evaluate((e) => e.offsetHeight), 20, "as high as a line of text"); assert.equal(await p.locator("#about").evaluate((e) => e.offsetHeight % 20), 0, "the lines around it do not move apart");
    assert.equal(asked.filter((u) => /multiget|v2\/groups|v1\/users$|v1\/games\?/.test(u)).length, 4, asked.join("\n")); assert.equal(await p.locator(`a[href="${G}"]`).evaluate((a) => a.firstChild.data), G);
    assert.deepEqual(await p.locator("#about a:not(:has(.rx-rich))").allInnerTexts(), ["my profile", EVIL, INVITE]); await p.waitForTimeout(300); await shot(p, "links-dark");
    await pills.nth(2).hover(); await until(() => b.leaks.some((u) => u.includes("groups.roblox.com/v1/groups/12")), true, "the hover card still opens on it"); await p.mouse.move(0, 0);
    await p.locator(`a[href="${C}"]`).evaluate((a) => { a.textContent = "changed"; }); assert.notEqual(await style(p.locator(`a[href="${C}"]`), "font-size"), "0px", "Roblox writes the link again: it shows");
    await b.set({ "streamer.preset": "streaming" }); await until(() => style(pills.first(), "filter"), (f) => f !== "none", "a player's name is private"); await b.set({ "streamer.preset": "off" });
    await b.set({ "ui.richLinks": false }); await until(() => pills.count(), 0, "off"); assert.equal(await p.locator(`a[href="${U}"]`).first().innerText(), U); await b.set({ "ui.richLinks": true }); await p.close();
    const l = await open("/users/7/profile", "light"); await until(() => count(l, ".rx-rich img"), 3, "light"); await l.waitForTimeout(300); await shot(l, "links-light"); await l.close();
  },
  async "pasted links: Roblox's own links load nothing of it; words that come later and a link that gets another address still count"() {
    const other = "https://devforum.roblox.com/t/credits/1", p = await open("/users/7/profile", "dark", `<p id="about"><a class="text-link dynamic-overflow-container" href="${U}"><span>me</span></a> <a class="creator-name text-link" href="${C}">Builders</a> ${link(INVITE)} ${link(EVIL)}</p>`);
    const names = () => p.locator(".rx-rich").allInnerTexts(), there = () => p.evaluate(() => [...document.querySelectorAll("style")].some((s) => s.textContent.includes(".rx-rich{")));
    await p.waitForTimeout(1500); assert.equal(await there(), false, "the header, a creator, an invite and another site have no name to show");
    await p.locator("#about").evaluate((e, href) => { const a = document.createElement("a"); a.className = "text-link"; a.href = href; a.append("soon"); e.append(a); }, G); await until(there, true, "a link that can have a name"); assert.deepEqual(await names(), [], "its words are not the address");
    await p.locator("#about a").last().evaluate((a) => { a.firstChild.data = a.href; }); await until(names, ["Tower Climb"], "now they are");
    // what React does when it uses a link again: no element comes or goes
    const again = (href) => p.locator("#about a").nth(3).evaluate((a, h) => { a.setAttribute("href", h); if (a.firstChild === a.lastChild) a.firstChild.data = h; else a.textContent = h; }, href);
    for (const [href, name] of [[U, "Mika"], [C, "Builders"], [other, null], [U, "Mika"]]) { await again(href); await until(names, [...(name ? [name] : []), "Tower Climb"], href); }
    await p.close();
  },
  async "layout fixes: on by default where they belong, off with their switch"() {
    const p = await open("/home", "dark", '<a data-testid="section-header-title-subtitle-container" style="display:flex;width:600px"><h2>Continue</h2></a>'), head = p.locator("#content [data-testid]"), wide = () => head.evaluate((e) => e.offsetWidth);
    await until(wide, (w) => w < 200, "as wide as its words"); await b.set({ "ui.siteFixes": false }); await until(wide, 600, "off"); await b.set({ "ui.siteFixes": true }); await p.close();
  },
  async [no]() { assert.deepEqual(b.leaks.filter((u) => !/presence|friends|economy|locale|\/home|apis\.roblox|groups\.roblox\.com\/v1|games\.roblox\.com\/v2\/groups/.test(u)), []); assert.ok(!b.leaks.some((u) => /evil/.test(u))); },
}));
