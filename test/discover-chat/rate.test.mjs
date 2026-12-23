// The lookups behind the cards on Charts, when Roblox does not answer.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, later } from "../kit.mjs";
import { loadFaked, net } from "./fake.mjs";

test("a failed lookup of the makers ends, and a failed rating counts as unknown (break: asking, drawing and asking again without end)", async () => {
  fakeChrome();
  const link = { id: "5", href: "https://www.roblox.com/games/50/x" }, parts = { "a.game-card-link": link };
  const card = { matches: () => true, querySelector: (s) => parts[s] ?? null, hasAttribute: () => false, toggleAttribute() {}, removeAttribute() {} };
  globalThis.document = { querySelectorAll: () => [], querySelector: () => null, documentElement: {}, addEventListener() {} };
  globalThis.requestAnimationFrame = (run) => setTimeout(run); globalThis.cancelAnimationFrame = clearTimeout;
  const m = await loadFaked("charts/rate.ts", "charts/view.shared.ts");
  net.calls.length = 0; net.answer = (_, __, ApiError) => { throw new ApiError(503); };
  const early = []; // hidden as "unrated" while a try was still to come?
  const again = async (go) => { for (let i = 0; i < 3; i++) try { return await go(); } catch { if (i < 2) early.push(m.unrated.has(5)); await later(1); } };
  let over = false; // a loop must fail this test, not hang it
  const ctx = { signal: new AbortController().signal, get: () => true, style() {}, undo() {}, after: (_, run) => { const t = setTimeout(() => { if (!over) run(); }); return () => clearTimeout(t); }, again };
  m.setHidden({ version: 1, items: {}, keywords: [], creators: [{ id: 9, type: "User", name: "X" }] }, false);
  m.rates(ctx).see(card);
  await later(300); over = true;
  const asked = (part) => net.calls.filter((c) => c.url.includes(part)).length;
  assert.deepEqual([asked("/games?universeIds"), asked("/votes?")], [3, 3]);
  assert.ok(m.unrated.has(5));
  assert.ok(!early.includes(true), "a card is not hidden before the last try");
});
