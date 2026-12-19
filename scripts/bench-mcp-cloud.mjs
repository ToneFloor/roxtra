// Compare individual read calls with batched calls. All responses and latencies are simulated.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import * as esbuild from "esbuild";

const HTTP_LATENCY_MS = 150; // deterministic per-request Roblox RTT (evidence.md: 0.1-0.3 s typical)
const BRIDGE_MS = 25; // measured bridge overhead per MCP call (evidence.md: ~20-30 ms)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

const cloudBuild = await esbuild.build({ entryPoints: ["src/background/mcpCloud.ts"], bundle: true, format: "esm", write: false });
const { handleCloudRpc } = await import("data:text/javascript;base64," + Buffer.from(cloudBuild.outputFiles[0].text).toString("base64"));

const ids = Array.from({ length: 12 }, (_, i) => i + 1);
let calls = 0, http = 0, inFlight = 0, peak = 0;
async function fake(url) {
  http++;
  peak = Math.max(peak, ++inFlight);
  await sleep(HTTP_LATENCY_MS);
  inFlight--;
  const { hostname, pathname } = new URL(url);
  if (hostname === "groups.roblox.com" && pathname.endsWith("/groups/roles")) {
    return json({ data: [{ group: { id: 42 }, role: { id: 1, rank: 10 } }] });
  }
  if (pathname.endsWith("/universe")) return json({ universeId: Number(pathname.split("/").at(-2)) + 100 });
  throw Error("Unexpected benchmark request");
}

async function measure(op, params) {
  calls = http = peak = 0;
  const start = performance.now(), rows = [];
  for (const args of params) {
    calls++;
    await sleep(BRIDGE_MS);
    const r = await handleCloudRpc(op, args, fake);
    assert.ok(r.ok, JSON.stringify(r));
    rows.push(...(r.data.results ?? [r.data]));
  }
  assert.equal(http, ids.length);
  assert.deepEqual(rows.map(row => row.userId ?? row.placeId), ids);
  if (op === "users.groups") assert.ok(rows.every(row => row.groups[0].groupId === 42));
  else assert.ok(rows.every(row => row.universeId === row.placeId + 100));
  return { calls, http, peak, ms: Math.round(performance.now() - start) };
}

for (const [op, id, max] of [["users.groups", "userId", 4], ["universes.fromPlace", "placeId", 6]]) {
  const singles = await measure(op, ids.map(v => ({ [id]: v })));
  const batch = await measure(op, [{ [id + "s"]: ids }]);
  assert.equal(singles.peak, 1);
  assert.equal(batch.peak, max);
  console.log(op, { singles, batch, speedup: (singles.ms / batch.ms).toFixed(1) + "x" });
}
