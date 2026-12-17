import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const { OPTIONS, DEFAULTS } = await load("src/shared/settings.ts");
const I = await load("src/shared/settingsImport.ts");
const byId = new Map(OPTIONS.map((o) => [o.id, o]));

// ── invariant (security review M2): anything that acts on the account ships OFF ──
const acts = OPTIONS.filter((o) => o.risk === "acts-on-account");
assert.ok(acts.length >= 9);
for (const o of acts) assert.equal(o.default, false, o.id + " acts on the account, so its default must be false");
for (const o of OPTIONS.filter((x) => x.risk === "background")) assert.equal(o.default, false, o.id + " runs in the background: default false");
assert.equal(byId.get("friends.bulkUnfriend").default, false);

// ── type / range / choice validation ──
const ok = I.sanitizeImport(OPTIONS, { "peek.enabled": false, "peek.delay": 500, "theme.accent": "#112233", "theme.roundness": "round", "adv.customCss": "a{}" });
assert.deepEqual(ok, { "peek.enabled": false, "peek.delay": 500, "theme.accent": "#112233", "theme.roundness": "round", "adv.customCss": "a{}" });
const bad = I.sanitizeImport(OPTIONS, { "peek.enabled": "yes", "peek.delay": 99999, "peek.outfits": 1, "theme.accent": "red", "theme.roundness": "blob", "layout.width": "wide", nope: true, "__proto__": 1 });
assert.deepEqual(bad, {}, "wrong types, out-of-range numbers, unknown choices and unknown ids are all dropped");
for (const junk of [null, undefined, 5, "x", [1, 2], true]) assert.deepEqual(I.sanitizeImport(OPTIONS, junk), {});
assert.deepEqual(I.sanitizeImport(OPTIONS, { "peek.delay": NaN, "layout.width": Infinity }), {});

// ── the dangerous file: every risky option true, plus CSS that hides the Cancel button ──
const evil = { "adv.customCss": ".rx-cancel{display:none}", "peek.enabled": false };
for (const o of OPTIONS) if (o.risk) evil[o.id] = true;
const cur = { ...DEFAULTS };
const plan = I.planImport(OPTIONS, evil, cur);
for (const o of OPTIONS.filter((x) => x.risk)) assert.equal(plan.apply[o.id], false, o.id + " must come out false");
for (const id of ["trades.live", "friends.bulkUnfriend", "groups.bulkLeave", "inventory.unfavorite", "home.privacy", "avatar.wearOutfit", "avatar.multiEquip", "avatar.saveOutfit", "avatar.bodyAdvanced", "notify.friends", "notify.trades", "notify.items", "playtime.track"])
  assert.equal(plan.apply[id], false, id);
assert.ok(!("adv.customCss" in plan.apply), "CSS from a file is never applied automatically");
assert.equal(plan.css, ".rx-cancel{display:none}", "but it is handed back for a preview");
assert.equal(plan.apply["peek.enabled"], false, "ordinary settings still import");
assert.equal(plan.imported, 1);
assert.equal(plan.blocked.length, OPTIONS.filter((o) => o.risk).length);
assert.ok(plan.blocked.every((b) => b.label && b.risk));
// a risky option the file already has OFF is not reported as blocked, and a risky option currently ON is forced back to default
const plan2 = I.planImport(OPTIONS, { "trades.live": false, "groups.bulkLeave": true }, { ...DEFAULTS, "trades.live": true });
assert.deepEqual(plan2.blocked.map((b) => b.id), ["groups.bulkLeave"]);
assert.equal(plan2.apply["trades.live"], false); assert.equal(plan2.apply["groups.bulkLeave"], false);
// absent keys are untouched
assert.deepEqual(I.planImport(OPTIONS, { "peek.enabled": false }, cur).apply, { "peek.enabled": false });
// CSS equal to the current CSS, blank CSS, or no CSS: nothing to preview
assert.equal(I.planImport(OPTIONS, { "adv.customCss": "a{}" }, { ...cur, "adv.customCss": "a{}" }).css, null);
assert.equal(I.planImport(OPTIONS, { "adv.customCss": "   " }, cur).css, null);
assert.equal(I.planImport(OPTIONS, {}, cur).css, null);
// counts
const p3 = I.planImport(OPTIONS, { "peek.enabled": false, "peek.delay": "slow", nope: 1 }, cur);
assert.equal(p3.imported, 1); assert.equal(p3.ignored, 2);
// a registry where the guard would break: a risky option defaulting to true is still written as its default (documents why M2 is also enforced above)
const fake = [{ id: "r", group: "G", label: "R", type: "toggle", default: true, risk: "acts-on-account" }];
assert.equal(I.planImport(fake, { r: true }, {}).apply.r, true, "only the default-false invariant keeps this off: the invariant test above guards it");
// a file exported before the merges keeps its look: fails if sanitizeImport drops retro.corners / retro.font / perf.lowPowerThumbs instead of folding them
assert.deepEqual(I.sanitizeImport(OPTIONS, { "retro.corners": true, "retro.font": true, "perf.lowPowerThumbs": true }),
  { "theme.roundness": "square", "theme.font": "verdana" });
assert.deepEqual(I.sanitizeImport(OPTIONS, { "retro.corners": false }), {});
// servers.region sends join-info requests to Roblox, so a file or preset can never turn it on (FND-06). Synthetic settings only.
const regionPlan = I.planImport(OPTIONS, { "servers.region": true, "servers.regionAuto": true }, { ...DEFAULTS });
assert.equal(regionPlan.apply["servers.region"], false, "an imported file must not switch region lookups on");
assert.deepEqual(regionPlan.blocked.filter((b) => b.id === "servers.region").map((b) => b.risk), ["background"]);
assert.equal(I.planImport(OPTIONS, { "servers.region": true }, { ...DEFAULTS, "servers.region": true }).apply["servers.region"], false, "an import also turns an already-on region back to its default");
assert.equal(byId.get("servers.region").default, false);
console.log("settingsimport.test.mjs ok");
