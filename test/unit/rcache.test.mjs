// Page-load cache of rbx() (src/shared/rcache.ts, used by api.ts) and the tab-wide thumbnail cache.
import assert from "node:assert/strict";
import test from "node:test";
import * as esbuild from "esbuild";
let loads = 0; // a new bundle per load plus a cleared shared() = a page reload
const load = async (entry) => {
  const out = await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(`${out.outputFiles[0].text}\n//${loads++}`).toString("base64"));
};
const ss = new Map(); // the tab's sessionStorage: survives "reloads"
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => ss.get(k) ?? null, setItem: (k, v) => ss.set(k, String(v)), removeItem: (k) => ss.delete(k) } });
let viewer = 1;
globalThis.document = { querySelector: (sel) => (viewer && sel.includes("user-data") ? { dataset: { userid: String(viewer) } } : null) };
globalThis.chrome = { storage: { local: { get: async () => ({}), set: async () => {} } } };
let reply; const calls = [];
globalThis.fetch = async (url, init) => { calls.push(`${init?.method ?? "GET"} ${url} ${init?.headers?.["x-csrf-token"] ?? ""}`.trim()); return reply(String(url), init); };
const json = (v, init) => new Response(JSON.stringify(v), init);
const reload = async () => { delete globalThis.__roxtraShared; return load("src/shared/api.ts"); };
const count = (re) => calls.filter((c) => re.test(c)).length;
const mine = (v) => [...ss.keys()].filter((k) => k.startsWith(`rx.c.${v}.`));
const LONG = { ttl: 600_000 };

// ── per viewer ── Fails if the key drops the viewer id: account B would read account A's answer from this tab.
reply = () => json({ who: "A" });
let m = await reload();
assert.deepEqual(await m.rbx("https://x.roblox.com/me", LONG), { who: "A" }); assert.equal(count(/\/me/), 1);
m = await reload(); // page load 2, same account: no request
assert.deepEqual(await m.rbx("https://x.roblox.com/me", LONG), { who: "A" }); assert.equal(count(/\/me/), 1, "a reload reads the stored answer");
viewer = 2; reply = () => json({ who: "B" });
m = await reload(); // account switched in the same tab
assert.deepEqual(await m.rbx("https://x.roblox.com/me", LONG), { who: "B" }, "B never gets A's answer"); assert.equal(count(/\/me/), 2);
viewer = 1; reply = () => json({ who: "stale?" });
m = await reload();
assert.deepEqual(await m.rbx("https://x.roblox.com/me", LONG), { who: "A" }, "A is still stored under A"); assert.equal(count(/\/me/), 2);
assert.ok(mine(1).some((k) => k.endsWith(".https://x.roblox.com/me")) && mine(2).some((k) => k.endsWith(".https://x.roblox.com/me")), "key is rx.c.<viewer>.<url>");

// Two games share a URL. A warm visit must show only that game's friends.
{
  const played = async (id) => (await reload()).rbx("https://friends.roblox.com/v1/users/1/friendsWhoPlayed",
    { ...LONG, headers: { "Roblox-Universe-Id": id } });
  reply = (_, init) => json(init.headers["Roblox-Universe-Id"]);
  assert.equal(await played("101"), "101");
  assert.equal(await played("202"), "202");
  assert.equal(await played("101"), "101");
  assert.equal(count(/friendsWhoPlayed/), 2);
  const headers = { "Roblox-Universe-Id": "303" };
  const pending = m.rbx("https://friends.roblox.com/v1/users/1/friendsWhoPlayed", { ...LONG, headers });
  headers["Roblox-Universe-Id"] = "404";
  assert.equal(await pending, "303", "queued headers must still match the cache key");
  await m.rbx("https://x.roblox.com/private", { ...LONG, headers: { ...headers, "X-Test": "private" } });
  assert.ok(!mine(1).some(k => k.includes("private")), "arbitrary headers stay out of page storage");
}

// ── reload ── Fails if F5 still reads the mirror: the owner changes his avatar on Roblox, reloads, and ROXTRA shows the old answer.
{ let navType = "reload"; const realPerf = Object.getOwnPropertyDescriptor(globalThis, "performance");
  Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => 0, getEntriesByType: () => [{ type: navType }] } });
  const n0 = count(/\/me/); reply = () => json({ who: "A-fresh" });
  m = await reload();
  assert.deepEqual(await m.rbx("https://x.roblox.com/me", LONG), { who: "A-fresh" }, "reload: asked again"); assert.equal(count(/\/me/), n0 + 1);
  m = await reload(); navType = "navigate"; reply = () => json({ who: "never" }); // a normal click afterwards reads what the reload wrote
  assert.deepEqual(await m.rbx("https://x.roblox.com/me", LONG), { who: "A-fresh" }, "fresh answer was still written; navigate reads it"); assert.equal(count(/\/me/), n0 + 1);
  navType = "back_forward"; m = await reload(); assert.deepEqual(await m.rbx("https://x.roblox.com/me", LONG), { who: "A-fresh" }, "back/forward reads it too");
  Object.defineProperty(globalThis, "performance", realPerf); reply = () => json({ who: "stale?" }); }

// ── what is NOT stored ──
reply = () => json({ n: 1 });
m = await reload();
await m.rbx("https://x.roblox.com/short", { ttl: 120_000 });     // under 5 minutes
await m.rbx("https://x.roblox.com/optout", { ...LONG, mirror: false });
await m.rbx("https://x.roblox.com/live", { ...LONG, fresh: true }); // must see live state
await m.rbx("https://x.roblox.com/post", { ...LONG, method: "POST", body: { a: 1 } });
assert.deepEqual(mine(1).filter((k) => /short|live|post|optout/.test(k)), [], "short ttl, mirror:false, fresh and writes stay out of storage");
viewer = null; m = await reload(); await m.rbx("https://x.roblox.com/anon", LONG);
assert.deepEqual([...ss.keys()].filter((k) => k.includes("anon")), [], "no viewer (logged out): nothing is stored");
viewer = 1;

// ── own state ── Fails if the friends list is served from an earlier page: a friend removed on Roblox would not show as "No longer friends".
{ let who = 1; reply = () => json({ data: [{ id: who }] });
  m = await reload(); assert.deepEqual((await m.getFriends(5)).data, [{ id: 1 }]);
  who = 2; m = await reload(); assert.deepEqual((await m.getFriends(5)).data, [{ id: 2 }], "second page load asks again (60 s list)");
  for (const [name, fn] of [["avatar", () => m.getAvatar(5)], ["outfits", () => m.getOutfits(5)], ["trade", () => m.getTrade(9)]]) {
    reply = () => json({ v: 1 }); m = await reload(); await fn(); const n = calls.length; reply = () => json({ v: 2 }); m = await reload(); await fn();
    assert.equal(calls.length, n + 1, `${name} is never mirrored`); } }

// ── expiry ── Fails if a stored answer is served after its ttl.
{ const real = Date.now; reply = () => json({ v: "old" });
  m = await reload(); await m.rbx("https://x.roblox.com/ttl", { ttl: 400_000 });
  Date.now = () => real() + 401_000; reply = () => json({ v: "new" });
  m = await reload(); assert.deepEqual(await m.rbx("https://x.roblox.com/ttl", { ttl: 400_000 }), { v: "new" }, "expired: asked again");
  Date.now = real; }

// ── caps ── Fails if the cache grows without a limit (sessionStorage is about 5 MB for the whole tab).
{ for (const k of [...ss.keys()]) ss.delete(k);
  reply = () => json({ a: 1 }); m = await reload();
  for (let i = 0; i < 250; i++) await m.rbx(`https://x.roblox.com/many/${i}`, LONG);
  const keys = mine(1); assert.ok(keys.length <= 200, `entry cap: ${keys.length}`);
  assert.ok(keys.some((k) => k.endsWith("/many/249")) && !keys.some((k) => k.endsWith("/many/0")), "oldest out, newest kept");
  for (const k of [...ss.keys()]) ss.delete(k);
  const big = "x".repeat(90_000); reply = () => json({ big }); m = await reload();
  for (let i = 0; i < 30; i++) await m.rbx(`https://x.roblox.com/big/${i}`, LONG);
  const bytes = mine(1).reduce((n, k) => n + k.length + ss.get(k).length, 0);
  assert.ok(bytes <= 1_000_000 && mine(1).length >= 5, `byte cap: ${bytes} bytes in ${mine(1).length} entries`);
  assert.ok(mine(1).some((k) => k.endsWith("/big/29")), "newest kept");
  reply = () => json({ big: "y".repeat(150_000) }); await m.rbx("https://x.roblox.com/huge", LONG);
  assert.ok(!mine(1).some((k) => k.endsWith("/huge")), "one oversized answer is not stored"); }

// ── CSRF token ── Fails if a reload pays the 403 handshake again, or if B reuses A's token.
{ for (const k of [...ss.keys()]) ss.delete(k); calls.length = 0;
  reply = (u, init) => init.headers["x-csrf-token"] ? json({ ok: 1 }) : json({}, { status: 403, headers: { "x-csrf-token": "TOK" } });
  m = await reload(); await m.rbx("https://x.roblox.com/w1", { method: "POST", body: {}, ttl: 0 });
  assert.deepEqual(calls, ["POST https://x.roblox.com/w1", "POST https://x.roblox.com/w1 TOK"], "first write: 403, then retry with the token");
  calls.length = 0; m = await reload(); await m.rbx("https://x.roblox.com/w2", { method: "POST", body: {}, ttl: 0 });
  assert.equal(calls.length, 1, "after a reload the write goes out with the saved token, no handshake");
  viewer = 2; calls.length = 0; m = await reload(); await m.rbx("https://x.roblox.com/w3", { method: "POST", body: {}, ttl: 0 });
  assert.equal(calls.length, 2, "another account starts with no token"); viewer = 1; }

// ── thumbnails ── Fails if two bundles each batch their own request, or if the picture cache grows without a limit.
{ calls.length = 0;
  reply = (u) => { const q = new URL(u).searchParams; return json({ data: q.get("assetIds").split(",").map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: `i${id}` })) }); };
  m = await reload(); const m2 = await load("src/shared/api.ts"); // a second bundle of the same page (same shared())
  const got = await Promise.all([m.thumb("assets", 1), m2.thumb("assets", 2), m2.thumb("assets", 1)]);
  assert.deepEqual(got, ["i1", "i2", "i1"]); assert.equal(count(/thumbnails/), 1, "one batched request for both bundles");
  calls.length = 0; await m2.thumb("assets", 1); assert.equal(count(/thumbnails/), 0, "the other bundle reads the same cache");
  const S = globalThis.__roxtraShared;
  await Promise.all(Array.from({ length: 690 }, (_, i) => m.thumb("assets", i + 10)));
  assert.ok(S.thumbCache.size <= 500, `thumb cap: ${S.thumbCache.size}`); }

// A corrupt index must never evict unrelated site storage.
const { persistSet } = await load("src/shared/rcache.ts");
ss.set("site", "keep");
ss.set("rx.c.idx", JSON.stringify(Array(200).fill(["site", 100])));
persistSet(1, "https://x.roblox.com/new", Date.now() + 300_000, {});
assert.equal(ss.get("site"), "keep");

test("private responses follow the viewer, public responses stay shared", async () => {
  const api = await reload();
  const read = () => Promise.all([api.getTrades("Inbound"), api.getTrade(7), api.getMyPrivateServers(0),
    api.getTransactionTypes(1), api.rbx("https://x.roblox.com/creator", { ...LONG, private: true })]);
  let hits = 0;
  reply = () => json({ hit: ++hits });
  viewer = 1;
  const publicUser = await api.getUser(42);
  const first = await read();
  assert.deepEqual(await read(), first);
  viewer = 2;
  assert.deepEqual(await api.getUser(42), publicUser);
  (await read()).forEach((v, i) => assert.notDeepEqual(v, first[i]));
  viewer = null;
  const unknown = await read();
  (await read()).forEach((v, i) => assert.notDeepEqual(v, unknown[i]));
  assert.ok(![...ss.keys()].some(k => /creator|transaction-types/.test(k)));
});

test("pending private requests cannot supply a new viewer", async () => {
  const api = await reload();
  viewer = 1;
  let finish;
  reply = () => new Promise(resolve => { finish = resolve; });
  const a = api.getTrades("Inbound");
  await Promise.resolve();
  viewer = 2;
  reply = () => json({ owner: 2 });
  const b = api.getTrades("Inbound");
  finish(json({ owner: 1 }));
  await assert.rejects(a, { status: 401 });
  assert.deepEqual(await b, { owner: 2 });
});

test("viewer and Plus follow updated page identity and do not cache an absent viewer", async () => {
  await reload();
  const session = await load("src/shared/session.ts");
  reply = () => json({ profileDetails: [{ userId: viewer, hasRobloxSubscription: viewer === 1 }] });
  for (viewer of [1, 2]) {
    assert.equal(await session.viewerId(), viewer);
    assert.equal(await session.hasPlus(), viewer === 1);
  }
  viewer = null;
  reply = () => json({ id: 3 });
  assert.equal(await session.viewerId(), 3);
  reply = () => json({ id: 4 });
  assert.equal(await session.viewerId(), 4);
});

test("a late identity probe cannot override new page metadata or treat an outage as logout", async () => {
  await reload();
  const session = await load("src/shared/session.ts");
  viewer = null;
  reply = () => new Response("", { status: 503 });
  assert.equal(await session.viewerId(), null);
  assert.ok(!ss.has("rx.noUser"));
  reply = () => { viewer = 2; return json({ id: 1 }); };
  assert.equal(await session.viewerId(), null);
  assert.equal(await session.viewerId(), 2);
});

test("a CSRF retry must verify the original viewer even with stale page metadata", async () => {
  viewer = 1;
  for (const actual of [2, null, 1]) {
    const api = await reload();
    let writes = 0, checks = 0;
    reply = (_, init) => {
      if (init.method === "GET") { checks++; return json({ id: actual }); }
      if (++writes === 1) return new Response("", { status: 403, headers: { "x-csrf-token": "test" } });
      return json({});
    };
    const result = api.unblockUser(99, viewer);
    if (actual === viewer) await result;
    else await assert.rejects(result, { status: 401 });
    assert.deepEqual([writes, checks], [actual === viewer ? 2 : 1, 1]);
  }
});
