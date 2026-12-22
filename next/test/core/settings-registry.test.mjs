// Breaks if a setting is lost, renamed, or gets another default, type, choice, range, parent, risk or safety than 0.8.0: users would lose data
// or a safety prompt. Also checks the packed table that page scripts read, which has no other check.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import * as esbuild from "esbuild";
import { fakeChrome, load } from "../kit.mjs";

const bundle = await esbuild.build({ entryPoints: ["src/shared/settings.ts"], bundle: true, format: "esm", write: false });
const { OPTIONS, GROUPS: OLD_GROUPS } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const { SETTINGS } = await load("core/settings/registry.ts");
const { GROUPS } = await load("core/settings/types.ts");
// taken out on purpose (owner, 2026-12-22): waiting in line for a friend's server, and our own view of the Messages page
const GONE = OPTIONS.filter((o) => /^(queue|messages\.)/.test(o.id)).map((o) => o.id), KEPT = OPTIONS.filter((o) => !GONE.includes(o.id));
const byId = new Map(SETTINGS.map((s) => [s.id, s]));
// the settings of PR #34, written for 0.8.0's code: new ids, and theme.font with one more choice
const ADDED = new Map(JSON.parse(fs.readFileSync(new URL("new-settings.json", import.meta.url), "utf8")).map((o) => [o.id, o]));
// off by default on purpose (owner, 2026-12-22): it stood right beside Roblox's own magnifier
for (const o of OPTIONS) if (o.id === "search.button") o.default = false;
const rules = (s) => JSON.parse(JSON.stringify({ default: s.default, type: s.type, group: s.group, choices: s.choices?.map((c) => c.value ?? c), min: s.min, max: s.max, step: s.step, parent: s.parent, parentValue: s.parentValue, requires: s.requires, risk: s.risk, safety: s.safety, needs: s.needs }));

test("every 0.8.0 setting is there with the same meaning, and nothing unknown", () => {
  assert.ok(OPTIONS.length > 300);
  assert.equal(byId.size, SETTINGS.length);
  assert.deepEqual(OPTIONS.filter((o) => !byId.has(o.id)).map((o) => o.id), GONE);
  const old = new Map(OPTIONS.map((o) => [o.id, o]));
  for (const s of SETTINGS) {
    const allowed = [old.get(s.id), ADDED.get(s.id)].filter(Boolean).map(rules);
    assert.ok(allowed.length, `${s.id} is not a known setting`);
    if (!allowed.some((a) => isDeepStrictEqual(rules(s), a))) assert.deepEqual(rules(s), allowed.at(-1), s.id);
  }
  assert.deepEqual([...GROUPS], [...OLD_GROUPS]);
});

test("every setting of PR #34 is there", () => {
  for (const [id, o] of ADDED) assert.deepEqual(byId.has(id) && rules(byId.get(id)), rules(o), id);
});

test("page scripts see the same defaults, and a stored value of the wrong type falls back to them", async () => {
  const wrong = Object.fromEntries(OPTIONS.map((o) => [o.id, typeof o.default === "string" ? 5 : "x"]));
  const { KEY, defaultOf, readSettings, valueIn } = await load("core/settings/store.ts");
  assert.equal(KEY, "roxtra.settings");
  for (const o of KEPT) { assert.equal(defaultOf(o.id), o.default, o.id); assert.equal(valueIn(wrong, o.id), o.default, o.id); }
  for (const [id, o] of ADDED) if (byId.has(id)) assert.equal(defaultOf(id), o.default, id);
  fakeChrome({ local: { [KEY]: { "peek.delay": 500, "peek.enabled": false } } });
  const s = await readSettings();
  assert.deepEqual([s.get("peek.delay"), s.get("peek.enabled"), s.get("peek.groups")], [500, false, true]);
  assert.equal(valueIn({}, "constructor"), false);
});

test("a setting that was taken out is ignored, stored or in a file", async () => {
  assert.equal(GONE.length, 4);
  const { KEY, readSettings } = await load("core/settings/store.ts"), { planImport } = await load("core/settings/import.ts"), { migrateSettings } = await load("core/settings/write.ts");
  const old = Object.fromEntries(OPTIONS.filter((o) => GONE.includes(o.id)).map((o) => [o.id, o.type === "toggle" ? true : 30]));
  fakeChrome({ local: { [KEY]: { ...old, "peek.delay": 500 } } });
  await migrateSettings();
  assert.equal((await readSettings()).get("peek.delay"), 500);
  const plan = planImport({ ...old, "peek.delay": 600 }, old);
  assert.deepEqual([plan.apply, plan.blocked, plan.ignored], [{ "peek.delay": 600 }, [], GONE.length]);
});
