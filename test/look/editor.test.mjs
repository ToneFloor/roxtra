// The Layout editor's edits, as pure functions. Breaks if: a move or a switch in the editor saves something else than the user sees.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
const m = await load("", { code: `export * from "./features/look/editor/lists"; export * from "./features/look/layout/model"; export { homePlan, homeFrom } from "./features/look/home/sections";` });
const get = (patch = {}) => (id) => id in patch ? patch[id] : true, live = (...k) => k.map((key) => ({ key, label: key }));
const L = (p) => ({ ...m.emptyLayout(), ...p });

// sidebar: drag, hide, a link that keeps its place
let cfg = L({ sidebar: { order: ["/b", "/late", "custom:1"], hidden: ["/late"], links: [{ key: "custom:1", label: "Hub", url: "/hub" }] } }), now = live("/a", "/b", "/c");
assert.deepEqual(m.entries("sidebar", cfg, now, get()).map((e) => e.key), ["/b", "custom:1", "/a", "/c"]);
assert.equal(m.away("sidebar", cfg, now), 1);
let next = m.moved("sidebar", cfg, now, get(), "/c", "/b");
assert.deepEqual(next, { order: ["/c", "/b", "/late", "custom:1", "/a"], hidden: ["/late"], links: cfg.sidebar.links });
assert.deepEqual(m.moved("sidebar", cfg, now, get(), "/b", null).order.slice(-2), ["/b", "/late"], "the unseen row stays behind the one it followed");
assert.equal(m.moved("sidebar", cfg, now, get(), "/gone", null), null, "another tab removed it: no write");
assert.equal(m.moved("sidebar", cfg, now, get(), "/a", "/gone"), null);
next = m.shown("sidebar", cfg, now, get(), "/a", false);
assert.deepEqual(next.hidden, ["/a", "/late"]);
assert.deepEqual(m.shown("sidebar", L({ sidebar: next }), now, get(), "/a", true).hidden, ["/late"]);
// every single drag gives exactly the order the list shows
for (const key of ["/b", "custom:1", "/a", "/c"]) for (let to = 0; to < 4; to++) {
  const rows = m.entries("sidebar", cfg, now, get()).map((e) => e.key), want = rows.filter((k) => k !== key); want.splice(to, 0, key);
  const saved = m.moved("sidebar", cfg, now, get(), key, want[to + 1] ?? null);
  assert.deepEqual(m.entries("sidebar", L({ sidebar: saved }), now, get()).map((e) => e.key), want);
}
// Home without a layout: starts from the default order. The banner's switch is never saved in the layout, sections not loaded yet stay placed.
const home = live("friends", "event", "text:recommended", "sort:continue");
next = m.shown("home", L({}), home, get(), "text:recommended", false);
assert.deepEqual(next, { order: ["greeting", "friends", "roxtra", "develop", "sort:continue", "sort:favorites", "event", "text:recommended"], hidden: ["text:recommended"], links: [] });
assert.deepEqual(m.homePlan(m.homeFrom({ home: next }), true, false).hidden, ["text:recommended"], "read back by Home");
console.log("editor: ok");
