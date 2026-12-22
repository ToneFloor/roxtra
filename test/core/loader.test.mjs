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

// Breaks if a pack's files are asked for again, if a file missing from it or a pack that will not load stops a feature, or if a second pack replaces code that runs.
test("packs: nothing in them is fetched, what is missing is, and a broken pack costs nothing but the fetches", async () => {
  const { createLoader } = await load("core/loader.ts");
  const asked = []; let uis = 0;
  const single = { a: ($) => ({ start: () => $("ui", "x") }), ui: () => { uis++; return { x: 1 }; }, late: () => ({ start: () => "late" }), lost: () => ({ start: () => "alone" }), "page-game": () => ({ ROWS: [] }) };
  const l = createLoader({}, async (f) => {
    asked.push(f);
    if (f === "pack-broken" || f === "pack-home-near") throw new Error("gone");
    if (f === "pack-game-near") { l.use.pack("game-near", { n1: () => ({}), n2: () => ({}) }); return {}; }
    if (f === "pack-next") { l.use.pack("next", { ui: () => ({ x: "second copy" }), b: ($) => ({ start: () => $("ui", "x") }) }); return {}; }
    return { default: single[f] };
  });
  l.use.pack("all", { ui: single.ui, a: single.a });
  assert.equal((await l.load("a", ["ui"])).start(), 1);
  await l.unpack("all");
  assert.deepEqual(asked, []);
  assert.equal((await l.load("late", ["ui"])).start(), "late");
  assert.deepEqual(asked, ["late"]);
  await l.unpack("broken");
  assert.deepEqual((await l.load("page-game", [])).ROWS, []);
  l.use.pack("game", {}, ["n1", "n2"]);
  await Promise.all([l.load("n1", ["ui"]), l.load("n2", ["ui"])]);
  assert.deepEqual(asked.splice(3), ["pack-game-near"], "the first one brings the others");
  l.use.pack("home", {}, ["lost"]);
  assert.equal((await l.load("lost", ["ui"])).start(), "alone");
  assert.deepEqual(asked.splice(3), ["pack-home-near", "lost"]);
  await Promise.all([l.unpack("next"), l.unpack("next")]);
  assert.equal((await l.load("b", ["ui"])).start(), 1);
  assert.deepEqual([asked, uis], [["late", "pack-broken", "page-game", "pack-next"], 1]);
});
