// One change to the avatar at a time. Breaks if: Save, an outfit or a profile picture reads what is worn before the change that is running has finished, or a tool
// of the editor finds a way to write around the area's one writer, or leaving the editor does not wait for a change that is on its way.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { later } from "../kit.mjs";
import { A, loadPage, look, ME, roblox, worker } from "./frame.mjs";

globalThis.document ??= { hidden: false, addEventListener() {}, querySelector: () => null };
await worker();
const p = await loadPage(`export * from "./features/avatar/editor/page/saved"; export { send } from "./features/avatar/api/avatar.shared"; export { deleteOutfitStep } from "./features/avatar/editor/steps"; export * from "./features/avatar/editor/page/now"; export { AVATAR_URL, RULES_URL } from "./features/avatar/look/steps";
  export { setMe, settled } from "./features/avatar/editor/page/net"; export { setCode } from "./features/avatar/editor/page/wire";`);
p.setCode("0123456789abcdef0123456789abcdef"); p.setMe(ME);
const life = () => ({ signal: new AbortController().signal }), base = () => ({ look: look([A(1), A(2, 41)]), bg: null });
const save = () => p.save(life(), ME, base(), { ...base(), look: look([A(1), A(2, 41), A(9)]) });

/** The locks a Save really holds while it asks Roblox. Not written down here: the name belongs to the avatar area. */
async function held() {
  roblox(); const names = new Set(), real = globalThis.fetch;
  globalThis.fetch = async (...a) => { for (const l of (await navigator.locks.query()).held) names.add(l.name); return real(...a); };
  await save();
  return [...names];
}
const untouched = await p.settled(), names = await held();

test("a Save holds one lock, for this account only", () => { assert.equal(names.length, 1, names.join()); assert.match(names[0], new RegExp(`\\b${ME}$`)); });
for (const [what, go, done] of [
  ["Save", save, (w) => assert.deepEqual(w.worn.assets.map((a) => a.id).sort(), [1, 2, 5, 9])],
  ["an outfit", () => p.send(life(), ME, async () => { await p.docNow(life(), ME); return p.deleteOutfitStep(3); }), (w) => assert.equal(w.sent.length, 1)],
]) test(`${what} waits for the change that is running, asks Roblox nothing before that, then starts from what it left`, async () => {
  const w = roblox(); let going;
  await navigator.locks.request(names[0], async () => {
    going = go(); await later(60);
    assert.equal(w.asked.length, 0, "it read while another change was running"); assert.equal(w.sent.length, 0);
    w.worn = { ...w.worn, assets: [...w.worn.assets, A(5)] }; // the other change: a hat
  });
  const r = await going;
  assert.equal(r.state, "done", JSON.stringify(r)); done(w);
});
test("the first screen reads the same addresses as the area's writer", () => { assert.equal(p.WORN_URL, p.AVATAR_URL); assert.equal(p.LIMITS_URL, p.RULES_URL); });
test("two Saves at once: the second starts after the first is through", async () => {
  const w = roblox(), [a, b] = await Promise.all([save(), save()]);
  assert.equal(a.state, "done"); assert.equal(b.state, "nothing"); assert.equal(w.sent.length, 1);
});
test("leaving waits for a change that is on its way, and knows that there was one", async () => {
  assert.equal(untouched, false, "nothing was sent yet");
  const w = roblox(); let answer, left = null;
  w.next = new Promise((ok) => { answer = ok; });
  const going = save(); while (!w.sent.length) await later(5);
  void p.settled().then((x) => { left = x; }); await later(40);
  assert.equal(left, null, "it left while Roblox had not answered");
  answer({ json: { success: true } }); await going; await later();
  assert.equal(left, true);
});
test("the tab is closed while a change is on its way: the next change waits for it", { todo: "one line in the avatar area's turns.ts, see Needs in avatar-editor.md" }, async () => {
  const w = roblox(), real = chrome.runtime.sendMessage; let id, answer;
  chrome.runtime.sendMessage = (m) => { if (m.type === "rx-avatar-turn") id ??= m.data.id; return real(m); };
  w.next = new Promise((ok) => { answer = ok; });
  const going = save(); while (!w.sent.length) await later(5);
  chrome.runtime.sendMessage = real; await real({ type: "rx-avatar-turn-hold", data: { id, on: false } }); // what api/turn.ts says on "pagehide"
  const before = w.asked.length, next = save(); await later(40);
  const early = w.asked.length - before;
  answer({ json: { success: true } }); await Promise.all([going, next]);
  assert.equal(early, 0, "it read the avatar while the closed tab's change was still on its way");
});
test("no file of the page sends a change by itself: only net.ts can, and only the area's writer uses it", () => {
  const dir = new URL("../../src/features/avatar/editor/page/", import.meta.url), bad = [];
  for (const f of fs.readdirSync(dir, { recursive: true }).map(String).filter((x) => x.endsWith(".ts") && x !== "net.ts")) {
    const code = fs.readFileSync(new URL(f.replaceAll("\\", "/"), dir), "utf8");
    if (/import\s*\{[^}]*\bwrite\b[^}]*\}\s*from\s*"[^"]*\/net"/.test(code) || /import\s*\{[^}]*\bput\b[^}]*\}\s*from\s*"[^"]*\/messages"/.test(code) || /rx-editor-put/.test(code)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});
