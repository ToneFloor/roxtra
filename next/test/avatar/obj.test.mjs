// The sliced parser: same result as the plain one, stops when asked, and has a time limit.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load(null, { code: `export * from "./features/avatar/viewer/obj";` });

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
