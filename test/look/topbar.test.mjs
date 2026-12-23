// Breaks if "Roblox did not say" reads as none or zero, a program you are in can't be left, or the age look touches more than it should.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const { betaRows, keepSeen, parseJoined, parsePrograms } = await load("features/look/nav/beta.ts"), { ageBadge, ageClass, waiting } = await load("features/look/nav/facts.ts");
const P = (id, name = id) => ({ id, name, desc: "" }), short = (rows) => rows.map((r) => `${r.id} ${r.state}`);

test("programs: an empty list is none, anything else unreadable throws", () => {
  assert.deepEqual(parsePrograms({ betaPrograms: [] }), []);
  assert.deepEqual(parsePrograms({ betaPrograms: [{ id: "p1", displayName: " New\n player ", description: "x" }, { id: "p1" }, null, {}, { id: 7 }] }), [{ id: "p1", name: "New player", desc: "x" }, { id: "7", name: "7", desc: "" }]);
  for (const raw of [null, {}, { errors: [] }, { betaPrograms: {} }]) assert.throws(() => parsePrograms(raw));
  assert.deepEqual([parseJoined({ optIn: { programId: "p1" } }), parseJoined({ optIn: null }), parseJoined({})], ["p1", "", ""]);
  for (const raw of [null, "p1", { optIn: "p1" }]) assert.throws(() => parseJoined(raw));
});
test("yours is first and can be left, also when Roblox stopped offering it", () => {
  assert.deepEqual(short(betaRows([P("a"), P("b")], "b", null)), ["b joined", "a open"]);
  assert.deepEqual(short(betaRows([P("a")], "old", [P("old"), P("older")])), ["old joined", "a open", "older gone"]);
  assert.deepEqual(short(betaRows([], "never-seen", "rubbish")), ["never-seen joined"]);
  assert.deepEqual(keepSeen([P("a")], [P("a", "was"), P("z")]).map((p) => p.name), ["a", "z"]);
  assert.equal(keepSeen([], Array.from({ length: 90 }, (_, i) => P(`p${i}`))).length, 40);
});
test("counts", () => {
  assert.equal(waiting({ count: 0 }), 0);
  for (const raw of [null, {}, { count: "3" }, { count: -1 }, { count: 1.5 }]) assert.throws(() => waiting(raw));
});
test("age look and label", () => {
  assert.equal(ageClass("kids"), "age-kids-theme");
  assert.equal(ageClass("toString"), "", "not a name every object has");
  assert.deepEqual([ageBadge("", "", ""), ageBadge("text", "  my \n words ", "kids"), ageBadge("text", " ", "select"), ageBadge("text", "x".repeat(50), "").length], ["", "my words", "Select", 40]);
});
