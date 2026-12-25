// Breaks if: a setting stands nowhere or twice, a group is empty or as long as the old list, an address that another page links to leads nowhere, a
// clip belongs to no setting, or a setting has nothing to show.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { load } from "../kit.mjs";
const { SETTINGS } = await load("core/settings/registry.ts"), { SECTIONS, HIGHLIGHTS, addressOf } = await load("features/settings-ui/sections.ts"), { build } = await load("features/settings-ui/words.ts");
const by = new Map(SETTINGS.map((s) => [s.id, s])), groups = SECTIONS.flatMap((section) => section.groups.map((group) => ({ section, group, ids: group.ids.split(" ").filter(Boolean) }))), placed = groups.flatMap((g) => g.ids);
const src = new URL("../../src/features/", import.meta.url), clips = fs.readdirSync(new URL("settings-ui/clips/", src)).filter((f) => f.endsWith(".webm")).map((f) => f.replace(/\.webm$/, ""));

test("every setting stands in one group; what hangs on another one comes with it", () => {
  assert.deepEqual(placed.filter((id, i) => placed.indexOf(id) !== i), [], "twice");
  assert.deepEqual(placed.filter((id) => !by.has(id) || by.get(id).parent), [], "no such setting, or an option of another one");
  assert.deepEqual(SETTINGS.filter((s) => !s.parent && !placed.includes(s.id)).map((s) => s.id), [], "nowhere");
});
test("a group says what it is in a few words and stays short", () => {
  for (const { section, group, ids } of groups) {
    const name = `${section.title} › ${group.title}`;
    assert.ok(group.hint.length <= 70 && /\.$/.test(group.hint), `${name}: ${group.hint}`);
    assert.ok(group.packs ? !ids.length : ids.length >= 1 && ids.length <= 14, `${name}: ${ids.length} settings`);
  }
  assert.ok(SECTIONS.length <= 12 && SECTIONS.every((s) => s.groups.length <= 7));
});
test("every group has an address of its own, and the links of our other pages lead to one", () => {
  const all = groups.map((g) => addressOf(g.section, g.group));
  assert.equal(new Set(all).size, all.length);
  const links = fs.readdirSync(src, { recursive: true }).filter((f) => /\.ts$/.test(f)).flatMap((f) => [...fs.readFileSync(new URL(f.replaceAll("\\", "/"), src), "utf8").matchAll(/options\.html#([\w/-]+)/g)].map((m) => m[1]));
  assert.ok(links.length >= 3, `only ${links.length} found`);
  assert.deepEqual(links.filter((l) => !all.includes(l) && !SECTIONS.some((s) => s.key === l) && l !== "about"), []);
});
test("the start page shows settings that have a clip and a switch or a choice", () => {
  assert.equal(new Set(HIGHLIGHTS).size, HIGHLIGHTS.length);
  assert.deepEqual(HIGHLIGHTS.filter((id) => !clips.includes(id) || !["toggle", "select"].includes(by.get(id)?.type)), []);
});
/** Outside the page (a tab's icon, Windows' own notices) or nothing to see (speed). */
const UNSEEN = ["theme.favicon", "notify.trades", "notify.messages", "perf.skipOffscreen"];
test("every clip belongs to a setting, and every setting shows one: its own, or that of the setting it hangs on", () => {
  assert.deepEqual(clips.filter((id) => !by.has(id)), []);
  const shows = (s) => clips.includes(s.id) || (!!s.parent && shows(by.get(s.parent)));
  assert.deepEqual(SETTINGS.filter((s) => !shows(s)).map((s) => s.id).sort(), [...UNSEEN].sort());
  const { settings } = build(clips);
  assert.deepEqual(settings.filter((o) => o.clip).map((o) => o.id).sort(), [...clips].sort());
});
test("a section's or a group's name finds what stands there", () => {
  const { more } = build();
  assert.match(more["games.badgeQuota"].words, / passes /); assert.match(more["bar.webClient"].words, / menu /);
});
