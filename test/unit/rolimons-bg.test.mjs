// Background Rolimons fetcher against an in-memory chrome.* and a fake fetch. No network, no browser.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const d = {};
const local = {
  async get(k) { const keys = typeof k === "string" ? [k] : k; return structuredClone(Object.fromEntries(keys.filter((x) => x in d).map((x) => [x, d[x]]))); },
  async set(o) { Object.assign(d, structuredClone(o)); },
};
let listener = null;
globalThis.chrome = { storage: { local }, runtime: { id: "me", onMessage: { addListener: (f) => { listener = f; } } } };
const out = await esbuild.build({ entryPoints: ["src/background/rolimons.ts"], bundle: true, format: "esm", write: false });
await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const { rolimonsRows, reset } = globalThis.__rxRolimons;

const T = 1_700_000_000_000, M = 60_000;
const table = { success: true, item_count: 2, items: { 1: ["A", "", 100, 200, 200, 2, 2, -1, -1, -1, 1], 2: ["B", "", 50, -1, 50, -1, -1, 1, -1, -1, 1] } };
let calls = [], behave;
const fake = async (url, init = {}) => { calls.push({ url: String(url), headers: init.headers ?? {}, cred: init.credentials }); return behave(); };
const res = (status, body, h = {}) => ({ status, headers: { get: (k) => h[k.toLowerCase()] ?? null }, json: async () => body });
const run = (ids, now) => rolimonsRows(ids, { fetch: fake, now });
const wipe = () => { for (const k of Object.keys(d)) delete d[k]; calls = []; reset(); };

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

// 6. failure keeps serving the stored copy (stale) and is not retried for 10 minutes
behave = () => { throw new Error("offline"); };
r = await run([1], T + 20 * M);
assert.equal(calls.length, 3);
assert.deepEqual([r.ok, r.stale, r.fetchedAt, Object.keys(r.rows)], [true, true, T + 10 * M, ["1"]], "old copy served, marked stale, original age kept");
await run([1], T + 25 * M); assert.equal(calls.length, 3, "no retry inside 10 minutes of a failed attempt");
behave = () => res(500, null); await run([1], T + 30 * M); assert.equal(calls.length, 4);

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
wipe(); behave = () => res(200, table, { etag: "e" }); await run([1], T); reset();
r = await run([1, 2], T + M); assert.equal(calls.length, 1); assert.deepEqual(Object.keys(r.rows).sort(), ["1", "2"]);

// 9. first fetch fails and nothing is stored -> ok:false (the panel shows RAP only)
wipe(); behave = () => res(500, null);
assert.deepEqual(await run([1], T), { ok: false });
// a garbage 200 is not stored
wipe(); behave = () => res(200, { success: false });
assert.deepEqual(await run([1], T), { ok: false }); assert.equal(d["rx.rol.items"], undefined);
// 304 with nothing stored (should not happen) is treated as a failure, not as success
wipe(); behave = () => res(304, null); assert.deepEqual(await run([1], T), { ok: false });

// 9b. a 200 with a table of the wrong shape or size is never stored, and the last good table keeps being served (stale)
{
  const { checkRolimonsItems } = globalThis.__rxRolimons;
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
    assert.deepEqual(d["rx.rol.items"], table.items, `bad table ${k++}: storage keeps the good table`);
    assert.equal(d["rx.rol.meta"].etag, "e", "the bad answer's ETag is not kept");
  }
  // a declared body far past the cap is not even parsed
  wipe(); let parsed = false;
  behave = () => ({ status: 200, headers: { get: (h) => (h.toLowerCase() === "content-length" ? String(64 * 1024 * 1024) : null) }, json: async () => { parsed = true; return table; } });
  assert.deepEqual(await run([1], T), { ok: false }); assert.equal(parsed, false); assert.equal(d["rx.rol.items"], undefined);
}

// 10. message handler: only our own extension, only this type
const reply = [];
assert.equal(listener({ type: "other" }, { id: "me" }, () => {}), undefined);
assert.equal(listener({ type: "rx-rolimons", ids: [1] }, { id: "evil" }, () => {}), undefined, "other senders ignored");
wipe(); behave = () => res(200, table, { etag: "e" });
globalThis.fetch = fake; // the listener uses the global fetch
assert.equal(listener({ type: "rx-rolimons", ids: [1] }, { id: "me" }, (x) => reply.push(x)), true);
await new Promise((x) => setTimeout(x, 50));
assert.equal(reply[0]?.ok, true);
// 11. one player (profile pill): cached 10 min incl. misses, no cookies, a 429 pauses everything, bad ids never reach the network
{
  const { rolimonsPlayer } = globalThis.__rxRolimons;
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
  wipe(); behave = () => res(500, {});
  assert.equal(await runP(8, T), null); assert.equal(calls.length, 1);
  wipe(); behave = () => res(429, {}, { "retry-after": "60" });
  assert.equal(await runP(9, T), null); assert.equal(await runP(10, T + 20 * M), null); assert.equal(calls.length, 1, "429: nothing for 30 minutes, for every player and the item table");
  behave = () => res(200, player); assert.deepEqual(await runP(10, T + 31 * M), { value: 500, rap: 300 });
  assert.equal(calls.length, 2);
}
// 11b. a refused player lookup (403) pauses only itself for 6 hours; the item table keeps refreshing (live bug 2026-12-21: values 29 h old)
{
  const { rolimonsPlayer } = globalThis.__rxRolimons;
  const runP = (id, now) => rolimonsPlayer(id, { fetch: fake, now });
  wipe(); behave = () => res(200, table, { etag: "e" }); await run([1], T);
  behave = () => res(403, {}); assert.equal(await runP(9, T + M), null); assert.equal(calls.length, 2);
  behave = () => res(200, table, { etag: "e2" }); const f = await run([1], T + 11 * M);
  assert.equal(calls.length, 3, "table still refreshes"); assert.deepEqual([f.fetchedAt, f.stale], [T + 11 * M, false]);
  assert.equal(await runP(10, T + 5 * 60 * M), null); assert.equal(calls.length, 3, "no other player is asked for either");
  await runP(10, T + 6 * 60 * M + 2 * M); assert.equal(calls.length, 4, "asked again after 6 hours");
  // a 429 on the player lookup pauses everything, keeps a table record written meanwhile, and an old copy says so
  wipe(); behave = () => res(200, table, { etag: "e" }); await run([1], T);
  behave = async () => { d["rx.rol.meta"] = { ...d["rx.rol.meta"], fetchedAt: T + 5 * M }; return res(429, {}); };
  await runP(9, T + 5 * M); assert.equal(d["rx.rol.meta"].fetchedAt, T + 5 * M, "newer table record kept");
  const g = await run([1], T + 20 * M); assert.equal(calls.length, 2); assert.equal(g.stale, true, "paused with an old copy: marked");
}
// 12. rx-rolimons-player is rate limited per sender (a looping content script gets { ok: false } without any work)
{
  wipe();
  const player = { success: true, name: "x", value: 1, rap: 1, privacy_enabled: false, terminated: false };
  behave = () => res(200, player);
  const got = [], tabA = { id: "me", tab: { id: 1 }, frameId: 0 }, tabB = { id: "me", tab: { id: 2 }, frameId: 0 };
  for (let i = 0; i < 60; i++) assert.equal(listener({ type: "rx-rolimons-player", id: 1000 + i }, tabA, (x) => got.push(x)), i < 20 ? true : undefined);
  await new Promise((x) => setTimeout(x, 50));
  assert.equal(got.filter((x) => x.ok).length, 20, "burst of 20 answered");
  assert.equal(got.filter((x) => !x.ok).length, 40, "the rest refused at once");
  assert.equal(calls.length, 20, "refused asks reach no network");
  const other = []; listener({ type: "rx-rolimons-player", id: 5 }, tabB, (x) => other.push(x));
  await new Promise((x) => setTimeout(x, 20));
  assert.equal(other[0]?.ok, true, "another tab has its own bucket");
}
console.log("rolimons-bg.test ok");
