import assert from "node:assert/strict";
import test from "node:test";
import * as esbuild from "esbuild";
let loads = 0; // a comment per load makes each import a new module, like a page reload
const load = async (entry) => {
  const out = await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(`${out.outputFiles[0].text}\n//${loads++}`).toString("base64"));
};
const ls = {}, ss = new Map();
globalThis.window = globalThis;
globalThis.chrome = { storage: { local: { get: async (k) => (k in ls ? { [k]: ls[k] } : {}), set: async (o) => { Object.assign(ls, o); } } } };
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => ss.get(k) ?? null, setItem: (k, v) => ss.set(k, v), removeItem: (k) => ss.delete(k) } });
let reply; const urls = [];
globalThis.fetch = async (url, init) => { urls.push(String(url)); return reply(String(url), init); };
const json = (v) => new Response(JSON.stringify(v));
const within = (p, ms = 2000) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("never settled")), ms).unref())]);
const m = await load("src/shared/api.ts");

// ── writes ── Fails if a broken answer to a write is reported as a success ({}) again.
const post = (n) => m.rbx(`https://x.roblox.com/${n}`, { method: "POST" });
reply = () => new Response(""); assert.deepEqual(await post(1), {}, "an empty body is fine");
reply = () => json({ ok: 1 }); assert.deepEqual(await post(2), { ok: 1 });
reply = () => new Response("<html>"); await assert.rejects(post(3), SyntaxError);
reply = () => new Response(new ReadableStream({ start: (c) => c.error(new DOMException("slow", "TimeoutError")) })); await assert.rejects(post(4), { name: "TimeoutError" });
reply = () => json({}); assert.equal((await m.getCatalogDetails([1])).size, 0, "a missing `data` does not crash");

// The queued request must send the same IDs as its cache key, even if the caller reuses the array.
{
  reply = (_, init) => json(JSON.parse(init.body).userIds);
  const ids = [41];
  const pending = m.getUsersByIds(ids);
  ids[0] = 42;
  assert.deepEqual(await pending, [41]);
  assert.deepEqual(await m.getUsersByIds([41]), [41]);
}

// ── host guard (security report 2026-12-19) ── Fails if the session cookie or CSRF token is sent to a host that is not https://*.roblox.com.
{
  const seen = []; reply = (u, init) => { seen.push({ u, cred: init.credentials, csrf: init.headers?.["x-csrf-token"] }); return json({ ok: 1 }); };
  const n0 = urls.length;
  // a Roblox write first: learns no token here, but must go out with credentials
  await m.rbx("https://auth.roblox.com/guard-w", { method: "POST", fresh: true });
  assert.equal(seen.at(-1).cred, "include", "Roblox write: with credentials");
  await m.rbx("https://www.roblox.com/guard-r", { fresh: true });
  assert.equal(seen.at(-1).cred, "include", "Roblox read: with credentials");
  for (const bad of ["https://roblox.com.evil.com/x", "https://evilroblox.com/x", "http://www.roblox.com/x", "https://user:pw@www.roblox.com/x", "https://example.com/x", "https://www.roblox.com.:443/x?a"]) {
    const before = urls.length;
    await assert.rejects(m.rbx(bad, { method: "POST", body: { a: 1 }, fresh: true }), (e) => e instanceof m.ApiError && /not a Roblox URL/.test(e.message), "write refused: " + bad);
    assert.equal(urls.length, before, "a refused write never reaches fetch: " + bad);
    await m.rbx(bad, { fresh: true });
    assert.equal(seen.at(-1).u, bad); assert.equal(seen.at(-1).cred, "omit", "read without credentials: " + bad); assert.equal(seen.at(-1).csrf, undefined);
  }
  // a 403 with a token from a non-Roblox host is not learned (it would be sent to Roblox later)
  reply = (u) => (u.includes("evil") ? new Response("{}", { status: 403, headers: { "x-csrf-token": "planted" } }) : json({}));
  await assert.rejects(m.rbx("https://evil.com/t", { fresh: true }), (e) => e.status === 403);
  reply = (u, init) => { seen.push({ u, csrf: init.headers?.["x-csrf-token"] }); return json({}); };
  await m.rbx("https://auth.roblox.com/after", { method: "POST", fresh: true });
  assert.notEqual(seen.at(-1).csrf, "planted", "a token from another host is never sent to Roblox");
  assert.ok(urls.length > n0);
}

// ── thumbnails ── Fails if the queue is shared by two sizes: one size gets the other's picture and one promise never settles.
reply = (u) => { const q = new URL(u).searchParams; return json({ data: q.get("assetIds").split(",").map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: `${id}@${q.get("size")}` })) }); };
assert.deepEqual(await within(Promise.all([m.thumb("assets", 1, "150x150"), m.thumb("assets", 1, "420x420"), m.thumb("assets", 2, "420x420")])), ["1@150x150", "1@420x420", "2@420x420"]);
// Fails if a failed thumbnail stays cached for the life of the page.
const good = reply; reply = () => json({ data: [] });
assert.equal(await within(m.thumb("assets", 9)), null);
reply = good; assert.equal(await within(m.thumb("assets", 9)), "9@150x150");

// ── concurrency ── Fails if acquire() checks the limit only once: a call made as a slot frees slips past it.
{ let active = 0, peak = 0, n = 0; const open = [], calls = [];
  const call = () => calls.push(m.rbx(`https://x.roblox.com/slot/${n++}`));
  reply = () => new Promise((r) => { active++; peak = Math.max(peak, active); open.push(() => { active--; r(json({})); for (let i = 0, p = Promise.resolve(); i < 6; i++) p = p.then(() => { if (n < 40) call(); }); }); });
  for (let i = 0; i < 8; i++) call();
  while (calls.length < 40 || open.length) { await new Promise((r) => setImmediate(r)); open.shift()?.(); }
  await within(Promise.all(calls)); assert.equal(peak, 4); }

// ── staff roster ── Fails if a failed roster read is tried again at once, or after a reload of the tab.
{ const ids = Array.from({ length: 50 }, (_, i) => i + 1), rosterCalls = () => urls.filter((u) => /\/groups\/\d+\/users/.test(u)).length;
  reply = () => new Response("{}", { status: 500 });
  const first = await load("src/shared/usertagsApi.ts");
  assert.deepEqual((await first.resolveFacts(ids, { groups: true })).failed, ["groups"]); assert.equal(rosterCalls(), 1);
  const real = Date.now;
  const reloaded = await load("src/shared/usertagsApi.ts");
  assert.deepEqual((await reloaded.resolveFacts(ids, { groups: true })).failed, ["groups"]); assert.equal(rosterCalls(), 1, "remembered across a reload");
  Date.now = () => real() + 3_700_000;
  const later = await load("src/shared/usertagsApi.ts");
  await later.resolveFacts(ids, { groups: true }); Date.now = real; assert.equal(rosterCalls(), 2, "tried again after an hour"); }
test("a repeated thumbnail in a large batch keeps both consumers", async () => {
  reply = good;
  const batch = Array.from({ length: 501 }, (_, i) => m.thumb("assets", 1000 + i));
  assert.equal(m.thumb("assets", 1000), batch[0]);
  await within(Promise.all(batch));
});

test("a malformed thumbnail batch settles and allows a retry", async () => {
  reply = () => json({ data: [null] });
  assert.equal(await within(m.thumb("assets", 901)), null);
  reply = good;
  assert.equal(await within(m.thumb("assets", 901)), "901@150x150");
});

test("an exhausted retry budget reports the last rate limit immediately", async () => {
  let calls = 0, waits = 0;
  reply = () => { calls++; return new Response("", { status: 429, headers: { "Retry-After": "5" } }); };
  const timer = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => { waits++; queueMicrotask(fn); };
  try {
    await assert.rejects(m.rbx("https://x.roblox.com/limited"), { status: 429, retryAfter: 5 });
    assert.deepEqual([calls, waits], [4, 3]);
  } finally { globalThis.setTimeout = timer; }
});
