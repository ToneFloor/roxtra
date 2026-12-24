// The sliced parser: same result as the plain one, stops when asked, and has a time limit. And a model's files when one of them gets lost.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load(null, { code: `export * from "./features/avatar/viewer/obj"; export * from "./features/avatar/viewer/scene";` });

const grid = (n) => {
  const out = ["g Handle1", "usemtl a"];
  for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) out.push(`v ${x} ${y} ${Math.sin(x) * Math.cos(y)}`);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * (n + 1) + x + 1; if (y === n / 2 && x === 0) out.push("g Handle2"); out.push(`f ${i} ${i + 1} ${i + n + 2} ${i + n + 1}`); }
  return out.join("\r\n");
};
test("slices give the same model", async () => {
  const text = grid(60), a = m.parseObj(text, undefined, true), b = await m.parseObjLater(text, true, new AbortController().signal);
  assert.equal(a.tris, 7200); assert.deepEqual(a.batches.map((x) => x.group), ["Handle1", "Handle2"]);
  assert.deepEqual(b, a);
});
test("stops with the signal and at its time limit", async () => {
  const text = grid(200), stop = new AbortController();
  const p = m.parseObjLater(text, false, stop.signal);
  stop.abort();
  await assert.rejects(p, { kind: "error", message: "cancelled" });
  await assert.rejects(m.parseObjLater(text, false, new AbortController().signal, 1), { message: "mesh too large" });
});
test("the page gets a turn", async () => {
  let turns = 0; const t = setInterval(() => turns++, 1);
  await m.parseObjLater(grid(250), false, new AbortController().signal);
  clearInterval(t);
  assert.ok(turns > 3, `${turns} turns`);
});
test("a picture that gets lost is asked for once more; when it is still missing, the next view asks again", async (t) => { // breaks if clothes stay plain until the page is loaded again
  const files = { mani: `{"obj":"object","mtl":"matlib"}`, object: "v 0 0 0\nv 1 0 0\nv 1 1 0\nusemtl a\nf 1 2 3", matlib: "newmtl a\nmap_Kd coat", coat: "png" }, real = globalThis.fetch, asked = []; let bad = 1;
  t.after(() => { globalThis.fetch = real; delete globalThis.createImageBitmap; }); globalThis.createImageBitmap = async () => ({});
  globalThis.fetch = async (u) => { const n = new URL(u).pathname.slice(1); asked.push(n); if (n === "coat" && bad-- > 0) { if (bad) throw new TypeError("lost"); return new Response("", { status: 503 }); } return new Response(files[n]); };
  const open = () => { const scenes = m.makeScenes({ signal: new AbortController().signal }, () => assert.fail("nothing to build")); return async () => (await scenes("mani", false).scene).images.size; };
  assert.equal(await open()(), 1); assert.equal(asked.filter((n) => n === "coat").length, 2);
  bad = 2; const view = open(); assert.equal(await view(), 0, "drawn plain"); assert.equal(await view(), 1, "the next view"); const n = asked.length; assert.equal(await view(), 1); assert.equal(asked.length, n, "whole: shared, nothing is asked");
});
