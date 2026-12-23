// Copy ID: what the page accepts from the worker, and the clipboard. The menu itself and its frames belong to foundation
// (0.8.0: test/unit/copyhelper.test.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakeRoblox, load } from "../kit.mjs";
fakeChrome(); globalThis.location = { protocol: "chrome-extension:" }; globalThis.document = { hidden: false, addEventListener() {}, querySelector: () => null };
const m = await load("", { code: `export { copy as asked } from "./features/foundation/public";` });

test("only our kind of message, and real place ids", () => {
  assert.deepEqual(m.asked.input({ text: "123", what: "ID" }), { text: "123", what: "ID" });
  assert.deepEqual(m.asked.input({ text: "https://www.roblox.com/games/123", what: "Link" }), { text: "https://www.roblox.com/games/123", what: "Link" });
  assert.deepEqual(m.asked.input({ universeOf: 123 }), { universeOf: 123 });
  for (const bad of [null, "x", {}, { text: 5 }, { text: "x" }, { universeOf: -1 }, { universeOf: 1.5 }, { universeOf: "7" }]) assert.equal(m.asked.input(bad), null, JSON.stringify(bad));
});

test("an id or a link is copied, the universe ID only once Roblox gave it", async () => {
  const c = await load("features/profile/copyid/copy.ts", { stub: { "ui/toast.shared": `const log = (...a) => { globalThis.__done.push(a.join(" ")); }; export const copy = async (t) => { log("copy", t); return true; }, toast = (o) => { log("say", o.text); return { close: () => log("over") }; };` } });
  const done = async (what, answer) => { globalThis.__done = []; fakeRoblox(() => answer); await c.copyIt({ signal: new AbortController().signal }, what); return globalThis.__done; }, wait = "say Looking up the universe ID…";
  assert.deepEqual(await done({ text: "9", what: "ID" }), ["copy 9"]);
  assert.deepEqual(await done({ text: "x".repeat(301), what: "ID" }), [], "longer than any id or link of ours");
  assert.deepEqual(await done({ universeOf: 1818 }, { json: { universeId: 9001 } }), [wait, "over", "copy 9001"]);
  assert.deepEqual(await done({ universeOf: 1819 }, { status: 400 }), [wait, "over", "say Couldn't find the universe ID of this game"]);
});
