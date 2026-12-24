// How our 3D engine's surfaces look, without a screen.
// Breaks if: clothes get dark lines along their seams, a hat's corners show the grey of its part, dark hats and hair lose their shine, glasses that only glow a little
// throw a haze over the whole face, two different figures share one name, or sparks all fly the same way.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadPage } from "./frame.mjs";

const DIR = "./features/avatar/editor/engine", E = await loadPage(`export * from "${DIR}/paint"; export * from "${DIR}/gear"; export { brief } from "${DIR}/bake"; export { dot } from "${DIR}/drawn"; export { LIGHT } from "${DIR}/material";`);

test("a finer canvas stays off the dark lines around the pieces of a clothes template", () => {
  // a red piece of 8 x 8 dots inside a black frame, laid on 8 x 8 dots of the canvas
  const p = { w: 10, h: 10, data: new Uint8ClampedArray(400) }; for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) p.data.set([x > 0 && x < 9 && y > 0 && y < 9 ? 255 : 0, 0, 0, 255], (y * 10 + x) * 4);
  const pos = [0, 0, 0, 8, 0, 0, 8, 8, 0, 0, 8, 0], uv = [.1, .9, .9, .9, .9, .1, .1, .1], m = { pos, uv, idx: [0, 1, 2, 0, 2, 3] };
  for (const k of [1, 2]) { const c = E.canvas(8, 8, k); E.lay(c, [0, 0, 8, 8], m, p); for (let i = 0; i < c.data.length; i += 4) assert.deepEqual([...c.data.slice(i, i + 4)], [255, 0, 0, 255], `scale ${k}, dot ${i / 4}`); }
});
test("the picture of a SpecialMesh covers its part, the one of a MeshPart lets the part's colour through", () => {
  const inst = (cls, props, kids = []) => ({ cls, name: cls, props: new Map(Object.entries(props)), kids }), mesh = inst("SpecialMesh", { TextureId: "rbxassetid://5", MeshId: "rbxassetid://6", MeshType: 5 });
  assert.equal(E.solid(inst("Part", {}, [mesh])).stuff.mode, "opaque"); assert.equal(E.solid(inst("MeshPart", { MeshId: "rbxassetid://6", TextureId: "rbxassetid://5" })).stuff.mode, "over");
});
test("the highlight is added in real light, and only strong lamps have a halo", () => {
  // the numbers of Roblox's picture of a black cap: base 24 of 255, seen where the highlight is full
  const code = fs.readFileSync(new URL("../../src/features/avatar/editor/engine/material.ts", import.meta.url), "utf8");
  assert.match(code, /pow\(pow\(max\(base \* light, 0\.\), vec3\(2\.2\)\) \+ gleam \+ shine, vec3\(1\. \/ 2\.2\)\)/); assert.match(code, /only > \.5\) \{ color = vec4\(min\(shine \* \.04, 1\.\), a\)/);
  const L = E.LIGHT, out = (b) => 255 * ((b / 255 * (L.all + L.sun * .75)) ** 2.2 + L.sun ** 2.2 * L.gleam * .75 / L.rough ** 4) ** (1 / 2.2), plain = (b) => b * (L.all + L.sun * .75);
  assert.ok(out(24) - plain(24) > 35, `a black cap gets ${out(24) - plain(24)}`); assert.ok(out(190) - plain(190) < 12, `a light one ${out(190) - plain(190)}`);
});
test("different texts get different names, the same text the same one", () => {
  const seen = new Set(); let n = 0; const add = (t) => { seen.add(E.brief(t)); n++; };
  add(""); add("\0"); for (let i = 0; i < 200000; i++) add(`body 12345*${(i / 1e4).toFixed(4)},0.0000@${(i % 977 / 1e3).toFixed(4)}|x`); for (let i = 0; i < 200000; i++) add(String.fromCharCode(97 + i % 26, 97 + (i / 26 | 0) % 26, 97 + (i / 676 | 0) % 26, 97 + (i / 17576 | 0)));
  assert.equal(seen.size, n); assert.equal(E.brief("abc"), E.brief("abc"));
});
test("the chance of the sparks is even, also from one to the next", () => {
  const N = 64000, ten = new Array(10).fill(0), pairs = new Array(64).fill(0); let old = 0; for (let i = 1; i <= N; i++) { const v = E.dot(i, 5); ten[v * 10 | 0]++; if (i % 2 === 0) pairs[(old * 8 | 0) * 8 + (v * 8 | 0)]++; old = v; }
  for (const c of ten) assert.ok(Math.abs(c / N * 10 - 1) < .05, `${ten}`); for (const c of pairs) assert.ok(Math.abs(c / (N / 2) * 64 - 1) < .25, `${pairs}`);
});
