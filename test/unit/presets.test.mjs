import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const reg = await load("src/shared/settings.ts");
const P = await load("src/shared/presets.ts");
const { OPTIONS } = reg;
const byId = new Map(OPTIONS.map((o) => [o.id, o]));

// ── real registry: no preset may enable a risky option, and the flags exist ──
const risky = OPTIONS.filter((o) => o.risk);
assert.ok(risky.length >= 9, "acts-on-account and background options are flagged (found " + risky.length + ")");
assert.ok(OPTIONS.filter((o) => o.risk === "acts-on-account").length >= 9);
assert.ok(OPTIONS.filter((o) => o.risk === "background").length >= 4);
for (const name of ["recommended", "minimal"]) {
  const t = P.presetTarget(OPTIONS, name);
  for (const o of risky) assert.notEqual(t[o.id], true, `${name} must not enable ${o.id}`);
  // Presets preserve the switcher and turn all other risky options off.
  for (const state of [false, true]) {
    const cur = Object.fromEntries(OPTIONS.map((o) => [o.id, o.type === "toggle" ? state : o.default]));
    const next = { ...cur, ...P.presetPatch(OPTIONS, name, cur) };
    assert.equal(next["accounts.enabled"], state, `${name} changed the switcher from ${state}`);
    for (const o of risky) if (o.id !== "accounts.enabled" && o.type === "toggle") assert.equal(next[o.id], false, `${name} from all-${state} left ${o.id} on`);
    for (const o of risky) if (o.type !== "toggle") assert.equal(next[o.id], cur[o.id], `${name} touched the risky select ${o.id}`);
    // safety prompts (games.psConfirm, friends.confirmUnfriend, ...) are the user's: no preset switches one off
    for (const o of OPTIONS.filter((x) => x.safety)) assert.equal(next[o.id], cur[o.id], `${name} from all-${state} changed the safety prompt ${o.id}`);
  }
  for (const id of Object.keys(t)) assert.equal(byId.get(id).type, "toggle", "presets touch switches only: " + id);
}
// guard: anything whose description says it changes the account after a confirm must be flagged
const ACT_RE = /after you confirm|asks? (you )?to confirm|only changes your|only acts after|only then removes/i;
const unflagged = OPTIONS.filter((o) => ACT_RE.test(o.desc ?? "") && !o.risk).map((o) => o.id);
assert.deepEqual(unflagged, [], "options that act on the account must carry risk: " + unflagged);

// ── recommended vs minimal ──
const rec = P.presetTarget(OPTIONS, "recommended"), min = P.presetTarget(OPTIONS, "minimal");
const onCount = (t) => Object.values(t).filter(Boolean).length;
assert.ok(onCount(min) < onCount(rec), "minimal turns on fewer than recommended");
assert.ok(onCount(min) >= 4 && onCount(min) < 25, "minimal is small but not empty: " + onCount(min));
for (const id of ["peek.enabled", "search.enabled", "ui.hideAds", "perf.skipOffscreen"]) assert.equal(min[id], true, "minimal keeps " + id);
assert.equal(min["trades.insights"], false); assert.equal(min["servers.enabled"], false);
assert.equal(rec["ui.hideUpsells"], true);
assert.equal(rec["friends.bulkUnfriend"], false, "acts on the account: recommended keeps it off");
assert.equal(rec["peek.enabled"], true); assert.equal(rec["retro.header"], false); assert.equal(rec["theme.amoled"], false);
// children of a kept option stay usable in minimal (search sources), but Streamer's select-dependent parts are not touched
assert.equal(min["search.users"], true);
assert.ok(!("streamer.p.robux" in rec) && !("streamer.p.robux" in min), "select-dependent options are left alone");
// patch is minimal: nothing to do when already there, and only differing keys otherwise
const cur = { ...reg.DEFAULTS, ...rec };
assert.deepEqual(P.presetPatch(OPTIONS, "recommended", cur), {});
const p = P.presetPatch(OPTIONS, "recommended", { ...cur, "peek.enabled": false });
assert.deepEqual(p, { "peek.enabled": true });

// ── failing-case guard on a synthetic registry: a default-ON risky option and a risky child must still come out OFF ──
const fake = [
  { id: "a", group: "G", label: "a", type: "toggle", default: true },
  { id: "a.risky", group: "G", label: "r", type: "toggle", default: true, parent: "a", risk: "acts-on-account" },
  { id: "bg", group: "G", label: "bg", type: "toggle", default: true, risk: "background" },
  { id: "late", group: "G", label: "late", type: "toggle", default: false },
];
for (const name of ["recommended", "minimal"]) {
  const t = P.presetTarget(fake, name);
  assert.equal(t["a.risky"], false); assert.equal(t.bg, false);
}
assert.equal(P.presetTarget(fake, "recommended").a, true);
assert.equal(P.presetTarget(fake, "recommended").late, false);
// a preset that forgot the rule would fail here: simulate by checking the guard itself detects a violation
const bad = { ...P.presetTarget(fake, "recommended"), bg: true };
assert.throws(() => { for (const o of fake) if (o.risk) assert.notEqual(bad[o.id], true); }, "guard can fail");

// ── welcome headlines: six real, safe, switchable options; enableChain turns on parents first ──
assert.equal(P.HEADLINES.length, 6);
for (const hl of P.HEADLINES) { const o = byId.get(hl.id); assert.ok(o && o.type === "toggle", "headline exists: " + hl.id); assert.ok(!o.risk, "headline must be safe: " + hl.id); }
assert.deepEqual(P.enableChain(OPTIONS, "outfits.cost"), ["profile.wearing", "profile.prices", "outfits.cost"]);
assert.deepEqual(P.enableChain(OPTIONS, "peek.enabled"), ["peek.enabled"]);
assert.deepEqual(P.enableChain(OPTIONS, "peek.delay"), ["peek.enabled"], "non-switch ids are skipped");
console.log("presets.test.mjs ok");
