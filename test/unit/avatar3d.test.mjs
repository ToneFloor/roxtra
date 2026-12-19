import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/avatar3d.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// hashUrl: (31 XOR char codes) % 8, full URLs untouched
let n = 31; for (const ch of "abc123") n ^= ch.charCodeAt(0);
assert.equal(m.hashUrl("abc123"), `https://t${n % 8}.rbxcdn.com/abc123`);
assert.equal(m.hashUrl("abc123"), "https://t7.rbxcdn.com/abc123"); // 31^97^98^99^49^50^51 = 79 → 7
assert.equal(m.hashUrl("https://t0.rbxcdn.com/x"), "https://t0.rbxcdn.com/x");

// renderBody: hex colours get '#', ids/meta kept (meta is cleaned when sent: renderMeta.ts), 3d thumbnail config
const b = m.renderBody({ playerAvatarType: "R6", scales: { height: 1 }, bodyColor3s: { headColor3: "AF9483", torsoColor3: "#112233" },
  assets: [{ id: 5, assetType: { id: 8, name: "Hat" }, currentVersionId: 9 }, { id: 6, meta: { order: 2 } }] });
assert.equal(b.thumbnailConfig.thumbnailType, "3d");
assert.deepEqual(b.avatarDefinition.bodyColors, { headColor: "#AF9483", torsoColor: "#112233" });
assert.deepEqual(b.avatarDefinition.assets, [{ id: 5, assetType: { id: 8, name: "Hat" }, currentVersionId: 9 }, { id: 6, meta: { order: 2 } }]);
assert.deepEqual(b.avatarDefinition.playerAvatarType, { playerAvatarType: "R6" });

// pollDelay: grows, capped, gives up
assert.equal(m.pollDelay(0), 1000); assert.equal(m.pollDelay(9), 3000); assert.equal(m.pollDelay(10), null);

// parseMtl
const mt = m.parseMtl("newmtl a\nKd 0.5 0.25 1\nmap_Kd hashA\nd 0.5\n\nnewmtl b\nTr 0.25\n");
assert.deepEqual(mt.get("a"), { kd: [0.5, 0.25, 1], map: "hashA", d: 0.5 });
assert.equal(mt.get("b").d, 0.75);

// parseObj: a quad (fan → 2 tris) + a triangle with negative indices, two materials, missing vn → face normal
const mesh = m.parseObj(`v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nvn 0 0 1
usemtl a\nf 1/1/1 2/2/1 3/3/1 4/4/1\nusemtl b\nv 0 0 2\nf -1 -4 -3\n`);
assert.equal(mesh.tris, 3);
assert.deepEqual(mesh.batches.map((x) => [x.material, x.count]), [["a", 6], ["b", 3]]);
assert.deepEqual(mesh.min, { x: 0, y: 0, z: 0 }); assert.deepEqual(mesh.max, { x: 1, y: 1, z: 2 });
const a = mesh.batches[0].data;
assert.deepEqual([...a.slice(0, 8)], [0, 0, 0, 0, 0, 1, 0, 0]);       // corner 1
assert.deepEqual([...a.slice(16, 24)], [1, 1, 0, 0, 0, 1, 1, 1]);     // corner 3 of tri 1
assert.deepEqual([...a.slice(40, 48)], [0, 1, 0, 0, 0, 1, 0, 1]);     // corner 4 = last of tri 2 (fan 1,3,4)
const bt = mesh.batches[1].data; // tri (0,0,2),(1,0,0),(1,1,0): face normal is unit length
assert.ok(Math.abs(Math.hypot(bt[3], bt[4], bt[5]) - 1) < 1e-6);
// out-of-range face skipped, not crashing
assert.equal(m.parseObj("v 0 0 0\nf 1 2 3\n").tris, 0);

// initialOrbit: camera in front on +Z → yaw 0; on +X → yaw π/2
const box = { min: { x: -1, y: 0, z: -1 }, max: { x: 1, y: 5, z: 1 } };
assert.equal(m.initialOrbit(box, { position: { x: 0, y: 2.5, z: 10 }, direction: { x: 0, y: 0, z: -1 }, fov: 70 }).yaw, 0);
assert.ok(Math.abs(m.initialOrbit(box, { position: { x: 10, y: 2.5, z: 0 }, direction: { x: -1, y: 0, z: 0 }, fov: 70 }).yaw - Math.PI / 2) < 1e-9);
assert.deepEqual(m.initialOrbit(box).center, { x: 0, y: 2.5, z: 0 });
// fit: the 5-stud-tall box must fit the 30° vertical view (half-height 2.5 / tan 15° = 9.33) with a margin
assert.ok(m.initialOrbit(box).dist > 2.5 / Math.tan(Math.PI / 12) * 1.1);

// ── smooth normals (no vn in the file) ───────────────────────────────────────
const sphereObj = (seg, ring, withSeamDup) => { // UV sphere, radius 1 at (0,100,0), CCW from outside, no vn; seam column duplicated as separate indices
  const L = []; const idx = [];
  for (let j = 0; j <= ring; j++) { idx.push([]); const lat = Math.PI * (j / ring - 0.5);
    for (let i = 0; i <= seg; i++) { const lon = (i / seg) * 2 * Math.PI; L.push(`v ${Math.sin(lon) * Math.cos(lat)} ${100 + Math.sin(lat)} ${Math.cos(lon) * Math.cos(lat)}`); idx[j].push(L.length); } }
  for (let j = 0; j < ring; j++) for (let i = 0; i < seg; i++) L.push(`f ${idx[j][i]} ${idx[j][i + 1]} ${idx[j + 1][i + 1]} ${idx[j + 1][i]}`);
  return L.join("\n");
};
const radialDots = (mesh) => { const d = []; for (const b of mesh.batches) for (let i = 0; i < b.count; i++) { const o = i * 8; const x = b.data[o], y = b.data[o + 1] - 100, z = b.data[o + 2]; const l = Math.hypot(x, y, z) || 1; d.push((b.data[o + 3] * x + b.data[o + 4] * y + b.data[o + 5] * z) / l); } return d; };
const sph = m.parseObj(sphereObj(10, 7));
assert.ok(Math.min(...radialDots(sph)) > 0.9, "smoothed sphere normals point outward"); // outward = winding respected
const sphFlat = m.parseObj(sphereObj(10, 7), 0); // crease 0: every face is a hard edge = flat shading
const smoothMean = radialDots(sph).reduce((a, b) => a + b) / sph.tris / 3;
const flatMean = radialDots(sphFlat).reduce((a, b) => a + b) / sphFlat.tris / 3;
assert.ok(smoothMean > 0.985 && flatMean < smoothMean - 0.01, `smooth ${smoothMean} must beat flat ${flatMean}`); // fails if smoothing is a no-op
// the seam column was written as separate vertices with the same position: still smooth across it (welded by position)
const seamDots = radialDots(sph); assert.ok(seamDots.every((d) => d > 0.9));
// a box without vn keeps hard edges: every normal is exactly one axis
const cube = (() => { const L = []; for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) L.push(`v ${x} ${y} ${z}`);
  const q = (a, b, c, d) => L.push(`f ${a} ${b} ${c} ${d}`); // vertex n = 1 + (x<<2|y<<1|z)
  q(5, 7, 8, 6); q(1, 2, 4, 3); q(3, 4, 8, 7); q(1, 5, 6, 2); q(2, 6, 8, 4); q(1, 3, 7, 5); return m.parseObj(L.join("\n")); })();
for (const b of cube.batches) for (let i = 0; i < b.count; i++) { const n = [...b.data.slice(i * 8 + 3, i * 8 + 6)].map(Math.abs).sort(); assert.ok(Math.abs(n[2] - 1) < 1e-6 && n[0] < 1e-6, "cube corner keeps its face normal"); }
// degenerate triangle: no NaN anywhere
const deg = m.parseObj("v 0 0 0\nv 1 0 0\nv 2 0 0\nf 1 2 3\n");
assert.ok([...deg.batches[0].data].every(Number.isFinite));
// a garbage (zero-length) vn falls back to a computed normal
const zn = m.parseObj("v 0 0 0\nv 1 0 0\nv 0 1 0\nvn 0 0 0\nf 1//1 2//1 3//1\n");
assert.ok(Math.abs(zn.batches[0].data[5] - 1) < 1e-6);

// ── work caps (security report 2026-12-19) ──
// a fan of N triangles around one shared point: the per-corner crease scan was O(N²) there; now linear
{
  const fan = (N) => { const L = ["v 0 0 0"]; for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI; L.push(`v ${Math.cos(a)} ${Math.sin(a)} ${0.3 * Math.sin(i)}`); }
    for (let i = 0; i < N; i++) L.push(`f 1 ${i + 2} ${i + 3}`); return L.join("\n"); };
  const time = (N) => { const t = performance.now(); const r = m.parseObj(fan(N)); assert.equal(r.tris, N); assert.ok([...r.batches[0].data].every(Number.isFinite)); return performance.now() - t; };
  time(2000); // warm up
  const small = Math.max(time(5000), 1), large = time(80000);
  assert.ok(large < small * 16 * 3 && large < 4000, `fan of 80k must scale ~linearly (5k: ${small.toFixed(0)} ms, 80k: ${large.toFixed(0)} ms)`); // quadratic would be ~256x
  // small fans still use the crease scan: a hard 90° fold at a shared point keeps both face normals
  const fold = m.parseObj("v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 2 3\nf 1 4 2\n");
  const n0 = [...fold.batches[0].data.slice(3, 6)], n1 = [...fold.batches[0].data.slice(24 + 3, 24 + 6)];
  assert.ok(Math.abs(Math.abs(n0[2]) - 1) < 1e-6 && Math.abs(Math.abs(n1[1]) - 1) < 1e-6, "crease kept below the scan cap");
}
// counts past the caps are refused, not parsed
assert.throws(() => m.parseObj("v 0 0 0\n".repeat(m.OBJ_LIMITS.verts + 1)), (e) => e instanceof m.Avatar3dError && /too large/.test(e.message), "vertex cap");
assert.throws(() => m.parseObj("v 0 0 0\nv 1 0 0\nv 0 1 0\n" + "f 1 2 3\n".repeat(m.OBJ_LIMITS.tris + 1)), (e) => /too large/.test(e.message), "triangle cap");
assert.throws(() => m.parseObj("v 0 0 0\nv 1 0 0\nv 0 1 0\nf " + "1 2 3 ".repeat(Math.ceil(m.OBJ_LIMITS.tris / 3) + 2)), (e) => /too large/.test(e.message), "one huge polygon counts as its triangles");
assert.throws(() => m.parseObj("vt 0 0\n".repeat(m.OBJ_LIMITS.verts + 1)), (e) => /too large/.test(e.message), "texture-coordinate cap");

// ── vertex colours: 7-number v lines (x y z r g b a), model sitting ~100 units up ──
const vc = m.parseObj("v 0 100 0 0.5 0.25 1 1\nv 1 100 0 1 1 1 1\nv 0 105 0 1 1 1 0.2\nusemtl a\nf 1 2 3\nusemtl b\nf 2 3 1\n");
assert.deepEqual([vc.min.y, vc.max.y], [100, 105]);
assert.deepEqual([...vc.batches[0].data.slice(0, 3)], [0, 100, 0]); // position = first three numbers only
assert.deepEqual([...vc.batches[0].colors.slice(0, 3)], [0.5, 0.25, 1]);
assert.equal(vc.batches[0].colors.length, 9);
const white = m.parseObj("v 0 0 0 1 1 1 1\nv 1 0 0 1 1 1 1\nv 0 1 0 1 1 1 1\nf 1 2 3\n");
assert.equal(white.batches[0].colors, undefined, "all-white colours are dropped");
assert.equal(m.parseObj("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n").batches[0].colors, undefined);
const c255 = m.parseObj("v 0 0 0 255 128 0 255\nv 1 0 0 255 255 255 255\nv 0 1 0 255 255 255 255\nf 1 2 3\n");
assert.ok(Math.abs(c255.batches[0].colors[1] - 128 / 255) < 1e-6, "0-255 colours are scaled");

// ── cache keys ───────────────────────────────────────────────────────────────
const A = { id: 5, assetType: { id: 8, name: "Hat" }, currentVersionId: 9 }, B2 = { id: 3, assetType: { id: 11, name: "Shirt" } };
const k1 = m.definitionKey(m.renderBody({ playerAvatarType: "R15", scales: { height: 1, width: 1 }, bodyColor3s: { headColor3: "AABBCC" }, assets: [A, B2] }));
const k2 = m.definitionKey(m.renderBody({ playerAvatarType: "R15", scales: { width: 1, height: 1 }, bodyColor3s: { headColor3: "#AABBCC" }, assets: [B2, A] }));
assert.equal(k1, k2, "same avatar, any key/asset order → same key");
assert.match(k1, /^[0-9a-f]{16}$/);
const mk = (o) => m.definitionKey(m.renderBody({ playerAvatarType: "R15", scales: { height: 1 }, bodyColor3s: { headColor3: "AABBCC" }, assets: [A, B2], ...o }));
assert.notEqual(mk({}), mk({ assets: [A] }), "an asset removed changes the key");
assert.notEqual(mk({}), mk({ assets: [A, { ...B2, id: 4 }] }), "a different asset id changes the key");
assert.notEqual(mk({}), mk({ bodyColor3s: { headColor3: "AABBCD" } }), "a colour change changes the key");
assert.notEqual(mk({}), mk({ scales: { height: 1.05 } }), "a scale change changes the key");
assert.notEqual(mk({}), mk({ playerAvatarType: "R6" }), "R6 vs R15 changes the key");
assert.notEqual(mk({}), mk({ assets: [{ ...A, currentVersionId: 10 }, B2] }), "a new asset version changes the key");
assert.equal(m.stableStringify({ b: 1, a: [2, { d: 1, c: undefined }] }), '{"a":[2,{"d":1}],"b":1}');

// ── building "this item on that avatar" ───────────────────────────────────────
const worn = { playerAvatarType: "R15", scales: { height: 1 }, bodyColor3s: { headColor3: "112233" }, assets: [
  { id: 10, assetType: { id: 11, name: "Shirt" }, currentVersionId: 1 }, { id: 11, assetType: { id: 12, name: "Pants" } },
  { id: 12, assetType: { id: 8, name: "Hat" } }, { id: 13, assetType: { id: 41, name: "HairAccessory" } }] };
const frozen = JSON.stringify(worn);
const ids = (a) => a.assets.map((x) => x.id).join();
let r = m.buildItemAvatar(worn, { id: 99, assetTypeId: 11 }); // a shirt replaces the worn shirt
assert.equal(ids(r), "11,12,13,99"); assert.equal(r.assets.at(-1).assetType.name, "Shirt");
assert.equal(JSON.stringify(worn), frozen, "base avatar is not mutated");
r = m.buildItemAvatar(worn, { id: 98, assetTypeId: 12 }); assert.equal(ids(r), "10,12,13,98", "pants replace pants");
r = m.buildItemAvatar(worn, { id: 97, assetTypeId: 8 }); assert.equal(ids(r), "10,11,12,13,97", "a second hat is added");
r = m.buildItemAvatar(worn, { id: 96, assetTypeId: 41 }); assert.equal(ids(r), "10,11,12,96", "new hair replaces the worn hair");
r = m.buildItemAvatar(worn, { id: 10, assetTypeId: 11 }); assert.equal(ids(r), "10,11,12,13", "already worn: unchanged, no duplicate");
assert.equal(r.bodyColor3s.headColor3, "112233"); assert.equal(r.playerAvatarType, "R15"); // body settings are kept
r = m.buildItemAvatar({ ...worn, assets: [{ id: 1, assetType: { id: 17, name: "Head" } }] }, { id: 2, assetTypeId: 79 });
assert.equal(ids(r), "2", "a dynamic head replaces a classic head");
const full = { ...worn, assets: Array.from({ length: 10 }, (_, i) => ({ id: 200 + i, assetType: { id: i < 3 ? 8 : 43, name: "x" } })) }; // 3 hats + 7 neck
r = m.buildItemAvatar(full, { id: 300, assetTypeId: 8 });
assert.equal(r.assets.filter((a) => [8, 41, 42, 43, 44, 45, 46, 47, 57, 58].includes(a.assetType.id)).length, 10, "never above 10 accessories");
assert.ok(!r.assets.some((a) => a.id === 200) && r.assets.some((a) => a.id === 300) && r.assets.some((a) => a.id === 201), "the oldest hat makes room");
const man = m.buildItemAvatar(null, { id: 42, assetTypeId: 8 });
assert.equal(man.playerAvatarType, "R15"); assert.equal(man.bodyColor3s.headColor3, "A3A2A5"); assert.equal(ids(man), "42");
const body = m.renderBody(man); assert.equal(body.avatarDefinition.bodyColors.torsoColor, "#A3A2A5"); assert.deepEqual(body.avatarDefinition.assets, [{ id: 42, assetType: { id: 8, name: "Hat" } }]);
for (const t of [3, 9, 10, 13, 32, 34, 48, 51, 61, 78, undefined]) assert.equal(m.buildItemAvatar(worn, { id: 1, assetTypeId: t }), null, "not previewable: type " + t);
assert.ok(m.previewable(8) && m.previewable(11) && m.previewable(67) && !m.previewable(51) && !m.previewable(undefined));
assert.deepEqual(m.mannequinAvatar().assets, []);

// ── camera fit: the whole box stays in view for wide AND narrow views ─────────
const FOV = Math.PI / 6, tall = { x: -1, y: 0, z: -0.5 }, tallMax = { x: 1, y: 6, z: 0.5 };
const dWide = m.fitDistance(tall, tallMax, FOV, 2), dSq = m.fitDistance(tall, tallMax, FOV, 1), dNarrow = m.fitDistance(tall, tallMax, FOV, 0.3);
assert.ok(dWide <= dSq && dSq < dNarrow, "a narrower view needs more distance");
const halfV = Math.atan(3 / (dWide - 0.5)); assert.ok(halfV < FOV / 2, "tall box fits the vertical view with room");
const halfH = Math.atan(1 / (dNarrow - 1) / 0.3); assert.ok(halfH < FOV / 2 + 1e-9, "box fits a narrow view horizontally: " + halfH);
assert.ok(m.fitDistance(tall, tallMax, FOV, 0) > 0 && Number.isFinite(m.fitDistance(tall, tallMax, FOV, 0)));
// notes
assert.match(m.plainNote("login"), /^Log in to Roblox/); assert.match(m.plainNote("rate", 12), /12 s/); assert.match(m.failNote("rate", 0), /30 s/);
assert.equal(new m.Avatar3dError("rate", "x", 7).retryAfter, 7);
console.log("avatar3d unit: ALL PASS");

// hashUrl host allow-list (security review L2)
{
  assert.equal(m.hashUrl("https://t7.rbxcdn.com/abc"), "https://t7.rbxcdn.com/abc");
  for (const bad of ["https://evil.example/x.obj", "http://t7.rbxcdn.com/abc", "https://rbxcdn.com.evil.example/a", "//evil.example/a", "javascript:alert(1)", "data:text/plain,hi", "a b", "../../x", ""]) {
    assert.throws(() => m.hashUrl(bad), undefined, "must reject " + bad);
  }
  assert.match(m.hashUrl("0123456789abcdef0123456789abcdef"), /^https:\/\/t[0-7]\.rbxcdn\.com\/0123456789abcdef0123456789abcdef$/);
}
console.log("avatar3d hashUrl allow-list ok");
