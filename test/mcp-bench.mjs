// node test/mcp-bench.mjs — real persistent stdio -> pipe -> native frames -> worker. No browser or network.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";

const baseline = "db02c24", origin = "chrome-extension://" + "a".repeat(32) + "/";
const accounts = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, dead: i === 8, renew: i === 5 }));
const members = accounts.filter(a => !a.dead).map(a => ({ user: { userId: a.id }, role: { rank: a.id === 1 ? 255 : 1 } }));
const groupId = 71, roleId = 44;

async function run(before) {
  const source = file => before ? execFileSync("git", ["show", baseline + ":" + file]).toString() : readFileSync(file, "utf8");
  const bundle = await build({
    entryPoints: ["src/background/mcp.ts"], format: "esm", bundle: true, write: false,
    plugins: [{ name: "offline", setup(b) {
      b.onLoad({ filter: /[\\/]background[\\/]accounts\.ts$/ }, () => ({ contents: "export const mcpAccounts = {}, serialAccountOp = f => f();" }));
      b.onLoad({ filter: /[\\/]mcp(Roblox)?\.ts$/ }, ({ path }) => path.includes("background") ? {
        contents: source("src/background/" + path.split(/[\\/]/).pop()), loader: "ts", resolveDir: dirname(path),
      } : undefined);
    } }],
  });
  const dir = mkdtempSync(join(tmpdir(), "roxtra-mcp-bench-"));
  const start = (...args) => spawn(process.execPath, [join(dir, "mcp.mjs"), ...args], { stdio: ["pipe", "pipe", "inherit"] });
  const children = [];
  try {
    for (const f of ["mcp.mjs", "agent.mjs"]) writeFileSync(join(dir, f), source("scripts/" + f));
    writeFileSync(join(dir, "native-host.json"), JSON.stringify({ name: "com.roxtra.roles", type: "stdio", path: "fake.cmd", allowed_origins: [origin] }));
    const host = start("--native", origin), server = start();
    children.push(host, server);
    const answers = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
    let receive, request, buf = Buffer.alloc(0);
    const port = {
      onMessage: { addListener(f) { receive = f; } }, onDisconnect: { addListener() {} }, disconnect() {},
      postMessage(msg) {
        const payload = Buffer.from(JSON.stringify(msg)), header = Buffer.alloc(4);
        header.writeUInt32LE(payload.length);
        host.stdin.write(Buffer.concat([header, payload]));
      },
    };
    host.stdout.on("data", chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE()) {
        const end = 4 + buf.readUInt32LE();
        receive(JSON.parse(buf.subarray(4, end)));
        buf = buf.subarray(end);
      }
    });
    let identity = "fake", actor = accounts[0], calls = 0, http = 0, hidden = false, permissions = {};
    const assigned = [], joined = [];
    globalThis.chrome = {
      runtime: { id: "local", onMessage: { addListener(f) { request = f; } }, connectNative: () => port },
      // Trusted mode: the benchmark measures the bridge, not a person clicking Approve.
      storage: { local: { set: async () => {}, get: async () => ({}), remove: async () => {} }, session: { set: async () => {}, get: async () => ({ "mcp.approval": "never" }) } }, cookies: { get: async () => ({ value: identity }) },
    };
    globalThis.fetch = async (url, init) => {
      const path = new URL(url).pathname, body = init.body && JSON.parse(init.body);
      http++;
      await delay(150);
      if (path.endsWith("/users") && init.method === "POST") {
        if (actor.dead) return Response.json({}, { status: 401 });
        if (actor.renew) identity += "-renewed";
        joined.push(actor.id);
      }
      if (path.endsWith("/users") && init.method === "GET") return Response.json({ data: members, nextPageCursor: null });
      if (path.endsWith("/rolesets/create") || path.endsWith("/rolesets/" + roleId)) {
        hidden = body.isPrivate === true;
        return Response.json({ id: roleId, isPrivate: hidden });
      }
      if (path.endsWith("/roles/permissions")) return Response.json({ data: [{ permissions: { inviteMembers: false, viewStatus: true } }] });
      if (path.endsWith("/roles/" + roleId + "/permissions")) {
        if (init.method === "PATCH") permissions = body.permissions;
        return Response.json({ permissions });
      }
      if (path.includes("/users/") && init.method === "PATCH" && body.roleId === roleId) assigned.push(Number(path.split("/").pop()));
      return Response.json({});
    };
    await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
    const connect = op => new Promise(resolve => request({ type: "rx-mcp", op }, { id: "local" }, resolve));
    assert.ok((await connect("connect")).live);
    async function call(name, args, fail = false) {
      server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: ++calls, method: "tools/call", params: { name, arguments: args } }) + "\n");
      const { result } = JSON.parse((await answers.next()).value);
      assert.equal(!!result.isError, fail, JSON.stringify(result.structuredContent));
      return result.structuredContent;
    }
    async function measure(label, job) {
      calls = http = 0;
      const t = performance.now();
      await job();
      const ms = performance.now() - t;
      console.log(before ? baseline : "current", label, calls, "MCP", http, "HTTP", ms.toFixed(0), "ms", (ms / calls).toFixed(2), "ms/call");
    }
    // A warm round trip with a stubbed no-op RPC isolates transport from API time.
    const original = receive;
    receive = msg => msg.type === "rpc" ? port.postMessage({ op: "rpc_result", id: msg.id, ok: true, data: {} }) : original(msg);
    await call("roxtra_group_info", { groupId });
    await measure("bridge", async () => { for (let i = 0; i < 40; i++) await call("roxtra_group_info", { groupId }); });
    receive = original;
    await measure("info", () => call("roxtra_group_info", { groupId }));
    // A chat often repeats the same read; the current worker serves repeats from a 15 s cache keyed by login.
    await measure("info x10 (same read repeated)", async () => { for (let i = 0; i < 10; i++) await call("roxtra_group_info", { groupId }); });
    await measure("1: join only (separate fake logins, no switches)", async () => {
      for (actor of accounts) {
        identity = "fake-" + actor.id;
        await call("roxtra_group_join", { groupId }, actor.dead);
      }
      assert.deepEqual(joined, members.map(m => m.user.userId));
    });
    actor = accounts[0];
    identity = "fake-owner";
    await measure("2: role + permissions + members", async () => {
      const create = { groupId, name: "Editor", rank: 20, hidden: true };
      if (before) {
        const role = await call("roxtra_group_create_role", create);
        await call("roxtra_group_set_role_permissions", { groupId, roleId: role.role.id, grantAll: true });
        const list = await call("roxtra_group_members", { groupId });
        for (const m of list.data) if (m.role.rank !== 255) await call("roxtra_group_set_member_role", { groupId, roleId: role.role.id, userId: m.user.userId });
      } else {
        const id = { $ref: "steps.1.data.role.id" };
        const result = await call("roxtra_batch", { steps: [
          { op: "group.members", params: { groupId, all: true, compact: true, excludeOwner: true } },
          { op: "group.createRole", params: create },
          { op: "group.setRolePermissions", params: { groupId, roleId: id, grantAll: true } },
          { op: "group.setMemberRole", params: { groupId, roleId: id, userIds: { $ref: "steps.0.data.userIds" } } },
        ] });
        assert.equal(result.summary.succeeded, 4, JSON.stringify(result));
      }
      // Fails on the old false success, missing permissions or any owner assignment.
      assert.equal(hidden, !before);
      assert.deepEqual(permissions, { inviteMembers: true, viewStatus: true });
      assert.deepEqual(assigned, members.slice(1).map(m => m.user.userId));
    });
    console.log("  private role:", hidden, "| job 3: not benchmarked");
    await connect("disconnect");
  } finally {
    await Promise.all(children.map(async child => {
      if (child.exitCode !== null) return;
      const closed = once(child, "close");
      child.stdin.end();
      await closed;
    }));
    if (dirname(dir) === tmpdir()) rmSync(dir, { recursive: true, maxRetries: 3 });
  }
}
await run(true);
await run(false);
