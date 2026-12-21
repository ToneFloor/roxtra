// The 3D frame: it builds from the cut renderer with one three.js, and it can ask for item files and nothing else.
import assert from "node:assert/strict";
import test from "node:test";
import * as esbuild from "esbuild";
import { load } from "../kit.mjs";
import { buildFrame } from "../../src/features/avatar/build.mjs";

test("the frame builds: one three.js, no exporter, under 1.5 MB", async () => {
  const { app, worker } = await buildFrame({ esbuild, base: { bundle: true, target: "es2022", minify: true, legalComments: "none", logLevel: "error" } });
  assert.ok(app.length < 1_500_000, `${app.length} bytes`); assert.ok(worker.length > 10_000);
  assert.equal(app.includes("GLTFExporter: "), false); assert.equal(app.split("three.quarks").length, 1);
  assert.equal(app.split('"PerspectiveCamera"').length, 2, "one copy of three.js");
  console.log(`# frame ${app.length} bytes, worker ${worker.length}`);
});
const { itemFile, isFileUrl } = await load("features/avatar/editor/wire.ts");
test("only an item id and a known format get through to the worker", () => {
  assert.deepEqual(itemFile.input({ id: 5, format: "", more: 1 }), { id: 5, format: "" });
  for (const v of [null, {}, { id: "5", format: "" }, { id: 0, format: "" }, { id: 1.5, format: "" }, { id: 5, format: "x" }, { id: 5 }, { url: "https://avatar.roblox.com/v4/avatar" }]) assert.equal(itemFile.input(v), null);
  assert.equal(itemFile.from, "frame");
});
test("files come from Roblox's file server only", () => {
  assert.ok(isFileUrl("https://c0.rbxcdn.com/abc"));
  for (const u of ["http://c0.rbxcdn.com/a", "https://rbxcdn.com.evil.io/a", "https://evilrbxcdn.com/a", "https://u:p@c0.rbxcdn.com/a", "https://c0.rbxcdn.com:8443/a", 5, null, "x"]) assert.equal(isFileUrl(u), false);
});
test("the frame never writes and asks nobody else", async () => {
  const asked = []; globalThis.chrome = { runtime: { getURL: (p) => `chrome-extension://x/${p}`, sendMessage: async (m) => { asked.push(m); return { ok: true, value: { url: "https://c0.rbxcdn.com/f" } }; } } }; globalThis.location = { href: "chrome-extension://x/avatar/page/index.html", origin: "chrome-extension://x" };
  const { getFile, assetIdIn } = await load("features/avatar/editor/frame/files.ts");
  assert.equal(assetIdIn("https://assetdelivery.roblox.com/v2/asset?id=12"), 12); assert.equal(assetIdIn("https://avatar.roblox.com/v2/asset?id=12"), 0);
  assert.equal((await getFile("https://assetdelivery.roblox.com/v2/asset?id=12", { method: "POST" })).status, 405);
  assert.deepEqual(await (await getFile("https://assetdelivery.roblox.com/v2/asset?id=12", { headers: { "Roblox-AssetFormat": "avatar_meshpart_head" } })).json(), { locations: [{ location: "https://c0.rbxcdn.com/f" }] });
  assert.deepEqual(asked.map((a) => a.data), [{ id: 12, format: "avatar_meshpart_head" }]);
  let fetched = 0; globalThis.fetch = async () => { fetched++; return new Response(""); };
  for (const u of ["https://avatar.roblox.com/v1/avatar", "https://users.roblox.com/v1/users/authenticated", "https://example.com/"]) assert.equal((await getFile(u)).status, 404);
  assert.equal(fetched, 0);
});
