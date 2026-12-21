// Breaks if a setting is lost, renamed, or gets another default, type, choice, range, parent, risk or safety than 0.8.0: users would lose data
// or a safety prompt. Also checks the packed table that page scripts read, which has no other check.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as esbuild from "esbuild";
import { fakeChrome, load } from "../kit.mjs";

const bundle = await esbuild.build({ entryPoints: ["src/shared/settings.ts"], bundle: true, format: "esm", write: false });
const { OPTIONS, GROUPS: OLD_GROUPS } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const { SETTINGS } = await load("core/settings/registry.ts");
const { GROUPS } = await load("core/settings/types.ts");
const byId = new Map(SETTINGS.map((s) => [s.id, s]));

test("every 0.8.0 setting is there with the same meaning, and nothing else", () => {
  assert.ok(OPTIONS.length > 300);
  assert.deepEqual([...byId.keys()].sort(), OPTIONS.map((o) => o.id).sort());
  assert.equal(SETTINGS.length, OPTIONS.length);
  const rules = (s) => ({ default: s.default, type: s.type, group: s.group, choices: s.choices?.map((c) => c.value), min: s.min, max: s.max, step: s.step, parent: s.parent, parentValue: s.parentValue, requires: s.requires, risk: s.risk, safety: s.safety, needs: s.needs });
  for (const o of OPTIONS) assert.deepEqual(rules(byId.get(o.id)), rules(o), o.id);
  assert.deepEqual([...GROUPS], [...OLD_GROUPS]);
});

test("page scripts see the same defaults, and a stored value of the wrong type falls back to them", async () => {
  const wrong = Object.fromEntries(OPTIONS.map((o) => [o.id, typeof o.default === "string" ? 5 : "x"]));
  const { KEY, defaultOf, readSettings, valueIn } = await load("core/settings/store.ts");
  assert.equal(KEY, "roxtra.settings");
  for (const o of OPTIONS) { assert.equal(defaultOf(o.id), o.default, o.id); assert.equal(valueIn(wrong, o.id), o.default, o.id); }
  fakeChrome({ local: { [KEY]: { "peek.delay": 500, "peek.enabled": false } } });
  const s = await readSettings();
  assert.deepEqual([s.get("peek.delay"), s.get("peek.enabled"), s.get("peek.groups")], [500, false, true]);
  assert.equal(valueIn({}, "constructor"), false);
});
