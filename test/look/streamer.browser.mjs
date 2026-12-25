// Streamer mode on a mocked page: node build.mjs --test && RX_OUT=dist-test node test/look/streamer.browser.mjs
// Breaks if: a balance or name is readable for one frame, hovering shows it, a page script can switch it off, or it needs a reload.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { checks, closeWelcome, no, sitePage, store, stored, style, until } from "./page.mjs";

const b = await openBrowser({ settings: { "streamer.preset": "streaming" } });
b.ctx.setDefaultTimeout(5000);
const HTML = sitePage({ content: `<div id="chat-container" class="chat-container"><div class="react-chat-root" style="position:fixed;right:0;bottom:0;width:200px;height:90px">Hi, it's Bo</div></div><input id="account-field-phone" value="+49 1"><div id="late"></div>
<div id="running-game-instances-container"><div id="ps-new" class="flex justify-between">Create a private server</div><div id="ps-row" class="flex justify-between"><a href="/users/5/profile">Bo</a>Bo's base</div></div>
<div id="transactions-web-app"><div class="transactions-title-with-input"><a id="tx-name" href="/users/1/profile">Me</a></div><div class="balance-label">Balance<span id="tx-left">1,234</span></div></div>
<div id="robux-redesign-page"><div data-section-type="GIFT_TRANSFERS"><span class="icon-filled-robux"></span><span id="up-left">1,234</span></div></div>
<div id="rbx-unified-purchase-heading"><span>Buy Item</span><span class="icon-robux-16x16"></span><span id="buy-left" class="text-robux">1,234</span></div>
<div class="balance-disclaimer-text">Your balance after this is <span class="icon-robux-16x16"></span><span id="cart-left" class="text-robux">1,222</span></div>
<div class="foundation-web-dialog-content">Buy 2 items for <span class="icon-regular-robux"></span><span id="cart-price">12</span>?<div class="text-caption-medium"><span>Your balance after this is <span><span class="icon-regular-robux"></span><span id="sum-left">1,222</span></span></span></div></div><input id="join-link" value="">` });
const page = () => b.page("/home", HTML);
const robux = (p) => p.locator("#nav-robux-amount"), pill = (p) => p.locator("#rx-streamer-pill"), preset = () => stored(b, "roxtra.settings").then((s) => s["streamer.preset"]);
await closeWelcome(b.ctx);
await checks(() => b.close(), {
  async "hides everything, also on hover, and digits vanish instead of blurring"() {
    const p = await page();
    await until(() => style(robux(p), "visibility"), "hidden", "balance");
    assert.match(await style(p.locator(".react-chat-root"), "filter"), /blur/);
    assert.equal(await p.locator(".react-chat-root").evaluate((e) => Math.round(innerHeight - e.getBoundingClientRect().bottom)), 0, "the chat stays in its corner");
    await p.mouse.move(600, 120); await p.locator(".react-chat-root").evaluate((e) => e.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
    assert.match(await style(p.locator(".react-chat-root"), "filter"), /blur/);
    assert.equal(await style(p.locator("#account-field-phone"), "visibility"), "hidden", "phone number");
    assert.deepEqual([await style(p.locator("#ps-row"), "filter"), await style(p.locator("#ps-new"), "filter")], ["blur(16px)", "none"], "a private server in Roblox's list of December 2026");
    assert.equal(await style(p.locator("#cart-price"), "visibility"), "visible", "a price is no secret");
    for (const id of ["tx-left", "up-left", "buy-left", "cart-left", "sum-left"]) assert.equal(await style(p.locator("#" + id), "visibility"), "hidden", `the balance in ${id}`);
    for (const id of ["tx-name", "join-link"]) assert.equal(await style(p.locator("#" + id), "filter"), "blur(16px)", id); await p.close();
  },
  async "the next page is masked before Roblox draws"() {
    await b.ctx.addInitScript(() => { addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.early = getComputedStyle(document.getElementById("nav-robux-amount")).visibility; }); });
    const p = await page(); assert.equal(await p.evaluate(() => document.documentElement.dataset.early), "hidden"); await p.close();
  },
  async "the pill switches it off for a person, not for a script; Alt+Shift+S brings the same preset back"() {
    await b.set({ "streamer.preset": "recording" });
    const p = await page(); await pill(p).waitFor(); assert.notEqual(await style(pill(p), "background-color"), "rgb(192, 57, 43)", "the kit's red");
    await pill(p).evaluate((e) => { e.click(); e.dispatchEvent(new PointerEvent("click", { bubbles: true })); }); await p.waitForTimeout(300);
    assert.equal(await preset(), "recording", "a script can't");
    await p.evaluate(() => dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS", altKey: true, shiftKey: true }))); await p.waitForTimeout(200);
    assert.equal(await preset(), "recording", "a script can't press the shortcut either");
    await pill(p).click(); await until(preset, "off", "off");
    await until(() => style(robux(p), "visibility"), "visible", "shown again without a reload"); await until(() => pill(p).count(), 0, "pill gone");
    await p.keyboard.press("Alt+Shift+KeyS"); await until(preset, "recording", "the preset from before"); await p.close();
  },
  async "Custom hides only what is ticked"() {
    const parts = Object.fromEntries(["robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"].map((x) => [`streamer.p.${x}`, x === "chat"]));
    await b.set({ "streamer.preset": "custom", ...parts });
    const p = await page(); await until(() => style(p.locator(".react-chat-root"), "filter"), /blur/, "chat"); await until(() => style(robux(p), "visibility"), "visible", "the balance"); // the page starts with the masks of the page before, until the settings are read
    await b.set({ "streamer.p.chat": false }); await until(() => style(p.locator(".react-chat-root"), "filter"), "none", "nothing ticked"); await until(() => pill(p).count(), 0, "no pill without a mask"); await p.close();
  },
  async "turned off elsewhere: the next page starts clean"() {
    await b.set({ "streamer.preset": "streaming" }); await (await page()).close(); await store(b, { "roxtra.settings": {} });
    const p = await page(); await until(() => style(robux(p), "visibility"), "visible", "clean"); assert.equal(await p.evaluate(() => localStorage.getItem("rx.streamer.css")), null); await p.close();
  },
  async [no]() { assert.deepEqual(b.leaks, []); },
});
