// Cross-bundle sharing: two separately bundled copies of api.ts / session.ts / dom.ts (as two content scripts would
// be) must share one cache, one in-flight map, one CSRF token and one session answer through globalThis.__roxtraShared.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f, tag) => import("data:text/javascript;base64," + Buffer.from(
  (await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text + `\n//${tag}`).toString("base64"));

const calls = [];
let csrfSeen = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push(`${init.method ?? "GET"} ${url}`);
  const h = init.headers ?? {};
  if (init.method === "POST") {
    csrfSeen.push(h["x-csrf-token"] ?? "");
    if (!h["x-csrf-token"]) return new Response("{}", { status: 403, headers: { "x-csrf-token": "TOK" } });
  }
  await new Promise((r) => setTimeout(r, 5));
  if (url.endsWith("/users/authenticated")) return new Response("{}", { status: 401 });
  return new Response(JSON.stringify({ url }), { status: 200, headers: { "content-type": "application/json" } });
};

const A = await load("src/shared/api.ts", "bundleA");
const B = await load("src/shared/api.ts", "bundleB");
assert.notEqual(A.rbx, B.rbx, "two independent module copies");

// identical concurrent GETs from two bundles -> one request
const [ra, rb] = await Promise.all([A.rbx("https://users.roblox.com/v1/users/1"), B.rbx("https://users.roblox.com/v1/users/1", { ttl: 600_000 })]);
assert.deepEqual(ra, rb);
assert.equal(calls.filter((c) => c === "GET https://users.roblox.com/v1/users/1").length, 1, "in-flight dedupe across bundles");
// later GET from a third copy: cache hit, no request
const C = await load("src/shared/api.ts", "bundleC");
await C.rbx("https://users.roblox.com/v1/users/1");
assert.equal(calls.length, 1, "cache shared across bundles");

// CSRF handshake paid once: A's POST gets the 403 + token, B's POST reuses it
await A.rbx("https://catalog.roblox.com/x", { method: "POST", body: { a: 1 } });
await B.rbx("https://catalog.roblox.com/y", { method: "POST", body: { b: 1 } });
assert.deepEqual(csrfSeen, ["", "TOK", "TOK"], "one 403 handshake for both bundles");

// session facts: viewerId from two bundles with no meta tag -> one users/authenticated call
const store = new Map();
globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
globalThis.document = { querySelector: () => null };
const S1 = await load("src/shared/session.ts", "s1");
const S2 = await load("src/shared/session.ts", "s2");
const [v1, v2] = await Promise.all([S1.viewerId(), S2.viewerId()]);
assert.equal(v1, null); assert.equal(v2, null);
assert.equal(calls.filter((c) => c.endsWith("/users/authenticated")).length, 1, "one authenticated call per tab");
assert.equal(store.get("rx.noUser"), "1");

// a different-version registry is left alone (no shape clash), the new copy keeps its own state
const foreign = { v: 999 };
globalThis.__roxtraShared = foreign;
const D = await load("src/shared/api.ts", "bundleD");
await D.rbx("https://users.roblox.com/v1/users/1");
assert.equal(globalThis.__roxtraShared, foreign, "foreign registry untouched");
assert.equal(calls.filter((c) => c === "GET https://users.roblox.com/v1/users/1").length, 2, "private copy: fresh cache");
// concurrent first POSTs from two bundles: one 403 handshake, the other waits for its token
delete globalThis.__roxtraShared;
const E = await load("src/shared/api.ts", "bundleE");
const F = await load("src/shared/api.ts", "bundleF");
csrfSeen = [];
await Promise.all([E.rbx("https://catalog.roblox.com/p", { method: "POST", body: {} }), F.rbx("https://catalog.roblox.com/q", { method: "POST", body: {} })]);
assert.deepEqual(csrfSeen.sort(), ["", "TOK", "TOK"], "concurrent POSTs share one handshake");
// a failing handshake request must not leave the others waiting forever
delete globalThis.__roxtraShared;
const G1 = await load("src/shared/api.ts", "bundleG");
const realFetch = globalThis.fetch; let first = true;
globalThis.fetch = async (u, i) => { if (first) { first = false; throw new Error("offline"); } return realFetch(u, i); };
const [g1, g2] = await Promise.allSettled([G1.rbx("https://catalog.roblox.com/r", { method: "POST", body: {} }), G1.rbx("https://catalog.roblox.com/s", { method: "POST", body: {} })]);
assert.equal(g1.status, "rejected"); assert.equal(g2.status, "fulfilled");
globalThis.fetch = realFetch;
// fresh: true never reads and never stores the cache (the outfit rotator asks who is signed in RIGHT NOW before it wears anything)
delete globalThis.__roxtraShared;
const H = await load("src/shared/api.ts", "bundleH");
const u = "https://users.roblox.com/v1/users/777";
const before = calls.filter((c) => c === "GET " + u).length;
await H.rbx(u, { ttl: 600_000 });
await H.rbx(u, { ttl: 600_000 });
assert.equal(calls.filter((c) => c === "GET " + u).length - before, 1, "a normal repeat is served from the cache");
await H.rbx(u, { fresh: true });
await H.rbx(u, { fresh: true });
assert.equal(calls.filter((c) => c === "GET " + u).length - before, 3, "each fresh call hits the network, cache or not");
await H.rbx(u, { ttl: 600_000 });
assert.equal(calls.filter((c) => c === "GET " + u).length - before, 3, "and a fresh answer did not replace or expire the cached one");
console.log("shared: ok");
