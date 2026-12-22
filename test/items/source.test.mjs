// What the 3D view asks. Closing it must end every question, also one that waits because Roblox said "too many requests".
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
fakeChrome(); fakePage("https://www.roblox.com/catalog/5/x");
const asset = { type: "Asset", id: 5 }, hat = { is: "asset", type: 8 };
for (const [what, run] of [
  ["your avatar", (m, l) => m.sourceOf(l, asset, hat, "me", 10)],
  ["a bundle", (m, l) => m.sourceOf(l, { type: "Bundle", id: 7 }, { is: "bundle" }, "item", 10)],
  ["the kind of item", (m, l) => m.kindOf(l, asset, 0)],
]) test(`closed while Roblox makes us wait: ${what}`, async () => { // breaks when a question gets the page's life instead of the view's: it is then sent again
  const m = await load("features/items/source.ts"), stop = new AbortController(), asked = fakeRoblox(() => ({ status: 429, headers: { "retry-after": "0.05" } }));
  const out = assert.rejects(run(m, { signal: stop.signal }), { name: "AbortError" });
  while (!asked.length) await later(2);
  stop.abort(); await out; const n = asked.length; await later(250);
  assert.equal(asked.length, n);
});
test("without closing it is asked again", async () => { // or the tests above would prove nothing
  const m = await load("features/items/source.ts"); let n = 0;
  fakeRoblox(() => (n++ ? { json: { id: 5, itemType: "Asset", assetType: 8 } } : { status: 429, headers: { "retry-after": "0.05" } }));
  assert.deepEqual(await m.kindOf({ signal: new AbortController().signal }, asset, 0), hat); assert.equal(n, 2);
});
test("signed out, your avatar can't be shown", async () => {
  const m = await load("features/items/source.ts");
  await assert.rejects(m.sourceOf({ signal: new AbortController().signal }, asset, hat, "me", null), { status: 401 });
  await assert.rejects(m.sourceOf({ signal: new AbortController().signal }, asset, { is: "none" }, "me", 10), (e) => e instanceof m.Cannot);
});
