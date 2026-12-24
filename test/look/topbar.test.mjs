// Breaks if "Roblox did not say" reads as none or zero, a program you are in can't be left, the age look touches more than it should, or the count on a button is
// still the one of the page's start after the user did something about it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
const { betaRows, keepSeen, parseJoined, parsePrograms } = await load("features/look/nav/beta.ts"), { ageBadge, ageClass, waiting } = await load("features/look/nav/facts.ts");
const P = (id, name = id) => ({ id, name, desc: "" }), short = (rows) => rows.map((r) => `${r.id} ${r.state}`);

test("programs: an empty list is none, anything else unreadable throws", () => {
  assert.deepEqual(parsePrograms({ betaPrograms: [] }), []);
  assert.deepEqual(parsePrograms({ betaPrograms: [{ id: "p1", displayName: " New\n player ", description: "x" }, { id: "p1" }, null, {}, { id: 7 }] }), [{ id: "p1", name: "New player", desc: "x" }, { id: "7", name: "7", desc: "" }]);
  for (const raw of [null, {}, { errors: [] }, { betaPrograms: {} }]) assert.throws(() => parsePrograms(raw));
  assert.deepEqual([parseJoined({ optIn: { programId: "p1" } }), parseJoined({ optIn: null }), parseJoined({})], ["p1", "", ""]);
  for (const raw of [null, "p1", { optIn: "p1" }]) assert.throws(() => parseJoined(raw));
});
test("yours is first and can be left, also when Roblox stopped offering it", () => {
  assert.deepEqual(short(betaRows([P("a"), P("b")], "b", null)), ["b joined", "a open"]);
  assert.deepEqual(short(betaRows([P("a")], "old", [P("old"), P("older")])), ["old joined", "a open", "older gone"]);
  assert.deepEqual(short(betaRows([], "never-seen", "rubbish")), ["never-seen joined"]);
  assert.deepEqual(keepSeen([P("a")], [P("a", "was"), P("z")]).map((p) => p.name), ["a", "z"]);
  assert.equal(keepSeen([], Array.from({ length: 90 }, (_, i) => P(`p${i}`))).length, 40);
});
test("counts", () => {
  assert.equal(waiting({ count: 0 }), 0);
  for (const raw of [null, {}, { count: "3" }, { count: -1 }, { count: 1.5 }]) assert.throws(() => waiting(raw));
});
test("the count on a button: asked again when the user comes back, from another tab or from a window in front, and when the page moves on, at most once a minute; a lost answer keeps the old one, and hidden nothing is asked", async (t) => {
  const page = fakePage(), chrome = fakeChrome({ local: { "roxtra.settings": { "bar.friendsButton": true } } }), kept = new Map(), clock = Date.now, real = globalThis.setTimeout, later = [];
  let ahead = 0, count = 3; Date.now = () => clock() + ahead; globalThis.setTimeout = (f, ms, ...a) => ms > 500 ? later.push(f) : real(f, ms, ...a); t.after(() => { Date.now = clock; globalThis.setTimeout = real; });
  globalThis.sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
  document.querySelector = (s) => s === 'meta[name="user-data"]' ? { dataset: { userid: "7" } } : null;
  const asked = fakeRoblox((q) => !q.url.endsWith("/friend-requests/count") ? { json: { id: 7 } } : count === null ? "lost" : { json: { count } }), n = () => asked.filter((q) => q.url.endsWith("/count")).length;
  const m = await load(null, { code: `export * as bar from "./features/look/nav/bar.feature"; export { createRuntime } from "./core/runtime"; export { settingsReady } from "./core/settings/store"; export { readPage } from "./core/pages";`,
    stub: { "features/look/nav/button.shared": `export const topBarButton = () => ({ value: (text) => { globalThis.shown = text; }, remove() {} });` } });
  await m.settingsReady(); m.createRuntime({ rowsFor: async () => [], page: () => m.readPage(location), bring: async () => () => m.bar }).start([["look/bar", m.bar.feature.on, "*", "idle", []]]); await page.calm();
  const now = async (run) => { run(); await page.calm(); return [globalThis.shown, n()]; }, back = () => { page.show(false); page.show(true); }, wake = () => { for (const go of later.splice(0)) go(); };
  assert.deepEqual([globalThis.shown, n()], ["3", 1]);
  count = 2; assert.deepEqual(await now(back), ["3", 1], "asked a moment ago"); ahead += 71_000; assert.deepEqual(await now(wake), ["2", 2], "so there is one more look when the minute is over");
  count = 0; ahead += 61_000; assert.deepEqual(await now(() => { dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); }), [null, 3], "a window in front: the tab was never hidden");
  count = 4; ahead += 61_000; assert.deepEqual(await now(() => page.go("/charts")), ["4", 4]);
  count = null; ahead += 61_000; await now(back); for (let i = 0; i < 8; i++) await now(wake); assert.deepEqual([globalThis.shown, n()], ["4", 10], "no answer, also not to the last try");
  const hide = (on) => () => void chrome.storage.local.set({ "roxtra.settings": { "bar.friendsButton": true, "hide.friendCount": on } });
  count = 5; ahead += 61_000; await now(hide(true)); assert.deepEqual(await now(back), [null, 10]); assert.deepEqual(await now(hide(false)), ["5", 11]);
});
test("age look and label", () => {
  assert.equal(ageClass("kids"), "age-kids-theme");
  assert.equal(ageClass("toString"), "", "not a name every object has");
  assert.deepEqual([ageBadge("", "", ""), ageBadge("text", "  my \n words ", "kids"), ageBadge("text", " ", "select"), ageBadge("text", "x".repeat(50), "").length], ["", "my words", "Select", 40]);
});
