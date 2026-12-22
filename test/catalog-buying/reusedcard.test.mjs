// Buy on a card that Roblox reuses for another item. Breaks if: the button keeps the item before, so a press asks to buy that one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

test("a reused card buys what it shows now, and a press during the change buys nothing", async () => {
  const page = fakePage("https://www.roblox.com/catalog"), asked = globalThis.askedToBuy = [];
  const m = await load(null, { code: `export * from "./features/catalog-buying/buy/card.feature"; export { each } from "./core/dom";`, stub: {
    "ui": `export { h } from "./core/dom"; export const enter = async () => {}, icon = () => "", pageCss = () => {}, real = () => true;`,
    "features/catalog-buying/public": "export const payments = null;",
    "features/catalog-buying/catalog/cards.shared": `export const CARD = ".catalog-item-container", PICTURE = ".item-card-thumb-container", linkOf = (c) => c.querySelector("a"), bought = () => {}, signedIn = async () => 10;`,
    "features/catalog-buying/buy/flow": "export const purchase = async (_, ref) => { askedToBuy.push(ref.id); return null; };" } });
  const price = page.el("span", { class: "text-robux-tile" }, "55"), box = page.el("div", { class: "add-to-cart-btn-container" }), link = page.el("a", { href: "/catalog/1/x" }, page.el("div", { class: "item-card-thumb-container" }, box));
  page.body.append(page.el("div", { class: "catalog-item-container" }, link, page.el("div", { class: "item-card-price" }, price)));
  Object.defineProperty(globalThis.HTMLElement.prototype, "dataset", { configurable: true, get() { return this.data ??= {}; } });
  globalThis.HTMLElement.prototype.replaceChildren = function (...kids) { this.textContent = ""; this.append(...kids); };
  const life = new AbortController();
  await m.start({ signal: life.signal, hit: null, on() {}, after: () => () => {}, undo() {}, each: (sel, run, o) => m.each(sel.includes(">") ? ".add-to-cart-btn-container" : sel, run, o?.attrs), place: (el, { at }) => { at.append(el); return async () => el.remove(); } });
  const buy = box.querySelector(".rx-qb-buy"), press = async () => { buy.dispatchEvent(new Event("click")); await page.calm(); };
  await press(); assert.deepEqual(asked, [1]);
  link.setAttribute("href", "/catalog/2/y"); price.textContent = "900";
  await press(); assert.deepEqual(asked, [1], "changed under the pointer: asks nothing");
  await press(); assert.deepEqual(asked, [1, 2]);
  link.setAttribute("href", "/catalog/3/z"); price.textContent = "Free"; await page.calm();
  assert.equal(buy.textContent, "Get", "the word follows without a press"); await press(); assert.deepEqual(asked, [1, 2, 3]);
});
