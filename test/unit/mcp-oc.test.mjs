// Node side of the full-control MCP tools: local file checks (scripts/oc/file.mjs), saved Open Cloud keys and requests
// (scripts/oc/request.mjs), and chunked file staging through a real mcp.mjs and native host. Throwaway files; no network.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { inspectFile } from "../../scripts/oc/file.mjs";
import { loadKeys, ocRequest, pickKey } from "../../scripts/oc/request.mjs";

const dir = mkdtempSync(join(tmpdir(), "rx-oc-"));
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
const png = (w, h, extra = 0) => {
  const b = Buffer.alloc(33 + extra);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write("IHDR", 12, "latin1"); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
};
const file = (name, bytes) => { const p = join(dir, name); writeFileSync(p, bytes); return p; };

test("inspectFile: clothing template size, image limits, types, sizes and hash", async () => {
  const shirt = file("shirt.png", png(585, 559));
  const info = await inspectFile(shirt, "Shirt");
  assert.deepEqual([info.width, info.height, info.mime, info.size], [585, 559, "image/png", 33]);
  assert.equal(info.sha256, createHash("sha256").update(png(585, 559)).digest("hex"));
  await assert.rejects(inspectFile(file("small.png", png(100, 100)), "Shirt"), (e) => e.code === "bad_file" && /585x559/.test(e.message));
  await assert.rejects(inspectFile(file("huge.png", png(9000, 10)), "Image"), /8000x8000/);
  assert.match((await inspectFile(file("tee.png", png(512, 300)), "Tshirt")).warnings[0], /square/);
  await assert.rejects(inspectFile(file("song.exe", Buffer.from("x")), "Audio"), (e) => e.code === "bad_file" && /mp3/.test(e.message));
  await assert.rejects(inspectFile(file("fake.png", Buffer.from("not a png at all, really not")), "Image"), /not a readable PNG/);
  await assert.rejects(inspectFile(file("big.mp3", Buffer.alloc(11)), { exts: ["mp3"], max: 10 }), (e) => e.code === "file_too_large");
  await assert.rejects(inspectFile(join(dir, "missing.png"), "Image"), /No file/);
  // JPEG: SOI, an APP0 segment, then SOF0 with height 559 and width 585
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x2f, 0x02, 0x49, 0, 0, 0, 0, 0, 0]);
  const j = await inspectFile(file("pants.jpg", jpg), "Pants");
  assert.deepEqual([j.width, j.height], [585, 559]);
});

const keysFile = join(dir, "keys.json");
writeFileSync(keysFile, JSON.stringify({ keys: [
  { creatorType: "Group", creatorId: 7, cloudAuthInfo: { id: "k-group", scopes: [{ scopeType: "universe-datastores.objects", targetParts: ["123"], operations: ["read"] }] }, apikeySecret: "SECRET-G" },
  { name: "mine", cloudAuthInfo: { id: "k-user", scopes: [{ scopeType: "asset", targetParts: ["*"], operations: ["read", "write"] }] }, apikeySecret: "SECRET-U" },
] }));

test("pickKey: by id, by creator and scope; a missing scope names the exact roxtra_apikey_update call", () => {
  assert.equal(loadKeys(keysFile).length, 2);
  assert.equal(pickKey({ apiKeyId: "k-user" }, keysFile).id, "k-user");
  assert.equal(pickKey({ groupId: 7, scope: "universe-datastores.objects", op: "read", target: 123 }, keysFile).id, "k-group");
  assert.equal(pickKey({ scope: "asset", op: "write" }, keysFile).id, "k-user");
  assert.throws(() => pickKey({ groupId: 7, scope: "universe-datastores.objects", op: "write", target: 123 }, keysFile),
    (e) => e.code === "no_key" && e.message.includes('roxtra_apikey_update {"apiKeyId":"k-group","scopes":[{"scopeType":"universe-datastores.objects","targetParts":["123"],"operations":["write"]}],"scopeMode":"merge"}'));
  assert.throws(() => pickKey({ apiKeyId: "nope" }, keysFile), (e) => e.code === "no_key");
  // keys of two accounts: never act as whichever was saved first
  const two = join(dir, "two.json"), k = (id, creatorId) => ({ name: id, creatorType: "User", creatorId, cloudAuthInfo: { id, scopes: [{ scopeType: "asset", targetParts: ["*"], operations: ["write"] }] }, apikeySecret: "SECRET-" + id });
  writeFileSync(two, JSON.stringify({ keys: [k("a1", 1), k("b2", 2)] }));
  assert.throws(() => pickKey({ scope: "asset", op: "write" }, two), (e) => e.code === "pick_key" && /a1 \(a1, user 1\); b2 \(b2, user 2\)/.test(e.message) && !/SECRET/.test(e.message));
  assert.equal(pickKey({ apiKeyId: "b2", scope: "asset", op: "write" }, two).id, "b2");
  writeFileSync(two, JSON.stringify({ keys: [k("a1"), k("b2")] }));
  assert.throws(() => pickKey({ scope: "asset", op: "write" }, two), (e) => e.code === "pick_key", "owners unknown: still no guess");
  writeFileSync(two, JSON.stringify({ keys: [k("a1", 1), k("a2", 1)] }));
  assert.equal(pickKey({ scope: "asset", op: "write" }, two).id, "a1", "two keys of one account: the first that fits");
  assert.deepEqual(loadKeys(join(dir, "none.json")), []);
});

test("ocRequest: key header, JSON body, retry on 429, and errors that never carry the secret", async () => {
  const key = pickKey({ apiKeyId: "k-group" }, keysFile), seen = [];
  let n = 0;
  const f = async (url, init) => {
    seen.push({ url, init });
    if (++n === 1) return new Response("", { status: 429, headers: { "retry-after": "0" } });
    return new Response(JSON.stringify({ ok: 1 }), { status: 200 });
  };
  const r = await ocRequest(key, { method: "POST", path: "/x/v1/y", query: { a: 1, b: undefined }, body: { z: 2 } }, f);
  assert.deepEqual(r.data, { ok: 1 });
  assert.equal(seen.length, 2, "429 retried once");
  assert.equal(seen[1].url, "https://apis.roblox.com/x/v1/y?a=1");
  assert.equal(seen[1].init.headers["x-api-key"], "SECRET-G");
  assert.equal(seen[1].init.body, '{"z":2}');
  const deny = async () => new Response(JSON.stringify({ message: "Insufficient scope" }), { status: 403 });
  await assert.rejects(ocRequest(key, { path: "/datastores", scope: "universe-datastores.objects", op: "write", target: 123 }, deny),
    (e) => e.code === "missing_scope" && /roxtra_apikey_update/.test(e.message) && !JSON.stringify({ m: e.message, d: e.details }).includes("SECRET"));
  await assert.rejects(ocRequest(key, { path: "/x" }, async () => new Response("", { status: 401 })), (e) => e.code === "key_rejected");
  await assert.rejects(ocRequest(key, { url: "https://evil.example/x" }, f), (e) => e.code === "bad_url");
  for (const path of ["/cloud/v2/universes/5/../6", "/cloud/v2/x/%2e%2E/y"]) await assert.rejects(ocRequest(key, { path }, f), (e) => e.code === "bad_request");
  // a GET is retried after a 5xx, except one that reserves or changes something
  let gets = 0;
  const down = async () => { gets++; return new Response("", { status: 503, headers: { "retry-after": "0.01" } }); };
  await assert.rejects(ocRequest(key, { path: "/x", once: true }, down), (e) => e.code === "http_error"); assert.equal(gets, 1);
  await assert.rejects(ocRequest(key, { path: "/x" }, down)); assert.equal(gets, 4);
});

test("mcp.mjs stages a local file in chunks before the op and hands the worker a descriptor", async () => {
  const d = mkdtempSync(join(tmpdir(), "rx-stage-"));
  let host = null;
  let hostClosed = null;
  try {
    for (const f of ["mcp.mjs", "agent.mjs"]) copyFileSync(join("scripts", f), join(d, f));
    for (const f of ["tools", "oc"]) cpSync(join("scripts", f), join(d, f), { recursive: true });
    // A test-only tool with a file argument stands in for the area tools.
    writeFileSync(join(d, "tools", "create.mjs"), `import { live, local, obj, action, FILE, STR } from "./shared.mjs";
export const DEFS = [live("roxtra_test_upload", "create.test_upload", "t", obj({ action: action("upload"), file: FILE, assetType: STR }, ["action"])),
  local("roxtra_test_throw", async () => { throw Object.assign(new Error("No saved key."), { code: "no_key", details: { a: 1 } }); }, "t", obj({}))];
export const UNTRUSTED = []; export const HELP = [];`);
    const ORIGIN = `chrome-extension://${"a".repeat(32)}/`;
    writeFileSync(join(d, "native-host.json"), JSON.stringify({ name: "com.roxtra.roles", type: "stdio", path: "x.cmd", allowed_origins: [ORIGIN] }));
    const bytes = Buffer.concat([png(585, 559), Buffer.alloc(1_100_000, 3)]), src = file("stage.png", bytes);

    host = spawn(process.execPath, [join(d, "mcp.mjs"), "--native", ORIGIN]);
    hostClosed = new Promise((r) => host.once("close", r));
    let buf = Buffer.alloc(0);
    const frames = [];
    let wake = null;
    host.stdout.on("data", (c) => {
      buf = Buffer.concat([buf, c]);
      while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) { const n = buf.readUInt32LE(0); frames.push(JSON.parse(buf.subarray(4, 4 + n))); buf = buf.subarray(4 + n); }
      if (frames.length && wake) { const w = wake; wake = null; w(); }
    });
    const next = () => new Promise((res) => { if (frames.length) return res(frames.shift()); wake = () => res(frames.shift()); });
    const send = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); host.stdin.write(Buffer.concat([h, b])); };
    send({ op: "hello" });
    assert.equal((await next()).live, true);
    const server = spawn(process.execPath, [join(d, "mcp.mjs")]);
    let out = "";
    server.stdout.on("data", (c) => { out += c; });
    server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "roxtra_test_upload", arguments: { action: "upload", file: src, assetType: "Shirt" } } }) + "\n");
    const chunks = [];
    for (;;) {
      const m = await next();
      if (m.op === "file.chunk") { chunks.push(m.params); send({ op: "rpc_result", id: m.id, ok: true, data: {} }); continue; }
      assert.equal(m.op, "create.test_upload");
      assert.equal(chunks.length, 3, "1.1 MB goes in three 512 KiB chunks");
      assert.ok(chunks.every((c) => c.fileId === m.params.file.fileId && c.count === 3));
      assert.deepEqual(Buffer.concat(chunks.map((c) => Buffer.from(c.data, "base64"))), bytes);
      assert.equal(m.params.file.sha256, createHash("sha256").update(bytes).digest("hex"));
      assert.deepEqual([m.params.file.width, m.params.file.height, m.params.file.size], [585, 559, bytes.length]);
      send({ op: "rpc_result", id: m.id, ok: true, data: { jobId: "j1" } });
      break;
    }
    server.stdin.end();
    await new Promise((r) => server.on("close", r));
    assert.equal(JSON.parse(out.trim()).result.structuredContent.jobId, "j1");
    // A node-side tool that throws answers one flat failure with its code (fails if the error and code swap or nest).
    const t = spawnSync(process.execPath, [join(d, "mcp.mjs")], { input: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "roxtra_test_throw", arguments: {} } }) + "\n", encoding: "utf8" });
    const res = JSON.parse(t.stdout.trim()).result;
    assert.equal(res.isError, true);
    assert.deepEqual(res.structuredContent, { ok: false, error: "No saved key.", code: "no_key", details: { a: 1 } });
    const logged = await next();
    assert.deepEqual([logged.op, logged.params], ["meta.log", { tool: "roxtra_test_throw", result: "error", code: "no_key", ms: logged.params.ms }], "the node-side call is reported to the worker log");
  } finally {
    if (host) { host.stdin.end(); host.kill(); await hostClosed; }
    rmSync(d, { recursive: true, force: true, maxRetries: 5 });
  }
});
