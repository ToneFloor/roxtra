// Community page layout (src/shared/communityLayout.ts): storage normalizer, CSS-safe keys, per-community lists, the CSS itself.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/communityLayout.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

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

// setOwn: add, remove, cap (oldest first out)
let c = m.normalizeCL(null);
for (let i = 1; i <= m.MAX_PER + 3; i++) c = m.setOwn(c, String(i), { order: ["about"], hidden: [] });
assert.equal(Object.keys(c.per).length, m.MAX_PER);
assert.ok(!("1" in c.per) && !("3" in c.per) && "4" in c.per && String(m.MAX_PER + 3) in c.per);
c = m.setOwn(c, "4", null);
assert.ok(!("4" in c.per));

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
console.log("communitylayout.test.mjs: all assertions passed");
