// Game launcher (launch/uri.ts, ticket.ts, launcher.ts): roblox-player: URI for every join kind, encoding, ticket header parsing,
// the X-CSRF-TOKEN handshake, the HBA bound token, the roblox:// fallback, and that the ticket is never logged or stored. No network.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";

// ── a minimal page: meta tags, cookie, anchors that record clicks ──
const opened = [];
const metas = {};
globalThis.document = {
  cookie: "",
  querySelector: (sel) => metas[sel] ?? null,
  createElement: () => ({ click() { opened.push(this.href); }, remove() {}, set hidden(v) {}, set rel(v) {} }),
  body: { append() {} }, documentElement: { append() {} },
};
globalThis.navigator ??= { userAgent: "Windows" };
const store = new Map();
globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.localStorage = globalThis.sessionStorage;

const m = await load(null, { code: `export * from "./features/servers/launch/uri"; export * from "./features/servers/launch/ticket"; export * from "./features/servers/launch/launcher";` });
const L = m;

const TICKET = "ABCDEF0123456789abcdef0123456789-TICKET_value.x";
const INFO = { ticket: TICKET, launchTime: 1766100000000, browserTrackerId: "123456789012", joinAttemptId: "11111111-2222-3333-4444-555555555555" };
const parse = (uri) => {
  assert.ok(uri.startsWith("roblox-player:1+launchmode:play+"), uri);
  const parts = Object.fromEntries(uri.slice("roblox-player:".length).split("+").slice(1).map((p) => { const i = p.indexOf(":"); return [p.slice(0, i), decodeURIComponent(p.slice(i + 1))]; }));
  parts.q = Object.fromEntries(new URL(parts.placelauncherurl).searchParams);
  return parts;
};

// ── URI per kind ──
{
  const p = parse(m.playerUri({ kind: "public", placeId: 920587237 }, INFO));
  assert.equal(p.launchmode, "play");
  assert.equal(p.gameinfo, TICKET);
  assert.equal(p.launchtime, String(INFO.launchTime));
  assert.equal(p.browsertrackerid, INFO.browserTrackerId);
  assert.equal(p.robloxLocale, "en_us"); assert.equal(p.gameLocale, "en_us");
  assert.ok(!("channel" in p) && !("LaunchExp" in p));
  assert.ok(p.placelauncherurl.startsWith("https://www.roblox.com/Game/PlaceLauncher.ashx?"));
  assert.deepEqual(p.q, { request: "RequestGame", browserTrackerId: INFO.browserTrackerId, placeId: "920587237", isPlayTogetherGame: "false", joinAttemptId: INFO.joinAttemptId, joinAttemptOrigin: "Roxtra" });
}
{
  const job = "a05f2b9c-1d2e-4f3a-9b8c-7d6e5f4a3b2c";
  const p = parse(m.playerUri({ kind: "server", placeId: 10, jobId: job }, INFO));
  assert.deepEqual(p.q, { request: "RequestGameJob", browserTrackerId: INFO.browserTrackerId, placeId: "10", gameId: job, isPlayTogetherGame: "false", joinAttemptId: INFO.joinAttemptId, joinAttemptOrigin: "Roxtra" });
}
{
  const p = parse(m.playerUri({ kind: "private", placeId: 10, accessCode: "acc-1" }, INFO));
  assert.deepEqual(p.q, { request: "RequestPrivateGame", browserTrackerId: INFO.browserTrackerId, placeId: "10", accessCode: "acc-1", joinAttemptId: INFO.joinAttemptId, joinAttemptOrigin: "Roxtra" });
  const k = parse(m.playerUri({ kind: "private", placeId: 10, linkCode: "12345678901234567890" }, INFO));
  assert.equal(k.q.linkCode, "12345678901234567890"); assert.ok(!("accessCode" in k.q));
}
{
  const p = parse(m.playerUri({ kind: "follow", userId: 156 }, INFO));
  assert.deepEqual(p.q, { request: "RequestFollowUser", browserTrackerId: INFO.browserTrackerId, userId: "156", joinAttemptId: INFO.joinAttemptId, joinAttemptOrigin: "Roxtra" });
}
// encoding: nothing in a value can add a URI part or a query parameter
{
  const evil = "x+launchmode:edit&placeId=1 :%";
  const uri = m.playerUri({ kind: "private", placeId: 10, linkCode: evil }, { ...INFO, ticket: "t+k:e/n=&" + "x".repeat(20), channel: "zlive+a", launchExperience: "InApp" });
  assert.equal(uri.split("+").length, 10, "exactly 10 parts: 1, launchmode and 8 key:value parts");
  assert.ok(!/[ &=]/.test(uri.slice("roblox-player:".length)), "every value is percent-encoded");
  const p = parse(uri);
  assert.equal(p.gameinfo, "t+k:e/n=&" + "x".repeat(20));
  assert.equal(p.q.linkCode, evil); assert.equal(p.q.placeId, "10");
  assert.equal(p.channel, "zlive+a"); assert.equal(p.LaunchExp, "InApp");
  assert.equal(p.q.joinAttemptOrigin, "Roxtra", "always our own name");
}

// ── ticket header ──
const H = (o) => ({ get: (k) => o[k.toLowerCase()] ?? null });
assert.equal(m.ticketFrom(H({ "rbx-authentication-ticket": TICKET })), TICKET);
assert.equal(m.ticketFrom(H({ "rbx-authentication-ticket": `  ${TICKET}\n` })), TICKET);
assert.equal(m.ticketFrom(H({})), null);
assert.equal(m.ticketFrom(H({ "rbx-authentication-ticket": "" })), null);
assert.equal(m.ticketFrom(H({ "rbx-authentication-ticket": "short" })), null);
assert.equal(m.ticketFrom(H({ "rbx-authentication-ticket": "has space in it 0123456789" })), null);
assert.equal(m.ticketFrom(null), null);

// ── targets ──
assert.ok(m.validTarget({ kind: "public", placeId: 1 }));
for (const bad of [null, {}, { kind: "public", placeId: 0 }, { kind: "public", placeId: "1" }, { kind: "public", placeId: 1.5 }, { kind: "server", placeId: 1, jobId: "" },
  { kind: "private", placeId: 1 }, { kind: "follow", userId: -1 }, { kind: "studio", placeId: 1 }]) assert.equal(m.validTarget(bad), false, JSON.stringify(bad));

// a code that is there but can't be used spoils the target (it would be sent too); an empty one is left out
for (const bad of ["x".repeat(5000), 7]) assert.equal(m.validTarget({ kind: "private", placeId: 1, accessCode: "good", linkCode: bad }), false);
assert.ok(m.validTarget({ kind: "private", placeId: 1, accessCode: "good", linkCode: "" }));
assert.equal(m.fallbackUrl({ kind: "private", placeId: 1, accessCode: "good", linkCode: "" }), "roblox://experiences/start?placeId=1&accessCode=good");

// ── fallback deep link ──
assert.equal(L.fallbackUrl({ kind: "public", placeId: 1818 }), "roblox://experiences/start?placeId=1818");
assert.equal(L.fallbackUrl({ kind: "server", placeId: 1, jobId: "a b&c" }), "roblox://experiences/start?placeId=1&gameInstanceId=a+b%26c");
assert.equal(L.fallbackUrl({ kind: "private", placeId: 1, linkCode: "77" }), "roblox://experiences/start?placeId=1&linkCode=77");
assert.equal(L.fallbackUrl({ kind: "follow", userId: 9 }), "roblox://experiences/start?userId=9");

// ── browser tracker id ──
assert.equal(m.browserTrackerId("a=b; RBXEventTrackerV2=CreateDate=1/1/2026&rbxid=1&browserid=987654321; c=d"), "987654321");
assert.match(m.browserTrackerId("RBXEventTrackerV2=browserid=abc"), /^\d{11}$/);
assert.match(m.browserTrackerId(""), /^\d{11}$/);

// ── HBA bound auth token: v1|hash|ts|sig(hash|ts|url|M)|sig(|ts|url|M), verifiable with the public key ──
{
  const ECDSA = { name: "ECDSA", namedCurve: "P-256" };
  const kp = await crypto.subtle.generateKey(ECDSA, false, ["sign", "verify"]);
  assert.deepEqual(await m.boundAuthHeader("https://auth.roblox.com/v1/authentication-ticket", "post", "{}", null), {}, "no key pair: no header");
  const now = 1766100000123, url = "https://auth.roblox.com/v1/authentication-ticket";
  const h = await m.boundAuthHeader(url, "post", "{}", kp.privateKey, now);
  const [v, hash, ts, s1, s2] = h["x-bound-auth-token"].split("|");
  assert.equal(v, "v1"); assert.equal(ts, "1766100000");
  const enc = new TextEncoder(), un = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  assert.equal(hash, Buffer.from(await crypto.subtle.digest("SHA-256", enc.encode("{}"))).toString("base64"));
  const ver = (sig, s) => crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, kp.publicKey, un(sig), enc.encode(s));
  assert.ok(await ver(s1, `${hash}|${ts}|${url}|POST`));
  assert.ok(await ver(s2, `|${ts}|${url}|POST`));
}

// ── fetchTicket: client assertion body, CSRF handshake once, header read; failures -> null ──
metas['meta[name="csrf-token"]'] = { dataset: { token: "old-token" } };
const calls = [];
const mkRes = (status, headers = {}, json = null) => ({ status, ok: status >= 200 && status < 300, headers: H(headers), json: async () => json });
let ticketPlan = [];
globalThis.fetch = async (url, init) => {
  calls.push({ url, method: init.method, headers: { ...init.headers }, body: init.body, credentials: init.credentials });
  if (url.endsWith("/client-assertion/")) return mkRes(200, {}, { clientAssertion: "assert-1" });
  return ticketPlan.shift()();
};
const logs = [];
for (const k of ["log", "info", "warn", "error", "debug"]) { const o = console[k]; console[k] = (...a) => { logs.push(a.join(" ")); o.apply(console, a); }; }

ticketPlan = [() => mkRes(403, { "x-csrf-token": "new-token" }), () => mkRes(200, { "rbx-authentication-ticket": TICKET })];
assert.equal(await m.fetchTicket(), TICKET);
const posts = calls.filter((c) => c.url === m.TICKET_URL);
assert.equal(posts.length, 2, "one CSRF retry");
assert.equal(posts[0].headers["X-CSRF-TOKEN"], "old-token"); assert.equal(posts[1].headers["X-CSRF-TOKEN"], "new-token");
assert.ok(posts.every((c) => c.method === "POST" && c.credentials === "include" && c.body === JSON.stringify({ clientAssertion: "assert-1" }) && c.headers["Content-Type"] === "application/json"));
calls.length = 0;
ticketPlan = [() => mkRes(403, { "x-csrf-token": "t2" }), () => mkRes(403, { "x-csrf-token": "t3" })];
assert.equal(await m.fetchTicket(), null, "a second 403 is a refusal, not another handshake");
assert.equal(calls.filter((c) => c.url === m.TICKET_URL).length, 2);
calls.length = 0; ticketPlan = [() => mkRes(500, { "x-csrf-token": "t4" }), () => mkRes(200, { "rbx-authentication-ticket": TICKET })];
assert.equal(await m.fetchTicket(), null, "only a 403 is asked again"); assert.equal(calls.filter((c) => c.url === m.TICKET_URL).length, 1);
ticketPlan = [() => mkRes(401)]; assert.equal(await m.fetchTicket(), null, "signed out");
calls.length = 0; assert.equal(await m.fetchTicket(undefined, false), null, "an agent's request without the login's key"); assert.equal(calls.length, 0, "is not sent at all");
ticketPlan = [() => mkRes(200, {})]; assert.equal(await m.fetchTicket(), null, "no header");
ticketPlan = [() => { throw new TypeError("network"); }]; assert.equal(await m.fetchTicket(), null, "network error");
// too slow: aborted at the deadline (well inside the 5 s activation window)
ticketPlan = [() => new Promise(() => {})];
{
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => url.endsWith("/client-assertion/") ? realFetch(url, init) : new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
  const t0 = Date.now();
  assert.equal(await m.fetchTicket(Date.now() + 120), null);
  assert.ok(Date.now() - t0 < 1000, "gives up at the deadline");
  globalThis.fetch = realFetch;
}
// the key's database: one that never answers or a key that can't sign costs the signature, not the ticket; one that opens late is closed; a missing one is never made
{
  const HBA = 'meta[name="hardware-backed-authentication-data"]', later = [], ok = () => mkRes(200, { "rbx-authentication-ticket": TICKET });
  metas[HBA] = { dataset: { hbaIndexedDbName: "db", hbaIndexedDbObjStoreName: "keys", hbaIndexedDbKeyName: "k" } };
  let names = ["db"], opens = 0, closed = 0, pair = {};
  const get = () => { const r = {}; setTimeout(() => { r.result = pair; r.onsuccess(); }); return r; };
  const db = { close() { closed++; }, transaction: () => ({ objectStore: () => ({ get }) }) };
  let answers = false;
  globalThis.indexedDB = { databases: async () => names.map((name) => ({ name })), open() { opens++; const r = { result: db }, go = () => r.onsuccess(); if (answers) setTimeout(go); else later.push(go); return r; } };
  const run = async () => { calls.length = 0; ticketPlan = [ok]; assert.equal(await m.fetchTicket(), TICKET); return calls.map((c) => "x-bound-auth-token" in c.headers); };
  assert.deepEqual(await run(), [false, false], "never answers"); assert.equal(closed, 0);
  later[0](); await new Promise((r) => setTimeout(r, 20)); assert.ok(closed > 0, "opened after the wait: closed");
  answers = true; closed = 0; pair = { privateKey: { no: "key" } };
  assert.deepEqual(await run(), [false, false], "can't sign"); assert.ok(closed > 0);
  pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  assert.deepEqual(await run(), [true, true], "both requests are signed");
  names = []; opens = 0; assert.deepEqual(await run(), [false, false]); assert.equal(opens, 0, "a missing database is not opened");
  delete metas[HBA]; calls.length = 0;
  assert.equal(await m.fetchTicket(Date.now() - 1), null); assert.equal(calls.length, 0, "too late: nothing is sent");
}
assert.ok(m.TICKET_BUDGET_MS < 5000, "ticket budget inside Chromium's 5 s user activation");

// ── launch(): player URI with a ticket, roblox:// without, nothing for no target ──
opened.length = 0;
ticketPlan = [() => mkRes(200, { "rbx-authentication-ticket": TICKET })];
assert.equal(await m.launch({ kind: "public", placeId: 33 }), "player");
assert.equal(opened.length, 1);
const P = parse(opened[0]);
assert.equal(P.gameinfo, TICKET); assert.equal(P.q.placeId, "33"); assert.match(P.q.joinAttemptId, /^[0-9a-f-]{36}$/);
// a promise target (lookup running beside the ticket)
ticketPlan = [() => mkRes(200, { "rbx-authentication-ticket": TICKET })];
assert.equal(await m.launch(new Promise((r) => setTimeout(() => r({ kind: "server", placeId: 5, jobId: "job-9" }), 30))), "player");
assert.equal(parse(opened[1]).q.gameId, "job-9");
// ticket refused -> the old roblox:// link (or the caller's own fallback)
ticketPlan = [() => mkRes(401)];
assert.equal(await m.launch({ kind: "server", placeId: 5, jobId: "job-9" }), "fallback");
assert.equal(opened[2], "roblox://experiences/start?placeId=5&gameInstanceId=job-9");
calls.length = 0; ticketPlan = [() => mkRes(500, { "x-csrf-token": "t4" }), () => mkRes(200, { "rbx-authentication-ticket": TICKET })];
assert.equal(await m.fetchTicket(), null, "only a 403 is asked again"); assert.equal(calls.filter((c) => c.url === m.TICKET_URL).length, 1);
ticketPlan = [() => mkRes(401)];
let fb = null;
assert.equal(await m.launch({ kind: "private", placeId: 5, linkCode: "77" }, { fallback: (t) => { fb = t; } }), "fallback");
assert.deepEqual(fb, { kind: "private", placeId: 5, linkCode: "77" }); assert.equal(opened.length, 3, "own fallback: no roblox:// link");
// no target: nothing opens
ticketPlan = [() => mkRes(200, { "rbx-authentication-ticket": TICKET })];
assert.equal(await m.launch(Promise.resolve(null)), "none");
ticketPlan = [() => mkRes(200, { "rbx-authentication-ticket": TICKET })];
assert.equal(await m.launch({ kind: "public", placeId: -1 }), "none");
assert.equal(opened.length, 3);

// the ticket never reaches logs or storage
assert.ok(!logs.some((l) => l.includes(TICKET)), "ticket logged");
assert.ok(![...store.values()].some((v) => v.includes(TICKET)), "ticket stored");

console.log("robloxlaunch ok");
