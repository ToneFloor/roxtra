// Saved data found in review: searches from before accounts, and Undo after the page moved on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, load, startWorker } from "../kit.mjs";

test("searches that 0.7 kept without an account show up, and a new search does not leave them behind", async () => { // breaks without adopt before the first read or save
  const old = Array.from({ length: 20 }, (_, i) => ({ q: `saved ${i}`, at: 1000 - i })), one = () => load("features/catalog-buying/search/history.ts");
  fakeChrome({ local: { "roxtra.searchHistory": old } }); assert.deepEqual((await (await one()).readHistory(10)).map((e) => e.q), old.map((e) => e.q));
  fakeChrome({ local: { "roxtra.searchHistory": old } }); const list = await (await one()).changeHistory(10, { add: "new one" });
  assert.equal(list.length, 21); assert.equal((await (await one()).readHistory(10)).length, 21); assert.deepEqual(await (await one()).readHistory(11), [], "only one account gets them");
});

test("a removed search comes back where it was", async () => { // breaks if Undo makes it the newest one
  const old = [3, 2, 1].map((at) => ({ q: `word ${at}`, at })); fakeChrome({ local: { "roxtra.searchHistory@10": old } });
  const H = await load("features/catalog-buying/search/history.ts"); assert.equal((await H.changeHistory(10, { remove: "word 2" })).length, 2);
  assert.deepEqual(await H.changeHistory(10, { back: old[1] }), old);
});

test("Undo after the feature stopped still takes the game off the list", async () => { // breaks if Undo trusts what the page knew
  fakeChrome(); const page = fakePage("https://www.roblox.com/home"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user); await startWorker();
  const H = await load("", { code: 'export * from "./features/catalog-buying/tiles/gone.shared"; export { hiddenList } from "./features/discover-chat/public";' }), glide = (_, run) => run();
  await H.setGone({ universeId: 5, name: "A" }, true, glide); assert.deepEqual(Object.keys((await H.hiddenList()).items), ["5"]);
  H.showAll(); await H.setGone({ universeId: 5, name: "A" }, false, glide); assert.deepEqual((await H.hiddenList()).items, {});
});
