// One watcher of the Marketplace's cards for all features that draw on them. Breaks if: each of them watches the page for itself again; switching one
// off takes the marks of the others, or leaves them blind for cards that come later; or leaving the page starts a new watcher on the old one.
// Or if a card keeps the marks of the item before: Roblox changes the link's address, puts in a new link, or puts another card into the same cell.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

async function world(stub) {
  const page = fakePage("https://www.roblox.com/catalog"), m = await load(null, { code: `export * from "./features/catalog-buying/catalog/cards.shared"; export { each, near } from "./core/dom";`, stub });
  // the fake page can't read :is() and :not(), and here no small card stands inside a big one
  const plain = globalThis.HTMLElement.prototype.matches;
  globalThis.HTMLElement.prototype.matches = function (sel) { return plain.call(this, sel.replaceAll(`:is(${m.CARDS}) :is(${m.PICTURE},${m.PRICE})`, `${m.PICTURE},${m.PRICE}`).replaceAll(m.CARDS, ".catalog-item-container,.item-card")); };
  const add = (id, cls = "catalog-item-container") => { const link = page.el("a", { href: `/catalog/${id}/x` }), card = page.el("div", { class: cls }, link, page.el("div", { class: "item-card-price" })); page.body.append(card); return { card, link }; };
  const w = { page, m, add, watches: 0, back: null, on(need, draw, clear, every) {
    const end = new AbortController(), undos = [], ctx = { signal: end.signal, near: m.near, back: (_, run) => { w.back = run; }, undo: (run) => undos.push(run), each: (sel, run, o) => { w.watches++; undos.push(m.each(sel, run, o?.attrs)); } };
    m.onCards(ctx, () => need, draw, clear, every);
    return () => { end.abort(); for (const run of undos.reverse()) run(); }; // the order of src/core/runtime.ts
  } };
  return w;
}

test("the watcher is shared, and lives on when the feature that started it is switched off", async () => {
  const asked = globalThis.askedFor = [], w = await world({ "core/lookups": "export const item = async (_, key) => { askedFor.push(key); return null; };", "core/net": "export const viewer = async () => 10, read = async () => false;" }), { page, m, add } = w;
  const use = (name, every) => w.on("left", (list) => { for (const { card, key } of list) card.setAttribute(name, key.slice(6)); }, (card) => card.removeAttribute(name), every);
  const marks = ({ card }) => ["a", "b", "c"].map((k) => card.getAttribute(k) ?? "-").join("");

  const one = add(1), small = add(9, "item-card"), stopA = use("a"), stopB = use("b", true);
  await page.calm();
  assert.deepEqual([w.watches, marks(one), marks(small)], [2, "11-", "-9-"]);
  page.scrollTo(one.card); await page.calm(100);
  assert.deepEqual(asked, ["Asset:1"], "both want it: asked once");
  one.link.setAttribute("href", "/catalog/2/x"); await page.calm();
  assert.equal(marks(one), "22-", "Roblox reused the card");
  one.link.remove(); one.link = page.el("a", { href: "/catalog/5/x" }, page.el("div", { class: "item-card-thumb-container" })); one.card.append(one.link); await page.calm(100);
  assert.deepEqual([marks(one), asked.at(-1)], ["55-", "Asset:5"], "a new link in the same card"); one.link.setAttribute("href", "/catalog/2/x"); await page.calm();
  const cell = page.el("li"), first = add(6); page.body.append(cell); cell.append(first.card); assert.equal(m.cellOf(first.card), cell);
  first.card.remove(); assert.equal(m.cellOf(first.card), cell, "taken out: what we wrote on its cell is still found");

  stopA();
  assert.deepEqual([marks(one), marks(small)], ["-2-", "-9-"], "only its own marks go");
  const late = add(3); one.link.setAttribute("href", "/catalog/4/x"); await page.calm();
  assert.deepEqual([w.watches, marks(one), marks(late)], [4, "-4-", "-3-"], "the next one watches on");
  const stopC = use("c"); await page.calm();
  assert.deepEqual([w.watches, marks(one), marks(small), marks(late)], [4, "-44", "-9-", "-33"], "joins late: gets the cards that are there");

  stopB(); stopC(); await page.calm(); // the page is left: all of them in one go
  assert.deepEqual([w.watches, page.stats.observers, marks(one), marks(small), marks(late)], [4, 0, "---", "---", "---"]);
  use("a"); await page.calm();
  assert.equal(marks(one), "4--", "and the next page starts anew");
});

test("bought in another tab: whoever comes back sees it, for one request about the cards on the screen; and a count hears of cards that went", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const posts = globalThis.posts = [], w = await world({ "ui": "export const onScreen = (r) => r.on;", "core/lookups": "export const item = async (_, key) => ({ id: Number(key.slice(6)), itemType: 'Asset', owned: false });",
    "core/net": "export const viewer = async () => 10, read = async (_, url, o) => { posts.push(o.body.items.map((i) => i.id)); return o.parse({ data: o.body.items.map((i) => ({ ...i, owned: true })) }); };" }), { page, add } = w;
  let drawn; await w.m.signedIn(); const [one, two] = [1, 2].map((id) => add(id).card); w.on("owned", (list) => { drawn = list.map((c) => [c.key, c.facts.owned]); }, () => {});
  for (const [card, on] of [[one, true], [two, false]]) { card.getBoundingClientRect = () => ({ on }); await page.calm(); page.scrollTo(card); } await page.calm(100);
  t.mock.timers.tick(61_000); w.back(); await page.calm(100);
  assert.deepEqual([posts, drawn], [[[1]], [["Asset:1", true]]]);
  one.remove(); two.remove(); await page.calm(); assert.deepEqual(drawn, []);
});
