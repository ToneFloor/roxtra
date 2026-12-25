// Saving, importing and migrating settings. Compared with the code of 0.8.0 on many random inputs (test/fixtures/old-0.8.0.mjs),
// so a user's settings and settings files keep meaning the same. What must differ is written down here.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, load, ROBLOX_TAB, startWorker } from "../kit.mjs";

const KEY = "roxtra.settings", OPTIONS_PAGE = { id: "roxtra-test", url: "chrome-extension://roxtra-test/options/options.html", tab: { id: 9 }, frameId: 0 };
let chrome, data, w, page;
beforeEach(async () => { fakePage(); chrome = fakeChrome(); data = chrome.storage.local.data; w = await startWorker(); page = await load("core/settings/save.ts"); });

test("saving stores only what was chosen, and two saves at once both stay", async () => {
  await Promise.all([page.saveSettings({ "games.badges": false }), page.saveSettings({ "theme.accent": "#112233" })]);
  assert.deepEqual(data[KEY], { "games.badges": false, "theme.accent": "#112233" });
  await page.saveSettings({ "games.badges": true }, { "games.badges": false });
  await assert.rejects(page.saveSettings({ "games.badges": false }, { "games.badges": false }), /changed before saving/, "an undo never undoes a newer edit");
  assert.equal(data[KEY]["games.badges"], true);
  await assert.rejects(page.saveSettings({ "games.badges": false, "theme.accent": "#000000" }, { "theme.accent": "#ffffff" }));
  assert.deepEqual(data[KEY], { "games.badges": true, "theme.accent": "#112233" }, "all or nothing");
});

test("the settings page on roblox.com and our own can change every setting, and nothing that is none", async () => {
  const { SETTINGS } = await load("core/settings/registry.ts"), acting = SETTINGS.find((s) => s.risk === "acts-on-account" && s.default === false).id;
  for (const from of [undefined, OPTIONS_PAGE]) {
    for (const patch of [{ [acting]: "yes" }, { "theme.accent": "red" }, { nope: true }, { __proto__x: 1 }, { "streamer.preset": "junk" }, { "streamer.last": "junk" }, { "adv.customCss": 5 }]) {
      const r = await w.send("rx-save-settings", { patch: { "games.badges": false, ...patch } }, from);
      assert.equal(r.ok, false, JSON.stringify(patch));
    }
    for (const junk of [null, 5, [], { patch: null }, { patch: [] }, { patch: {}, expected: 1 }, { patch: { "games.badges": false }, expected: { "peek.enabled": true } }]) assert.equal((await w.send("rx-save-settings", junk, from)).ok, false);
    assert.equal(data[KEY], undefined, "nothing of a refused save is stored");
    const patch = { [acting]: true, "adv.customCss": "a{}", "streamer.last": "recording" };
    assert.equal((await w.send("rx-save-settings", { patch }, from)).ok, true); assert.deepEqual(data[KEY], patch);
    assert.equal((await w.send("rx-reset-settings", { ids: ["adv.customCss"] }, from)).ok, true); assert.ok(!("adv.customCss" in data[KEY]) && data[KEY][acting]);
    assert.equal((await w.send("rx-reset-settings", {}, from)).ok, true); assert.equal(KEY in data, false);
  }
  const stranger = { id: "roxtra-test", url: "https://example.com/", tab: { id: 9 }, frameId: 0 };
  assert.notEqual((await w.send("rx-save-settings", { patch: { "games.badges": false } }, stranger))?.ok, true); assert.equal(data[KEY], undefined, "another site saves nothing");
});

test("a page keeps its live copy: setting() before the read throws instead of guessing", async () => {
  data[KEY] = { "streamer.preset": "streaming" };
  const m = await load(null, { code: `export * from "./core/settings/store"; export { hides } from "./core/privacy";` });
  assert.throws(() => m.hides("robux"), /not read yet/);
  await m.settingsReady();
  assert.equal(m.hides("robux"), true);
  await page.saveSettings({ "streamer.preset": "recording" });
  assert.deepEqual([m.hides("robux"), m.hides("trades")], [true, false]);
});

test("importing your own unchanged export stores nothing new: later defaults still reach you", async () => {
  const { SETTINGS } = await load("core/settings/registry.ts"), { planImport } = await load("core/settings/import.ts");
  const all = Object.fromEntries(SETTINGS.map((s) => [s.id, s.default])), plan = planImport(all, {});
  await w.send("rx-save-settings", { patch: plan.apply, expected: plan.expected }, OPTIONS_PAGE);
  const risky = SETTINGS.filter((s) => s.risk).map((s) => s.id);
  assert.deepEqual(Object.keys(data[KEY]).filter((id) => !risky.includes(id)), []);
  assert.ok(Object.values(data[KEY]).every((v) => v === false || v === "off" || typeof v !== "boolean"), "risky ones are written as off, as in 0.8.0");
});

// ── against 0.8.0 ──
let seed = 7;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n, pick = (l) => l[rnd(l.length)];
const some = (SETTINGS) => { // 0.8.0's own settings: it does not know the newer ones
  const out = {};
  for (let i = rnd(12); i >= 0; i--) {
    const s = pick(SETTINGS);
    out[s.id] = rnd(9) === 0 ? pick(["junk", 7, null, true, {}]) : s.choices ? pick(s.choices).value : s.type === "range" ? pick([s.min, s.max, s.max + 1, s.default]) : s.type === "color" ? pick(["#aabbcc", "red"]) : s.type === "toggle" ? rnd(2) === 0 : pick(["", "a{}", "x"]);
  }
  if (rnd(3) === 0) out[pick(["retro.corners", "retro.font", "store.psRegen", "perf.lowPowerThumbs", "unknown.id", "roxtra.friendData"])] = pick([true, false, 1]);
  return out;
};

test("import: the same plan as 0.8.0, except that values already set are not written again", async () => {
  const { SETTINGS } = await load("core/settings/registry.ts"), { planImport } = await load("core/settings/import.ts");
  const old = await import("../fixtures/old-0.8.0.mjs"), OPTIONS = old.OPTIONS.filter((o) => SETTINGS.some((s) => s.id === o.id)); // without the ones taken out since
  old.DEFAULTS["search.button"] = OPTIONS.find((o) => o.id === "search.button").default = false; // off by default since 0.8.0, on purpose
  const plain = new Set(SETTINGS.filter((s) => !s.risk && s.id !== "adv.customCss").map((s) => s.id));
  let same = 0;
  for (let i = 0; i < 1500; i++) {
    const file = pick([null, [], "x"].concat(Array(60).fill(0))) || some(OPTIONS), full = rnd(2), stored = Object.fromEntries(Object.entries(some(OPTIONS)).filter(([id, v]) => typeof v === typeof old.DEFAULTS[id]));
    const now = full ? { ...old.DEFAULTS, ...stored } : stored, { skippedActions: _, ...a } = old.planImport(OPTIONS, file, now, false), b = planImport(file, now); // its other plan was for a panel that could not change the account
    const already = Object.keys(a.apply).filter((id) => plain.has(id) && a.apply[id] === (now[id] ?? old.DEFAULTS[id]));
    for (const id of already) { delete a.apply[id]; delete a.expected[id]; same++; }
    assert.deepEqual({ ...b, blocked: [...b.blocked].sort(), kept: [...b.kept].sort() }, { ...a, blocked: a.blocked.map((x) => x.id).sort(), kept: a.kept.map((x) => x.id).sort() }, JSON.stringify({ file, stored }));
  }
  assert.ok(same > 100, "the difference was really tried");
});

test("migration: the same result as 0.8.0 for every old state, and a second run changes nothing", async () => {
  const { OPTIONS } = await import("../fixtures/old-0.8.0.mjs"), odd = ["friends.bulkUnfriend", "groups.pendingRequests"];
  for (let i = 0; i < 300; i++) {
    const start = { ...(rnd(5) ? { [KEY]: { ...some(OPTIONS), ...(rnd(2) ? { [pick(odd)]: rnd(2) === 0 } : {}) } } : {}), ...(rnd(2) ? { "roxtra.settingsMigrated": pick([1, ["friends.bulkUnfriend"], odd]) } : {}) };
    const run = async (migrate) => { fakeChrome({ local: structuredClone(start) }); await migrate(); return globalThis.chrome.storage.local.data; };
    const old = await import("../fixtures/old-0.8.0.mjs"), neu = await load("core/settings/write.ts");
    const a = await run(old.migrateSettings), b = await run(neu.migrateSettings);
    // new in 1.2.0: the worth card stands on its own, off for who had "More profile details" off
    a["roxtra.settingsMigrated"] = [...(a["roxtra.settingsMigrated"] === 1 ? odd.slice(0, 1) : a["roxtra.settingsMigrated"]), "profile.rolimons"];
    if (a[KEY]?.["profileExtras.enabled"] === false) a[KEY]["profile.rolimons"] = false;
    assert.deepEqual(b, a, JSON.stringify(start));
    const once = structuredClone(b); await neu.migrateSettings();
    assert.deepEqual(globalThis.chrome.storage.local.data, once);
  }
});

test("the worth card stays off for who had the profile details off, and is theirs to switch on after", async () => {
  const { migrateSettings } = await load("core/settings/write.ts"), local = (s) => { fakeChrome({ local: { [KEY]: s } }); return globalThis.chrome.storage.local.data; };
  for (const [had, want] of [[{ "profileExtras.enabled": false }, false], [{ "profileExtras.enabled": false, "profile.rolimons": true }, false], [{ "profileExtras.enabled": true }, undefined], [{ "peek.delay": 500 }, undefined], [{ "profile.rolimons": false }, false]]) {
    const d = local(had); await migrateSettings(); assert.equal(d[KEY]["profile.rolimons"], want, JSON.stringify(had));
  }
  const d = local({ "profileExtras.enabled": false }); await migrateSettings(); d[KEY] = { ...d[KEY], "profile.rolimons": true }; await migrateSettings();
  assert.equal(d[KEY]["profile.rolimons"], true);
});

test("streamer mode hides the same things as 0.8.0, and in Recording every amount too", async () => {
  const old = await import("../fixtures/old-0.8.0.mjs"), { hides } = await load("core/privacy.ts");
  for (const mode of ["off", "recording", "streaming", "custom"]) for (const flip of [null, "robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"]) {
    const s = { ...old.DEFAULTS, "streamer.preset": mode, ...(flip ? { [`streamer.p.${flip}`]: false } : {}) };
    const parts = ["robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"];
    assert.deepEqual(parts.filter((p) => hides(p, (id) => s[id])), parts.filter((p) => [...old.enabledParts(s), ...(mode === "recording" ? ["amounts"] : [])].includes(p)), `${mode} ${flip}`);
  }
});
