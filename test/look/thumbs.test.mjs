// Breaks if: a plain picture (or any other address) is sent on, which would loop or break it, one switch takes the other's part away too, or the rule stays after switching off.
import assert from "node:assert/strict";
import { fakeChrome, load } from "../kit.mjs";
const { plainPictures, follow } = await load("features/look/pictures.ts", { worker: true });
const at = (words, host = "tr.rbxcdn.com", kind = "AvatarHeadshot") => `https://${host}/30DAY-${kind}-7FE4004004678A9EACE8FDE2084D861F-Png${words}/150/150/${kind}/Webp/noFilter`, B = "-Background", F = "-ProfileFrame";
const go = (rule, url) => url.replace(new RegExp(rule.condition.regexFilter), rule.action.redirect.regexSubstitution.replace(/\\(\d)/g, "$$$1"));
for (const [bg, frame, want] of [[true, true, ["", "", "", ""]], [true, false, ["", "", F, F]], [false, true, ["", B, "", B]]]) {
  const rule = plainPictures(bg, frame);
  ["", B, F, B + F].forEach((words, i) => { assert.equal(go(rule, at(words)), at(want[i]), `${bg} ${frame} ${words}`); assert.equal(go(rule, go(rule, at(words))), at(want[i]), "once is enough"); });
  for (const other of [at(B + F, "tr.rbxcdn.com.evil.com"), at(B + F, "evil.com/tr.rbxcdn.com"), at(B + F, "tr.rbxcdn.com", "Asset"), at(B + F).replace("/150/150", "x/150/150"), "https://tr.rbxcdn.com/abc-Background/1"]) assert.equal(go(rule, other), other);
}
assert.equal(plainPictures(false, false), null);

const chrome = fakeChrome(), other = { id: 7, condition: {} };
let rules = [other], writes = 0;
chrome.declarativeNetRequest = { getDynamicRules: async () => rules, updateDynamicRules: async ({ removeRuleIds, addRules }) => { writes++; rules = [...rules.filter((r) => !removeRuleIds.includes(r.id)), ...addRules]; } };
const set = (bg, frame) => follow({ get: (id) => ({ "theme.noThumbBackground": bg, "theme.noProfileFrame": frame })[id] });
await set(false, false); assert.equal(writes, 0, "off costs nothing");
await set(true, false); await set(true, false); assert.equal(writes, 1, "written once"); assert.equal(rules.length, 2);
await set(true, true); assert.equal(rules.length, 2); await set(false, false); assert.deepEqual(rules, [other], "only its own rule goes");
await Promise.all([set(true, false), set(false, false)]); assert.deepEqual(rules, [other], "on and off at once: off"); // break: both look before the first has written
console.log("thumbs: ok");
