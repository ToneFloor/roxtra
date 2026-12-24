// Breaks if: a setting has no words, words exist for a setting that is gone, an account action does not say what it does, a setting can't be
// reached through the topics, or Roblox's page is offered something only the full page may change.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { load } from "../kit.mjs";
const { SETTINGS } = await load("core/settings/registry.ts"), { TEXT } = await load("features/settings-ui/text/index.ts");
const M = await load("features/settings-ui/model.ts"), { build } = await load("features/settings-ui/words.ts");
const by = new Map(SETTINGS.map((s) => [s.id, s]));
const data = build(), ids = SETTINGS.map((s) => s.id);
// the settings of PR #34 come in one by one; the numbers below are 0.8.0's plus theirs
const added = JSON.parse(fs.readFileSync(new URL("../core/new-settings.json", import.meta.url), "utf8")).filter((o) => o.id !== "theme.font" && by.has(o.id));

test("every setting has words, and nothing else has", () => {
  assert.deepEqual(ids.filter((id) => !TEXT[id]), []);
  assert.deepEqual(Object.keys(TEXT).filter((id) => !ids.includes(id)), []);
  for (const o of data.settings) { assert.ok(o.title && o.short, o.id); assert.ok(o.short.length <= 200, `${o.id}: the summary is too long`); }
  const titles = data.settings.map((o) => `${o.group}/${o.title}`);
  assert.deepEqual(titles.filter((t, i) => titles.indexOf(t) !== i), [], "two settings of one group with the same name");
});
test("every account action says what it can do, nothing else claims to", () => {
  for (const s of SETTINGS) assert.equal(!!TEXT[s.id].does, s.risk === "acts-on-account", s.id);
});
test("own choice names belong to real choices", () => {
  for (const s of SETTINGS) for (const v of Object.keys(TEXT[s.id].choices ?? {})) assert.ok(s.choices?.some((c) => c.value === v), `${s.id}: ${v}`);
});
test("what the page shows keeps the registry's facts", () => {
  assert.equal(data.settings.length, 305 + added.length);
  assert.deepEqual(data.settings.map((o) => [o.id, o.default, o.risk, o.safety, o.parent]), data.settings.map((o) => by.get(o.id)).map((s) => [s.id, s.default, s.risk, s.safety, s.parent]));
  assert.deepEqual(data.settings.map((o) => o.choices?.map((c) => c.value)), data.settings.map((o) => by.get(o.id)).map((s) => s.choices?.map((c) => c.value)));
});
test("every setting sits in exactly one tab, and the addresses other pages link to stay", () => {
  const tabs = M.tabsOf(data.settings), names = tabs.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const o of data.settings) assert.ok(names.includes(M.tabOf(o)), `${o.id}: no tab ${M.tabOf(o)}`);
  const keys = tabs.map((t) => t.key);
  assert.ok(new Set(keys).size >= 27);
  for (const k of ["g-Avatar", "g-Games", "g-Games-2", "g-Notifications", "g-Accounts", "g-Roblox-Plus", "g-Home"]) assert.ok(keys.includes(k), k);
  for (const id of M.QUICK) assert.ok(ids.includes(id), id);
});
test("inside Roblox: no account action and no custom CSS", () => {
  const offered = SETTINGS.filter((s) => !M.fullPageOnly(s));
  assert.ok(!offered.some((s) => s.risk === "acts-on-account" || s.id === "adv.customCss"));
  assert.equal(SETTINGS.length - offered.length, 33 + added.filter((o) => o.risk === "acts-on-account").length);
});
test("a text that sends you to a setting quotes a title there is", () => {
  const titles = new Set(data.settings.map((o) => o.title)), src = new URL("../../src/features/", import.meta.url), bad = [];
  let seen = 0;
  for (const f of fs.readdirSync(src, { recursive: true })) if (/\.ts$/.test(f)) for (const [, lead] of fs.readFileSync(new URL(f.replaceAll("\\", "/"), src), "utf8").matchAll(/\b(?:[Tt]urn on|[Nn]eeds?|[Oo]ff while|[Oo]nly while) ((?:(?: and )?\\"[^"\\]+\\")+)/g))
    for (const [, name] of lead.matchAll(/\\"([^"\\]+)\\"/g)) { seen++; if (!titles.has(name)) bad.push(`${f}: ${name}`); }
  assert.ok(seen >= 5, `only ${seen} found`);
  assert.deepEqual(bad, []);
});
test("the words we no longer show still find a setting", async () => {
  const { hay, matches } = await load("features/settings-ui/search.ts");
  for (const [old, now] of [["experiences", "games"], ["colour", "Color"], ["favourite", "favorites"], ["group", "communities"], ["grey", "gray"], ["signed in", "logged in"]]) assert.ok(matches(hay(`Some ${now} text`), old), old);
  assert.ok(!matches(hay("Keep a local playtime log"), "sign"));
});
