// One watcher of the Marketplace's cards for all features that draw on them. Breaks if: each of them watches the page for itself again; switching one
// off takes the marks of the others, or leaves them blind for cards that come later; or leaving the page starts a new watcher on the old one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

test("the watcher is shared, and lives on when the feature that started it is switched off", async () => {
  const page = fakePage("https://www.roblox.com/catalog"), asked = globalThis.askedFor = [];
  const m = await load(null, { code: `export * from "./features/catalog-buying/catalog/cards.shared"; export { each, near } from "./core/dom";`, stub: {
    "core/lookups": "export const item = async (_, key) => { askedFor.push(key); return null; };", "core/net": "export const viewer = async () => 10, read = async () => false;" } });
  // the fake page can't read :is() and :not(), and here no small card stands inside a big one
  const plain = globalThis.HTMLElement.prototype.matches;
  globalThis.HTMLElement.prototype.matches = function (sel) { return plain.call(this, sel.replaceAll(`:is(${m.CARDS}) :is(${m.PICTURE},${m.PRICE})`, `${m.PICTURE},${m.PRICE}`).replaceAll(m.CARDS, ".catalog-item-container,.item-card")); };
  const add = (id, cls = "catalog-item-container") => { const link = page.el("a", { href: `/catalog/${id}/x` }), card = page.el("div", { class: cls }, link, page.el("div", { class: "item-card-price" })); page.body.append(card); return { card, link }; };
  let watches = 0;
  const use = (name, every) => {
    const end = new AbortController(), undos = [], ctx = { signal: end.signal, near: m.near, undo: (run) => undos.push(run), each: (sel, run, o) => { watches++; undos.push(m.each(sel, run, o?.attrs)); } };
    m.onCards(ctx, () => "left", (list) => { for (const { card, key } of list) card.setAttribute(name, key.slice(6)); }, (card) => card.removeAttribute(name), every);
    return () => { end.abort(); for (const run of undos.reverse()) run(); }; // the order of src/core/runtime.ts
  };
  const marks = ({ card }) => ["a", "b", "c"].map((k) => card.getAttribute(k) ?? "-").join("");

  const one = add(1), small = add(9, "item-card"), stopA = use("a"), stopB = use("b", true);
  await page.calm();
  assert.deepEqual([watches, marks(one), marks(small)], [2, "11-", "-9-"]);
  page.scrollTo(one.card); await page.calm(100);
  assert.deepEqual(asked, ["Asset:1"], "both want it: asked once");
  one.link.setAttribute("href", "/catalog/2/x"); await page.calm();
  assert.equal(marks(one), "22-", "Roblox reused the card");

  stopA();
  assert.deepEqual([marks(one), marks(small)], ["-2-", "-9-"], "only its own marks go");
  const late = add(3); one.link.setAttribute("href", "/catalog/4/x"); await page.calm();
  assert.deepEqual([watches, marks(one), marks(late)], [4, "-4-", "-3-"], "the next one watches on");
  const stopC = use("c"); await page.calm();
  assert.deepEqual([watches, marks(one), marks(small), marks(late)], [4, "-44", "-9-", "-33"], "joins late: gets the cards that are there");

  stopB(); stopC(); await page.calm(); // the page is left: all of them in one go
  assert.deepEqual([watches, page.stats.observers, marks(one), marks(small), marks(late)], [4, 0, "---", "---", "---"]);
  use("a"); await page.calm();
  assert.equal(marks(one), "4--", "and the next page starts anew");
});
