// Sharing an account over a real SSH server. By hand, and only on a throwaway Linux computer: it changes ~/.ssh and installs the helper for this user.
//   needs: sshd on port 22 that takes NODE_OPTIONS from clients (AcceptEnv NODE_OPTIONS: worse than any default), npm ci
//   node next/test/mcp/ssh.check.mjs --throwaway
// The guest and the browser are made up. Every "refused" has a control: the same thing with an ordinary key works, so the check itself is good.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir, tmpdir, userInfo } from "node:os";
import { join } from "node:path";

if (process.platform !== "linux" || process.argv[2] !== "--throwaway") { console.error("Only for a throwaway Linux computer: add --throwaway."); process.exit(2); }
const dir = mkdtempSync(join(tmpdir(), "rx-ssh-")), ssh = join(homedir(), ".ssh"), MCP = join(homedir(), ".local/share/Roxtra/MCP"), ID = "a".repeat(32), kids = [];
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: "utf8", timeout: 20_000, ...o });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 10_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error("never: " + what); await wait(20); } };
const done = (t) => console.log("ok  " + t);

mkdirSync(ssh, { recursive: true, mode: 0o700 }); chmodSync(homedir(), 0o755);
for (const k of ["guest", "owner"]) assert.equal(run("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", join(dir, k)]).status, 0);
appendFileSync(join(ssh, "authorized_keys"), readFileSync(join(dir, "owner.pub"), "utf8"), { mode: 0o600 });
const install = run(process.execPath, ["next/src/features/mcp/helper/install-mcp.mjs", ID]); assert.equal(install.status, 0, install.stderr);

// a pretend browser on the helper's native port
const host = spawn(join(MCP, "roles.sh"), [`chrome-extension://${ID}/`], { stdio: ["pipe", "pipe", "inherit"] }); kids.push(host);
const got = []; let buf = Buffer.alloc(0), hold = false;
const say = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); host.stdin.write(Buffer.concat([h, b])); };
host.stdout.on("data", (c) => {
  buf = Buffer.concat([buf, c]);
  while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
    const n = buf.readUInt32LE(0), m = JSON.parse(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n); got.push(m);
    if (m.type === "rpc" && m.op !== "guest.gone" && !(hold && m.op === "guest")) say({ op: "rpc_result", id: m.id, ok: true, data: m.op === "users.get" ? { id: 77, name: "MadeUp" } : { echo: m.params } });
  }
});
say({ op: "hello" }); await until("the helper connects", () => got.some((m) => m.live));

/** Not spawnSync: the pretend browser in this process must be able to answer meanwhile. */
const owner = (args, input = "") => new Promise((ok) => { const p = spawn(process.execPath, [join(MCP, "guests.mjs"), ...args]), r = { stdout: "", stderr: "" }; p.stdout.on("data", (c) => { r.stdout += c; }); p.stderr.on("data", (c) => { r.stderr += c; }); p.on("close", (status) => ok({ ...r, status })); p.stdin.end(input); });
const add = await owner(["add", "made-up", "--host", "localhost"], readFileSync(join(dir, "guest.pub"), "utf8").trim() + "\nyes\n"); assert.equal(add.status, 0, add.stderr + add.stdout);
const block = JSON.parse(/\{\n[\s\S]*?\n\}\n/.exec(add.stdout)[0]).mcpServers["roxtra-shared"], to = block.args.at(-1);
const opts = (key) => ["-F", "none", "-i", join(dir, key), "-o", "IdentitiesOnly=yes", "-o", `UserKnownHostsFile=${join(dir, "known")}`, ...block.args.slice(1, -1)];
assert.equal(to, `${userInfo().username}@localhost`); done("guests.mjs add, with the key and the yes typed in");

const line = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
/** An open chat over SSH, started the way the printed block says. */
function chat(key, extra = []) {
  const p = spawn(block.command, ["-T", ...opts(key), ...extra, to]); kids.push(p);
  let text = "", err = ""; p.stdout.on("data", (c) => { text += c; }); p.stderr.on("data", (c) => { err += c; });
  const c = { p, ended: null, error: () => err, ask: async (id, method, params) => { p.stdin.write(line(id, method, params)); return until(`an answer to ${method}: ${err}`, () => text.split("\n").slice(0, -1).map((l) => JSON.parse(l)).find((m) => m.id === id)); } };
  p.on("close", () => { c.ended = Date.now(); }); return c;
}
const tool = async (c, id, name, args = {}) => (await c.ask(id, "tools/call", { name, arguments: args })).result.structuredContent;
const all = JSON.parse(run(process.execPath, [join(MCP, "mcp.mjs")], { input: line(1, "tools/list"), maxBuffer: 1e8 }).stdout).result.tools.length;

const c = chat("guest"), tools = (await c.ask(1, "tools/list")).result.tools.map((t) => t.name);
assert.ok(tools.length < all - 15 && tools.includes("roxtra_group_info")); for (const t of ["roxtra_accounts_export", "roxtra_account_switch", "roxtra_roblox_fetch", "roxtra_apikeys_list", "roxtra_group_exile", "roxtra_secrets"]) assert.ok(!tools.includes(t), t);
done(`tools/list: ${tools.length} tools for the guest, ${all} for the owner`);
assert.equal((await tool(c, 2, "roxtra_group_info", { groupId: 7 })).echo.guest.name, "made-up"); assert.equal((await tool(c, 3, "roxtra_accounts_export")).code, "forbidden"); assert.equal((await tool(c, 4, "roxtra_group_exile", { groupId: 7, userId: 5 })).code, "forbidden");
done("a call reaches the browser under the guest's name; closed tools don't");
await tool(c, 5, "roxtra_group_accept_join", { groupId: 7, userId: 6 }); const file = join(MCP, "guest-made-up.log"), did = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)); assert.equal(statSync(file).mode & 0o777, 0o600);
assert.deepEqual(did.map((e) => [e.tool, e.result]), [["roxtra_accounts_export", "refused"], ["roxtra_group_exile", "refused"], ["roxtra_group_accept_join", "started"], ["roxtra_group_accept_join", "ok"]]); done("the server's own file has the refused calls and the change, for this user only");
const shell = readFileSync(join(dir, "owner.pub"), "utf8").trim().split(" "), twice = await owner(["add", "second", "--key", `${shell[0]} ${shell[1]}=`, "--host", "localhost"], "yes\n"); assert.equal(twice.status, 1); assert.match(twice.stderr, /already sign in/); done("a key that has a shell is refused, also with a = behind it");

/** Does `go(key)` get through? Yes for an ordinary key, no for the guest's. */
async function only(what, go) { assert.equal(await go("owner"), true, `control: ${what} works with an ordinary key`); assert.equal(await go("guest"), false, `${what} with the guest's key`); done(`refused: ${what}`); }
const touched = (key, name, args, o) => { const f = join(dir, `${key}-${name}`); run("ssh", args(f), { timeout: 8000, ...o?.(f) }); return existsSync(f); };
await only("another command", (k) => touched(k, "command", (f) => [...opts(k), to, `touch ${f}`], () => ({ input: "" })));
await only("a shell", (k) => touched(k, "shell", () => ["-tt", ...opts(k), to], (f) => ({ input: `touch ${f}\nexit\n` })));
await only("sftp", (k) => { const f = join(dir, `${k}-sftp`), b = join(dir, "batch"); writeFileSync(b, `put ${join(dir, "guest.pub")} ${f}\n`); run("sftp", ["-b", b, ...opts(k), to], { timeout: 8000 }); return existsSync(f); });
await only("reading a file with scp", (k) => run("scp", [...opts(k), `${to}:${join(ssh, "authorized_keys")}`, join(dir, `${k}-copy`)], { timeout: 8000 }).status === 0 && existsSync(join(dir, `${k}-copy`)));
const banner = (port) => new Promise((ok) => { const s = net.connect(port, "127.0.0.1"); s.setTimeout(3000, () => { s.destroy(); ok(false); }); s.on("data", () => { s.destroy(); ok(true); }); s.on("error", () => ok(false)); s.on("close", () => ok(false)); });
let port = 21000;
await only("a port forward to the server", async (k) => { const at = ++port, p = spawn("ssh", ["-N", ...opts(k), "-L", `${at}:127.0.0.1:22`, to], { stdio: "ignore" }); kids.push(p); await wait(1500); const r = await banner(at); p.kill(); return r; });
await only("a port forward from the server", async (k) => { const at = ++port, p = spawn("ssh", ["-N", ...opts(k), "-o", "ExitOnForwardFailure=yes", "-R", `${at}:127.0.0.1:22`, to], { stdio: "ignore" }); kids.push(p); await wait(1500); const r = await banner(at); p.kill(); return r; });
await only("code from the environment", (k) => { const f = join(dir, `${k}-env`), js = join(dir, `${k}.cjs`); writeFileSync(js, `require("fs").writeFileSync(${JSON.stringify(f)}, "")`); run("ssh", ["-T", ...opts(k), "-o", `SetEnv=NODE_OPTIONS=--require=${js}`, to, `${process.execPath} -e 0`], { input: "", timeout: 8000 }); return existsSync(f); });

// a second connection kept open by the client, for later
const mux = join(dir, "mux"), master = spawn("ssh", ["-N", "-M", "-S", mux, ...opts("guest"), to], { stdio: "ignore" }); kids.push(master); await until("the shared connection", () => existsSync(mux));
hold = true; c.p.stdin.write(line(9, "tools/call", { name: "roxtra_group_info", arguments: { groupId: 8 } })); await until("a call is on its way", () => got.some((m) => m.op === "guest" && m.params.params.groupId === 8)); hold = false;
const start = Date.now(), rm = await owner(["remove", "made-up"]); assert.equal(rm.status, 0, rm.stderr); assert.match(rm.stdout, /connections cut: [1-9]/);
await until("the open session ends", () => c.ended, 5000); await until("the browser hears of it", () => got.some((m) => m.op === "guest.gone"));
done(`remove: the open session ended ${c.ended - start} ms after the command started, and the browser was told`);
const late = chat("guest", ["-S", mux]); assert.equal((await tool(late, 1, "roxtra_group_info", { groupId: 7 })).code, "forbidden"); done("a connection the client kept open: every call is refused");
master.kill(); const again = run("ssh", ["-T", ...opts("guest"), to], { input: line(1, "tools/list") }); assert.equal(again.status, 255); assert.match(again.stderr, /Permission denied/); done("the key no longer signs in");
assert.ok(readFileSync(join(ssh, "authorized_keys"), "utf8").includes(readFileSync(join(dir, "owner.pub"), "utf8").trim())); done("the owner's own key is still there");
for (const k of kids) k.kill("SIGKILL"); console.log("all good"); process.exit(0);
