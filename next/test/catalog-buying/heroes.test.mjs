// The Marketplace's featured collections. Breaks when another kind of widget, a strange picture address or an ended collection is shown.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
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
