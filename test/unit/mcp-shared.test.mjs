// Shared helpers for the full-control MCP tools (src/background/mcpRoblox.ts, mcpLog.ts): multipart, chunked files,
// 2-step answers, captcha errors, price guards, the job store, and write detection. Fake responses only; no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import * as esbuild from "esbuild";

const store = {};
globalThis.chrome = {
  cookies: { get: async () => ({ value: "fake-login" }) },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } },
};
const load = async (entry) => {
  const b = await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const R = await load("src/background/mcpRoblox.ts");
const L = await load("src/background/mcpLog.ts");
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

test("rbxMultipart sends FormData as-is: no JSON content type, objects as JSON text, the file with its name", async () => {
  let seen;
  const f = async (url, init) => { seen = { url, init }; return json({ operationId: "op1" }); };
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
  const r = await R.rbxMultipart("https://apis.roblox.com/assets/user-auth/v1/assets", { request: { displayName: "x" }, fileContent: [blob, "shirt.png"] }, f);
  assert.equal(r.ok, true);
  assert.ok(seen.init.body instanceof FormData);
  assert.equal(seen.init.headers["content-type"], undefined, "fetch must write the multipart boundary");
  assert.equal(seen.init.body.get("request"), '{"displayName":"x"}');
  assert.equal(seen.init.body.get("fileContent").name, "shirt.png");
  assert.equal(seen.init.method, "POST");
});

test("file chunks: staged then taken once, whole and hash-checked", async () => {
  const bytes = Buffer.alloc(1_200_000, 7); bytes[5] = 9;
  const sha256 = createHash("sha256").update(bytes).digest("hex"), fileId = "a".repeat(24), C = 512 * 1024, count = Math.ceil(bytes.length / C);
  for (let i = 0; i < count; i++) assert.equal(R.stageChunk({ fileId, index: i, count, data: bytes.subarray(i * C, (i + 1) * C).toString("base64") }).ok, true);
  const f = await R.takeFile({ fileId, name: "a.png", mime: "image/png", size: bytes.length, sha256 });
  assert.equal(f.size, bytes.length);
  assert.deepEqual(Buffer.from(await f.blob.arrayBuffer()), bytes);
  assert.equal((await R.takeFile({ fileId, size: bytes.length, sha256 })).code, "bad_file", "taken only once");
  // a changed hash or a missing chunk refuses
  R.stageChunk({ fileId: "b".repeat(24), index: 0, count: 1, data: "AAAA" });
  assert.equal((await R.takeFile({ fileId: "b".repeat(24), size: 3, sha256: "0".repeat(64) })).code, "bad_file");
  R.stageChunk({ fileId: "c".repeat(24), index: 0, count: 2, data: "AAAA" });
  assert.equal((await R.takeFile({ fileId: "c".repeat(24), size: 3, sha256 })).code, "bad_file");
  for (const p of [{ fileId: "x", index: 0, count: 1, data: "" }, { fileId: "d".repeat(24), index: 2, count: 2, data: "" }, { fileId: "d".repeat(24), index: 0, count: 41, data: "" }])
    assert.equal(R.stageChunk(p).ok, false, JSON.stringify(p));
});

const meta = Buffer.from(JSON.stringify({ userId: "55", challengeId: "inner-1", actionType: "Generic" })).toString("base64");
const challenged = (type = "twostepverification") => json({ errors: [{ code: 0, message: "Challenge is required" }] }, 403, { "rblx-challenge-id": "outer-1", "rblx-challenge-type": type, "rblx-challenge-metadata": meta });

test("2-step: with twoStepCode the code is verified, the challenge continued and the request resent with proof headers", async () => {
  const seen = [];
  let first = true;
  const f = async (url, init) => {
    seen.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers });
    if (url.endsWith("/payouts")) { if (first) { first = false; return challenged(); } return json({}); }
    if (url.includes("/challenges/authenticator/verify")) return json({ verificationToken: "vt-1" });
    if (url.endsWith("/challenge/v1/continue")) return json({});
    throw new Error("unexpected " + url);
  };
  const r = await R.rbxRequest("https://groups.roblox.com/v1/groups/7/payouts", { method: "POST", body: { PayoutType: 1 }, twoStepCode: "123456" }, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(seen[1].url, "https://twostepverification.roblox.com/v1/users/55/challenges/authenticator/verify");
  assert.deepEqual(seen[1].body, { challengeId: "inner-1", actionType: "Generic", code: "123456" });
  assert.equal(seen[2].body.challengeId, "outer-1");
  assert.equal(seen[2].body.challengeType, "twostepverification");
  assert.equal(JSON.parse(seen[2].body.challengeMetadata).verificationToken, "vt-1");
  const h = seen[3].headers;
  assert.equal(h["rblx-challenge-id"], "outer-1");
  assert.equal(JSON.parse(atob(h["rblx-challenge-metadata"])).verificationToken, "vt-1");
  assert.deepEqual(seen[3].body, { PayoutType: 1 }, "the original body is resent");
});

test("2-step: no code names the challenge and asks for twoStepCode; a refused code is two_step_failed and nothing is resent", async () => {
  let n = 0;
  const r1 = await R.rbxRequest("https://trades.roblox.com/v1/trades/send", { method: "POST", body: {} }, async () => { n++; return challenged(); });
  const c1 = R.challengeOf(r1);
  assert.equal(c1.code, "challenge"); assert.match(c1.error, /twoStepCode/); assert.equal(c1.details.challengeId, "outer-1"); assert.equal(n, 1);
  let resent = 0;
  const f = async (url) => {
    if (url.includes("/verify")) return json({ errors: [{ code: 10, message: "Invalid code" }] }, 400);
    resent++; return challenged();
  };
  const r2 = await R.rbxRequest("https://trades.roblox.com/v1/trades/send", { method: "POST", body: {}, twoStepCode: "000000" }, f);
  assert.equal(R.challengeOf(r2).code, "two_step_failed");
  assert.equal(resent, 1, "the original request is not sent again");
});

test("captcha: header and body forms both give code captcha", async () => {
  const r1 = await R.rbxRequest("https://groups.roblox.com/v1/groups/7/users", { method: "POST", body: {} }, async () => challenged("captcha"));
  assert.equal(R.challengeOf(r1).code, "captcha");
  const r2 = await R.rbxRequest("https://groups.roblox.com/v1/groups/7/users", { method: "POST", body: {} }, async () => json({ errors: [{ code: 5, message: "You must pass the captcha test" }] }, 403));
  assert.equal(R.challengeOf(r2).code, "captcha");
  assert.equal(R.challengeOf({ status: 403, data: { errors: [{ message: "Forbidden" }] } }), null);
});

test("price guards refuse a mismatch or a price below the floor, and pass an exact match", () => {
  assert.equal(R.priceGuard(80, 80, "upload fee"), null);
  const g = R.priceGuard(100, 80, "upload fee");
  assert.equal(g.code, "price_changed"); assert.match(g.error, /100 Robux, not the expected 80/);
  assert.equal(R.priceGuard(60, 80).code, "price_changed", "a lower live price also refuses: the quote is stale");
  assert.equal(R.priceGuard(80, undefined).code, "bad_request");
  assert.equal(R.priceGuard(null, 80).code, "price_unknown");
  assert.equal(R.floorGuard(5, 10).code, "price_floor");
  assert.equal(R.floorGuard(10, 10), null);
  for (const v of [undefined, null, "10", -1]) assert.equal(R.floorGuard(5, v).code, "price_unknown", "an unreadable floor is not no floor");
  // a dry run is the quote: no expected price needed, but an unreadable or contradicted live price still refuses
  assert.equal(R.priceGuard(80, undefined, "fee", true), null);
  assert.equal(R.priceGuard(undefined, undefined, "fee", true).code, "price_unknown");
  assert.equal(R.priceGuard(80, 70, "fee", true).code, "price_changed");
  assert.deepEqual([0, 5, -1, 1.5, "5", null, undefined].map(R.robux), [0, 5, null, null, null, null, null]);
});

test("ids in URL paths: strict ids only, and a dot segment never reaches fetch", async () => {
  assert.deepEqual(["abc-1_2", 5, "5"].map(R.pathId), ["abc-1_2", "5", "5"]);
  for (const v of ["../rolesets/9", "..", "a/b", "1?x=1", "1#x", "%2e%2e", "", "x".repeat(101), null, {}]) assert.equal(R.pathId(v), null, String(v));
  const seen = [], f = async (u) => { seen.push(u); return json({}); };
  for (const u of ["https://groups.roblox.com/v1/groups/7/announcements/../rolesets/9", "https://groups.roblox.com/v1/groups/7/%2E%2e/deactivate", "https://groups.roblox.com/v1/groups/.."])
    await assert.rejects(R.rbxRequest(u, { method: "DELETE" }, f), (e) => R.requestError(e).code === "bad_url");
  assert.equal(seen.length, 0);
  await R.rbxRequest("https://groups.roblox.com/v1/groups/7?q=../x", {}, f); assert.equal(seen.length, 1, "dots in a query are data");
  assert.equal(R.onlyOne({ assetId: 1, bundleId: 2 }, "assetId", "bundleId").code, "bad_request");
  assert.equal(R.onlyOne({ assetId: 1 }, "assetId", "bundleId"), null);
});

test("uploads get a longer timeout than other requests", async () => {
  const real = AbortSignal.timeout, ms = [];
  AbortSignal.timeout = (n) => { ms.push(n); return real.call(AbortSignal, n); };
  try {
    await R.rbxRequest("https://groups.roblox.com/v1/x", {}, async () => json({}));
    await R.rbxMultipart("https://apis.roblox.com/assets/x", { a: "b" }, async () => json({}));
  } finally { AbortSignal.timeout = real; }
  assert.deepEqual(ms, [15_000, 85_000]);
});

test("staged files: dropping frees the slot; chunks from another login are refused", () => {
  const id = (c) => c.repeat(24), chunk = (fileId, index = 0, count = 2) => ({ fileId, index, count, data: "AAAA" });
  for (const c of "1234") assert.equal(R.stageChunk(chunk(id(c)), "m1").ok, true);
  assert.equal(R.stageChunk(chunk(id("5")), "m1").code, "busy");
  R.dropFile({ fileId: id("1") });
  assert.equal(R.stageChunk(chunk(id("5")), "m1").ok, true);
  assert.equal(R.stagedLogin({ fileId: id("5") }), "m1");
  assert.equal(R.stageChunk(chunk(id("5"), 1), "m2").code, "login_changed");
  for (const c of "2345") R.dropFile({ fileId: id(c) });
});

test("spend: saved before sending, refused while open, keyed by user, action and target", async () => {
  const s = { uid: 1, kind: "t", target: "x", check: "the list." }, at = (uid) => Object.values(store["mcp.jobs"]).filter((j) => j.kind === "t" && j.creator === `user:${uid}`);
  let tokens = [], answer = () => json({}, 503);
  const post = (token) => { tokens.push(token); assert.equal(at(1)[0]?.state ?? at(2)[0]?.state, "sending"); return R.rbxRequest("https://economy.roblox.com/v1/x", { method: "POST" }, async () => answer()); };
  assert.equal((await R.spend(s, {}, post)).code, "unknown_outcome");
  const again = await R.spend({ ...s, quote: 99 }, {}, post);
  assert.equal(again.code, "unknown_outcome"); assert.match(again.error, /Check first: the list\./); assert.equal(tokens.length, 1);
  assert.equal((await R.priorSpend(s, {}, async () => null)).code, "unknown_outcome");
  assert.equal(await R.priorSpend({ ...s, uid: 2 }, {}), null, "another account is not blocked");
  assert.equal(await R.priorSpend({ ...s, target: "y" }, {}), null);
  // a forced resend keeps the token; a refusal of it does not close the first try
  answer = () => json({}, 400);
  assert.equal((await R.spend(s, { force: true }, post)).code, "http_error"); assert.equal(tokens[1], tokens[0]); assert.equal(at(1)[0].state, "unknown");
  // force must be true, not just present
  assert.equal((await R.spend(s, { force: "true" }, post)).code, "unknown_outcome");
  // an old open job is never pruned
  const job = at(1)[0]; store["mcp.jobs"][job.id].at = Date.now() - 30 * 86_400_000;
  for (let i = 0; i < 205; i++) await R.saveJob({ kind: "filler", state: "done" });
  assert.equal(at(1).length, 1);
  // a dry run reads the proof without closing the job; a real call closes it and sends nothing
  assert.equal((await R.priorSpend(s, { dryRun: true }, async () => ({ seen: 1 }))).data.reconciled, true); assert.equal(at(1)[0].state, "unknown");
  assert.equal((await R.priorSpend(s, {}, async () => ({ seen: 1 }))).data.seen, 1); assert.equal(at(1).length, 0, "closed, so it ages out like any old job");
  // never left this PC: closed, so the next call may send
  await R.spend({ ...s, target: "z" }, {}, async () => { throw new DOMException("late", "NotSentError"); });
  assert.equal(await R.priorSpend({ ...s, target: "z" }, {}), null);
});

test("job store: save, merge, find the newest match", async () => {
  const a = await R.saveJob({ kind: "upload", state: "started", fileHash: "h1", creator: "group:7", token: "t1" });
  await R.saveJob({ id: a.id, kind: "upload", state: "done", ids: { assetId: 9 } });
  const got = await R.getJob(a.id);
  assert.deepEqual([got.state, got.token, got.ids.assetId], ["done", "t1", 9]);
  assert.equal((await R.findJob((j) => j.fileHash === "h1")).id, a.id);
  assert.equal(await R.findJob((j) => j.fileHash === "nope"), null);
});

test("write detection for action ops: listed read actions are reads, dryRun is a read, anything else writes", () => {
  L.readActions("create.upload", ["preflight", "status"]);
  assert.equal(L.isWrite("create.upload", { action: "preflight" }), false);
  assert.equal(L.isWrite("create.upload", { action: "upload" }), true);
  assert.equal(L.isWrite("create.upload", { action: "upload", dryRun: true }), false);
  assert.equal(L.isWrite("eco.buy", { action: "anything" }), true, "unlisted tools count every action as a write");
  assert.equal(L.toolName("create.upload"), "roxtra_upload");
  assert.equal(L.toolName("eco.group_payouts"), "roxtra_group_payouts");
  assert.match(L.targetOf("create.upload", { action: "upload", groupId: 7 }), /^upload, community 7/);
});
