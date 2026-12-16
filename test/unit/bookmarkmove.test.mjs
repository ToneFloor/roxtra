import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const M = await load("src/shared/bookmarkMove.ts");
const D = await load("src/shared/discover.ts");
const US = await load("src/shared/userScope.ts");

const UID = 7, PK = `roxtra.playlists@${UID}`, BK = `roxtra.gameBookmarks@${UID}`;
const legacy = { version: 1, categories: [], bookmarks: Object.fromEntries([10, 11, 12].map((u) => [u, { universeId: u, rootPlaceId: 900 + u, name: "Game " + u, categoryIds: [], addedAt: u }])) };

/** In-memory storage area. Every get answers with the data as it was WHEN IT WAS CALLED (like a real read), and can be held back by `hold[n]` (the n-th get, 1-based) to let another tab run in between. */
function fakeArea(init) {
  const data = new Map(Object.entries(init));
  const hold = {}; let calls = 0; const log = [];
  return {
    data, hold, log, get calls() { return calls; },
    async get(keys) {
      const n = ++calls; const ks = [].concat(keys); log.push(ks.length);
      const snap = Object.fromEntries(ks.filter((k) => data.has(k)).map((k) => [k, structuredClone(data.get(k))]));
      if (hold[n]) await hold[n];
      return snap;
    },
    async set(o) { for (const [k, v] of Object.entries(o)) data.set(k, structuredClone(v)); },
    async remove(keys) { for (const k of [].concat(keys)) data.delete(k); },
  };
}
const bookmarksIn = (area) => (D.normalizePlaylists(area.data.get(PK)).lists.find((l) => l.id === "bookmarks")?.items ?? []).map((i) => i.universeId).sort((a, b) => a - b);

// The OLD implementation, kept here only to prove the interleaving below really loses data: it read the two keys with two separate gets.
async function oldMove(area, uid) {
  const pl = (await US.readScoped(area, uid, ["roxtra.playlists"]))?.["roxtra.playlists"];
  const old = (await US.readScoped(area, uid, ["roxtra.gameBookmarks"]))?.["roxtra.gameBookmarks"];
  const r = D.migrateBookmarks(pl, old);
  if (!r.changed || !(await US.writeScoped(area, uid, { "roxtra.playlists": r.state }))) return false;
  await US.removeScoped(area, uid, ["roxtra.gameBookmarks"]);
  return true;
}
const gate = () => { let go; const p = new Promise((r) => { go = r; }); return { p, go }; };

// ── plain run ──
{
  const a = fakeArea({ [BK]: legacy });
  assert.equal(await M.moveBookmarks(a, UID), true);
  assert.deepEqual(bookmarksIn(a), [10, 11, 12], "all three old bookmarks are in the Bookmarks playlist");
  assert.equal(a.data.has(BK), false, "old key removed once every game is there");
  assert.equal(D.normalizePlaylists(a.data.get(PK)).bookmarksMigrated, true);
  assert.equal(await M.moveBookmarks(a, UID), false, "second run is a no-op");
  assert.deepEqual(bookmarksIn(a), [10, 11, 12]);
}
// ── no old key: nothing to move, nothing written (no empty Bookmarks list, no marker) ──
{
  const a = fakeArea({});
  assert.equal(await M.moveBookmarks(a, UID), false);
  assert.equal(a.data.size, 0, "nothing was written");
  const stored = { version: 1, lists: [{ id: "x", name: "Mine", createdAt: 1, items: [] }] };
  const b = fakeArea({ [PK]: stored });
  await M.moveBookmarks(b, UID);
  assert.deepEqual(b.data.get(PK), stored, "stored playlists are left exactly as they were");
  assert.equal(await M.moveBookmarks(fakeArea({ [BK]: legacy }), null), false, "logged out: nothing");
}
// ── marked + leftover old key: never merged again, the removed game stays removed ──
{
  const marked = { version: 1, bookmarksMigrated: true, lists: [{ id: "bookmarks", name: "Bookmarks", createdAt: 0, items: [] }] };
  const a = fakeArea({ [PK]: marked, [BK]: legacy });
  assert.equal(await M.moveBookmarks(a, UID), false);
  assert.deepEqual(bookmarksIn(a), []);
}
// ── the race: tab B starts first and is held after its first read; tab A runs to the end; then B continues ──
// BREAK THIS GUARDS: reading playlists and the old key with two separate gets. B then saw the OLD playlists (read 1, before A) and the
// old key as undefined (read 2, after A removed it), and wrote an empty Bookmarks list plus the marker over A's result: all bookmarks lost.
{
  const a = fakeArea({ [BK]: legacy }); const g = gate(); a.hold[1] = g.p; // the OLD code's first read (playlists) is B's get number 1
  const b = oldMove(a, UID);                // tab B (old code): reads playlists (none yet), waits
  await Promise.resolve();
  a.hold[1] = null;
  await oldMove(a, UID);                    // tab A (old code): moves everything and removes the old key
  assert.deepEqual(bookmarksIn(a), [10, 11, 12]);
  g.go(); await b;
  assert.deepEqual(bookmarksIn(a), [], "sanity: the old two-read code really loses every bookmark in this interleaving");
}
{
  const a = fakeArea({ [BK]: legacy }); const g = gate(); a.hold[1] = g.p;
  const b = M.moveBookmarks(a, UID);        // tab B (new code): ONE get sees playlists and old key together, held
  await Promise.resolve();
  a.hold[1] = null;
  assert.equal(await M.moveBookmarks(a, UID), true); // tab A runs to the end
  assert.deepEqual(bookmarksIn(a), [10, 11, 12]);
  g.go(); await b;
  assert.deepEqual(bookmarksIn(a), [10, 11, 12], "B must not overwrite A's result");
  assert.equal(D.normalizePlaylists(a.data.get(PK)).bookmarksMigrated, true);
  assert.equal(a.data.has(BK), false);
}
// B's first get is the joint one: it asks for both keys at once
{
  const a = fakeArea({ [BK]: legacy });
  await M.moveBookmarks(a, UID);
  assert.equal(a.log[0], 2, "the first read asks for playlists and old key in ONE get");
}
console.log("bookmarkmove ok");
