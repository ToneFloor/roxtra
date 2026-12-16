// Page-load cache of rbx() (src/shared/rcache.ts, used by api.ts) and the tab-wide thumbnail cache.
import assert from "node:assert/strict";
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

console.log("rcache.test ok");
process.exit(0);
