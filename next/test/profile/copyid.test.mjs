// Copy ID: what the page accepts from the worker, and the clipboard. The menu itself and its frames belong to foundation
// (0.8.0: test/unit/copyhelper.test.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("", { code: `export * from "./features/profile/copyid/copy"; export { copy as asked } from "./features/foundation/public";` });

test("only our kind of message, and real place ids", () => {
  assert.deepEqual(m.asked.input({ text: "123", what: "ID" }), { text: "123", what: "ID" });
  assert.deepEqual(m.asked.input({ text: "https://www.roblox.com/games/123", what: "Link" }), { text: "https://www.roblox.com/games/123", what: "Link" });
  assert.deepEqual(m.asked.input({ universeOf: 123 }), { universeOf: 123 });
  for (const bad of [null, "x", {}, { text: 5 }, { text: "x" }, { universeOf: -1 }, { universeOf: 1.5 }, { universeOf: "7" }]) assert.equal(m.asked.input(bad), null, JSON.stringify(bad));
});

const page = ({ focus = true, old = true } = {}) => {
  const got = [], box = { style: {}, setAttribute() {}, select() {}, remove() { got.push("removed"); }, value: "" };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async (t) => { if (!focus) throw new Error("not focused"); got.push(t); } } } });
  globalThis.document = { createElement: () => box, body: { append() {} }, execCommand: () => { if (old) got.push(`old:${box.value}`); return old; } };
  return got;
};
test("no focus: the old way still copies, and leaves nothing behind", async () => {
  let got = page(); assert.equal(await m.toClipboard("1"), true); assert.deepEqual(got, ["1"]);
  got = page({ focus: false }); assert.equal(await m.toClipboard("2"), true); assert.deepEqual(got, ["old:2", "removed"]);
  got = page({ focus: false, old: false }); assert.equal(await m.toClipboard("3"), false); assert.deepEqual(got, ["removed"]);
});
test("it never says copied when it is not", async () => {
  const said = [], ctx = { signal: new AbortController().signal };
  page({ focus: false, old: false }); await m.copy(ctx, { text: "9", what: "ID" }, (t, bad) => said.push([t, !!bad]));
  page(); await m.copy(ctx, { text: "9", what: "ID" }, (t, bad) => said.push([t, !!bad]));
  await m.copy(ctx, { text: "x".repeat(301), what: "ID" }, (t) => said.push(t)); // longer than any id or link of ours: nothing happens
  assert.deepEqual(said, [["Couldn't copy. Click the page and try again.", true], ["ID copied: 9", false]]);
});
