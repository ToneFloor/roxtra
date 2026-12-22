// ROXTRA's helper on Linux and macOS: its installer, and what differs there from Windows (sockets, file rights, a computer without Roblox).
// The installer runs in throwaway home folders. The parts that need real file rights or sockets are skipped on Windows.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { idOf, install } from "../../src/features/mcp/helper/install-mcp.mjs";

const POSIX = process.platform === "win32" ? { skip: "needs Linux or macOS" } : {};
const ID = "a".repeat(32), OTHER = "b".repeat(32), ORIGIN = `chrome-extension://${ID}/`, homes = [], kids = [];
const newHome = (pre = "rx-home-") => { const d = mkdtempSync(join(tmpdir(), pre)); homes.push(d); return d; };
after(() => { for (const k of kids) k.kill("SIGKILL"); for (const d of homes) rmSync(d, { recursive: true, force: true }); });
const put = (home, args = [ID], o = {}) => install(args, { platform: "linux", home, env: {}, root: false, ...o });
const mcpDir = (home) => join(home, ".local", "share", "Roxtra", "MCP"), hostFile = (home, browser) => join(home, ".config", browser, "NativeMessagingHosts", "com.roxtra.roles.json");
const LINUX = ["google-chrome", "chromium", "BraveSoftware/Brave-Browser", "microsoft-edge", "vivaldi"];
const empty = (home) => assert.deepEqual(readdirSync(home), [], "nothing was written");

// Fails if a browser is left out, the browser is told another file or extension than ours, or the helper misses a file it imports.
test("install: every browser is told about the helper, and the helper answers", () => {
  const home = newHome(), said = put(home, [ID, "--profile", join(home, "own profile")]), dir = mcpDir(home);
  const files = [join(dir, "native-host.json"), ...LINUX.map((b) => hostFile(home, b)), join(home, "own profile", "NativeMessagingHosts", "com.roxtra.roles.json")];
  for (const f of files) assert.deepEqual(JSON.parse(readFileSync(f, "utf8")), { name: "com.roxtra.roles", description: "ROXTRA local MCP bridge", type: "stdio", path: join(dir, "roles.sh"), allowed_origins: [ORIGIN] }, f);
  assert.ok(said.includes(process.execPath) && said.includes(join(dir, "mcp.mjs")) && said.includes("ssh -T "), said);
  const r = spawnSync(process.execPath, [join(dir, "mcp.mjs")], { input: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n', encoding: "utf8", maxBuffer: 1e8 });
  assert.ok(JSON.parse(r.stdout).result.tools.length > 50, r.stderr);
  const data = join(dir, "guests.json"); writeFileSync(data, "kept", { mode: 0o600 });
  assert.ok(put(home).includes(ID), "again, over itself: the way to update"); assert.equal(readFileSync(data, "utf8"), "kept", "data next to the helper stays");
  assert.match(said, /Warning: no browser/); writeFileSync(join(home, "google-chrome"), ""); assert.doesNotMatch(put(home, [ID], { env: { PATH: home } }), /Warning/);
  const gap = newHome("rx home "), line = put(gap).match(/starts: +ssh -T USER@THIS-SERVER (.+)/)[1];
  assert.equal(line, `'${put(gap).match(/this computer starts: +(.+)/)[1].replaceAll("'", "'\\''")}'`, "a folder with a space: the server's own shell gets the whole line as one word");
  const mac = newHome(); put(mac, [ID], { platform: "darwin" });
  for (const b of ["Google/Chrome", "Chromium", "BraveSoftware/Brave-Browser", "Microsoft Edge", "Vivaldi"]) assert.ok(existsSync(join(mac, "Library/Application Support", b, "NativeMessagingHosts/com.roxtra.roles.json")), b);
  const xdg = newHome(); put(xdg, [ID], { env: { XDG_CONFIG_HOME: join(xdg, "cfg") } }); assert.ok(existsSync(join(xdg, "cfg/chromium/NativeMessagingHosts/com.roxtra.roles.json")));
});

// Fails if somebody else's host or extension is replaced, root gets a helper by accident, or half an install stays behind a refusal.
test("install refuses, and then changes nothing", () => {
  const home = newHome();
  for (const bad of [[], ["x"], [ID.toUpperCase()], [ID + "a"], ["q".repeat(32)], [home], [ID, OTHER], [ID, "--profile"], [ID, "--what"]]) assert.throws(() => put(home, bad), /Usage|not an extension id/, bad.join(" "));
  assert.throws(() => put(home, [ID], { root: true }), /root/); assert.throws(() => put(home, [ID], { platform: "win32" }), /install-mcp\.ps1/);
  assert.throws(() => put(home, [ID], { version: "18.19.1" }), /too old/, "Ubuntu 24.04's own Node");
  empty(home);
  put(home, [ID, "--allow-root"], { root: true });
  const own = join(mcpDir(home), "native-host.json"), was = readFileSync(own, "utf8");
  assert.throws(() => put(home, [OTHER]), /different extension/); assert.equal(readFileSync(own, "utf8"), was);
  const theirs = newHome(), file = hostFile(theirs, "vivaldi"); mkdirSync(join(file, ".."), { recursive: true });
  for (const text of [JSON.stringify({ path: "/opt/other/host" }), "not json", "null"]) {
    writeFileSync(file, text);
    assert.throws(() => put(theirs), /already registered|can't be read/); assert.equal(readFileSync(file, "utf8"), text); assert.ok(!existsSync(mcpDir(theirs)));
  }
});

// Fails if the folder's id is made another way than Chromium's (sha256 of the path, a to p). The server check compares it with a real browser.
test("install takes the extension's folder instead of its id", () => {
  const home = newHome(), ext = join(home, "ext"); mkdirSync(ext); writeFileSync(join(ext, "manifest.json"), "{}");
  assert.match(idOf(ext), /^[a-p]{32}$/);
  assert.ok(put(home, [ext]).includes(idOf(ext)));
  assert.deepEqual(JSON.parse(readFileSync(join(mcpDir(home), "native-host.json"), "utf8")).allowed_origins, [`chrome-extension://${idOf(ext)}/`]);
});
test("the id of a folder is the sha256 of its path", POSIX, () => assert.equal(idOf("/"), "ikfonklcicgdceedcbjoafboeknocnbn"));

// ── the installed helper, started by its own launcher as a browser would ──
const frame = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); return Buffer.concat([h, b]); };
/** A browser that answers every call with the call's own name. */
async function browser(home) {
  const p = spawn(join(mcpDir(home), "roles.sh"), [ORIGIN]); kids.push(p);
  let buf = Buffer.alloc(0), hello; const ready = new Promise((ok, no) => { hello = ok; p.on("exit", () => no(new Error("the helper ended"))); }); ready.catch(() => {});
  p.stdout.on("data", (c) => {
    buf = Buffer.concat([buf, c]);
    for (let n; buf.length >= 4 && buf.length >= 4 + (n = buf.readUInt32LE(0)); buf = buf.subarray(4 + n)) {
      const m = JSON.parse(buf.subarray(4, 4 + n));
      if (m.type === "rpc") p.stdin.write(frame({ op: "rpc_result", id: m.id, ok: true, data: { op: m.op } })); else hello(m);
    }
  });
  p.stdin.write(frame({ op: "hello", reqId: "h" }));
  const said = await ready; assert.equal(said.live, true, JSON.stringify(said));
  return { p, close: () => new Promise((ok) => { p.removeAllListeners("exit"); p.on("exit", ok); p.stdin.end(); }), kill: () => new Promise((ok) => { p.removeAllListeners("exit"); p.on("exit", ok); p.kill("SIGKILL"); }) };
}
const ask = (home) => new Promise((ok) => {
  const c = spawn(process.execPath, [join(mcpDir(home), "mcp.mjs")]); let out = ""; kids.push(c);
  c.stdout.on("data", (d) => { out += d; if (out.includes("\n")) { ok(JSON.parse(out).result.structuredContent); c.kill(); } });
  c.stdin.write('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"roxtra_accounts_list","arguments":{}}}\n');
});
const bridgeOf = (home) => { const root = join(mcpDir(home), "roxtra-mcp"), l = join(root, readdirSync(root)[0]); return { l, ...JSON.parse(readFileSync(join(l, "bridge.json"), "utf8")) }; };
const rights = (f) => (statSync(f).mode & 0o777).toString(8);

// Fails if another user of the computer could read a secret or use the bridge, also when the user's own rights are loose.
test("only the user can open the helper's folders, bridge file and socket", POSIX, async () => {
  const was = process.umask(0o002), home = newHome();
  try {
    put(home); const b = await browser(home), { l, pipe } = bridgeOf(home);
    for (const d of [join(home, ".local/share/Roxtra"), mcpDir(home), l]) assert.equal(rights(d), "700", d);
    for (const f of [pipe, join(l, "bridge.json"), join(mcpDir(home), "native-host.json"), hostFile(home, "chromium")]) assert.equal(rights(f), "600", f);
    assert.equal(rights(join(mcpDir(home), "roles.sh")), "700");
    await b.close();
  } finally { process.umask(was); }
});
// Fails if a dead socket blocks the next start, or a browser that closes late takes the socket of the one that is already open.
test("a crash and an overlapping restart leave a bridge that works", POSIX, async () => {
  const home = newHome(); put(home);
  const first = await browser(home); assert.equal((await ask(home)).op, "accounts.list");
  await first.kill(); assert.equal((await ask(home)).code, "not_connected", "killed: said, not waited for");
  const second = await browser(home); assert.equal((await ask(home)).op, "accounts.list");
  const third = await browser(home); await second.close(); assert.equal((await ask(home)).op, "accounts.list", "the older one closed after the newer one opened");
  assert.equal(readdirSync(bridgeOf(home).l).filter((f) => f.endsWith(".sock")).length, 1, "no old sockets pile up");
  await third.close(); assert.equal((await ask(home)).code, "not_connected");
});
// Fails if a long home folder gives no bridge (a socket's path has at most 104 characters on macOS, 108 on Linux), or its folder stays behind.
test("a home folder too long for a socket still works", POSIX, async () => {
  const home = join(newHome(), "x".repeat(90)); mkdirSync(home); put(home);
  const b = await browser(home), { pipe } = bridgeOf(home);
  assert.ok(pipe.length < 104, pipe); assert.equal(rights(join(pipe, "..")), "700"); assert.equal((await ask(home)).op, "accounts.list");
  await b.close(); assert.ok(!existsSync(join(pipe, "..")));
});
// Fails if saved API keys that others can read are used without a word.
test("a keys file others can read is refused with the command that fixes it", POSIX, async () => {
  const { loadKeys } = await import("../../src/features/mcp/helper/oc/request.mjs"), file = join(newHome(), "keys.json");
  writeFileSync(file, JSON.stringify({ keys: [{ id: "k", apikeySecret: "sek-1" }] }), { mode: 0o640 });
  assert.throws(() => loadKeys(file), (e) => e.code === "bad_keys_file" && e.message.includes("chmod 600") && !e.message.includes("sek-1"));
  spawnSync("chmod", ["600", file]); assert.equal(loadKeys(file).length, 1);
});
// Fails if joining a game on a computer without Roblox (or without xdg-mime) is called a success, or ends the helper.
test("no Roblox on this computer: joining says so", POSIX, async () => {
  const { launcher, playRun } = await import("../../src/features/mcp/helper/tools/social.mjs"), was = process.env.PATH;
  process.env.PATH = newHome();
  try {
    assert.equal(launcher.installed(), false);
    const r = await playRun({ action: "join_game", placeId: 3 }, { bridge: () => assert.fail("no ticket is asked for") });
    assert.equal(r.code, "not_installed"); assert.match(r.error, /Roblox isn't on this computer/);
    launcher.open("roblox-player:1"); await new Promise((ok) => setTimeout(ok, 100));
  } finally { process.env.PATH = was; }
});
