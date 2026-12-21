// The rules for a file (settingsimport.test of 0.8.0) are the core's now: next/test/core/settings-write.test.mjs. Here: what the page does with
// its answer. Breaks if: a refused setting or friend data that did not fit is not named, CSS from a file is applied or offered in Roblox's
// page, a file's account action reaches a save, or a failed save is reported as done.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const { SETTINGS } = await load("core/settings/registry.ts"), { importFile } = await load("features/settings-ui/view/manage.ts"), F = await load("features/settings-ui/friends.ts");
const DEFAULTS = Object.fromEntries(SETTINGS.map((o) => [o.id, o.default])), by = new Map(SETTINGS.map((o) => [o.id, o]));

function page(o = {}) {
  const saved = [], opts = o.inRoblox ? SETTINGS.filter((x) => x.risk !== "acts-on-account" && x.id !== "adv.customCss") : SETTINGS;
  return { saved, env: { opts, inRoblox: false, values: () => ({ ...DEFAULTS, ...o.cur }), title: (id) => by.get(id).label, commit: async (patch, expected) => { saved.push({ patch, expected }); return o.ok ?? true; },
    friends: { merge: async () => ({ accounts: 0, left: [] }) }, ...o } };
}
const text = (r) => r.lines.flat().join("\n");

test("not a settings file: nothing is saved", async () => {
  const { env, saved } = page();
  for (const junk of ["", "{", "5", "null", "[1]", '"x"']) assert.equal(await importFile(junk, env), null, junk);
  assert.equal(saved.length, 0);
});
test("a hostile file: ordinary settings import, everything refused is named, CSS is only handed back", async () => {
  const evil = { "adv.customCss": ".rx-cancel{display:none}", "peek.enabled": false, "games.psConfirm": false, nope: 1 };
  for (const o of SETTINGS) if (o.risk) evil[o.id] = o.type === "toggle" ? true : o.choices.find((c) => c.value !== o.default).value;
  const off = Object.fromEntries(SETTINGS.filter((o) => o.risk && o.type === "toggle").map((o) => [o.id, false]));
  const { env, saved } = page({ cur: off }), r = await importFile(JSON.stringify(evil), env);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].patch["peek.enabled"], false);
  assert.ok(!Object.values(saved[0].patch).includes(true), "nothing risky comes out on");
  assert.ok(!("adv.customCss" in saved[0].patch) && !("games.psConfirm" in saved[0].patch));
  assert.equal(r.css, ".rx-cancel{display:none}");
  assert.match(text(r), /NOT been applied/);
  for (const o of SETTINGS.filter((x) => x.risk)) assert.ok(r.lines.flat().includes(o.label), o.id);
  assert.ok(r.lines.flat().includes(by.get("games.psConfirm").label), "the safety question it tried to switch off is named");
  assert.match(text(r), /1 entry was skipped/);
});
test("in Roblox's page: no account action in the save, no CSS to apply", async () => {
  const { env, saved } = page({ inRoblox: true }), r = await importFile(JSON.stringify({ "trades.live": false, "catalog.quickBuy": false, "peek.enabled": false, "adv.customCss": "a{}" }), env);
  assert.deepEqual(saved[0].patch, { "peek.enabled": false });
  assert.equal(r.css, null);
  assert.match(text(r), /act on your account stayed the same/);
});
test("a limit is saved only while it is still the limit it was compared with; a failed save says so", async () => {
  const { env, saved } = page({ ok: false }), r = await importFile(JSON.stringify({ "profile.copyOutfitCap": 500 }), env);
  assert.deepEqual(saved[0], { patch: { "profile.copyOutfitCap": 500 }, expected: { "profile.copyOutfitCap": DEFAULTS["profile.copyOutfitCap"] } });
  assert.equal(r.title, "Settings could not be imported");
  assert.equal(r.saved, false, "the first line is read out as an alert");
});
test("friend data: merged, what did not fit is named, junk and a failure are said", async () => {
  const file = (friends) => JSON.stringify({ "roxtra.friendData": friends }), good = file({ v: 1, accounts: { 42: { pins: [7] } } });
  let r = await importFile(good, page({ friends: { merge: async () => ({ accounts: 1, left: ["3 titles"] }) } }).env);
  assert.match(text(r), /merged for 1 account\.[^]*left out:\n3 titles/);
  assert.match(text(await importFile(file({ v: 2 }), page().env)), /not valid and was skipped/);
  r = await importFile(good, page({ friends: { merge: async () => { throw new Error("no"); } } }).env);
  assert.match(text(r), /could not be saved/);
});
test("friend data goes out and in without touching or reading anything else", async () => {
  const mem = { "roxtra.friends.pins@42": [7, 8], "rx.accounts.vault": "secret", "roxtra.settings": {} }, asked = [];
  globalThis.chrome = { runtime: { id: "x", getURL: (u = "") => "chrome-extension://x/" + u, sendMessage: async () => ({ ok: true }) }, storage: { local: { getKeys: async () => Object.keys(mem), get: async (k) => { asked.push(...k); return Object.fromEntries(k.filter((x) => x in mem).map((x) => [x, mem[x]])); }, set: async (o) => { Object.assign(mem, o); } } } };
  assert.deepEqual((await F.collect()).accounts["42"].pins, [7, 8]);
  assert.deepEqual(asked, ["roxtra.friends.pins@42"]);
  const r = await F.merge({ v: 1, accounts: { 42: { pins: [9] }, 43: { pins: [1] }, junk: {} } });
  assert.equal(r.accounts, 2);
  assert.deepEqual([...mem["roxtra.friends.pins@42"]].sort(), [7, 8, 9]);
  assert.deepEqual(mem["roxtra.friends.pins@43"], [1]);
  assert.equal(mem["rx.accounts.vault"], "secret");
});
