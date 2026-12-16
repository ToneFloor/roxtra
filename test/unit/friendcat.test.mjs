// Friend categorizing: the data model in usertags.ts (Best friend, Titles, palette, migration) and the pure logic in friendcat.ts
// (filter + sort of the Friends grid, export/merge of the per-account friend data). Every block has a case that fails if the logic is wrong.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const T = await load("src/shared/usertags.ts");
const F = await load("src/shared/friendcat.ts");
const I = await load("src/shared/settingsImport.ts");

// ── Title sanitising ──
assert.equal(T.cleanTitle("  my   big\tbrother  "), "my big brother", "trimmed, inner spaces collapsed");
assert.equal(T.cleanTitle("a".repeat(40)).length, T.TITLE_MAX, "capped at 24");
assert.equal(T.TITLE_MAX, 24);
assert.equal(T.cleanTitle("duo\u202Eeman\u200B\u2066x\u0007"), "duoemanx", "bidi overrides, zero-width, isolates and control characters removed");
assert.equal(T.cleanTitle("\uFEFF\u2028best\u2029"), "best");
const emo = "😀".repeat(30); assert.equal([...T.cleanTitle(emo)].length, 24, "counted in characters"); assert.equal(T.cleanTitle(emo), "😀".repeat(24), "an emoji is never cut in half");
assert.equal(T.cleanTitle(null), ""); assert.equal(T.cleanTitle(5), ""); assert.equal(T.cleanTitle({ toString: () => "x" }), "", "only real strings");
assert.equal(T.cleanTitle("   "), "");
// HTML stays literal text (it is rendered with textContent; the e2e checks no element is created from it)
assert.equal(T.cleanTitle("<img src=x onerror=1>"), "<img src=x onerror=1>", "markup is kept as plain text, not parsed or partly stripped");
assert.notEqual(T.cleanTitle("<b>x</b>"), "x", "guard: sanitising must not turn into an HTML stripper (it would hide what the user typed)");

// ── Titles + Best friend in the categories store ──
let s = T.EMPTY_CATS;
s = T.setTitle(s, 42, "  brother ");
assert.equal(T.titleOf(s, 42), "brother"); assert.equal(T.titleOf(s, 43), "");
assert.deepEqual(T.EMPTY_CATS, { defs: [], assign: {} }, "input not mutated");
const s2 = T.setTitle(s, 42, "   ");
assert.equal(T.titleOf(s2, 42), ""); assert.equal("titles" in s2, false, "removing the last title drops the field");
assert.strictEqual(T.setTitle(s, -1, "x"), s, "bad user id ignored");
s = T.toggleAssign(s, 42, T.BEST_ID);
assert.equal(T.isBest(s, 42), true, "Best friend needs no category definition"); assert.equal(T.isBest(s, 43), false);
assert.deepEqual(T.categoriesOf(s, 42), [], "Best friend is never a coloured category");
assert.deepEqual(T.computeTags({ id: 42 }, { now: 0, cats: s }), [], "...and never a tag chip");
assert.equal(T.isBest(T.toggleAssign(s, 42, T.BEST_ID), 42), false, "toggles off");
assert.strictEqual(T.deleteCategory(s, T.BEST_ID), s, "the built-in category cannot be deleted");
let r = T.addCategory(s, "Family", "#3d7fd9", "c1");
assert.equal(r.id, "c1"); assert.equal(T.titleOf(r.state, 42), "brother", "adding a category keeps the titles"); assert.equal(T.isBest(r.state, 42), true);
s = T.toggleAssign(r.state, 42, "c1");
assert.equal(T.titleOf(T.deleteCategory(s, "c1"), 42), "brother", "deleting a category keeps the titles");
assert.equal(T.isBest(T.deleteCategory(s, "c1"), 42), true, "...and Best friend");
for (const n of ["Best friend", "best Friends", "  BEST   FRIEND "]) assert.equal(T.addCategory(s, n, "#3d7fd9", "c9").id, null, `"${n}" is reserved`);
assert.equal(T.addCategory(s, "Best friends forever", "#3d7fd9", "c9").id, "c9", "only the exact built-in name is reserved");
assert.equal(T.addCategory(s, "X", "#3d7fd9", T.BEST_ID).id, null, "the reserved id cannot be taken");
assert.equal(T.editCategory(s, "c1", { name: "best friend" }).defs[0].name, "Family", "rename onto the built-in refused");

// ── migration (normalizeCats on load) ──
const old = { defs: [{ id: "c1", name: "Family", color: "#ff0000" }, { id: "bf", name: "Best Friend", color: "#00ff00" }], assign: { 7: ["bf", "c1"], 8: ["bf"], 9: ["c1"] } };
const mig = T.normalizeCats(old);
assert.deepEqual(mig.defs.map((d) => d.id), ["c1"], "an old custom 'Best Friend' category becomes the built-in one");
assert.deepEqual(mig.assign, { 7: [T.BEST_ID, "c1"], 8: [T.BEST_ID], 9: ["c1"] }, "...its people keep it, as Best friends");
assert.deepEqual(T.normalizeCats(mig), mig, "idempotent");
assert.equal("titles" in T.normalizeCats({ defs: [], assign: {} }), false, "a store from before Titles loads unchanged");
const hostile = T.normalizeCats({ defs: [{ id: "best", name: "Sneaky", color: "#000000" }], assign: { 5: ["best", "best", "ghost"], 0: ["best"], "1e3": ["best"] },
  titles: { 5: " <b>hi</b> ", 6: 7, 7: "   ", abc: "x", "-3": "y", 8: "a\u202Eb" } });
assert.deepEqual(hostile.defs, [], "a definition cannot use the reserved id");
assert.deepEqual(hostile.assign, { 5: [T.BEST_ID] }, "Best friend kept once; bad user ids dropped");
assert.deepEqual(hostile.titles, { 5: "<b>hi</b>", 8: "ab" }, "titles cleaned; non-strings, blanks and bad ids dropped");

// ── colours ──
assert.equal(T.CAT_PALETTE.length >= 8 && T.CAT_PALETTE.length <= 12, true, "a small palette");
assert.equal(new Set(T.CAT_PALETTE).size, T.CAT_PALETTE.length, "no duplicates");
const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
for (const c of T.CAT_PALETTE) {
  assert.equal(T.isHexColor(c) && c === c.toLowerCase(), true, c);
  assert.equal(lum(c) > 0.05 && lum(c) < 0.35, true, `${c}: a mid tone that reads as a tag on both themes (luminance ${lum(c).toFixed(3)})`);
}
assert.equal(lum("#ffff00") < 0.35, false, "guard: a loud yellow fails the mid-tone check");
for (const bad of ["red", "#fff", "#12345g", "#1234567", "url(x)", "#12345", 5, null, "#3d7fd9;background:red"]) assert.equal(T.isHexColor(bad), false, String(bad));
assert.equal(T.addCategory(T.EMPTY_CATS, "Z", "url(javascript:x)", "z").state.defs[0].color, T.DEFAULT_CATEGORY_COLOR, "an invalid colour never reaches the store");
assert.equal(T.normalizeCats({ defs: [{ id: "z", name: "Z", color: "expression(x)" }], assign: {} }).defs[0].color, T.DEFAULT_CATEGORY_COLOR);

// ── filter + sort ──
const cards = [
  { id: 1, name: "zed", idx: 0, banned: false }, { id: 2, name: "Amy", idx: 1, banned: false }, { id: 3, name: "bo", idx: 2, banned: true },
  { id: 4, name: "Cy", idx: 3, banned: false }, { id: 5, name: "dee", idx: 4, banned: false },
];
let cats = T.toggleAssign(T.addCategory(T.EMPTY_CATS, "Duo", "#14908f", "d").state, 4, "d");
cats = T.toggleAssign(T.toggleAssign(cats, 2, T.BEST_ID), 5, "d");
const D = (o = {}) => ({ pins: [5, 2], cats, presence: null, ...o });
const order = (p) => [...p.order].sort((a, b) => a[1] - b[1]).map(([id]) => id);
const p1 = F.plan(cards, D(), "all", "pinned");
assert.deepEqual(order(p1), [5, 2, 1, 3, 4], "pinned first in the order they were pinned, then Roblox's order");
assert.notDeepEqual(order(p1), cards.map((c) => c.id), "guard: pinned-first really reorders");
assert.equal(p1.hidden.size, 0);
assert.deepEqual([...p1.order.values()].sort((a, b) => a - b), [0, 1, 2, 3, 4], "every card gets a distinct CSS order");
assert.deepEqual(order(F.plan(cards, D({ pins: [] }), "all", "pinned")), [1, 2, 3, 4, 5], "no pins: Roblox's order untouched");
assert.deepEqual(order(F.plan(cards, D(), "all", "name")), [2, 3, 4, 5, 1], "Name: A-Z ignoring case");
const pres = new Map([[1, "offline"], [2, "online"], [3, "ingame"], [4, "studio"]]);
assert.deepEqual(order(F.plan(cards, D({ presence: pres }), "all", "recent")), [3, 4, 2, 1, 5], "Recently online: in game, Studio, online, offline, unknown last");
const hid = (key, o) => [...F.plan(cards, D(o), key, "pinned").hidden].sort();
assert.deepEqual(hid("pinned"), [1, 3, 4]); assert.deepEqual(hid("best"), [1, 3, 4, 5]); assert.deepEqual(hid("cat:d"), [1, 2, 3]);
assert.deepEqual(hid("banned"), [1, 2, 4, 5]);
assert.deepEqual(hid("online"), [1, 2, 3, 4, 5], "presence unknown: a presence filter shows nobody rather than guessing");
assert.deepEqual(hid("online", { presence: pres }), [1, 5]); assert.deepEqual(hid("ingame", { presence: pres }), [1, 2, 4, 5]);
assert.deepEqual(F.countAll(cards, D()), { all: 5, pinned: 2, best: 1, banned: 1, "cat:d": 2 }, "counts; no presence counts before presence is known");
assert.equal(F.countAll(cards, D({ presence: pres })).online, 3);
assert.equal(F.validKey("cat:gone", cats), "all", "a deleted category falls back to All"); assert.equal(F.validKey("cat:d", cats), "cat:d"); assert.equal(F.validKey("<script>", cats), "all");
assert.equal(F.needsPresence("online", "pinned"), true); assert.equal(F.needsPresence("all", "recent"), true); assert.equal(F.needsPresence("cat:d", "name"), false);
const before = JSON.stringify(cards); F.plan(cards, D(), "all", "name"); assert.equal(JSON.stringify(cards), before, "plan never mutates the cards");

// ── pins ──
assert.deepEqual(F.cleanPins([3, 3, "4", -1, 0, 1.5, 9]), [3, 9]);
assert.deepEqual(F.mergePins([3, 1], [1, 8, 3, 2]), [3, 1, 8, 2], "pins here keep their order, new ones follow");

// ── export / merge ──
const store = {
  "roxtra.friends.pins@10": [5, 2], "roxtra.tags.cats@10": cats, "roxtra.friends.pins@77": [9],
  "roxtra.friends.pins": [1], "roxtra.tags.cats": { defs: [{ id: "u", name: "Unscoped", color: "#000000" }], assign: {} },
  "roxtra.friends.track@10": { snapshot: [] }, "roxtra.friends.pinsX@10": [1], "roxtra.tags.cats@abc": cats, "roxtra.friends.pins@20": [],
};
const ex = F.collectFriendData(store);
assert.deepEqual(Object.keys(ex.accounts).sort(), ["10", "77"], "scoped keys of the two bases only (no unscoped, no other bases, no empty account)");
assert.deepEqual(ex.accounts[10].pins, [5, 2]); assert.equal(ex.accounts[10].cats.defs[0].name, "Duo"); assert.equal(ex.accounts[77].cats, undefined);
assert.equal(F.collectFriendData({ "roxtra.friends.pins@10": [] }), null, "nothing to export");
assert.equal(F.FRIEND_DATA_KEY, I.FRIEND_DATA_KEY, "settingsImport mirrors the key");

// merge into a device where account 10 already has other data, account 77 has its own
const here = {
  "roxtra.friends.pins@10": [7],
  "roxtra.tags.cats@10": T.setTitle({ defs: [{ id: "q", name: "duo", color: "#be3455" }, { id: "d", name: "School", color: "#2e9e4f" }], assign: { 9: ["d"] } }, 4, "cousin"),
  "roxtra.friends.pins@77": [9],
};
const file = { v: 1, accounts: { ...ex.accounts, 10: { ...ex.accounts[10], cats: T.setTitle(ex.accounts[10].cats, 4, "brother") } } };
const m1 = F.mergeFriendData(here, file);
assert.deepEqual(m1.set["roxtra.friends.pins@10"], [7, 5, 2]);
const mc = m1.set["roxtra.tags.cats@10"];
assert.deepEqual(mc.defs.map((d) => [d.id, d.name, d.color]), [["q", "duo", "#be3455"], ["d", "School", "#2e9e4f"]], "'Duo' matches 'duo' by name (colour here kept); no duplicate");
assert.deepEqual(mc.assign[4], ["q"], "the file's Duo people land in the existing duo category, not in School (same id 'd')");
assert.deepEqual(mc.assign[9], ["d"]); assert.deepEqual(mc.assign[2], [T.BEST_ID], "Best friend merged");
assert.equal(T.titleOf(mc, 4), "cousin", "a title already set here wins");
assert.equal("roxtra.friends.pins@77" in m1.set, false, "account 77: nothing new, nothing written");
assert.equal(m1.accounts, 1);
const collide = F.mergeCats({ defs: [{ id: "d", name: "School", color: "#2e9e4f" }], assign: {} }, { defs: [{ id: "d", name: "Duo", color: "#14908f" }], assign: { 4: ["d"] } });
assert.deepEqual(collide.defs.map((d) => [d.id, d.name]), [["d", "School"], ["d-2", "Duo"]], "an id taken by another category gets a suffix");
assert.deepEqual(collide.assign[4], ["d-2"]);
const after1 = { ...here, ...m1.set };
assert.deepEqual(F.mergeFriendData(after1, file).set, {}, "merging the same file again changes nothing");
assert.deepEqual(F.mergeFriendData(here, { v: 1, accounts: { abc: { pins: [1] }, 0: { pins: [1] }, "-4": { pins: [1] }, "07": { pins: [1] } } }).set, {}, "invalid account ids skipped");
for (const bad of [null, 5, "x", [], { v: 2, accounts: {} }, { v: 1, accounts: [] }]) assert.deepEqual(F.mergeFriendData(here, bad), { set: {}, accounts: 0 }, JSON.stringify(bad));
const into = F.mergeFriendData({}, { v: 1, accounts: { 12: { pins: [3], cats: { defs: [{ id: "x", name: "X", color: "red" }], assign: { 3: ["x"] }, titles: { 3: "<i>t</i>" } } } } });
assert.deepEqual(Object.keys(into.set).sort(), ["roxtra.friends.pins@12", "roxtra.tags.cats@12"], "written only under the account the file names");
assert.equal(into.set["roxtra.tags.cats@12"].defs[0].color, T.DEFAULT_CATEGORY_COLOR, "colours from a file are validated");
assert.equal(T.titleOf(into.set["roxtra.tags.cats@12"], 3), "<i>t</i>", "titles from a file stay plain text");

// the settings import does not count the friend data section as a skipped setting
const plan = I.planImport([{ id: "a.b", type: "toggle", default: true, label: "x", group: "Friends" }], { "a.b": false, [I.FRIEND_DATA_KEY]: file, junk: 1 }, {});
assert.equal(plan.imported, 1); assert.equal(plan.ignored, 1, "only 'junk' is skipped");
console.log("friendcat.test ok");
