// The tab row. Breaks if: Roblox's tabs stay unwrapped after the full editor gives way to Roblox's, or the row's part loads while that editor is hidden.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";

async function world(studio) {
  fakePage("https://www.roblox.com/my/avatar"); const stop = new AbortController(), w = { css: [], found: null, near: [], stop };
  const m = await load("features/avatar/classic/wrap.feature.ts");
  void m.start({ signal: stop.signal, get: (id) => id === "avatar.studio" && studio, style: (c) => { w.css.push(c); }, on() {}, each: (_s, run) => { w.found = run; }, near: (_el, run) => { w.near.push(run); } });
  await later(5); return w;
}
test("without the full editor the row is there at once", async () => { const w = await world(false); assert.equal(w.css.length, 1); assert.match(w.css[0], /flex-wrap:wrap/); });
test("under the full editor nothing loads until Roblox's tabs show, then once, also when Roblox draws them again", async () => {
  const w = await world(true); assert.equal(w.css.length, 0); w.found({}); w.found({}); await later(5); assert.equal(w.css.length, 0);
  for (const run of w.near) run(); await later(5); assert.equal(w.css.length, 1);
});
test("switched off meanwhile: nothing is added", async () => { const w = await world(true); w.found({}); w.stop.abort(); w.near[0](); await later(5); assert.equal(w.css.length, 0); });
