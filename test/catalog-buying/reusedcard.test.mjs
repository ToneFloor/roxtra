// Buy on a card that Roblox reuses for another item. Breaks if: the button keeps the item before, so a press asks to buy that one; a press that
// began on one item buys the next one; or a card that was off sale never gets a button.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

test("a reused card buys what it shows now, and a press during the change buys nothing", async () => {
  const page = fakePage("https://www.roblox.com/catalog"), asked = globalThis.askedToBuy = [];
  const m = await load(null, { code: `export * from "./features/catalog-buying/buy/card.feature"; export { each } from "./core/dom";`, stub: {
    "ui": `export { h } from "./core/dom"; export const enter = async () => {}, icon = () => "", pageCss = () => {}, real = () => true;`,
    "features/catalog-buying/public": "export const payments = null;",
    "features/catalog-buying/catalog/cards.shared": `export const CARD = ".catalog-item-container", PICTURE = ".item-card-thumb-container", linkOf = (c) => c.querySelector("a"), bought = () => {}, signedIn = async () => 10;`,
    "features/catalog-buying/buy/flow": "export const purchase = async (_, ref) => { askedToBuy.push(ref.id); return null; }, spent = () => {};" } });
  const price = page.el("span", { class: "text-robux-tile" }, "55"), box = page.el("div", { class: "add-to-cart-btn-container" }), link = page.el("a", { href: "/catalog/1/x" }, page.el("div", { class: "item-card-thumb-container" }, box));
  page.body.append(page.el("div", { class: "catalog-item-container" }, link, page.el("div", { class: "item-card-price" }, price)));
  Object.defineProperty(globalThis.HTMLElement.prototype, "dataset", { configurable: true, get() { return this.data ??= {}; } });
  globalThis.HTMLElement.prototype.replaceChildren = function (...kids) { this.textContent = ""; this.append(...kids); };
  const life = new AbortController();
  await m.start({ signal: life.signal, hit: null, on() {}, back() {}, after: () => () => {}, undo() {}, each: (sel, run, o) => m.each(sel.includes(">") ? ".add-to-cart-btn-container" : sel, run, o?.attrs), place: (el, { at }) => { at.append(el); return async () => el.remove(); } });
  const buy = box.querySelector(".rx-qb-buy"), down = () => buy.dispatchEvent(new Event("pointerdown")), press = async () => { buy.dispatchEvent(new Event("click")); await page.calm(); };
  down(); await press(); assert.deepEqual(asked, [1]);
  down(); link.setAttribute("href", "/catalog/2/y"); price.textContent = "900"; await page.calm(); // the button already names the new item when the finger comes up
  await press(); assert.deepEqual(asked, [1], "changed under the pointer: asks nothing");
  down(); await press(); assert.deepEqual(asked, [1, 2]);
  link.setAttribute("href", "/catalog/3/z"); price.textContent = "Free"; await page.calm();
  assert.equal(buy.textContent, "Get", "the word follows without a press"); await press(); assert.deepEqual(asked, [1, 2, 3]);

  const cost = page.el("span", { class: "text-robux-tile" }, "Off Sale"), cart = page.el("div", { class: "add-to-cart-btn-container" }), to = page.el("a", { href: "/catalog/4/w" }, page.el("div", { class: "item-card-thumb-container" }, cart));
  page.body.append(page.el("div", { class: "catalog-item-container" }, to, page.el("div", { class: "item-card-price" }, cost))); await page.calm();
  assert.equal(cart.querySelector(".rx-qb-buy"), null, "off sale: no button");
  to.setAttribute("href", "/catalog/5/v"); cost.textContent = "10"; await page.calm();
  assert.equal(cart.querySelector(".rx-qb-buy")?.textContent, "Buy", "the next item in that card can be bought");
  const same = cart.querySelector(".rx-qb-buy"); to.setAttribute("href", "/catalog/6/u"); await page.calm();
  assert.ok(cart.querySelector(".rx-qb-buy") === same && cart.querySelectorAll(".rx-qb-buy").length === 1, "and the one after: the same button, not a second one that comes in");
});
