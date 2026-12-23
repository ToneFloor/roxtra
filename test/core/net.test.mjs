// Requests. Each test names what goes wrong for the user when it fails.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

const ME = 42, WHO = "https://users.roblox.com/v1/users/authenticated", GAMES = "https://games.roblox.com/v1/games?universeIds=1", PAY = "https://economy.roblox.com/v1/purchases/products/9", id = (x) => x;
let mod, net, life, shown, live, token;
/** `rest`: answers everything but "who is signed in". */
const roblox = (rest) => fakeRoblox((q) => q.url === WHO ? live === "lost" ? "lost" : live ? { json: { id: live } } : { status: 401 } : rest(q));
const writes = (asked) => asked.filter((q) => q.url !== WHO);
beforeEach(async () => {
  shown = live = ME; token = "t1"; life = new AbortController();
  mod = await load("core/netcore.ts");
  fresh();
});
const fresh = () => { net = mod.createNet({ shown: () => shown, token: { get: () => token, set: (t) => { token = t; } }, awake: async () => {} }); };

test("ten features asking the same: one request; and it is kept for later", async () => {
  const asked = roblox(() => ({ json: { data: 1 } }));
  await Promise.all(Array.from({ length: 10 }, () => net.read(life, GAMES, { parse: id })));
  await net.read(life, GAMES, { parse: id });
  assert.equal(asked.length, 1);
  await net.read(life, GAMES, { parse: id, maxAge: 0 }); await net.read(life, GAMES, { parse: id, fresh: true });
  assert.equal(asked.length, 3);
});

test("an answer in the wrong shape is not kept, here or for the next page: the next try asks Roblox again", async () => {
  const store = new Map(), parse = (v) => { if (!("data" in v)) throw new Error("shape"); return v.data; };
  net = mod.createNet({ shown: () => shown, token: { get: () => token, set() {} }, awake: async () => {}, kept: { get: (k) => store.get(k) ?? null, set: (k, at, value) => { store.set(k, { at, value }); } } });
  let answer = { odd: 1 }; const asked = roblox(() => ({ json: answer })), get = () => net.read(life, GAMES, { parse, keep: true });
  await assert.rejects(get(), /shape/); answer = { data: 7 };
  assert.equal(await get(), 7); assert.equal(await get(), 7); assert.equal(asked.length, 2);
});

test("one feature leaving does not cancel the request of another; the last one leaving does", async () => {
  const asked = roblox(() => new Promise(() => {})), a = new AbortController(), b = new AbortController();
  const first = net.read(a, GAMES, { parse: id }), second = net.read(b, GAMES, { parse: id });
  first.catch(() => {}); second.catch(() => {});
  await later(5);
  a.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(asked[0].signal.aborted, false);
  b.abort();
  await assert.rejects(second, { name: "AbortError" });
  assert.equal(asked[0].signal.aborted, true);
});

test("private answers never reach another account, also when it changes on the way", async () => {
  const asked = roblox(() => ({ json: { user: live } })), get = () => net.read(life, GAMES, { parse: id, private: true });
  assert.deepEqual(await get(), { user: ME });
  shown = live = 43;
  assert.deepEqual(await get(), { user: 43 });
  assert.equal(asked.length, 2);
  shown = null; await get(); await get();
  assert.equal(asked.length, 4, "nobody known: nothing kept");
  shown = 44;
  const slow = roblox(async () => { await later(10); shown = 45; return { json: 1 }; });
  await assert.rejects(get(), { status: 401 });
  assert.equal(slow.length, 1);
});

test("no answer, or a fault at Roblox: asked again by itself, and only then given up", async () => { // breaks if one bad answer costs a part of the page until a reload
  let bad = 2;
  const asked = roblox(() => bad-- > 0 ? bad ? "lost" : { status: 503 } : { json: 1 });
  assert.equal(await net.read(life, GAMES, { parse: id }), 1);
  assert.equal(asked.length, 3);
  bad = 9;
  await assert.rejects(net.read(life, GAMES + "2", { parse: id, retry: false }), { status: 0 });
  assert.equal(asked.length, 5, "retry: false asks one more time");
});

test("a request left without an answer goes out once more after 6 s, and the first answer counts; a write never does", async () => { // breaks if one silent request costs a part of the page until a reload
  const real = globalThis.setTimeout, slow = AbortSignal.timeout;
  globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 6000 ? 5 : ms, ...a);
  try {
    let n = 0, asked = roblox(() => n++ ? { json: 2 } : new Promise(() => {}));
    assert.equal(await net.read(life, GAMES, { parse: id, retry: false }), 2);
    assert.equal(asked.length, 2); assert.equal(asked[0].signal.aborted, true, "the silent one is ended");
    n = 0; asked = roblox(() => n++ ? new Promise(() => {}) : later(30).then(() => ({ json: 1 })));
    assert.equal(await net.read(life, GAMES + "2", { parse: id }), 1, "only slow: its answer still counts");
    asked = roblox(() => later(30).then(() => ({ json: 1 })));
    assert.equal((await net.write(life, PAY, { as: ME })).state, "done"); assert.equal(writes(asked).length, 1);
    AbortSignal.timeout = () => slow.call(AbortSignal, 60); // the 15 s
    asked = roblox(() => new Promise(() => {}));
    await assert.rejects(net.read(life, GAMES + "3", { parse: id }), { status: 0 }); assert.equal(asked.length, 2, "silent both times: it ends");
  } finally { globalThis.setTimeout = real; AbortSignal.timeout = slow; }
});

test("a rate limit holds the whole endpoint, for as long as Roblox says, and other endpoints go on", async () => {
  let limited = true;
  const asked = roblox((q) => q.url.includes("games") && limited ? { status: 429, headers: { "retry-after": "0.05" } } : { json: 1 });
  const t = Date.now(), one = net.read(life, GAMES, { parse: id });
  await later(10); limited = false;
  const other = net.read(life, GAMES + "2", { parse: id });
  await net.read(life, "https://thumbnails.roblox.com/v1/assets", { parse: id });
  assert.ok(Date.now() - t < 45, "another endpoint does not wait");
  await Promise.all([one, other]);
  assert.ok(Date.now() - t >= 48, "the same endpoint waits");
  assert.equal(asked.length, 4);
  limited = true;
  const quick = roblox(() => ({ status: 429 }));
  await assert.rejects(net.read(life, "https://friends.roblox.com/v1/x", { parse: id, retry: false }), { status: 429, retryAfter: null });
  assert.equal(quick.length, 1);
});

test("leaving the page ends the waiting for a rate limit at once", async () => {
  const asked = roblox(() => ({ status: 429, headers: { "retry-after": "60" } })), p = net.read(life, GAMES, { parse: id });
  setTimeout(() => life.abort(), 10);
  await assert.rejects(p, { name: "AbortError" });
  assert.equal(asked.length, 1);
});

test("no token yet: one request finds it, the others wait for it", async () => {
  token = "";
  const asked = roblox((q) => q.headers["x-csrf-token"] === "new" ? { json: 1 } : { status: 403, headers: { "x-csrf-token": "new" } });
  await Promise.all([1, 2, 3, 4].map((n) => net.read(life, GAMES, { parse: id, body: { n } })));
  assert.equal(asked.length, 5, "one refusal, not four");
});

test("cookies and the token go to Roblox only", async () => {
  const asked = roblox(() => ({ json: 1 }));
  await net.read(life, "https://api.rolimons.com/x", { parse: id });
  assert.deepEqual([asked[0].credentials, asked[0].headers["x-csrf-token"]], ["omit", undefined]);
  for (const url of ["https://roblox.com.evil.test/x", "https://evilroblox.com/x", "http://www.roblox.com/x", "https://user@www.roblox.com/x"]) {
    await assert.rejects(net.write(life, url, { as: ME }), url); await assert.rejects(net.read(life, url, { parse: id, body: {} }), url);
  }
  assert.equal(asked.length, 1);
});

test("a write is sent once and ends as done, refused or unknown", async () => {
  const table = [
    [{ json: { ok: 1 } }, { state: "done", value: { ok: 1 } }],
    ["lost", { state: "unknown", status: 0 }],
    [{ status: 500, json: { e: 1 } }, { state: "unknown", status: 500, body: { e: 1 } }],
    [{ status: 408 }, { state: "unknown", status: 408, body: {} }],
    [{ text: "<html>" }, { state: "unknown", status: 200 }],
    [{ status: 400, json: { e: 2 } }, { state: "refused", why: "answer", status: 400, retryAfter: null, body: { e: 2 } }],
    [{ status: 429, headers: { "retry-after": "7" } }, { state: "refused", why: "rate", status: 429, retryAfter: 7, body: {} }],
    [{ status: 403, headers: { "rblx-challenge-id": "c", "x-csrf-token": "zz" } }, { state: "refused", why: "challenge", status: 403, retryAfter: null, body: {} }],
  ];
  for (const [i, [answer, want]] of table.entries()) {
    const asked = roblox(() => answer);
    fresh();
    assert.deepEqual(await net.write(life, PAY + "/a" + i, { as: ME, body: { price: 5 } }), want);
    assert.equal(writes(asked).length, 1, `sent once: ${JSON.stringify(want)}`);
  }
  const odd = roblox(() => ({ json: {} }));
  assert.equal((await net.write(life, PAY, { as: ME, parse: () => { throw new Error("?"); } })).state, "unknown", "a yes we can't read is not a no");
  assert.equal(writes(odd).length, 1);
});

test("a refused token is the only thing that is tried again, and only once", async () => {
  let n = 0;
  const asked = roblox(() => ({ status: 403, headers: { "x-csrf-token": "n" + ++n } }));
  assert.deepEqual(await net.write(life, PAY, { as: ME }), { state: "refused", why: "answer", status: 403, retryAfter: null, body: {} });
  assert.equal(writes(asked).length, 2);
  const same = roblox(() => ({ status: 403, headers: { "x-csrf-token": token } }));
  await net.write(life, PAY, { as: ME });
  assert.equal(writes(same).length, 1, "the same token again means the no is about something else");
});

test("a write never leaves for another account, or when that can't be checked", async () => {
  for (const [page, really, why] of [[43, ME, "account"], [ME, 43, "account"], [null, 43, "account"], [ME, null, "account"], [ME, "lost", "unchecked"]]) {
    shown = page; live = really;
    const asked = roblox(() => ({ json: 1 })), r = await net.write(life, PAY, { as: ME });
    assert.deepEqual([r.state, r.why, writes(asked).length], ["refused", why, 0], `${page} ${really}`);
  }
  shown = null; live = ME;
  const asked = roblox(() => ({ json: 1 }));
  assert.equal((await net.write(life, PAY, { as: ME })).state, "done");
  assert.equal(writes(asked).length, 1);
});

test("closing the view: before the send nothing goes out, after it the answer still counts", async () => {
  life.abort();
  let asked = roblox(() => ({ json: 1 }));
  assert.deepEqual([(await net.write(life, PAY, { as: ME })).why, writes(asked).length], ["cancelled", 0]);
  life = new AbortController();
  asked = roblox(async () => { life.abort(); await later(5); return { json: 1 }; });
  assert.equal((await net.write(life, PAY, { as: ME })).state, "done");
});

test("lookups travel in groups; one Roblox leaves out is null and is asked again", async () => {
  const groups = [], ask = net.batch({ max: 3, load: async (_, ids) => { groups.push(ids); return new Map(ids.filter((x) => x !== 2).map((x) => [x, "n" + x])); } });
  assert.deepEqual(await Promise.all([1, 2, 3, 4, 1].map((n) => ask(life, n))), ["n1", null, "n3", "n4", "n1"]);
  assert.deepEqual(groups, [[1, 2, 3], [4]]);
  await ask(life, 1); await ask(life, 2);
  assert.deepEqual(groups.slice(2), [[2]]);
  const gone = new AbortController(), p = ask(gone, 9); gone.abort();
  await assert.rejects(p, { name: "AbortError" }); await later(30);
  assert.equal(groups.length, 3, "nobody waits any more: not asked");
});

test("pages: complete only when Roblox says so", async () => {
  const run = (answers, max = 10) => { roblox((q) => answers[new URL(q.url).searchParams.get("c")] ?? answers[""]); return net.pages(life, (c) => `https://inventory.roblox.com/v1/${Math.random()}?c=${c}`, { max, parse: (v) => ({ items: v.d, next: v.n }) }); };
  const two = { "": { json: { d: [1], n: "b" } }, b: { json: { d: [2], n: null } } };
  assert.deepEqual(await run(two), { items: [1, 2], complete: true, error: null });
  assert.deepEqual(await run(two, 1), { items: [1], complete: false, error: null });
  assert.equal((await run({ ...two, b: { json: { d: [2], n: "b" } } })).complete, false, "a cursor in a circle ends");
  const broken = await run({ ...two, b: { status: 500 } });
  assert.deepEqual([broken.items, broken.complete, broken.error.status], [[1], false, 500]);
});

test("a file download stops at its limit and only comes from Roblox's file servers", async () => {
  roblox(() => ({ text: "x".repeat(5000) }));
  assert.equal((await net.download(life, "https://c0.rbxcdn.com/a", 6000)).length, 5000);
  await assert.rejects(net.download(life, "https://c0.rbxcdn.com/a", 4000), (e) => e.status === 413 && /larger/.test(e.message));
  assert.equal((await net.download(life, "https://contentdelivery.roblox.com/v1/a", 6000)).length, 5000);
  await assert.rejects(net.download(life, "https://www.roblox.com/a", 9000), /file address/);
  await assert.rejects(net.download(life, "https://rbxcdn.com.evil.test/a", 9000), /file address/);
});

test("a write that had to wait checks the account when it goes, not when it was asked", async () => {
  const asked = roblox(() => ({ json: 1 })), w = () => net.write(life, PAY, { as: ME, gap: 60 }), one = w(), two = w();
  setTimeout(() => { shown = null; live = 43; }, 20);
  assert.equal((await one).state, "done");
  const r = await two;
  assert.deepEqual([r.state, r.why, writes(asked).length], ["refused", "account", 1]);
});

test("a login that changes between the check and the send: the old token is refused, and nothing goes out for the new account", async () => {
  // what Roblox does (not proven against the live site): a token belongs to one login
  const asked = roblox((q) => q.headers["x-csrf-token"] === "t1" && live === ME ? { json: 1 } : { status: 403, headers: { "x-csrf-token": "for-43" } });
  shown = null;
  const real = globalThis.fetch; globalThis.fetch = async (...a) => { const r = await real(...a); if (String(a[0]) === WHO) live = 43; return r; };
  const r = await net.write(life, PAY, { as: ME });
  assert.deepEqual([r.state, r.why, writes(asked).map((q) => q.headers["x-csrf-token"])], ["refused", "account", ["t1"]]);
});

test("one standing in line sees a rate limit that came meanwhile; many writes at once don't lock each other out", async () => {
  const hold = []; let n = 0;
  const asked = roblox((q) => q.url.includes("/items/") ? new Promise((ok) => hold.push(ok)) : { json: ++n });
  const list = [0, 1, 2, 3, 4].map((i) => net.read(life, `https://catalog.roblox.com/v1/items/${i}`, { parse: id, maxAge: 0, retry: i !== 4 }));
  list.forEach((p) => p.catch(() => {}));
  await later(5);
  hold[0]({ status: 429, headers: { "retry-after": "60" } });
  await assert.rejects(list[4], { status: 429, retryAfter: 60 });
  assert.equal(asked.length, 4, "the fifth never left");
  life.abort(); life = new AbortController(); hold.forEach((ok) => ok({ json: 1 })); await later(5);
  const all = await Promise.all(Array.from({ length: 9 }, (_, i) => net.write(life, `https://friends.roblox.com/v1/a${"bcdefghij"[i]}`, { as: ME })));
  assert.ok(all.every((r) => r.state === "done"));
});

test("a write during a rate limit is refused at once; its own gap only makes it wait", async () => {
  roblox(() => ({ status: 429, headers: { "retry-after": "30" } }));
  await net.write(life, PAY, { as: ME, gap: 5 });
  const asked = roblox(() => ({ json: 1 })), r = await net.write(life, PAY, { as: ME, gap: 5 });
  assert.deepEqual([r.state, r.why, r.retryAfter, writes(asked).length], ["refused", "rate", 30, 0]);
});

test("a fresh read, and who is signed in right before a write, skip the browser's cache", async () => { // breaks if an old "not owned" can come from the browser
  const asked = roblox(() => ({ json: 1 }));
  await net.read(life, "https://inventory.roblox.com/v1/users/42/items/Asset/5/is-owned", { parse: id, fresh: true, private: true });
  await net.write(life, PAY, { as: ME });
  assert.deepEqual([asked[0].cache, ...asked.filter((q) => q.url === WHO).map((q) => q.cache)], ["no-store", "no-store"]);
});

test("the user this page was made for: Roblox's tag, or on its newer pages the mark on <html>", async () => { // breaks if the avatar page's tools say "Sign in first"
  fakePage("https://www.roblox.com/my/avatar"); fakeChrome();
  const page = await load("core/net.ts");
  assert.equal(page.viewer(), null);
  document.documentElement.setAttribute("data-user", String(ME)); assert.equal(page.viewer(), ME);
  const tag = document.createElement("meta"); tag.setAttribute("name", "user-data"); tag.dataset = { userid: "7" }; document.body.append(tag);
  assert.equal(page.viewer(), 7);
});
