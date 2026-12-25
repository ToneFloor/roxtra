// What the helper promises on top of 0.8.0: reads side by side, writes in order, no call without an answer, no lost key secret.
// Runs the real programs in a throwaway folder; the browser is played by the test. Each test names the break that makes it fail.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";

const HELPER = "scripts", ORIGIN = `chrome-extension://${"a".repeat(32)}/`;
const dir = mkdtempSync(join(tmpdir(), "rx-helper-")), kids = new Set();
for (const f of ["mcp.mjs", "agent.mjs", "tools", "oc"]) cpSync(join(HELPER, f), join(dir, f), { recursive: true });
writeFileSync(join(dir, "native-host.json"), JSON.stringify({ name: "com.roxtra.roles", allowed_origins: [ORIGIN] }));
after(async () => { for (const p of kids) p.kill("SIGKILL"); await new Promise((r) => setTimeout(r, 50)); rmSync(dir, { recursive: true, force: true }); });

const run = (args) => { const p = spawn(process.execPath, args, { env: { ...process.env, ROXTRA_KEYS: join(dir, "keys.json") } }); kids.add(p); p.on("close", () => kids.delete(p)); return p; };
/** Messages one by one, whoever asks first. */
const inbox = () => { const q = [], waiting = []; return { put(m) { const w = waiting.shift(); if (w) w(m); else q.push(m); }, next: (ms = 4000) => q.length ? Promise.resolve(q.shift()) : new Promise((ok, no) => { const w = (m) => { clearTimeout(t); ok(m); }, t = setTimeout(() => { waiting.splice(waiting.indexOf(w), 1); no(new Error("nothing came")); }, ms); waiting.push(w); }), size: () => q.length }; };
function openHost() {
  const p = run([join(dir, "mcp.mjs"), "--native", ORIGIN]), box = inbox(); let buf = Buffer.alloc(0);
  p.stdout.on("data", (c) => { buf = Buffer.concat([buf, c]); while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) { const n = buf.readUInt32LE(0); box.put(JSON.parse(buf.toString("utf8", 4, 4 + n))); buf = buf.subarray(4 + n); } });
  return { p, ...box, send(o) { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); p.stdin.write(Buffer.concat([h, b])); } };
}
function openChat() {
  const p = run([join(dir, "mcp.mjs")]), box = inbox(); let text = "", n = 0;
  p.stdout.setEncoding("utf8").on("data", (c) => { text += c; for (let i; (i = text.indexOf("\n")) >= 0; text = text.slice(i + 1)) box.put(JSON.parse(text.slice(0, i))); });
  return { p, ...box, raw: (s) => p.stdin.write(s), call(name, args) { p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }) + "\n"); return n; } };
}
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));
const body = (r) => r.result.structuredContent;
let host, chat;
before(async () => { host = openHost(); host.send({ op: "hello" }); assert.equal((await host.next()).live, true); chat = openChat(); });
const answer = (rpc, data = {}) => host.send({ op: "rpc_result", id: rpc.id, ok: true, data });

// Break: one queue for all calls (0.8.0), or a write that does not wait.
test("reads run side by side and answer as they finish; a write waits for them and holds back what comes after", async () => {
  const a = chat.call("roxtra_group_info", { groupId: 1 }), b = chat.call("roxtra_wallet", { action: "balance" }), w = chat.call("roxtra_group_exile", { groupId: 1, userId: 2 }), c = chat.call("roxtra_group_exile", { groupId: 1, userId: 2, dryRun: true });
  const two = [await host.next(), await host.next()], of = (op) => two.find((x) => x.op === op);
  answer(of("eco.wallet")); assert.equal((await chat.next()).id, b, "the later read is answered first");
  await quiet(80); assert.equal(host.size(), 0, "the write waits");
  answer(of("group.info")); assert.equal((await chat.next()).id, a);
  const write = await host.next(); assert.equal(write.op, "group.exile"); assert.equal(write.params.dryRun, undefined);
  await quiet(80); assert.equal(host.size(), 0, "nothing passes a write");
  answer(write); assert.equal((await chat.next()).id, w); answer(await host.next()); assert.equal((await chat.next()).id, c);
});
test("tools/list and ping do not wait for a running call", async () => {
  const w = chat.call("roxtra_group_join", { groupId: 1 }), rpc = await host.next();
  chat.raw('{"jsonrpc":"2.0","id":"p","method":"ping"}\n'); assert.equal((await chat.next()).id, "p"); answer(rpc); assert.equal((await chat.next()).id, w);
});

// Break: answer with id null (0.8.0 did, above 65,536 characters), or read an id from inside the arguments.
test("a long call works; one over the limit is refused under its own id", async () => {
  const long = "x".repeat(300_000); chat.call("roxtra_group_info", { groupId: 1, fields: ["name"], [long.slice(0, 10)]: long }); assert.match(body(await chat.next()).error, /not allowed/, "read as a whole");
  const args = `"params":{"name":"x","id":7,"arguments":{"id":8,"s":"\\"id\\":9,${"y".repeat(17_000_000)}"}}`;
  chat.raw(`{"jsonrpc":"2.0","id":4711,${args}}\n`); let r = await chat.next(); assert.deepEqual([r.id, r.error.code], [4711, -32600]);
  chat.raw(`{"jsonrpc":"2.0",${args},"id":"last\\u0021"}\n`); r = await chat.next(); assert.equal(r.id, "last!");
  chat.raw('{"jsonrpc":"2.0","id":5,"method":"ping"}\n'); assert.equal((await chat.next()).id, 5, "the next line is read normally");
});
test("a call the browser cannot take is refused before it is sent", async () => {
  chat.call("roxtra_group_members", { groupId: 1, cursor: "ok", fields: Array.from({ length: 50 }, () => "é".repeat(10_000)) }); // 500,000 characters, 1,000,000 bytes and the rest
  const rpc = await host.next(); answer(rpc); await chat.next();
  chat.call("roxtra_roblox_fetch", { url: "https://x.roblox.com/", method: "POST", body: { s: "z".repeat(1_100_000) } });
  const r = body(await chat.next()); assert.equal(r.code, "too_large"); assert.match(r.error, /Nothing was sent/); assert.equal(host.size(), 0);
});

// Break: append without a lock (0.8.0 lost 67 of 200 keys), or find a damaged file only after the key exists.
test("chats that save keys at the same time lose none", async () => {
  const file = join(dir, "many.json"), code = `import { saveKey } from ${JSON.stringify(pathToFileURL(join(dir, "oc", "keys.mjs")).href)}; for (let i = 0; i < 40; i++) await saveKey(${JSON.stringify(file)}, { name: process.argv[1] + i }, { apikeySecret: "s" });`;
  const codes = await Promise.all(["a", "b", "c"].map((n) => new Promise((r) => run(["--input-type=module", "-e", code, n]).on("close", r))));
  assert.deepEqual(codes, [0, 0, 0]);
  assert.equal(new Set(JSON.parse(readFileSync(file, "utf8")).keys.map((k) => k.name)).size, 120); assert.ok(!existsSync(file + ".lock"));
});
test("a keys file that cannot take a key stops the call before a key is made", async () => {
  const file = join(dir, "damaged.json"); writeFileSync(file, '{"keys": [');
  chat.call("roxtra_apikey_create", { name: "k", savePath: file });
  const r = body(await chat.next()); assert.equal(r.code, "bad_file"); assert.match(r.error, /No key was created/); assert.equal(host.size(), 0); assert.equal(readFileSync(file, "utf8"), '{"keys": [');
  const good = join(dir, "sub", "keys.json"); chat.call("roxtra_apikey_create", { name: "k", savePath: good, groupId: 3 });
  answer(await host.next(), { cloudAuthInfo: { id: "k1" }, apikeySecret: "SECRET" });
  const saved = await chat.next(); assert.deepEqual(body(saved), { apiKeyId: "k1", savedTo: good, savedCount: 1 }); assert.ok(!JSON.stringify(saved).includes("SECRET"));
  assert.deepEqual([JSON.parse(readFileSync(good, "utf8")).keys[0].apikeySecret, JSON.parse(readFileSync(good, "utf8")).keys[0].creatorType], ["SECRET", "Group"]);
});

// Break: "not connected" for a call that was already on its way.
test("when the browser goes away in the middle of a call the chat hears that it may have run, and the next call finds the new browser", async () => {
  const w = chat.call("roxtra_group_exile", { groupId: 1, userId: 2 }); await host.next();
  host.p.kill("SIGKILL");
  const r = await chat.next(); assert.equal(r.id, w); assert.equal(body(r).code, "aborted"); assert.match(body(r).error, /may still have run/);
  chat.call("roxtra_group_info", { groupId: 1 }); assert.equal(body(await chat.next()).code, "not_connected", "nothing was sent this time");
  host = openHost(); host.send({ op: "hello" }); await host.next();
  chat.call("roxtra_group_info", { groupId: 1 }); answer(await host.next(), { id: 1 }); assert.equal(body(await chat.next()).id, 1);
  chat.call("roxtra_group_exile", { groupId: 1, userId: 2 }); await host.next(); host.send({ op: "disconnect" });
  const d = body(await chat.next()); assert.equal(d.code, "aborted"); assert.match(d.error, /may still have run/); await host.next();
});

// The contract: names, texts and schemas as 0.8.0 had them. Role creation gained one optional argument (PLAN, decision 27), switching a paid private server on says that it needs the price, and a trade with a bundle that its value is not known (DECISIONS 59). roxtra_live is new, and publish names it.
test("tools/list is 0.8.0's, byte for byte", async () => {
  const list = async (file) => { const p = run([file]); let out = ""; p.stdout.on("data", (c) => { out += c; }); p.stdin.end('{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n'); await new Promise((r) => p.on("close", r)); return out; };
  const now = await list(join(dir, "mcp.mjs")), was = readFileSync("test/fixtures/tools-0.8.0.txt", "utf8");
  const { DEFS: [added] } = await import("../../scripts/tools/live.mjs");
  assert.equal(now.replace(JSON.stringify(added.tool) + ",", "").replace("; a private test build can be played with roxtra_live)", ")").replace(',"expectedPrice":{"type":"integer","minimum":0,"maximum":100000000}},"additionalProperties":false,"required":["groupId","name","rank"]', '},"additionalProperties":false,"required":["groupId","name","rank"]').replace("; turning a paid one on needs expectedPrice = its monthly price)", ")").replace("; totalValue null = unknown, as for any bundle)", ")"), was); assert.ok(was.length > 90_000);
});
// What the installer copies: nothing outside these folders, nothing from npm but tweetnacl.
test("the helper imports only its own files, Node and tweetnacl", () => {
  const files = ["mcp.mjs", "agent.mjs", ...["tools", "oc"].flatMap((d) => readdirSync(join(HELPER, d)).filter((f) => f.endsWith(".mjs")).map((f) => join(d, f)))];
  for (const f of files) for (const [, a, b, from = a ?? b] of readFileSync(join(HELPER, f), "utf8").matchAll(/^(?:import|export) .*from "([^"]+)"|import\("([^"]+)"\)/gm))
    assert.ok(from.startsWith("node:") || from === "tweetnacl" || files.includes(join(f, "..", from)), `${f}: ${from}`);
});
