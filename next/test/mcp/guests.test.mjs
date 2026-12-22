// The owner's command that shares an account (helper/guests.mjs), in throwaway home folders, and how a guest's cut connection reaches the browser.
// No SSH server, no network. The real SSH run is a workflow of its own. Each test names the break that makes it fail.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { checkKey, run } from "../../src/features/mcp/helper/guests.mjs";
import { OPEN, SWITCHES } from "../../src/features/mcp/helper/tools/guest.mjs";

const dirs = [], kids = []; after(() => { for (const k of kids) k.kill("SIGKILL"); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const blob = (type, fill) => { const t = Buffer.from(type), n = Buffer.alloc(4); n.writeUInt32BE(t.length); const k = Buffer.alloc(36, fill); k.writeUInt32BE(32); return Buffer.concat([n, t, k]).toString("base64"); };
const KEY = `ssh-ed25519 ${blob("ssh-ed25519", 7)}`, KEY2 = `ssh-ed25519 ${blob("ssh-ed25519", 8)}`;
const SIGNED = { ok: true, data: { id: 77, name: "Shared" } };
/** A pretend server: `answers` are typed one after the other. */
function world(o = {}) {
  const home = mkdtempSync(join(tmpdir(), "rx-owner-")), here = join(home, "MCP"); dirs.push(home); mkdirSync(here); if (!o.bare) writeFileSync(join(here, "native-host.json"), "{}");
  const said = [], cuts = [], answers = [...(o.answers ?? ["yes"])];
  const w = { home, here, node: "/usr/bin/node", platform: "linux", uid: undefined, user: "me", env: {}, said, cuts, say: (t) => said.push(t), ask: async (q) => { said.push(q); return answers.shift() ?? ""; },
    call: async (op) => op === "users.get" ? SIGNED : { ok: false, code: "not_connected" }, sshd: async () => true, cut: (n) => { cuts.push(n); return 1; }, ...o };
  const keys = join(home, ".ssh", "authorized_keys");
  return { w, keys: () => existsSync(keys) ? readFileSync(keys, "utf8") : null, setKeys: (t) => { mkdirSync(join(home, ".ssh"), { recursive: true }); writeFileSync(keys, t); },
    guests: () => existsSync(join(here, "guests.json")) ? JSON.parse(readFileSync(join(here, "guests.json"), "utf8")).guests : null, text: () => said.join("") };
}
const ADD = ["add", "partner", "--key", `${KEY} them@home`, "--host", "server.example"];
const LINE = (w, key = KEY) => { const p = join(w.here, "mcp.mjs"), q = /^[\w/.:@+-]+$/.test(p) ? p : `'${p}'`; return `restrict,command="/usr/bin/env -i /usr/bin/node ${q} --guest partner" ${key} roxtra-guest:partner`; };
// Windows paths hold a backslash, which add refuses: there the folder is given with slashes.
const slash = (x) => { x.w.here = x.w.here.replaceAll("\\", "/"); return x; };

// Break: write the key before the limits, keep options or the comment, or turn something on by default.
test("add: one restricted line, nothing on, and only after a typed yes", async () => {
  const x = slash(world()); x.setKeys("ssh-rsa AAAAowner me@laptop");
  await run(ADD, x.w);
  assert.equal(x.keys(), `ssh-rsa AAAAowner me@laptop\n${LINE(x.w)}\n`); assert.deepEqual(x.guests(), [{ name: "partner", account: 77, robuxPerDay: 0, allow: [] }]);
  assert.equal(readFileSync(join(x.w.home, ".ssh/authorized_keys.before-roxtra"), "utf8"), "ssh-rsa AAAAowner me@laptop");
  assert.match(x.text(), /Shared \(77\)/); assert.match(x.text(), /no Robux/); for (const k of Object.keys(SWITCHES)) assert.match(x.text(), new RegExp(`Off .*${k}`)); for (const k of Object.keys(OPEN)) assert.ok(x.text().slice(0, x.text().indexOf('Type "yes"')).includes(k), k);
  const block = JSON.parse(/\{\n[\s\S]*?\n\}\n/.exec(x.text())[0]).mcpServers["roxtra-shared"];
  assert.equal(block.command, "ssh"); assert.equal(block.args.at(-1), "me@server.example"); assert.ok(block.args.includes("-T")); assert.ok(!block.args.some((a) => /["'\\$ ]/.test(a)), "the same on every system");
  for (const answers of [["no"], ["y"], [""], []]) { const y = slash(world({ answers })); y.setKeys("x\n"); await assert.rejects(run(ADD, y.w), /Not shared/); assert.equal(y.keys(), "x\n"); assert.equal(y.guests(), null); }
});
test("add twice: one line, the new limits, the old connections cut; other lines stay as they are", async () => {
  const x = slash(world({ answers: ["yes", "yes", "yes"] })); x.setKeys("# mine\n\nssh-rsa AAAAowner me\n"); await run(ADD, x.w); const once = x.keys();
  await run(ADD, x.w); assert.equal(x.keys(), once); assert.equal(x.guests().length, 1); assert.deepEqual(x.w.cuts, ["partner"]);
  await run(["add", "partner", "--key", KEY2, "--host", "server.example", "--allow", "trades, selling", "--robux", "500", "--port", "2222"], x.w);
  assert.deepEqual(x.guests(), [{ name: "partner", account: 77, robuxPerDay: 500, allow: ["trades", "selling"] }]); assert.equal(x.keys(), `# mine\n\nssh-rsa AAAAowner me\n${LINE(x.w, KEY2)}\n`);
  assert.match(x.text(), /up to 500 Robux a day/); assert.match(x.text(), /-p 2222/); assert.ok(x.text().includes(SWITCHES.trades));
  await run(["remove", "partner"], x.w); assert.equal(x.keys(), "# mine\n\nssh-rsa AAAAowner me\n"); assert.deepEqual(x.guests(), []); assert.equal(x.w.cuts.length, 3); assert.match(x.text(), /no access any more/);
  await run(["remove", "partner"], { ...x.w, cut: () => 0 }); assert.match(x.text(), /There is no guest/);
});
test("add asks for what is missing", async () => {
  const x = slash(world({ answers: ["partner", KEY, "", "yes"], env: { SSH_CONNECTION: "198.51.100.9 50000 203.0.113.5 2200" } }));
  await run(["add"], x.w); assert.equal(x.keys(), LINE(x.w) + "\n"); assert.match(x.text(), /me@203\.0\.113\.5/); assert.match(x.text(), /"2200"/);
});
// Break: take the key as it comes.
test("keys with options, a line break, a private key or half a key are refused", async () => {
  assert.equal(checkKey(`  ${KEY} a comment  `), KEY);
  for (const [bad, why] of [[`command="sh" ${KEY}`, /start with its type/], [`no-pty,${KEY}`, /start with its type/], [`${KEY}\nssh-rsa AAAA`, /one line/], [`${KEY}\r${KEY2}`, /one line/], ["", /start with its type/], [KEY.toUpperCase(), /start with its type/],
    ["-----BEGIN OPENSSH PRIVATE KEY-----\nabc", /PRIVATE key/], [KEY.slice(0, 40), /not complete/], [`ssh-rsa ${blob("ssh-ed25519", 1)}`, /not complete/], [`ssh-ed25519 ${blob("ssh-ed25519", 7)}"x`, /not complete/], [`ssh-ed25519-cert-v01@openssh.com ${blob("x", 1)}`, /start with its type/]]) {
    assert.throws(() => checkKey(bad), why, bad); const x = slash(world()); x.setKeys("x\n"); await assert.rejects(run(["add", "partner", "--key", bad, "--host", "h"], x.w), why); assert.equal(x.keys(), "x\n"); assert.equal(x.guests(), null);
  }
});
// Break: add a second line for a key that has a shell already: SSH takes the first line it finds.
test("a key that can already sign in is refused", async () => {
  for (const file of ["authorized_keys", "authorized_keys2"]) { const x = slash(world()); x.setKeys(""); writeFileSync(join(x.w.home, ".ssh", file), `from="10.*" ${KEY} old\n`); await assert.rejects(run(ADD, x.w), /already sign in/); assert.equal(x.guests(), null); }
  // the same key written another way: too many "=", none, or a number in it with zeros in front
  const rsa = (zeros) => { const part = (b) => { const n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); }; return `ssh-rsa ${Buffer.concat([part(Buffer.from("ssh-rsa")), part(Buffer.from([...Array(zeros).fill(0), 1, 0, 1])), part(Buffer.alloc(256, 9))]).toString("base64")}`; };
  for (const [had, given] of [[KEY, `${KEY}=`], [KEY, `${KEY}==`], [rsa(0), rsa(3)], [rsa(0), rsa(0).replace(/=+$/, "")], [rsa(0).replace(/=+$/, ""), rsa(0)]]) {
    const x = slash(world()); x.setKeys(`${had} old\n`); await assert.rejects(run(["add", "partner", "--key", given, "--host", "server.example"], x.w), /already sign in/, given.slice(-12)); assert.equal(x.guests(), null);
  }
  const x = slash(world({ answers: ["yes", "yes"] })); await run([...ADD.slice(0, 3), `${KEY}==`, ...ADD.slice(4)], x.w); assert.equal(x.keys(), LINE(x.w) + "\n", "stored the way SSH writes it"); await assert.rejects(run(["add", "second", ...ADD.slice(2)], x.w), /already sign in/);
});
test("each missing step has its own words, and nothing changes", async () => {
  const off = (r, list = { ok: true, data: {} }) => ({ call: async (op) => op === "users.get" ? r : list });
  for (const [o, why, args] of [[{ bare: true }, /not installed in this folder/], [{ uid: 0 }, /You are root/], [{ uid: 1 << 28 }, /another user/], [{ platform: "win32" }, /Linux or macOS/], [{ sshd: async () => false }, /openssh-server/],
    [off({ ok: false, code: "not_connected" }), /Connect MCP/], [off({ ok: false, code: "http_error", error: "Roblox answered 401." }), /not signed in/], [off({ ok: false, code: "locked" }), /locked/], [off({ ok: false, code: "aborted" }, { ok: true, data: { pendingRecovery: true } }), /locked/],
    [{}, /not to 5/, [...ADD, "--account", "5"]], [{}, /There is no "all"/, [...ADD, "--allow", "all"]], [{}, /whole number/, [...ADD, "--robux", "-5"]], [{}, /small letters/, ["add", "Part ner"]], [{}, /small letters/, ["add", 'x" ssh']], [{}, /not an address/, [...ADD.slice(0, 4), "--host", "-oProxyCommand=x"]],
    [{}, /don't know/, [...ADD, "--yes"]], [{}, /needs one value/, ["add", "x", "--key"]], [{}, /don't know/, ["list", "x"]], [{}, /Whose access/, ["remove"]]]) {
    const x = slash(world(o)); x.setKeys("x\n"); await assert.rejects(run(args ?? ADD, x.w), why, String(why)); assert.equal(x.keys(), "x\n"); assert.equal(x.guests(), null);
  }
});
test("list shows what is on and what they did; a damaged list still lets you remove", async () => {
  const x = slash(world({ answers: ["yes"] })); await run(["list"], x.w); assert.match(x.text(), /Nobody has access/);
  await run([...ADD, "--allow", "kicking"], x.w);
  await run(["list"], { ...x.w, call: async () => ({ ok: true, data: { robuxSpentToday: 3 } }) }); assert.match(x.text(), /on: {2}kicking\n {2}off: trades, payouts/); assert.match(x.text(), /3 spent today/); assert.match(x.text(), /changed nothing yet/); assert.match(x.text(), /can use the account now/);
  const log = join(x.w.here, "guest-partner.log"), at = (i) => new Date(1e12 + i * 1e3).toISOString();
  writeFileSync(log, [...Array.from({ length: 12 }, (_, i) => [{ t: at(i), id: `i${i}`, tool: "roxtra_group_exile", args: { groupId: 7, userId: 100 + i }, result: "started" }, { t: at(i), id: `i${i}`, tool: "roxtra_group_exile", result: "ok" }]).flat(),
    { t: at(20), tool: "roxtra_trades", args: { action: "send" }, result: "refused", why: "The owner has not turned on: trades." }, { t: at(21), id: "cut", tool: "roxtra_group_exile", args: { userId: 200 }, result: "started" }].map((e) => JSON.stringify(e)).join("\n") + "\n");
  x.w.said.length = 0; await run(["list"], x.w); const rows = x.text().split("\n").filter((l) => l.includes("roxtra_")); assert.equal(rows.length, 10);
  assert.match(rows[0], /"userId":200.*no end/); assert.match(rows[1], /roxtra_trades.*refused: The owner has not turned on/); assert.match(rows[2], /"userId":111\} {2}ok/); assert.ok(x.text().includes(log)); assert.match(x.text(), /not connected now. As soon as it connects again, these people can use/);
  assert.match(x.text(), /partner: account 77/); x.w.said.length = 0; await run(["remove", "partner"], x.w); assert.ok(x.text().includes(`stays in ${log}`)); assert.ok(existsSync(log)); await run([...ADD, "--allow", "kicking"], { ...x.w, ask: async () => "yes" });
  writeFileSync(join(x.w.here, "guests.json"), "{"); await assert.rejects(run(["list"], x.w), /damaged/); await assert.rejects(run(["remove", "partner"], x.w), /key is removed/); assert.equal(x.keys(), "");
});

// Break: say nothing: after Disconnect and Connect the old guests work again, and the owner thinks they are gone.
const HOST = async (o, run) => {
  const dir = mkdtempSync(join(tmpdir(), "rx-host-")), ORIGIN = `chrome-extension://${"a".repeat(32)}/`; dirs.push(dir); cpSync("next/src/features/mcp/helper", dir, { recursive: true });
  writeFileSync(join(dir, "native-host.json"), JSON.stringify({ name: "com.roxtra.roles", allowed_origins: [ORIGIN] })); if (o) writeFileSync(join(dir, "guests.json"), o, { mode: 0o600 });
  const p = spawn(process.execPath, [join(dir, "mcp.mjs"), "--native", ORIGIN]); kids.push(p); let buf = Buffer.alloc(0); const got = [];
  p.stdout.on("data", (c) => { buf = Buffer.concat([buf, c]); while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) { const n = buf.readUInt32LE(0); got.push(JSON.parse(buf.subarray(4, 4 + n))); buf = buf.subarray(4 + n); } });
  await run(async (op) => { const b = Buffer.from(JSON.stringify({ op, reqId: op })), h = Buffer.alloc(4); h.writeUInt32LE(b.length); p.stdin.write(Buffer.concat([h, b])); for (let i = 0; i < 1000; i++) { const m = got.find((x) => x.reqId === op); if (m) return m; await new Promise((r) => setTimeout(r, 10)); } throw new Error(op); }); p.kill("SIGKILL");
};
test("the browser is told who still has access, on connect, on status and on disconnect", async () => {
  await HOST(JSON.stringify({ guests: [{ name: "partner", account: 77, robuxPerDay: 0, allow: [] }] }), async (send) => { for (const op of ["hello", "status", "disconnect"]) { const r = await send(op); assert.equal(r.ok, true); assert.deepEqual(r.guests, ["partner"], op); } });
  for (const none of [null, '{"guests":[]}', "{"]) await HOST(none, async (send) => assert.deepEqual(await send("hello"), { ok: true, connected: true, hasReport: false, takenAt: null, live: true, reqId: "hello" }, "nothing is added without guests"));
});
// Break: leave the browser working for a guest whose connection is cut, or do the same to the owner's own chats (they finish today).
test("the helper's host tells the browser when a guest is cut off, and only then", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rx-host-")), ORIGIN = `chrome-extension://${"a".repeat(32)}/`; dirs.push(dir); cpSync("next/src/features/mcp/helper", dir, { recursive: true });
  writeFileSync(join(dir, "native-host.json"), JSON.stringify({ name: "com.roxtra.roles", allowed_origins: [ORIGIN] }));
  const p = spawn(process.execPath, [join(dir, "mcp.mjs"), "--native", ORIGIN]); kids.push(p);
  let buf = Buffer.alloc(0); const got = []; p.stdout.on("data", (c) => { buf = Buffer.concat([buf, c]); while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) { const n = buf.readUInt32LE(0); got.push(JSON.parse(buf.subarray(4, 4 + n))); buf = buf.subarray(4 + n); } });
  const send = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); p.stdin.write(Buffer.concat([h, b])); };
  const until = async (fn) => { for (let i = 0; i < 500; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 10)); } throw new Error("nothing came"); };
  send({ op: "hello" }); await until(() => got.find((m) => m.live)); const { readdirSync } = await import("node:fs"), root = join(dir, "roxtra-mcp"), b = JSON.parse(readFileSync(join(root, readdirSync(root)[0], "bridge.json"), "utf8"));
  const cut = async (id, op) => { const s = net.connect(b.pipe); s.on("error", () => {}); s.write(JSON.stringify({ id, token: b.token, op, params: {} }) + "\n"); await until(() => got.find((m) => m.id === id)); s.destroy(); };
  await cut("owner-1", "group.info"); await cut("guest-1", "guest");
  assert.deepEqual((await until(() => got.find((m) => m.op === "guest.gone"))).params, { id: "guest-1" }); assert.equal(got.filter((m) => m.op === "guest.gone").length, 1);
});
test("mcp.mjs --guest takes one name and nothing else", () => {
  const at = "next/src/features/mcp/helper/mcp.mjs", go = (args, env = {}) => spawnSync(process.execPath, [at, ...args], { input: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"roxtra_group_info","arguments":{"groupId":1}}}\n', encoding: "utf8", env: { ...process.env, ...env } });
  for (const args of [["--guest"], ["--guest", "a", "b"], ["--guest", ""], ["--guest", "a", "--native"], ["--Guest", "a"]]) assert.equal(go(args).status, 2, args.join(" "));
  const r = go(["--guest", "nobody"], { SSH_ORIGINAL_COMMAND: "mcp.mjs", ROXTRA_GUEST: "x" }).stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(r[0].result.tools, []); assert.equal(r[1].result.structuredContent.code, "forbidden");
});
