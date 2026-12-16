import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/friends.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const raw = (id, name, sentAt, mutual = [], extra = {}) => ({ id, name, displayName: name.toUpperCase(), mutualFriendsList: mutual, friendRequest: { sentAt }, ...extra });
const reqs = m.normalizeRequests([
  raw(1, "carol", "2026-01-03T00:00:00Z", ["a", "b", "c"]),
  raw(2, "alice", "2026-01-01T00:00:00Z", []),
  raw(3, "bob", "2026-01-02T00:00:00Z", ["a"], { isBanned: true }),
  raw(4, "dave", "2026-01-02T00:00:00Z", ["a", "b"]),
  { id: 5, name: "nodate", mutualFriendsList: "garbage" },
]);
const ids = (l) => l.map((r) => r.id);

// normalize: bad mutual list -> [], missing date -> 0, display name fallback
assert.deepEqual(reqs[4].mutual, []); assert.equal(reqs[4].sentAt, 0); assert.equal(reqs[4].displayName, "nodate");
assert.equal(reqs[0].mutual.length, 3);

// sort
assert.deepEqual(ids(m.sortRequests(reqs, "newest")), [1, 3, 4, 2, 5]);      // 3 and 4 tie on date -> lower id first
assert.deepEqual(ids(m.sortRequests(reqs, "oldest")), [5, 2, 3, 4, 1]);
assert.deepEqual(ids(m.sortRequests(reqs, "name")), [2, 3, 1, 4, 5]);         // ALICE BOB CAROL DAVE NODATE
assert.deepEqual(ids(m.sortRequests(reqs, "mutual")), [1, 4, 3, 2, 5]);       // 3,2,1,0,0 ; ties newest-first
const before = ids(reqs); m.sortRequests(reqs, "name"); assert.deepEqual(ids(reqs), before, "sort must not mutate input");

// filter
assert.deepEqual(ids(m.filterRequests(reqs, { query: "  AL " })), [2]);       // trims, case-insensitive
assert.deepEqual(ids(m.filterRequests(reqs, { query: "bob" })), [3]);
assert.deepEqual(ids(m.filterRequests(reqs, { minMutual: 2 })), [1, 4]);
assert.deepEqual(ids(m.filterRequests(reqs, { hideBanned: true })), [1, 2, 4, 5]);
assert.deepEqual(ids(m.filterRequests(reqs, {})), [1, 2, 3, 4, 5]);
assert.deepEqual(ids(m.filterRequests(reqs, { query: "zzz" })), []);

// friends + pin ordering
const fr = m.normalizeFriends([{ id: 1, name: "zed" }, { id: 2, name: "amy" }, { id: 3, name: "Bo", displayName: "Bo" }, { id: 2, name: "amy" }, { id: 4, name: "cy" }]);
assert.equal(fr.length, 4, "duplicate ids dropped");
let o = m.orderFriends(fr, []);
assert.deepEqual(o.rest.map((f) => f.id), [2, 3, 4, 1]); assert.deepEqual(o.pinned, []);
o = m.orderFriends(fr, [1, 4]);
assert.deepEqual(o.pinned.map((f) => f.id), [1, 4], "pinned keep pin order, not alphabetical");
assert.deepEqual(o.rest.map((f) => f.id), [2, 3]);
o = m.orderFriends(fr, [999, 4, 4]);
assert.deepEqual(o.pinned.map((f) => f.id), [4], "stale + duplicate pins ignored");
assert.deepEqual(m.togglePin([1, 2], 3), [1, 2, 3]); assert.deepEqual(m.togglePin([1, 2, 3], 2), [1, 3]);
assert.deepEqual(m.filterFriends(fr, " AM ").map((f) => f.id), [2]);

// diff
const ref = (id, name = "n" + id) => ({ id, name });
assert.deepEqual(m.diffFriends([ref(1), ref(2), ref(3)], [{ id: 2 }]).map((f) => f.id), [1, 3]);
assert.deepEqual(m.diffFriends([ref(1)], [{ id: 1 }, { id: 9 }]), [], "new friends are not 'gone'");
assert.deepEqual(m.diffFriends([], [{ id: 1 }]), []);

// tracking
let t = m.updateTracking(m.EMPTY_TRACKING, fr, 100);
assert.equal(t.snapshot.length, 4); assert.deepEqual(t.gone, [], "first run reports nobody");
t = m.updateTracking(t, fr.filter((f) => f.id !== 2), 200);
assert.deepEqual(t.gone, [{ id: 2, name: "amy", at: 200 }]);
t = m.updateTracking(t, fr.filter((f) => f.id !== 2 && f.id !== 3), 300);
assert.deepEqual(t.gone.map((g) => g.id), [3, 2], "older entries stay, newest first");
assert.equal(m.updateTracking(t, fr.filter((f) => f.id !== 2 && f.id !== 3), 400).gone.length, 2, "same list again adds nothing");
const back = m.updateTracking(t, fr.filter((f) => f.id !== 3), 500);
assert.deepEqual(back.gone.map((g) => g.id), [3], "re-friended person leaves the gone list");
assert.strictEqual(m.updateTracking(t, [], 600), t, "empty load while a snapshot exists is ignored");
assert.deepEqual(m.dismissGone(t, 3).gone.map((g) => g.id), [2]);
const forgot = m.forgetFriends(t, [1]);
assert.ok(!forgot.snapshot.some((f) => f.id === 1));
// intentional unfriend must not show up as "gone" later
const afterForget = m.updateTracking(m.forgetFriends(m.updateTracking(m.EMPTY_TRACKING, fr, 1), [1]), fr.filter((f) => f.id !== 1), 2);
assert.deepEqual(afterForget.gone, []);
assert.equal(m.updateTracking(m.EMPTY_TRACKING, fr, 1, 2).gone.length, 0);
{ // cap
  const big = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: "n" + i, displayName: "n" + i }));
  assert.equal(m.updateTracking(m.updateTracking(m.EMPTY_TRACKING, big, 1), [big[0]], 2, 3).gone.length, 3);
}

// selection resolves to exactly the loaded friends that were selected
assert.deepEqual(m.resolveSelection(fr, [4, 1, 999]).map((f) => f.id), [1, 4], "unknown ids dropped, list order kept");
assert.deepEqual(m.resolveSelection(fr, []), []);

// bulk sequencer
const noSleep = () => { const log = []; return { log, sleep: async (ms) => { log.push(ms); } }; };
{
  const { log, sleep } = noSleep(); const called = [];
  const r = await m.runBulkUnfriend([5, 6, 5, 7], async (id) => { called.push(id); }, { sleep, delayMs: 50 });
  assert.deepEqual(called, [5, 6, 7], "duplicates removed, order kept, each once");
  assert.deepEqual(r.done, [5, 6, 7]); assert.deepEqual(log, [50, 50], "delay between calls, none before the first");
}
{ // 429 backoff then success
  const { log, sleep } = noSleep(); let n = 0;
  const r = await m.runBulkUnfriend([1], async () => { if (n++ < 2) throw { status: 429, retryAfter: 0 }; }, { sleep });
  assert.deepEqual(r.done, [1]); assert.equal(n, 3); assert.deepEqual(log, [2000, 4000], "exponential backoff");
}
{ // retryAfter honoured
  const { log, sleep } = noSleep(); let n = 0;
  await m.runBulkUnfriend([1], async () => { if (n++ === 0) throw { status: 429, retryAfter: 7 }; }, { sleep });
  assert.deepEqual(log, [7000]);
}
{ // gives up after maxRetries, continues with next
  const { sleep } = noSleep(); const seen = [];
  const r = await m.runBulkUnfriend([1, 2], async (id) => { seen.push(id); if (id === 1) throw { status: 429 }; }, { sleep, maxRetries: 2 });
  assert.deepEqual(r.failed, [{ id: 1, status: 429 }]); assert.deepEqual(r.done, [2]); assert.deepEqual(seen, [1, 1, 1, 2]);
}
{ // 401 aborts the rest, other errors do not
  const { sleep } = noSleep(); const seen = [];
  const r = await m.runBulkUnfriend([1, 2, 3], async (id) => { seen.push(id); if (id === 1) throw { status: 500 }; if (id === 2) throw { status: 401 }; }, { sleep });
  assert.deepEqual(seen, [1, 2]); assert.deepEqual(r.skipped, [3]); assert.deepEqual(r.failed.map((f) => f.status), [500, 401]);
}
{ // closing the panel stops the run, between two people and during a 429 wait. Fails if `stopped` is ignored or checked only once per id.
  const { sleep } = noSleep(); const seen = []; let closed = false;
  const r = await m.runBulkUnfriend([1, 2, 3], async (id) => { seen.push(id); closed = true; }, { sleep, stopped: () => closed });
  assert.deepEqual(seen, [1]); assert.deepEqual(r, { done: [1], failed: [], skipped: [2, 3] });
  let tries = 0; closed = false;
  const r2 = await m.runBulkUnfriend([1, 2], async () => { tries++; throw { status: 429 }; }, { sleep: async () => { closed = true; }, stopped: () => closed });
  assert.equal(tries, 1); assert.deepEqual(r2, { done: [], failed: [], skipped: [1, 2] });
}
{ const r = await m.runBulkUnfriend([], async () => { throw new Error("never"); }); assert.deepEqual(r, { done: [], failed: [], skipped: [] }); }
// ── categories by tag ──
{
  const idx = new Map([[1, ["verified", "mutual"]], [2, ["staff", "verified"]], [3, ["star"]], [4, ["plus", "cat:f"]], [5, ["banned", "staff"]], [6, ["cat:f"]]]);
  const L = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id }));
  const sid = (l) => l.map((x) => x.id);
  assert.deepEqual(sid(m.filterByTag(L, idx, "verified")), [1, 2]);
  assert.deepEqual(sid(m.filterByTag(L, idx, "cat:f")), [4, 6]);
  assert.deepEqual(sid(m.filterByTag(L, idx, "nonsense")), [], "unknown tag matches nobody");
  assert.equal(m.filterByTag(L, idx, "all"), L, "all returns the list untouched");
  assert.deepEqual(m.countTags(L, idx), { verified: 2, mutual: 1, staff: 2, star: 1, plus: 1, "cat:f": 2, banned: 1 }, "multi-tag people count under each tag, untagged under none");
  assert.deepEqual(m.countTags(L, new Map([[1, ["staff", "staff"]]])), { staff: 1 }, "duplicate keys count once");
  // priority
  assert.deepEqual([["staff"], ["star"], ["verified"], ["plus"], [], undefined, ["banned"], ["banned", "staff"], ["verified", "staff"]].map(m.priorityRank), [0, 1, 2, 3, 4, 5, 6, 6, 0]);
  const rq2 = m.normalizeRequests([
    { id: 1, name: "plain", friendRequest: { sentAt: "2026-01-05T00:00:00Z" } },
    { id: 2, name: "ver", friendRequest: { sentAt: "2026-01-01T00:00:00Z" } },
    { id: 3, name: "stf", friendRequest: { sentAt: "2026-01-02T00:00:00Z" } },
    { id: 4, name: "star", friendRequest: { sentAt: "2026-01-03T00:00:00Z" } },
    { id: 5, name: "ver2", friendRequest: { sentAt: "2026-01-04T00:00:00Z" } },
    { id: 6, name: "ban", friendRequest: { sentAt: "2026-01-06T00:00:00Z" } }]);
  const tg = new Map([[2, ["verified"]], [3, ["staff"]], [4, ["star"]], [5, ["verified"]], [6, ["banned", "verified"]]]);
  const rank = (id) => m.priorityRank(tg.get(id));
  assert.deepEqual(sid(m.sortRequests(rq2, "priority", rank)), [3, 4, 5, 2, 1, 6], "staff, star, verified (newest first within), rest, banned last");
  assert.deepEqual(sid(m.sortRequests(rq2, "priority")), sid(m.sortRequests(rq2, "newest")), "priority without a rank = newest, no crash");
  assert.deepEqual(sid(m.sortRequests(rq2, "newest")), [6, 1, 5, 4, 3, 2], "existing sorts unchanged");
  // grouping
  const g = m.groupByTag(L, idx, ["staff", "star", "verified", "cat:f"]);
  assert.deepEqual(g.map((s) => [s.key, sid(s.items)]), [["staff", [2, 5]], ["star", [3]], ["verified", [1]], ["cat:f", [4, 6]], ["other", [7]]], "each person once, under the first matching section");
  assert.equal(g.flatMap((s) => s.items).length, L.length, "nobody lost or duplicated");
  assert.deepEqual(m.groupByTag([], idx, ["staff"]), []);
  assert.deepEqual(m.groupByTag(L.slice(6), idx, ["staff"]).map((s) => s.key), ["other"], "empty sections omitted");
}
console.log("friends.test ok");
