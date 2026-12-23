// Ported from test/unit/rolimons-bg.test.mjs: same assertions, new code. Its checks 10 and 12 (who may ask, how often) are at the end.
import assert from "node:assert/strict";
import { fakeChrome, load, startWorker } from "../kit.mjs";

const d = fakeChrome().storage.local.data;
const { rolimonsRows, rolimonsPlayer, forget, checkRolimonsItems } = await load("", { code: `export * from "./features/trades-money/rolimons/serve.ts"; export * from "./features/trades-money/rolimons/policy.ts";` });

const T = 1_700_000_000_000, M = 60_000;
const table = { success: true, item_count: 2, items: { 1: ["A", "", 100, 200, 200, 2, 2, -1, -1, -1, 1], 2: ["B", "", 50, -1, 50, -1, -1, 1, -1, -1, 1] } };
let calls = [], behave;
const fake = async (url, init = {}) => { calls.push({ url: String(url), headers: init.headers ?? {}, cred: init.credentials }); return behave(); };
const res = (status, body, h = {}) => ({ status, headers: { get: (k) => h[k.toLowerCase()] ?? null }, text: async () => JSON.stringify(body) });
// changed: a saved table is answered at once and refreshed behind it, so `run` asks once more after the refresh
const run = async (ids, now) => { let work; const ask = () => rolimonsRows(ids, { fetch: fake, now, behind: (p) => { work = p; } }), first = await ask(); if (!work) return first; await work; return ask(); };
const wipe = () => { for (const k of Object.keys(d)) delete d[k]; caches.files.clear(); calls = []; forget(); };
const saved = async () => { const [file] = caches.files.values(); return file?.clone().json(); };

// 1. nothing asked (no ids) -> no network, ever
wipe(); behave = () => res(200, table, { etag: 'W/"1"' });
assert.deepEqual(await run([], T), { ok: false }); assert.deepEqual(await run(undefined, T), { ok: false }); assert.deepEqual(await run(["x", -1, 1.5], T), { ok: false });
assert.equal(calls.length, 0, "no ids: no request");

// 2. first ask fetches once, returns only the asked rows, keeps ETag, credentials omitted
let r = await run([1], T);
assert.equal(calls.length, 1); assert.equal(calls[0].url, "https://api.rolimons.com/items/v2/itemdetails"); assert.equal(calls[0].cred, "omit");
assert.deepEqual(calls[0].headers, {}, "no If-None-Match before there is a stored copy");
assert.deepEqual(Object.keys(r.rows), ["1"]); assert.equal(r.fetchedAt, T); assert.equal(r.stale, false);
assert.equal(d["rx.rol.meta"].etag, 'W/"1"');

// 3. many asks inside 10 minutes -> still ONE request; ids not in the table are simply absent
for (let i = 0; i < 20; i++) await run([1, 2, 999], T + i * 20_000);
assert.equal(calls.length, 1, "20 asks in 6 minutes: still one fetch");
r = await run([1, 2, 999], T + 6 * M);
assert.deepEqual(Object.keys(r.rows).sort(), ["1", "2"]);

// 3b. older than six hours: the page waits for the new prices. If they don't come, the old ones, marked as old
wipe(); behave = () => res(200, table, { etag: "e" }); await run([1], T);
const newer = structuredClone(table), old = (now) => rolimonsRows([1], { fetch: fake, now, behind: () => assert.fail("nothing goes on behind an answer that waited") }); newer.items[1][3] = 900;
behave = () => res(500, {}); r = await old(T + 7 * 60 * M); assert.deepEqual([r.rows[1][3], r.stale, r.fetchedAt], [200, true, T]);
behave = () => res(200, newer, { etag: "f" }); r = await old(T + 9 * 60 * M); assert.deepEqual([r.rows[1][3], r.stale], [900, false], "breaks if a day-old price is the first thing seen");

// 4. concurrent asks share one request
wipe(); let n = 0; behave = async () => { n++; await new Promise((x) => setTimeout(x, 20)); return res(200, table, { etag: "e" }); };
await Promise.all([run([1], T), run([2], T), run([1, 2], T)]);
assert.equal(calls.length, 1, "three simultaneous asks, one request");

// 5. after 10 minutes: conditional request with the stored ETag; 304 serves the cache and refreshes the age
wipe(); behave = () => res(200, table, { etag: 'W/"1"' }); await run([1], T);
behave = () => res(304, null);
r = await run([1], T + 10 * M);
assert.equal(calls.length, 2); assert.equal(calls[1].headers["If-None-Match"], 'W/"1"');
assert.deepEqual([r.ok, r.fetchedAt, r.stale, Object.keys(r.rows)], [true, T + 10 * M, false, ["1"]]);

// 6. failure keeps serving the stored copy (stale) and is tried again a minute later, then more slowly
behave = () => { throw new Error("offline"); };
r = await run([1], T + 20 * M);
assert.equal(calls.length, 3);
assert.deepEqual([r.ok, r.stale, r.fetchedAt, Object.keys(r.rows)], [true, true, T + 10 * M, ["1"]], "old copy served, marked stale, original age kept");
await run([1], T + 20 * M + 59_000); assert.equal(calls.length, 3, "no retry inside a minute of a failed attempt");
behave = () => res(500, null); await run([1], T + 21 * M); assert.equal(calls.length, 4); await run([1], T + 22 * M); assert.equal(calls.length, 4, "the second error waits two minutes");

// 7. 429 / 403: 30 minute pause, stale copy served, then one attempt
for (const code of [429, 403]) {
  wipe(); behave = () => res(200, table, { etag: "e" }); await run([1], T);
  behave = () => res(code, null);
  r = await run([1], T + 10 * M); assert.equal(calls.length, 2); assert.equal(r.stale, true);
  await run([1], T + 25 * M); await run([1], T + 39 * M);
  assert.equal(calls.length, 2, `${code}: nothing for 30 minutes`);
  behave = () => res(200, table, { etag: "e2" });
  r = await run([1], T + 40 * M); assert.equal(calls.length, 3); assert.equal(r.stale, false);
}

// 8. a worker restart (memory gone) neither refetches nor loses the table
wipe(); behave = () => res(200, table, { etag: "e" }); await run([1], T); forget();
r = await run([1, 2], T + M); assert.equal(calls.length, 1); assert.deepEqual(Object.keys(r.rows).sort(), ["1", "2"]);

// 8b. The table is never a storage key: each write of one goes to every open Roblox tab (11 ms each). The one 1.0.1 left there is used until the next download, then gone.
assert.deepEqual([Object.keys(d), await saved()], [["rx.rol.meta"], table.items]);
caches.files.clear(); forget(); d["rx.rol.items"] = { 7: ["Old", "", 1, 1, 1] };
assert.deepEqual(Object.keys((await run([7], T + 2 * M)).rows), ["7"]); await run([1], T + 10 * M); assert.deepEqual([d["rx.rol.items"], await saved()], [undefined, table.items]);

// 9. first fetch fails and nothing is stored -> ok:false (the panel shows RAP only)
wipe(); behave = () => res(500, null);
assert.deepEqual(await run([1], T), { ok: false });
// a garbage 200 is not stored
wipe(); behave = () => res(200, { success: false });
assert.deepEqual(await run([1], T), { ok: false }); assert.equal(await saved(), undefined);
// 304 with nothing stored (should not happen) is treated as a failure, not as success
wipe(); behave = () => res(304, null); assert.deepEqual(await run([1], T), { ok: false });

// 9b. a 200 with a table of the wrong shape or size is never stored, and the last good table keeps being served (stale)
{
  const bads = [
    { success: true, items: {} },                                                             // no rows
    { success: true, items: { 1: "not a row" } },                                             // row not an array
    { success: true, items: { abc: ["A", "", 1, 1, 1] } },                                    // key not an asset id
    { success: true, items: { 1: ["A", "", { x: 1 }, 1, 1] } },                               // nested object cell
    { success: true, items: { 1: ["x".repeat(201), "", 1, 1, 1] } },                          // cell too long
    { success: true, items: { 1: new Array(33).fill(1) } },                                   // too many cells
    { success: true, items: Object.fromEntries(Array.from({ length: 50_001 }, (_, i) => [i + 1, [1]])) }, // too many rows
    { success: true, items: Object.fromEntries(Array.from({ length: 49_000 }, (_, i) => [i + 1, ["y".repeat(200)]])) }, // ~9.9 MB of text
  ];
  for (const bad of bads) assert.equal(checkRolimonsItems(bad.items), null, "rejected: " + JSON.stringify(bad).slice(0, 60));
  assert.ok(checkRolimonsItems(table.items), "the real shape passes");
  let k = 0;
  for (const bad of bads) {
    wipe(); behave = () => res(200, table, { etag: "e" }); await run([1], T);
    behave = () => res(200, bad, { etag: "bad" });
    r = await run([1, 2], T + 10 * M);
    assert.equal(calls.length, 2, "the bad answer was fetched");
    assert.deepEqual([r.ok, r.stale, Object.keys(r.rows).sort()], [true, true, ["1", "2"]], `bad table ${k}: last good copy served, marked stale`);
    assert.deepEqual(await saved(), table.items, `bad table ${k++}: the good table stays saved`);
    assert.equal(d["rx.rol.meta"].etag, "e", "the bad answer's ETag is not kept");
  }
  // a declared body far past the cap is not even parsed
  wipe(); let parsed = false;
  behave = () => ({ status: 200, headers: { get: (h) => (h.toLowerCase() === "content-length" ? String(64 * 1024 * 1024) : null) }, text: async () => { parsed = true; return JSON.stringify(table); } });
  assert.deepEqual(await run([1], T), { ok: false }); assert.equal(parsed, false); assert.equal(await saved(), undefined);
}

// 11. one player (profile pill): cached 10 min incl. misses but no failures, no cookies, a 429 pauses everything, bad ids never reach the network
{
  const player = { success: true, name: "x", value: 500, rap: 300, privacy_enabled: false, terminated: false };
  const runP = (id, now) => rolimonsPlayer(id, { fetch: fake, now });
  wipe(); behave = () => res(200, player);
  assert.deepEqual(await runP(42, T), { value: 500, rap: 300 });
  assert.equal(calls.length, 1); assert.match(calls[0].url, /\/players\/v1\/playerinfo\/42$/); assert.equal(calls[0].cred, "omit");
  assert.deepEqual(await runP(42, T + 5 * M), { value: 500, rap: 300 }); assert.equal(calls.length, 1, "within 10 minutes: cached");
  await runP(42, T + 11 * M); assert.equal(calls.length, 2, "after 10 minutes: asks again");
  assert.equal(await runP("x", T), null); assert.equal(await runP(-1, T), null); assert.equal(calls.length, 2, "bad ids: no request");
  wipe(); behave = () => res(200, { ...player, privacy_enabled: true });
  assert.equal(await runP(7, T), null); assert.equal(await runP(7, T + M), null); assert.equal(calls.length, 1, "a miss is cached too");
  // a failure is no "nothing": the next visit asks again, and gets the value (it was gone for 10 minutes, also after a reload)
  for (const [what, fail] of [["a 500", () => res(500, {})], ["no connection", () => { throw new TypeError("Failed to fetch"); }], ["half an answer", () => new Response('{"success":tr')], ["far too much", () => new Response(" ".repeat(200_000))]]) {
    wipe(); behave = fail; assert.equal(await runP(8, T), null, what); assert.equal(calls.length, 1, what);
    behave = () => res(200, player); assert.deepEqual(await runP(8, T + 1000), { value: 500, rap: 300 }, `after ${what}`);
  }
  wipe(); behave = () => res(429, {}, { "retry-after": "60" });
  assert.equal(await runP(9, T), null); assert.equal(await runP(10, T + 20 * M), null); assert.equal(calls.length, 1, "429: nothing for 30 minutes, for every player and the item table");
  behave = () => res(200, player); assert.deepEqual(await runP(10, T + 31 * M), { value: 500, rap: 300 });

  // 11b. a refused player lookup pauses that lookup only: the item table goes on being refreshed (it stood still for 29 hours)
  wipe(); behave = () => res(200, table); await run([1], T); behave = () => res(403, {});
  assert.equal(await runP(11, T + M), null); assert.equal(calls.length, 2);
  behave = () => res(200, table); r = await run([1], T + 11 * M); assert.equal(calls.length, 3, "the table is asked again"); assert.equal(r.fetchedAt, T + 11 * M); assert.equal(r.stale, false);
  behave = () => res(200, player); assert.equal(await runP(12, T + 5 * 60 * M), null); assert.equal(calls.length, 3, "no player is asked for within 6 hours");
  assert.deepEqual(await runP(12, T + 6 * 60 * M + 2 * M), { value: 500, rap: 300 });
  wipe(); behave = () => res(403, {}); await runP(11, T + 48 * 60 * M); behave = () => res(200, player); assert.deepEqual(await runP(11, T), { value: 500, rap: 300 }, "the clock was set back: not paused for days");

  // 11c. a 429 on a player does pause the table, and an old copy says so
  wipe(); behave = () => res(200, table); await run([1], T); behave = () => res(429, {}); await runP(11, T + 9 * M);
  r = await run([1], T + 9 * M); assert.equal(r.stale, false, "still fresh"); r = await run([1], T + 12 * M); assert.equal(calls.length, 2); assert.equal(r.stale, true, "old and paused");
  assert.equal(calls.length, 2);
}
// 12. new: with a saved table nobody waits for Rolimons, also when it hangs
{
  wipe(); behave = () => res(200, table, { etag: "e" }); await run([1], T);
  let end; behave = () => new Promise((r) => { end = () => r(res(200, table)); });
  let work; const a = await rolimonsRows([1], { fetch: fake, now: T + 11 * M, behind: (p) => { work = p; } });
  assert.equal(a.ok, true); await new Promise((r) => setTimeout(r, 5)); assert.equal(calls.length, 2, "the refresh is running, the answer did not wait for it");
  end(); await work;
  assert.equal(d["rx.rol.meta"].fetchedAt, T + 11 * M);
}
// 13. new: two profiles at the same time keep both records (they were read, changed and saved over each other)
{
  wipe(); behave = async () => { await new Promise((r) => setTimeout(r, 5)); return res(200, { success: true, value: 5, rap: 3 }); };
  await Promise.all([1, 2, 3].map((id) => rolimonsPlayer(id, { fetch: fake, now: T })));
  assert.deepEqual(Object.keys(d["rx.rol.players"]), ["1", "2", "3"]);
}
// 14. new: a body that turns out too big is dropped while it comes in
{
  wipe(); let sent = 0;
  behave = () => new Response(new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(1024 * 1024)); } }));
  assert.deepEqual(await run([1], T), { ok: false }); assert.ok(sent < 20, `stopped after ${sent} MB`);
}

// 10 and 12: through the real worker shell. Only our script on www.roblox.com may ask, only for real ids, 20 at once.
{
  const c = fakeChrome({ local: { "rx.rol.items": table.items, "rx.rol.meta": { fetchedAt: Date.now(), lastAttempt: Date.now(), backoffUntil: 0, etag: "", failed: false } } });
  globalThis.fetch = async () => { throw new Error("nothing may be downloaded here"); };
  const w = await startWorker('export { worker } from "./features/trades-money/worker";'), page = { id: c.runtime.id, frameId: 0, url: "https://www.roblox.com/trades", tab: { id: 1 } };
  const good = await w.send("rx-rolimons", { ids: [1] }, page); assert.equal(good.ok, true); assert.deepEqual(Object.keys(good.value.rows), ["1"]);
  for (const bad of [{ ...page, url: "https://evil.example/" }, { ...page, id: "other" }, { ...page, frameId: 3 }]) assert.notEqual((await w.send("rx-rolimons", { ids: [1] }, bad))?.ok, true, "a stranger");
  for (const ids of [["1"], "1", [-1], Array(401).fill(1)]) assert.notEqual((await w.send("rx-rolimons", { ids }, page))?.ok, true, "not ids");
  const many = await Promise.all(Array.from({ length: 30 }, () => w.send("rx-rolimons", { ids: [1] }, { ...page, tab: { id: 2 } })));
  assert.equal(many.filter((r) => r.ok).length, 20, "twenty at once per tab");
}
