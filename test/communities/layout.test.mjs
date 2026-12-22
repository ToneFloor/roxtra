// Community page layout. Ported from test/unit/communitylayout.test.mjs; only the check of the 50 limit changed (decision 21).
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const f = await load("features/communities/layout.ts");
const m = { ...f, normalizeCL: f.clean, clCss: f.css, isAboutHash: f.isHome, clEntries: f.entries, clSave: f.save };

// normalizer: only fixed words and custom element names survive; duplicates and junk dropped; per ids numeric
const n = m.normalizeCL({ global: { order: ["group-games", "group-games", 'x"]{}body{display:none}', "*", "DIV", "cover", 7], hidden: ["group-payouts", "<b>"] },
  per: { "12": { order: ["about"] }, "../x": { order: ["group-games"] }, "13": "junk" } });
assert.deepEqual(n.global, { order: ["group-games", "cover"], hidden: ["group-payouts"] });
assert.deepEqual(Object.keys(n.per), ["12", "13"]);
assert.deepEqual(n.per["13"], { order: [], hidden: [] });
assert.deepEqual(m.normalizeCL(null), { v: 1, global: { order: [], hidden: [] }, per: {} });

// listFor: own list wins (even an empty one = Roblox's layout there), else global
assert.deepEqual(m.listFor(n, "12").order, ["about"]);
assert.deepEqual(m.listFor(n, "13").order, []);
assert.deepEqual(m.listFor(n, "99").order, ["group-games", "cover"]);
assert.deepEqual(m.listFor(n, "").order, ["group-games", "cover"]);

// setOwn: add, remove, and a full list refuses (plan, decision 21; 0.8.0 dropped the lowest id without a word)
let c = m.normalizeCL(null);
for (let i = m.MAX_PER; i >= 1; i--) c = m.setOwn(c, String(i), { order: ["about"], hidden: [] });
assert.equal(Object.keys(c.per).length, m.MAX_PER);
assert.equal(m.setOwn(c, "99", { order: ["about"], hidden: [] }), null, "the 51st is refused");
assert.equal(Object.keys(c.per).length, m.MAX_PER, "and all 50 are kept");
assert.deepEqual(m.setOwn(c, "7", { order: ["stats"], hidden: [] }).per["7"].order, ["stats"], "one of the 50 can still change");
c = m.setOwn(c, "4", null);
assert.ok(!("4" in c.per));
assert.ok(m.setOwn(c, "99", { order: ["about"], hidden: [] }), "room again");

// CSS: empty list = nothing; placed keys get 1..n, rest n+1; header name row pinned; hidden; cover also undoes the pull-up
assert.equal(m.clCss({ order: [], hidden: [] }), "");
const css = m.clCss({ order: ["cover", "about", "stats", "group-games", "group-announcements"], hidden: ["cover", "group-payouts"] });
assert.match(css, /html\[data-rx-cab\] \.group-details \.tab-content\{display:flex;flex-direction:column\}/);
assert.match(css, />ng-container\{display:contents\}/);
assert.match(css, /\{order:5\}/); // 4 placed (cover is not orderable) -> rest 5
assert.match(css, /\.group-profile-header>\.description-container\{order:1\}/);
assert.match(css, /\.group-profile-header>\.profile-insights-container\{order:2\}/);
assert.match(css, />ng-container>group-games,html\[data-rx-cab\] \.group-details \.tab-content>group-games\{order:3\}/);
assert.match(css, /\.group-profile-header>\.group-profile-header-info\{order:-1\}/);
assert.match(css, /\.group-cover-photo-fullwidth,[^{]*group-payouts\{display:none!important\}/);
assert.match(css, /\.profile-header-with-cover\{margin-top:0!important\}/);
assert.ok(!css.includes(":has("));
// only hiding: no flex switch
assert.ok(!m.clCss({ order: [], hidden: ["stats"] }).includes("display:flex"));

// Home-tab gate
for (const hsh of ["", "#!/about", "#!/about?x=1", "#about"]) assert.equal(m.isAboutHash(hsh), true, hsh);
for (const hsh of ["#!/forums", "#!/store", "#!/events", "#/store"]) assert.equal(m.isAboutHash(hsh), false, hsh);

// editor rows + save: placed first in saved order, rest in Roblox's order; keys not on the page are kept
const live = [{ key: "group-announcements" }, { key: "group-games" }, { key: "group-payouts" }];
const list = { order: ["group-games", "group-videos"], hidden: ["group-videos", "group-payouts"] };
assert.deepEqual(m.clEntries(list, live).map((e) => [e.key, e.hidden]), [["group-games", false], ["group-announcements", false], ["group-payouts", true]]);
const saved = m.clSave(list, [{ key: "group-payouts", hidden: false }, { key: "group-games", hidden: true }], [{ key: "about", hidden: false }]);
assert.deepEqual(saved, { order: ["group-payouts", "group-games", "about", "group-videos"], hidden: ["group-games", "group-videos"] });

// a layout saved by 0.8.0 goes through unchanged
const saved080 = { v: 1, global: { order: ["stats", "group-games"], hidden: ["cover"] }, per: { "77": { order: ["group-events"], hidden: [] } } };
assert.deepEqual(m.clean(saved080), saved080);

// ── the first paint ──
test("pick reads one community from anything stored; the page's own copy is never trusted", async () => {
  const { pick, groupIn } = await load("features/communities/layout.ts");
  const per = { 7: { order: ["group-games", "x{}", 5], hidden: ["cover"] } }, global = { order: ["stats"], hidden: [] };
  assert.deepEqual(pick({ v: 1, global, per }, "7"), { order: ["group-games"], hidden: ["cover"] });
  assert.deepEqual(pick({ v: 1, global, per }, "8"), global);
  for (const bad of [undefined, null, 5, "abc", [], { per: "abc" }, { per: null, global: "x" }, { global: { order: "stats" } }]) assert.deepEqual(pick(bad, "1"), { order: [], hidden: [] });
  assert.deepEqual(pick({ global, per: {} }, "constructor"), global); // not a key of our own
  assert.deepEqual(["/communities/12/Name", "/groups/12", "/de/communities/12", "/communities/configure", "/communities/12x"].map(groupIn), ["12", "12", "12", null, null]);
});
