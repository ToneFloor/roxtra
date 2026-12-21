// Breaks if shared code is loaded or run twice on a page, if a file's needs load one after the other, or if one failed load blocks a file for good.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";

test("side by side, once, linked in order, and a failure can be tried again", async () => {
  const { createLoader } = await load("core/loader.ts");
  const asked = []; let runs = 0, broken = true;
  const files = {
    a: ($) => ({ start: () => $("ui", "x") + $("core", "c") }), b: ($) => ({ start: () => $("ui", "x") }),
    ui: ($) => { const n = $("net", "n"); runs++; return { x: n + 1 }; }, net: () => ({ n: 1 }),
  };
  const l = createLoader({ c: 10 }, async (f) => { asked.push(f); if (f === "b" && broken) throw new Error("gone"); return { default: files[f] }; });
  const p = l.load("a", ["ui", "net"]);
  assert.deepEqual(asked, ["a", "ui", "net"]);
  assert.equal((await p).start(), 12);
  await assert.rejects(l.load("b", ["ui", "net"]));
  broken = false;
  assert.equal((await l.load("b", ["ui", "net"])).start(), 2);
  assert.deepEqual([runs, asked.filter((f) => f === "ui").length], [1, 1]);
});
