// Pictures kept for outfits with deleted items: 0.8.0's shape, and nothing strange gets in.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/avatar/look/imgstore.ts"), now = 1e12, url = "https://t0.rbxcdn.com/a.png";
test("only good entries survive", () => {
  const ok = { k: "x", u: url, t: now - 5 };
  assert.deepEqual(m.cleanImgStore({ 5: ok, 6490859896616163: ok, 0: ok, x: ok, 6: null, 7: { ...ok, u: "https://evil.example/a" }, 8: { ...ok, u: "http://t0.rbxcdn.com/a" }, 9: { ...ok, t: now - 31 * 864e5 }, 10: { ...ok, t: now + 1e6 }, 11: { ...ok, k: "" }, 12: { ...ok, u: "https://rbxcdn.com.evil.example/a" } }, now), { 5: ok, 6490859896616163: ok }); // new outfits have ids of 16 digits
  for (const x of [null, 5, "a", [ok]]) assert.deepEqual(m.cleanImgStore(x, now), {});
});
test("same definition only; the oldest goes first", () => {
  let s = {};
  for (let i = 1; i <= m.IMG_MAX + 3; i++) s = m.putImage(s, i, `k${i}`, url, now + i);
  assert.equal(Object.keys(s).length, m.IMG_MAX); assert.equal(s[3], undefined); assert.ok(s[4]);
  assert.equal(m.sameDefinition(s, 9, "k9"), url); assert.equal(m.sameDefinition(s, 9, "k8"), null); assert.equal(m.sameDefinition(s, 9999, "k"), null);
});
