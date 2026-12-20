import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const { OPTIONS, DEFAULTS } = await load("src/shared/settings.ts");
const I = await load("src/shared/settingsImport.ts");
const byId = new Map(OPTIONS.map((o) => [o.id, o]));

// Only the local switcher and the two owner-requested options below start on. Their account actions are still guarded.
const acts = OPTIONS.filter((o) => o.risk === "acts-on-account");
assert.ok(acts.length >= 9);
assert.equal(byId.get("accounts.enabled").risk, "acts-on-account");
// The owner asked for these ON (2026-12-17): Quick buy always shows its confirm (no switch for it), Mark all as read only acts on its own click.
// 2026-12-18: Copy outfit button on (owner request); its Wear and Buy actions always confirm, and the buy confirm has no switch.
// 2026-12-19: Equip multiple accessories in the editor + the Advanced button (owner request): each change is the user's own click on an item card or a ROXTRA button.
// 2026-12-19: ROXTRA avatar editor (owner request): edits are staged locally; only its Save / Save as new outfit click writes.
const ON_BY_OWNER = new Set(["accounts.enabled", "catalog.quickBuy", "chat.readAll", "profile.copyOutfit", "avatar.gridMulti", "avatar.advanced", "avatar.quick", "avatar.studio"]); // avatar.studio: owner wants the RoAvatar-based editor as /my/avatar (2026-12-20), writes only on Save; avatar.quick: owner-approved ON (2026-12-19), writes only on its own button clicks
for (const o of acts) assert.equal(o.default, ON_BY_OWNER.has(o.id), o.id);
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
for (const o of OPTIONS) if (o.risk) evil[o.id] = o.type === "toggle" ? true : o.choices.find((c) => c.value !== o.default).value;
const cur = { ...DEFAULTS, "accounts.enabled": false, "catalog.quickBuy": false, "chat.readAll": false, "profile.copyOutfit": false, "avatar.gridMulti": false, "avatar.advanced": false, "avatar.quick": false, "avatar.aved": false, "avatar.studio": false }; // the user turned the default-ON risky options off: a file must not turn them back on
const plan = I.planImport(OPTIONS, evil, cur);
for (const o of OPTIONS.filter((x) => x.risk)) if (o.type === "toggle") assert.equal(plan.apply[o.id], false, o.id + " must come out false"); else assert.ok(!(o.id in plan.apply), o.id + " must not be imported");
for (const id of ["trades.live", "friends.bulkUnfriend", "groups.bulkLeave", "inventory.unfavorite", "home.privacy", "avatar.wearOutfit", "avatar.multiEquip", "avatar.saveOutfit", "avatar.bodyAdvanced", "notify.friends", "notify.trades", "notify.items", "playtime.track"])
  assert.equal(plan.apply[id], false, id);
assert.ok(!("adv.customCss" in plan.apply), "CSS from a file is never applied automatically");
assert.equal(plan.css, ".rx-cancel{display:none}", "but it is handed back for a preview");
assert.equal(plan.apply["peek.enabled"], false, "ordinary settings still import");
assert.equal(plan.imported, 1);
assert.equal(plan.blocked.length, OPTIONS.filter((o) => o.risk).length);
assert.ok(plan.blocked.every((b) => b.label && b.risk));
// Only requests to turn on risky options are reported as blocked.
const plan2 = I.planImport(OPTIONS, { "trades.live": false, "groups.bulkLeave": true }, { ...DEFAULTS, "trades.live": true });
assert.deepEqual(plan2.blocked.map((b) => b.id), ["groups.bulkLeave"]);
assert.equal(plan2.imported, 1, "count the explicit off choice, not the refused request");
const legacy = I.planImport(OPTIONS, { "store.psRegen": true }, DEFAULTS, true);
assert.ok(legacy.skippedActions && !legacy.blocked.length && !Object.hasOwn(legacy.apply, "servers.psRegen"),
  "a renamed account action still belongs in full settings");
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
const roundTrip = I.planImport(OPTIONS, JSON.parse(JSON.stringify(DEFAULTS)), DEFAULTS);
assert.ok(!("accounts.enabled" in roundTrip.apply), "reimporting defaults must not rewrite the switcher");
assert.deepEqual(roundTrip.blocked, [], "keeping the switcher on is not a blocked action");
for (const id of ["catalog.quickBuy", "chat.readAll"]) assert.ok(!(id in roundTrip.apply), id + ": a file that keeps a default-ON option on leaves it alone");
assert.deepEqual(I.planImport(OPTIONS, { "catalog.quickBuy": true }, { ...DEFAULTS, "catalog.quickBuy": false }).apply, { "catalog.quickBuy": false }, "but never turns Quick buy back on");
const optIn = I.planImport(OPTIONS, { "accounts.enabled": true }, cur);
assert.deepEqual(optIn.apply, { "accounts.enabled": false });
assert.deepEqual(optIn.blocked.map((b) => b.id), ["accounts.enabled"]);
const off = I.planImport(OPTIONS, { "accounts.enabled": false }, DEFAULTS);
assert.deepEqual(off.apply, { "accounts.enabled": false });
assert.deepEqual(off.blocked, []);
for (const current of [DEFAULTS, cur])
  assert.deepEqual(I.planImport(OPTIONS, {}, current).apply, {}, "missing switcher preference leaves the choice alone");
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

// ── M6 (security report 2026-12-19): a file can never switch off a safety prompt, nor enable what can start Roblox ──
// Fails before the fix: games.psConfirm / friends.confirmUnfriend had no flag and imported as written, queueJoin.enabled and
// servers.joinMode had no risk and imported as written.
const SAFETY = ["games.psConfirm", "friends.confirmUnfriend", "buy.balanceAfter", "profile.copyOutfitCap"];
for (const id of SAFETY) assert.ok(byId.get(id).safety, id + " carries a safety flag");
for (const id of ["queueJoin.enabled", "servers.joinMode"]) assert.equal(byId.get(id).risk, "launches", id + " can start Roblox: risk");
// every confirm / ask-before switch that is not itself risky is protected (guards against a new one without the flag)
for (const o of OPTIONS) if (!o.risk && /confirm|ask before|ask again/i.test(o.id + " " + o.label)) assert.ok(o.safety, o.id + ": a confirmation without a safety flag");
const weaken = { "games.psConfirm": false, "friends.confirmUnfriend": false, "buy.balanceAfter": false, "profile.copyOutfitCap": 50000, "queueJoin.enabled": true, "servers.joinMode": "random", "peek.enabled": false };
const wp = I.planImport(OPTIONS, weaken, { ...DEFAULTS });
for (const id of SAFETY) assert.ok(!(id in wp.apply), id + " must not be weakened by an import");
assert.deepEqual(wp.kept.map((k) => k.id).sort(), [...SAFETY].sort(), "the kept prompts are reported");
assert.equal(wp.apply["queueJoin.enabled"], false, "queue-to-join stays off");
assert.ok(!("servers.joinMode" in wp.apply), "what Play does is not changed by a file");
assert.deepEqual(wp.blocked.map((b) => b.id).sort(), ["queueJoin.enabled", "servers.joinMode"]);
assert.equal(wp.apply["peek.enabled"], false, "ordinary settings in the same file still import");
// the safe direction still imports: a prompt back on, a lower cap, Play back to Roblox's own
const strengthen = I.planImport(OPTIONS, { "games.psConfirm": true, "profile.copyOutfitCap": 500, "servers.joinMode": "roblox" }, { ...DEFAULTS, "games.psConfirm": false, "servers.joinMode": "closest" });
assert.deepEqual(strengthen.apply, { "games.psConfirm": true, "profile.copyOutfitCap": 500, "servers.joinMode": "roblox" });
assert.deepEqual(strengthen.kept, []); assert.deepEqual(strengthen.blocked, []);
// a file that keeps them as they are reports nothing
assert.deepEqual(I.planImport(OPTIONS, JSON.parse(JSON.stringify(DEFAULTS)), DEFAULTS).kept, []);
console.log("settingsimport.test.mjs ok");
