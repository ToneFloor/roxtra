// Reading a player's badges. For a week the saved result looks like the truth, so nothing that missed a part may be called complete.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
fakePage(); const chrome = fakeChrome();
const M = await load("", { code: `export * from "./features/trades-money/completion/run.ts"; export { CACHE_USERS, readCache } from "./features/trades-money/completion/scan.ts";` });
const badge = (id, place) => ({ id, name: `b${id}`, enabled: true, statistics: { awardedCount: 100, winRatePercentage: 0.1 }, awarder: { id: place } });
const list = (data, next = null) => ({ json: { data, nextPageCursor: next } });
let uni = 100; // the game lists are kept for the page, so each test has its own games
const world = (o = {}) => { const u = uni += 10; return fakeRoblox((q) => {
  const url = q.url;
  if (/users\/\d+\/badges\?/.test(url)) return o.owned?.(url) ?? list([badge(1, 11), badge(2, 11), badge(3, 22)]);
  if (/multiget-place-details/.test(url)) return o.places?.(url) ?? { json: [{ placeId: 11, universeId: u + 1, name: "One" }, { placeId: 22, universeId: u + 2, name: "Two" }] };
  if (/places\/\d+\/universe/.test(url)) return o.place?.(url) ?? { json: { universeId: u + Number(/places\/(\d)/.exec(url)[1]) } };
  if (/v1\/games\?/.test(url)) return { json: { data: [{ id: u + 1, name: "One" }, { id: u + 2, name: "Two" }] } };
  return o.game?.(url, u) ?? list([badge(1, 11), badge(2, 11), badge(9, 11), badge(3, 22)]);
}); };
const life = () => ({ signal: new AbortController().signal }), go = (l = life()) => M.scan(l, 5, () => {});

test("everything read: not missed, with totals", async () => { world(); const r = await go(); assert.equal(r.missed, false); assert.equal(r.data.badges, 3); assert.deepEqual(r.data.games.map((g) => [g.name, g.owned.length, g.total]), [["One", 2, 4], ["Two", 1, 4]]); });
test("the second page of badges fails: shown, but missed", async () => { world({ owned: (u) => (/cursor=b/.test(u) ? { status: 400 } : list([badge(1, 11)], "b")) }); const r = await go(); assert.equal(r.data.badges, 1); assert.equal(r.missed, true); });
test("a repeated page is a missed one", async () => { world({ owned: () => list([badge(1, 11)], "same") }); assert.equal((await go()).missed, true); });
test("signed out: the public lookups name the games", async () => { world({ places: () => ({ status: 401 }) }); const r = await go(); assert.deepEqual(r.data.games.map((g) => g.name), ["One", "Two"]); assert.equal(r.missed, false); });
test("a game that couldn't be found is missed; one that is gone (404) is not", async () => {
  const owned = () => list([badge(1, 33), badge(3, 44)]), places = () => ({ status: 401 }); // new places: an answer is kept for ten minutes
  world({ owned, places, place: () => ({ status: 400 }) }); assert.equal((await go()).missed, true);
  world({ owned, places, place: (u) => (/places\/44/.test(u) ? { status: 404 } : undefined) }); const r = await go(); assert.equal(r.missed, false); assert.equal(r.data.games.find((g) => g.placeId === 44).universeId, null);
});
test("nothing at all rejects; another shape is no 'no badges'; none is none", async () => {
  world({ owned: () => ({ status: 400 }) }); await assert.rejects(go()); world({ owned: () => ({ json: {} }) }); await assert.rejects(go()); world({ owned: () => list([]) }); assert.equal(await go(), null);
});
test("Stop rejects and asks nothing more", async () => {
  const stop = new AbortController(), asked = world({ places: () => { stop.abort(); return { json: [] }; } }); await assert.rejects(go({ signal: stop.signal }), { name: "AbortError" });
  const n = asked.length; await new Promise((r) => setTimeout(r, 30)); assert.equal(asked.length, n);
});
test("only the newest scans are kept; the list of them can't remove anything that isn't a scan", async () => {
  delete globalThis.document; // storage as in the worker: no messages needed
  const d = chrome.storage.local.data; d["roxtra.tradeRules"] = { keep: 1 }; d["roxtra.completion.index"] = { "roxtra.tradeRules": 1, "roxtra.completion.1": "x" };
  const top = M.CACHE_USERS + 2; for (let u = 1; u <= top; u++) await M.saveScan({ t: Date.now() - 1000 + u, uid: u, badges: 1, games: [] });
  assert.deepEqual(d["roxtra.tradeRules"], { keep: 1 }); assert.deepEqual(Object.keys(d).filter((k) => /completion\.\d/.test(k)).map((k) => Number(k.split(".")[2])).sort((a, b) => a - b), Array.from({ length: M.CACHE_USERS }, (_, i) => i + 3));
  assert.equal((await M.loadScan(top)).uid, top); assert.equal(await M.loadScan(1), null);
});
