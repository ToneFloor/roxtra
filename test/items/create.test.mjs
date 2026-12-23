// create.roblox.com. Breaks when a hostile animation file gets past the limits, the wrong version or place is read, or a favourite is sent for another
// account, from another page, twice, or while the switch is off, or a lost answer is called a failure.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakeRoblox, load, startWorker } from "../kit.mjs";

const m = await load("features/items/create/parse.ts");
const file = (rect = [0, 0, 64, 32], over = {}) => ({ clips: [{ frames: [{ index: 0, duration: 50 }, { index: 1, duration: 5 }] }], frames: [{ asset: "rbxassetid://7", rect }, { asset: "rbxassetid://8", rect: [64, 0, 128, 32] }], ...over });
const read = (o) => m.parseAnimation(JSON.stringify(o));
test("animated image: frames, and what is refused", () => {
  assert.deepEqual(read(file()), [{ sheet: 7, x: 0, y: 0, w: 64, h: 32, ms: 50 }, { sheet: 8, x: 64, y: 0, w: 64, h: 32, ms: 20 }]);
  for (const rect of [[0, 0, 5000, 32], [-1, 0, 5, 5], [5, 5, 5, 9], [9, 9, 1, 1], ["a", 0, 1, 1], [0, 0, 1], null]) assert.throws(() => read(file(rect)), String(rect));
  for (const o of [null, {}, { clips: [] }, file(undefined, { frames: [] }), file(undefined, { frames: [{ asset: "https://evil.example/x", rect: [0, 0, 1, 1] }, {}] }), file(undefined, { clips: [{ frames: Array(600).fill({ index: 0 }) }] })]) assert.throws(() => read(o));
  assert.throws(() => m.parseAnimation("<roblox!"));
});
test("versions and places", () => {
  assert.deepEqual(["12", " v12 ", "Version 1,234", "12 Published", "1234"].map(m.versionOf), [12, 12, 1234, 12, 1234]);
  assert.deepEqual(["", "0", "12/01/2026", "12.5", "Published 12", "1,23"].map(m.versionOf), [null, null, null, null, null, null]);
  assert.equal(m.versionOf("12 January 2026"), null, "a date: restoring version 12 would be the wrong one");
  assert.equal(m.historyPlace("/dashboard/creations/experiences/1/places/23/version-history"), 23);
  for (const no of ["/dashboard/creations/experiences/1/places/23/overview", "/dashboard/creations/experiences/1/version-history", "/store/asset/23/version-history"]) assert.equal(m.historyPlace(no), null);
  assert.equal(m.storeAsset("/store/asset/5/Name"), 5); assert.equal(m.storeAsset("/store/asset/5x"), null);
});

const PAGE = { id: "roxtra-test", frameId: 0, url: "https://create.roblox.com/store/asset/5", tab: { id: 7 } }, ASK = { id: 5, on: true, as: 10 };
/** One request through a fresh worker. `after`: Roblox's answer to the change. */
async function favorite({ on = true, me = 10, after = { json: {} }, sender = PAGE, ask = ASK } = {}) {
  fakeChrome({ local: { "roxtra.settings": { "item.storeFavorite": on } } });
  const sent = fakeRoblox((q) => q.url.includes("/users/authenticated") ? { json: { id: me } } : after), w = await startWorker('export { worker } from "./features/items/worker";');
  const r = await w.send("rx-create-favorite", ask, sender);
  return { r, sent: sent.filter((q) => q.url.includes("/favorite")).map((q) => `${q.method} ${q.url}`) };
}
test("favourite: only what was agreed to", async () => {
  const yes = await favorite();
  assert.deepEqual(yes.r.value, { state: "done" }); assert.deepEqual(yes.sent, ["POST https://catalog.roblox.com/v1/favorites/users/10/assets/5/favorite"]);
  assert.match((await favorite({ ask: { ...ASK, on: false } })).sent[0], /^DELETE /);
  const other = await favorite({ me: 11 }); assert.deepEqual([other.r.value, other.sent], [{ state: "refused", why: "account" }, []]);
  const off = await favorite({ on: false }); assert.deepEqual([off.r.value, off.sent], [{ state: "refused", why: "off" }, []]);
  for (const sender of [{ ...PAGE, url: "https://www.roblox.com/home" }, { ...PAGE, url: "https://create.roblox.com.evil.example/" }, { ...PAGE, frameId: 3 }, { ...PAGE, id: "other" }]) { const no = await favorite({ sender }); assert.ok(!no.r?.ok && !no.sent.length, sender.url); }
  for (const ask of [{ ...ASK, id: "5/../6" }, { ...ASK, as: 0 }, { ...ASK, on: 1 }, null]) { const no = await favorite({ ask }); assert.ok(!no.r?.ok && !no.sent.length, JSON.stringify(ask)); }
});
test("favourite: a lost answer is unknown, and never sent again", async () => {
  const lost = await favorite({ after: "lost" }); assert.deepEqual([lost.r.value, lost.sent.length], [{ state: "unknown" }, 1]);
  const { parseFavorite } = await load("features/items/create/favorite.feature.ts");
  assert.equal(parseFavorite(null), false); assert.equal(parseFavorite({}), false, "an empty answer"); assert.equal(parseFavorite({ userId: 10, assetId: 5, created: "2026-01-01" }), true);
  for (const no of [[1], "yes", { errors: [] }]) assert.throws(() => parseFavorite(no));
});
test("a place file goes to a download only when it is one", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const saved = [], bytes = (s) => new TextEncoder().encode(s); let body = "<roblox!\u0089", freed = 0;
  globalThis.document = { createElement: () => ({ click() { saved.push(this.download); } }) }; URL.createObjectURL = () => "blob:x"; URL.revokeObjectURL = () => { freed++; };
  globalThis.fetch = async (u, o) => { assert.equal(o.credentials, "omit"); return new Response(bytes(body)); };
  const { savePlace } = await load("features/items/files/fetch.shared.ts"), asked = [];
  const from = { signal: new AbortController().signal, ask: () => async (u, o) => { asked.push(u); return o.parse({ locations: [{ location: "https://c0.rbxcdn.com/x" }] }); } };
  await savePlace(from, 23, "My: place", 11);
  body = "<roblox xmlns"; await savePlace(from, 23, "My place", 12);
  body = "<html>sign in"; await assert.rejects(savePlace(from, 23, "My place", 13));
  assert.deepEqual(saved, ["My place v11.rbxl", "My place v12.rbxlx"]); assert.equal(asked[0], "https://assetdelivery.roblox.com/v2/assetId/23/version/11");
  t.mock.timers.tick(60_000); assert.equal(freed, 2, "the memory of both files");
  delete globalThis.document;
});
