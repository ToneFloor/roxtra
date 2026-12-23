// The Marketplace's featured collections. Breaks when another kind of widget, a strange picture address or an ended collection is shown.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, load } from "../kit.mjs";
const { parseHeroes } = await load("features/catalog-buying/catalog/heroes.ts"), now = Date.parse("2026-12-21T00:00:00Z");
const image = (o) => [{ type: "ImageBackground", resourceIdentifier: o }], widgetStyle = { backgroundLayers: { default: image({ default: "rbxassetid://11", xLarge: "rbxassetid://12" }), light: image({ default: "rbxassetid://13" }) } };
const unit = (template, content = [{ id: 1, type: "Bundle" }, { id: -1 }, { id: 2 }, { id: 2 }, null]) => ({ type: "HeroUnitWidget", template: { title: "T", ...template }, content });
const one = (template, theme = "dark") => parseHeroes({ widgets: { a: unit(template) } }, theme, now)[0];

test("only banners with a title and items, each item once, the picture of the theme", () => {
  const all = parseHeroes({ widgets: { a: unit({ localizedTitle: " Winter\n gear ", widgetStyle, availableUntil: "2027-01-01T00:00:00Z" }), b: { type: "Other", content: [{ id: 9 }] }, c: unit({}, []), d: unit({ title: "" }), e: null } }, "dark", now);
  assert.deepEqual(all, [{ title: "Winter gear", text: "", until: Date.parse("2027-01-01T00:00:00Z"), picture: 12, items: [{ id: 1, type: "Bundle" }, { id: 2, type: "Asset" }] }]);
  assert.equal(one({ widgetStyle }, "light").picture, 13);
});
test("no end is not an ended one; an ended one is gone", () => { assert.equal(one({}).until, null); assert.equal(one({ availableUntil: "2026-12-20T00:00:00Z" }), undefined); });
test("a picture is only ever an asset id", () => { for (const at of ["https://evil/x", "rbxassetid://1/../2", "rbxassetid://0", 5]) assert.equal(one({ widgetStyle: { backgroundLayers: { default: image({ default: at }) } } }).picture, null, String(at)); });
test("an answer we can't read is an error, an empty one is not", () => { assert.throws(() => parseHeroes({}, "dark")); assert.throws(() => parseHeroes(null, "dark")); assert.deepEqual(parseHeroes({ widgets: {} }, "dark"), []); });
/** The feature itself, without layout. */
const m = await load("", { code: `export * from "./features/catalog-buying/catalog/heroes.feature";`, stub: {
  "ui": `import { h } from "./core/dom"; export const mount = (host) => ({ box: host }), iconButton = () => ({ el: h("i") });`,
  "ui/flow.shared": `import { h } from "./core/dom"; export const badge = () => h("i"), shelf = badge, skeleton = badge, swap = async () => {}, collapse = async (el, open) => { el.hidden = !open; }, card = (o) => { T.cards.push(o.label); return h("i"); };`,
  "features/discover-chat/public": "export const blockedBy = () => false, hiddenList = async () => null;",
  "features/items/public": `export * from "./features/items/parse.shared";`,
  "core/net": "export const viewer = () => 10, read = async (_, __, o) => o.parse(T.json);",
  "core/lookups": `export const thumb = async () => null, item = async (_, key) => { if (key === "Asset:2") throw Object.assign(new Error("gone"), { status: 404 }); if (!T.asked++) throw new Error("no answer"); return { id: 1, itemType: "Asset", name: "Winter hat", price: 120 }; };` } });
test("a lost answer about the items is asked for again; only a clear no is a View item", async () => { // breaks if any failure counts as "no details": no names, no prices, and the block list lets them through
  const page = fakePage("https://www.roblox.com/catalog"), T = globalThis.T = { asked: 0, cards: [], json: { widgets: { a: unit({}, [{ id: 1 }, { id: 2 }]) } } };
  page.body.classList = { contains: () => false };
  await m.start({ signal: new AbortController().signal, find: async () => page.body, get: () => false, place: () => async () => {}, url() {}, each() {}, on() {}, again: async (go) => { for (let i = 0; ; i++) try { return await go(); } catch (e) { if (i > 1) throw e; } } }); // without the waits
  await page.calm();
  assert.deepEqual(T.cards, ["Winter hat", "View item"]);
});
test("what Roblox adds to the plain address by itself is no search, anything else is", async () => { // breaks if the banner folds away on the front page, or shows for a moment on a category
  const OWN = "?taxonomy=tZsUsd2BqGViQrJ9Vs3Wah&salesTypeFilter=1", CLOTHING = "?taxonomy=5G3bZScC9Hxp2D2EUtGSNm&salesTypeFilter=1", NEW = OWN.replace(/=\w+/, "=another");
  /** Is it open, at each of these addresses of one page? `early`: the address by the time the results are there. In brackets: the user pressed something to get there. */
  const open = async ([first, ...then], early = first, press = "pointerdown") => {
    const page = fakePage("https://www.roblox.com/catalog" + first), go = (to) => { if (typeof to !== "string") { page.body.dispatchEvent(new Event(press)); [to] = to; } location.href = "https://www.roblox.com/catalog" + to; }; let host, moved;
    await m.start({ signal: new AbortController().signal, on: (el, type, run) => el.addEventListener(type, run), find: async () => { go(early); return page.body; }, place: (el) => { host = el; return async () => {}; }, url: (run) => { moved = run; }, each() {}, again: () => new Promise(() => {}) });
    return [!host.hidden, ...then.map((to) => { go(to); moved(); return !host.hidden; })];
  };
  assert.deepEqual(await open(["", OWN]), [true, true], "the front page"); assert.deepEqual(await open([OWN]), [true], "and after a reload");
  assert.deepEqual(await open(["", NEW]), [true, true], "\"All\" gets another id"); assert.deepEqual(await open([""], NEW), [true], "and we were late");
  assert.deepEqual(await open(["?Category=3", CLOTHING]), [false, false], "a category, whose button does not say so yet");
  for (const press of ["pointerdown", "keydown"]) assert.deepEqual(await open(["", [CLOTHING], [OWN], [CLOTHING]], "", press), [true, false, true, false], `a category picked before Roblox added anything, and back: ${press}`); // breaks if that category passes for "All"
  assert.deepEqual(await open([""], [CLOTHING]), [false], "picked before the results are there"); assert.deepEqual(await open(["", OWN, [CLOTHING], [OWN]]), [true, true, false, true], "and after");
  assert.deepEqual(await open([OWN, CLOTHING, OWN, "?Keyword=hat&" + OWN.slice(1), OWN.replace("=1", "=2"), OWN + "&MinPrice=5", OWN]), [true, false, true, false, false, false, true]);
});
