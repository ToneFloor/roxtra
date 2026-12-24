// Our 3D engine without a screen: mesh files, the body's stretch, movements, the saved form, the camera, and that stopping leaves nothing behind.
// Breaks if: a mesh version is read wrongly, a body gets other sizes than Roblox gives it, an animation or a face stands wrong at a moment, a reshaped head's face leaves the new shape when it moves, a saved avatar
// changes when it is opened and saved again, a stranger's file fills the memory or never ends, a dead helper thread or a file server that says nothing leaves the editor loading for ever, a figure loses its pieces while another one is made, a higher `turn` moves the camera the wrong way, or the helper thread goes on after the editor closed.
// The files in here are made up. The numbers of the stretch were measured on bodies Roblox built.
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { load } from "../kit.mjs";
import { loadPage } from "./frame.mjs";

const DIR = "./features/avatar/editor/engine", E = await loadPage([...["view", "mesh", "mold", "rbxm", "clip", "pack", "body", "link", "zstd"].map((f) => `export * from "${DIR}/${f}";`), `export { stretch } from "${DIR}/rig"; export { patient } from "./features/avatar/editor/page/wire";`].join("\n"));
const close = (a, b, by, what = "") => { assert.equal(a.length, b.length, `${what} length`); [...a].forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= by, `${what} [${i}] is ${v}, not ${b[i]}`)); };

// ── the camera ──
const BOX = { lo: [-2, 0, -1], hi: [2, 5, 1] }, HEAD = { lo: [-0.6, 4, -0.6], hi: [0.6, 5.2, 0.6] }, shot = (p, tall = 5) => E.poseShot({ kind: "body", old: false, fov: 50, turn: 0, distance: 1, ...p }, BOX, HEAD, [0, 4.6, 0], tall, 0), away = (s) => Math.hypot(...s.eye.map((v, i) => v - s.at[i]));
test("a higher turn moves the camera to the viewer's right, for both pictures", () => {
  for (const kind of ["body", "head"]) { const x = (turn) => shot({ kind, turn }).eye[0]; assert.ok(x(30) < -0.5, kind); assert.ok(x(-30) > 0.5, kind); }
});
test("a wider lens keeps the figure's size on the picture", () => { const tall = (fov) => away(shot({ fov })) * Math.tan(fov * Math.PI / 360); assert.ok(Math.abs(tall(30) - tall(80)) < 1e-6); });
test("Roblox's own two cameras", () => {
  const s = shot({ old: true, fov: 70 }); close(s.at, [0, 2.5, 0], 1e-9); assert.ok(Math.abs(away(s) - Math.hypot(4, 5, 2) / 2 / Math.sin(35 * Math.PI / 180)) < 1e-3); close(s.eye.map((v, i) => (v - s.at[i]) / away(s)), [-0.4056, 0.4056, -0.8192], 1e-3);
  // an emote with a raised arm doesn't push the camera of the own settings away
  assert.equal(away(shot({}, 5)), away(E.poseShot({ kind: "body", old: false, fov: 50, turn: 0, distance: 1 }, { ...BOX, hi: [2, 9, 1] }, HEAD, [0, 4.6, 0], 5, 0)));
});

// ── mesh files: one square of two triangles, in every version ──
const enc = new TextEncoder(), join = (...p) => { const all = p.flat(9).map((x) => typeof x === "string" ? enc.encode(x) : x), out = new Uint8Array(all.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of all) { out.set(a, o); o += a.length; } return out; };
const le = (size, f) => (...v) => { const b = new Uint8Array(v.length * size), d = new DataView(b.buffer); v.forEach((x, i) => d[f](i * size, x, true)); return b; }, u8 = le(1, "setUint8"), u16 = le(2, "setUint16"), u32 = le(4, "setUint32"), f32 = le(4, "setFloat32");
const P = [[0, 0, 0], [2, 0, 0], [2, 4, 0], [0, 4, 0]], UV = [[0, 1], [1, 1], [1, 0], [0, 0]], FACES = [0, 1, 2, 0, 2, 3], COARSE = [0, 1, 3], RED = [255, 0, 0, 255];
const corner = (i, size) => [f32(...P[i], 0, 0, 1, ...UV[i]), u8(254, 127, 127, 254), size >= 40 ? u8(...RED) : []], corners = (size) => P.map((_, i) => corner(i, size));
const textual = (v, k) => `version ${v}\n2\n${FACES.map((i) => `[${P[i].map((x) => x * k)}][0,0,1][${UV[i][0]},${1 - UV[i][1]},0]`).join("")}`;
const bones = [u32(0), u16(0xffff, 0xffff), f32(0), f32(1, 0, 0, 0, 1, 0, 0, 0, 1), f32(0, 0, 0), u32(5), u16(0, 0), f32(0), f32(1, 0, 0, 0, 1, 0, 0, 0, 1), f32(0, 4, 0)], names = "Root\0Jaw\0";
const weights = P.map((_, i) => [u8(1, 0, 0, 0), u8(...(i < 2 ? [255, 0, 0, 0] : [55, 200, 0, 0]))]), subset = [u32(0, 2, 0, 4, 2), u16(1, 0, ...Array(24).fill(0xffff))]; // the first number of the subset stands for bone 1
const facs = () => { const bone = "Jaw\0", control = "JawDrop\0Pucker\0", grids = [0, 1, 2, 3, 4, 5].map((k) => k === 5 ? [u16(2), u32(1, 3), f32(-30, 30), u16(65535, 0, 32768)] : [u16(1), u32(1, 3), f32(k === 1 ? -0.5 : 0, 0, 0)]), g = join(grids); return join(u32(bone.length, control.length, g.length, 0, 4, 0), bone, control, g, u16(0, 1)); };
const v4 = (ver) => { const F = facs(), five = ver >= "5"; return join(`version ${ver}\n`, u16(five ? 32 : 24, 0), u32(4, 3), u16(3, 2), u32(names.length), u16(1, 0), five ? u32(1, F.length) : [], corners(40), weights, u32(...FACES, ...COARSE), u32(0, 2, 3), bones, names, subset, five ? F : []); };
const chunk = (name, kind, ...data) => { const b = join(data); return [name.padEnd(8, "\0"), u32(kind, b.length), b]; }, more = () => [chunk("LODS", 1, u16(0), u8(1), u32(3), u32(0, 2, 3)), chunk("SKINNING", 1, u32(4), weights, u32(2), bones, u32(names.length), names, u32(1), subset), chunk("FACS", 1, u32(facs().length), facs())];
const FILES = {
  "1.00": textual("1.00", 2), "1.01": textual("1.01", 1),
  "2.00": ["version 2.00\n", u16(12), u8(40, 12), u32(4, 2), corners(40), u32(...FACES)], "2.00 without colours": ["version 2.00\n", u16(12), u8(36, 12), u32(4, 2), corners(36), u32(...FACES)],
  "3.01": ["version 3.01\n", u16(16), u8(40, 12), u16(4, 3), u32(4, 3), corners(40), u32(...FACES, ...COARSE), u32(0, 2, 3)],
  "4.01": v4("4.01"), "5.00": v4("5.00"), "6.00": ["version 6.00\n", chunk("COREMESH", 1, u32(4), corners(40), u32(3), u32(...FACES, ...COARSE)), more()], "7.00": ["version 7.00\n", chunk("COREMESH", 2, u32(3), u8(7, 7, 7)), more()],
};
test("every mesh version gives the same square, and only the finest one", () => {
  for (const [ver, f] of Object.entries(FILES)) {
    const b = join(f), packed = E.isPacked(b); assert.equal(packed, ver === "7.00", ver);
    const m = E.readMesh(b, (x) => { assert.deepEqual([...x], [7, 7, 7], "the packed bytes go to the decoder"); return { pos: Float32Array.from(P.flat()), nor: Float32Array.from(P.flatMap(() => [0, 0, 1])), uv: Float32Array.from(UV.flat()), tan: null, col: null, idx: Uint32Array.from([...FACES, ...COARSE]) }; });
    const at = (list, k) => [...m.idx].flatMap((i) => [...list.slice(i * k, i * k + k)]); assert.equal(m.idx.length, 6, `${ver}: two triangles`);
    close(at(m.pos, 3), FACES.flatMap((i) => P[i]), 1e-6, `${ver} places`); close(at(m.nor, 3), FACES.flatMap(() => [0, 0, 1]), 1e-6, `${ver} normals`); close(at(m.uv, 2), FACES.flatMap((i) => UV[i]), 1e-6, `${ver} picture`);
    if (ver >= "2.00" && !packed) { assert.deepEqual([...m.tan.slice(0, 4)], [127, 0, 0, 127], `${ver} tangents`); assert.deepEqual(m.col && [...m.col.slice(0, 4)], ver.includes("without") ? null : RED, `${ver} colours`); }
    if (ver < "4") { assert.equal(m.bones.length, 0, ver); continue; }
    assert.deepEqual(m.bones.map((x) => [x.name, x.up, x.at[1]]), [["Root", -1, 0], ["Jaw", 0, 4]], ver); assert.deepEqual([...m.joint.slice(8, 10), ...m.weight.slice(8, 10)], [0, 1, 55, 200], `${ver} weights`);
  }
});
test("a face's movements, alone and together", () => {
  for (const v of ["5.00", "6.00", "7.00"]) { const { facs: f } = E.readMesh(join(FILES[v]), () => ({ pos: Float32Array.from(P.flat()), nor: new Float32Array(12), uv: new Float32Array(8), tan: null, col: null, idx: Uint32Array.from([...FACES, ...COARSE]) })); assert.deepEqual([f.bones, f.controls, f.poses.map((p) => p.of)], [["Jaw"], ["JawDrop", "Pucker"], [[0], [1], [0, 1]]], v); close(f.poses[0].by, [0, -0.5, 0, 0, 0, 30], 1e-3, v); close(f.poses[1].by, [0, 0, 0, 0, 0, -30], 1e-3, v); }
});
test("a broken or unknown mesh is an error, not a crash or half a thing", () => {
  assert.throws(() => E.readMesh(join("version 9.00\n", u32(1))), /Unknown mesh version 9\.00/); assert.throws(() => E.readMesh(join(FILES["2.00"]).slice(0, 90)));
  assert.throws(() => E.readMesh(join("version 2.00\n", u16(12), u8(40, 12), u32(4, 1), corners(40), u32(0, 1, 9))), /triangle/); assert.throws(() => E.readMesh(join("version 2.00\n", u16(12), u8(40, 12), u32(4e9, 2))), /cut off/);
});

const O = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
// ── the body ──
const LOOK = (scales, type = "R15") => ({ type, assets: [], colors: null, scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0, ...scales } }), none = { model: async () => { throw new Error("no file"); }, lost() {} };
test("every part is stretched as Roblox does it", async () => {
  close(E.stretch("UpperTorso", "Classic", 0, 0), [1, 1, 1], 1e-9); close(E.stretch("LeftUpperLeg", "Classic", 1, 0), [1.023, 1.506, 1.023], 0.002); close(E.stretch("Head", "Normal", 0, 0), [1.6, 1.6, 1.6], 0.002);
  close(E.stretch("RightFoot", "Classic", 1, 1), [1.03, 1.133, 1.004], 0.002); close(E.stretch("LowerTorso", "Normal", 1, 1), [0.9542, 0.767, 0.8889], 0.002); close(E.stretch("LeftHand", "Slender", 1, 0), [1.125, 1, 1.125], 0.002);
  const half = [0, 1, 2].map((i) => 0.5 * 1 + 0.5 * (0.5 * [1.129, 1.342, 1.132][i] + 0.5 * [1.004, 1.208, 1.006][i])); close(E.stretch("LeftLowerArm", "Classic", 0.5, 0.5), half, 0.002);
  const b = await E.makeBody(LOOK({ height: 0.9, width: 0.7, depth: 0.85, head: 0.95 }), none), size = (n) => b.parts.get(n).size; close(size("UpperTorso"), [1.4, 1.44, 0.85], 1e-3); close(size("Head"), [1.1364, 1.1428, 1.138], 1e-3); // the head has a size of its own
  const r6 = await E.makeBody(LOOK({ height: 0.9, bodyType: 1 }, "R6"), none); close(r6.parts.get("Torso").size, [2, 2, 1], 1e-9); assert.equal(r6.hip, 3);
});

// ── movements ──
const prop = (t, name, v) => `<${t} name="${name}">${v}</${t}>`, item = (cls, name, props, kids = "") => `<Item class="${cls}" referent="R${Math.random()}"><Properties>${prop("string", "Name", name)}${props}</Properties>${kids}</Item>`, clip = (x) => E.readClip(1, E.readModel(enc.encode(`<roblox version="4">${x}</roblox>`)));
const place = (x, y, z, r = [1, 0, 0, 0, 1, 0, 0, 0, 1]) => `<CoordinateFrame name="CFrame"><X>${x}</X><Y>${y}</Y><Z>${z}</Z>${["R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22"].map((k, i) => `<${k}>${r[i]}</${k}>`).join("")}</CoordinateFrame>`;
const row = (c, name, t) => { const o = (Math.round(t * c.rate) * c.names.length + c.names.indexOf(name)) * 7; return [...c.table.slice(o, o + 7)]; }, H = Math.SQRT1_2;
test("an animation of keyframes", () => {
  const pose = (n, x, r, style = 0, kids = "", w = 1) => item("Pose", n, place(x, 0, 0, r) + prop("float", "Weight", w) + prop("token", "EasingStyle", style) + prop("token", "EasingDirection", 0), kids), quarter = [0, 0, 1, 0, 1, 0, -1, 0, 0];
  const frame = (t, kids) => item("Keyframe", "Keyframe", prop("float", "Time", t), kids), c = clip(item("KeyframeSequence", "Turn", prop("token", "Priority", 1000) + prop("float", "AuthoredHipHeight", 2.5), [ // not in order, as in many files
    frame(1, pose("LowerTorso", 2, quarter, 0, pose("UpperTorso", 1))), frame(0, pose("LowerTorso", 0, undefined, 0, pose("UpperTorso", 5, undefined, 1)) + item("Folder", "FaceControls", "", item("NumberPose", "JawDrop", prop("double", "Value", 0.25) + prop("float", "Weight", 1)))), frame(0.5, pose("LowerTorso", 9, undefined, 0, "", 0))].join("")));
  assert.deepEqual([c.long, c.rate, c.steps, c.marks, c.hip, c.strong], [1, 60, 61, [0, 0.5, 1], 2.5, false]);
  close(row(c, "LowerTorso", 0.5), [1, 0, 0, 0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)], 1e-5, "half way: even speed, and a pose without weight counts for nothing"); close(row(c, "LowerTorso", 1).map(Math.abs), [2, 0, 0, 0, H, 0, H], 1e-5, "the end");
  assert.equal(row(c, "UpperTorso", 0.9)[0], 5, "a constant key holds until the next"); assert.deepEqual([c.controls, c.face[0], c.face[60]], [["JawDrop"], 0.25, 0.25]);
});
test("an animation of curves", () => {
  // each key: how it goes on (0 stays, 1 straight, 2 bent), a flag, the value, the slope before and after; then the moments in 1/2400 s
  const keys = (...k) => Buffer.from(join(u32(2, k.length), k.map(([, how, v, a = 0, b = 0]) => [u8(how, 0), f32(v, a, b)]), u32(1, k.length), k.map(([t]) => u32(t * 2400)))).toString("base64"), curve = (n, ...k) => item("FloatCurve", n, `<BinaryString name="ValuesAndTimes">${keys(...k)}</BinaryString>`);
  const c = clip(item("CurveAnimation", "Wave", prop("token", "Priority", 2), item("Folder", "HumanoidRootPart", "", item("Folder", "LowerTorso", "", item("Vector3Curve", "Position", "", curve("X", [0, 1, 0], [2, 1, 4]) + curve("Y", [0, 0, 3], [1, 0, 7]) + curve("Z", [0, 2, 0, 0, 1], [2, 2, 1, 0, 0])) + item("EulerRotationCurve", "Rotation", prop("token", "RotationOrder", 0), curve("Y", [0, 1, 0], [2, 1, Math.PI / 2])))) + item("Folder", "FaceControls", "", curve("Pucker", [0, 1, 0], [1, 1, 1]))));
  assert.deepEqual([c.long, c.steps, c.names, c.controls, c.strong], [2, 121, ["LowerTorso"], ["Pucker"], true]);
  close(row(c, "LowerTorso", 0.5), [1, 3, 0.4375, 0, Math.sin(Math.PI / 16), 0, Math.cos(Math.PI / 16)], 1e-5, "straight, constant and bent"); close(row(c, "LowerTorso", 2).slice(0, 3), [4, 7, 1], 1e-5); close([c.face[30], c.face[90]], [0.5, 1], 1e-5);
});
test("a file without an animation is none, and a damaged one is an error", () => { assert.equal(clip(item("Folder", "Nothing", "")), null); assert.throws(() => E.readModel(enc.encode("<html>no</html>")), /not a model/); assert.throws(() => E.readModel(join("<roblox!", new Uint8Array(24), "INST", u32(0, 500, 0), new Uint8Array(40)))); });

test("Roblox's picture keeps the mood's smile, and an emote moves the face", async () => {
  const M = await load("features/avatar/editor/engine/motion.ts"), face = (id, v, strong) => ({ clip: { id, rate: 60, steps: 1, long: 0, names: [], table: new Float32Array(), controls: ["Smile", "JawDrop"], face: Float32Array.from([v, v]), marks: [0], hip: 2, strong } });
  const clips = { 1: face(1, 0.8, false), 2: face(2, 0.1, false), 3: face(3, 0.3, true) }; clips[1].clip.controls = ["Smile"]; clips[1].clip.face = Float32Array.from([0.8]);
  const bone = (name, up) => ({ name, up, c0: O, c1: O, at: O }), obj = () => ({ matrix: { x: null, fromArray(a) { this.x = [...a]; } }, matrixWorldNeedsUpdate: false }), bones = [obj(), obj()], by = (x, v) => Float32Array.from([0, 1, 2, 3, 4, 5].map((i) => i === x ? v : 0));
  const figure = { type: "R15", bones: [bone("Head", -1), bone("Lip", 0)], hip: 2, moves: { idle: [[2, 1]], pose: [[2, 1]], mood: [[1, 1]] }, calm: false, armed: false, face: { bones: [1], controls: ["Smile", "JawDrop"], poses: [{ of: [0], by: by(0, 1) }, { of: [1], by: by(1, 1) }] } };
  const m = M.makeMotion(async (id) => clips[id], () => {}); await m.freeze(null); await m.take({ figure, bones }); const lip = () => bones[1].matrix.x.slice(12, 14).map((v) => Math.round(v * 100) / 100);
  assert.deepEqual(lip().map(Math.abs), [0.8, 0.1], "the smile stays, what the mood says nothing about follows the pose"); m.play({ emote: 3 }); await m.freeze({ seconds: 0 }); assert.deepEqual(lip().map(Math.abs), [0.3, 0.3]); m.stop();
});
test("the arm that holds something stays up in the picture, standing and walking, whatever the priority of the worn movement; an emote moves both arms", async () => { // breaks if a cup hangs down at the leg
  const M = await load("features/avatar/editor/engine/motion.ts"), names = ["LeftUpperArm", "RightUpperArm"], clip = (id, x, strong, of = names) => ({ clip: { id, rate: 60, steps: 1, long: 0, names: of, table: Float32Array.from(of.flatMap(() => [x, 0, 0, 0, 0, 0, 1])), controls: [], face: new Float32Array(), marks: [0], hip: 2, strong } });
  const clips = { 1: clip(1, 0.1, true), 2: clip(2, 0.2, true), 3: clip(3, 0.3, true), 4: clip(4, 0.4, true), 9: clip(9, 0.9, false, ["RightUpperArm"]) }, obj = () => ({ matrix: { x: null, fromArray(a) { this.x = [...a]; } }, matrixWorldNeedsUpdate: false }), bones = [obj(), obj(), obj(), obj()];
  const figure = { type: "R15", bones: ["HumanoidRootPart", "LowerTorso", ...names].map((name) => ({ name, up: -1, c0: O, c1: O, at: O })), hip: 2, moves: { idle: [[1, 1]], walk: [[2, 1]], pose: [[3, 1]], tool: [[9, 1]] }, calm: false, armed: true, face: null }, arms = () => bones.slice(2).map((b) => Math.round(Math.abs(b.matrix.x[12]) * 100) / 100);
  const m = M.makeMotion(async (id) => clips[id], () => {}); await m.take({ figure, bones }); assert.deepEqual(arms(), [0.1, 0.9], "idle");
  await m.freeze(null); assert.deepEqual(arms(), [0.3, 0.9], "Roblox's picture: the pose of the worn idle");
  for (const [p, want] of [[{ move: "walk" }, [0.2, 0.9]], [{ emote: 4 }, [0.4, 0.4]]]) { m.play(p); await soon(); m.step(1); assert.deepEqual(arms(), want, JSON.stringify(p)); }
  await m.take({ figure: { ...figure, moves: { ...figure.moves, pose: undefined } }, bones }); m.play({ move: "idle" }); await m.freeze(null); assert.deepEqual(arms(), [0, 0.9], "without a pose: at rest"); m.stop();
});
test("a movement that can't be loaded: said once, and the figure idles; an emote idles on an R6 body too, and dances again on R15", async () => { // breaks if the figure goes on idling without a word, or stands stiff
  const M = await load("features/avatar/editor/engine/motion.ts"), clip = (id) => ({ clip: { id, rate: 60, steps: 1, long: 0, names: [], table: new Float32Array(), controls: [], face: new Float32Array(), marks: [0], hip: 2, strong: false } }), asked = [], obj = () => ({ matrix: { fromArray() {} }, matrixWorldNeedsUpdate: false });
  const body = (type) => ({ figure: { type, bones: [{ name: "HumanoidRootPart", up: -1, c0: O, c1: O, at: O }], hip: 2, moves: { idle: [[2, 1]] }, calm: false, armed: false, face: null }, bones: [obj()] }); let said = 0;
  const m = M.makeMotion(async (id) => { asked.push(id); return id === 9 ? { clip: null } : clip(id); }, () => {}, () => { said++; }); await m.take(body("R15"));
  m.play({ emote: 9 }); await soon(); assert.deepEqual([said, m.what, asked.at(-1)], [1, { move: "idle" }, 2]); await m.take(body("R15")); assert.equal(said, 1, "a new figure says it no second time");
  m.play({ emote: 3 }); await soon(); await m.take(body("R6")); assert.equal(asked.at(-1), 2); await m.take(body("R15")); assert.deepEqual([asked.at(-1), said], [3, 1]); m.stop();
});
test("the figure looks at the viewer for a while, turns back, and then all is still, also with reduced motion", async () => {
  const M = await load("features/avatar/editor/engine/motion.ts"), obj = () => ({ matrix: { x: null, fromArray(a) { this.x = [...a]; } }, matrixWorldNeedsUpdate: false }), bones = [obj(), obj(), obj()], figure = { type: "R15", bones: ["HumanoidRootPart", "UpperTorso", "Head"].map((name, i) => ({ name, up: i - 1, c0: O, c1: O, at: O })), hip: 2, moves: {}, calm: false, armed: false, face: null };
  const m = M.makeMotion(async () => ({ clip: null }), () => {}), stands = () => bones.flatMap((b) => b.matrix.x); await m.take({ figure, bones }); const rest = stands(); let n = 0, there; m.look(() => [-9, 1, 0]);
  for (; m.step(1 / 60, false) && n < 3000; n++) if (n === 240) there = stands(); assert.ok(there.some((v, i) => Math.abs(v - rest[i]) > 0.3), "it turns"); assert.ok(n > 480 && n < 660, `after ${n} frames nothing is drawn any more`); assert.deepEqual(stands(), rest);
});

// ── the saved form ──
test("a saved avatar opens as it was, and saving it again gives the same bytes", async () => {
  const BYTES = [1 | 2 | 4, 10, 0, 0, 0, 105, 100, 90, 95, 30, 50, 0xff, 0xcc, 0x99, 15, 0x15, 0xcd, 0x5b, 7, 12, 255, 128, 0, 170, 128, 128, 85, 85, 170, 64 | 128, 1, 0, 0, 0, 6, 0, 0, 0, ...Buffer.from("Bandit"), 16, 1, 0, 0, 0, 1, 0, 0, 0]; // 123456789, 1 and 4294967297
  const buffer = Buffer.from(BYTES).toString("base64").replaceAll("+", "-").replaceAll("/", "_"), l = E.unpackLook(buffer);
  assert.deepEqual([l.type, l.scales, new Set(Object.values(l.colors))], ["R15", { height: 1.05, width: 1, depth: 0.9, head: 0.95, bodyType: 0.3, proportion: 0.5 }, new Set(["#FFCC99"])]); assert.equal(Object.keys(l.colors).length, 6); assert.deepEqual(l.items.map((x) => x.id), [123456789, 1, 4294967297]);
  const { order, position: p, rotation: r, scale: s } = l.items[0].meta; assert.deepEqual([order, p, r, s].map((v) => JSON.stringify(v)), ['12', '{"X":1,"Y":0,"Z":-1}', '{"X":30,"Y":0,"Z":0}', '{"X":1,"Y":1,"Z":1.5}']); assert.deepEqual(l.items[1].meta, { version: 1, staticFacialAnimation: true, headShape: "Bandit" }); assert.equal(l.items[2].meta, undefined);
  const known = new Map([[123456789, { name: "Coat", type: 67 }], [1, { name: "Head", type: 79 }], [77, { name: "Sky", type: 92 }]]), doc = await E.openSaved({ name: "x", id: 1, date: 1, buffer, bg: 77 }, async () => known);
  assert.deepEqual([E.gone.get(doc.look.assets), doc.bg.id, doc.look.assets.map((a) => a.name)], [[4294967297], 77, ["Coat", "Head"]]); known.set(4294967297, { name: "Hat", type: 8 }); const again = await E.openSaved({ name: "x", id: 1, date: 1, buffer }, async () => known);
  assert.equal(E.packLook(again.look, 10), buffer); const j = E.savedForm(doc, "Me", 10); assert.deepEqual([j.name, j.creator, j.bg], ["Me", 10, 77]);
});
test("a saved avatar that is cut off is never half opened", () => { const whole = [3, 100, 100, 100, 100, 0, 1, 2, 3, 0, 9, 0, 0, 0], b = (n) => Buffer.from(whole.slice(0, n)).toString("base64"); assert.equal(E.unpackLook(b(14)).items[0].id, 9); for (const n of [0, 3, 7, 11, 13]) assert.throws(() => E.unpackLook(b(n)), /damaged/, `${n} bytes`); assert.throws(() => E.unpackLook("no!"), /damaged/); });

// ── the helper thread, played by a stand-in ──
const figure = (more = {}) => ({ lost: [], images: [], clips: [], sparks: [], ...more }), hatted = (...ids) => ({ ...LOOK({}), assets: ids.map((id) => ({ id, name: `${id}`, assetType: { id: 8, name: "Hat" } })) });
/** Runs `play` with fake threads; `made` has all that were started. `order` asks for a look, and `got` hears what became of it: its name and what is missing; "late", "bare" or "error". */
async function threads(play) {
  const made = [], asked = [], was = { Worker: globalThis.Worker, chrome: globalThis.chrome, fetch: globalThis.fetch }, stop = new AbortController(), got = [];
  globalThis.Worker = class { sent = []; ended = 0; constructor(u) { this.url = u; made.push(this); } postMessage(m) { this.sent.push(m); } terminate() { this.ended++; } hear(data) { this.onmessage({ data }); } }; globalThis.chrome = { runtime: { getURL: (p) => `chrome-extension://x/${p}` } };
  globalThis.fetch = (url, { signal }) => { asked.push(signal); return new Promise(() => {}); };
  const link = E.makeLink(stop.signal), order = (name, look) => { void link.make(look, null, false, []).then(({ f, late, bare }) => got.push([name, f ? f.lost : late ? "late" : "error", ...(f && bare ? ["bare"] : [])])); };
  try { await play({ made, asked, stop, got, link, order }); } finally { stop.abort(); Object.assign(globalThis, was); }
}
const soon = () => new Promise((r) => { setImmediate(r); });
test("stopping ends the helper thread, and nothing of it arrives any more", () => threads(async ({ made: [w], asked, stop, got, order }) => {
  assert.match(w.url, /avatar\/page\/engine-build\.js$/); order("a", LOOK({})); assert.equal(w.sent[0].do, "make"); w.hear({ is: "figure", seq: 1, figure: figure() }); await soon(); assert.deepEqual(got, [["a", []]]);
  w.hear({ is: "need", n: 5, ref: "avatar/heads/head.mesh", format: "" }); await soon(); assert.ok(asked[0] && !asked[0].aborted, "a file is on its way"); order("b", LOOK({}));
  stop.abort(); assert.equal(w.ended, 1, "the thread is stopped"); assert.ok(asked[0].aborted, "the request too"); await soon(); assert.deepEqual(got.pop(), ["b", "late"], "who waits hears that nothing comes");
  w.hear({ is: "figure", seq: 2, figure: figure() }); order("c", LOOK({})); await soon(); assert.deepEqual([got.length, w.sent.length], [1, 2], "nothing comes and nothing goes");
}));
test("a thread that is stuck or dead is replaced, and the figure comes without the item it was busy with", async () => {
  mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  try {
    await threads(async ({ made, got, link, order }) => {
      const look = hatted(7, 8), answer = link.clip(99), last = () => made.at(-1).sent.filter((m) => m.do === "make").at(-1); order("1", look); made[0].hear({ is: "at", id: 7 });
      mock.timers.tick(15_000); assert.equal(made.length, 1, "15 s of work are allowed"); made[0].hear({ is: "here" }); mock.timers.tick(5_000); assert.equal(made.length, 1, "and one that answers may wait for its files");
      mock.timers.tick(5_000); assert.deepEqual([made.length, made[0].ended], [2, 1], "one that doesn't answer is replaced"); assert.deepEqual(last().look.assets.map((a) => a.id), [8]);
      made[1].hear({ is: "figure", seq: 1, figure: figure({ lost: [8] }) }); await soon(); assert.deepEqual(got.pop(), ["1", [7, 8]], "both are named");
      // it dies on something that is no item: all of them go, and when that doesn't help it is an error. The movement gets an answer
      order("2", look); made[1].hear({ is: "at", id: 555 }); made[1].onerror({}); assert.deepEqual([made.length, last().look.assets], [3, []]); assert.equal((await answer).clip, null); made[2].onerror({}); await soon(); assert.deepEqual(got.pop(), ["2", "error"]);
      // the broken hat is taken off while the thread is stuck on it: the new look keeps all it has
      order("3", look); made.at(-1).hear({ is: "at", id: 7 }); order("4", hatted(8)); mock.timers.tick(22_000); await soon(); assert.deepEqual([last().seq, last().look.assets.map((a) => a.id)], [4, [8]]); assert.deepEqual(got.pop(), ["3", "late"]);
      const n = made.length; made.at(-1).hear({ is: "figure", seq: 4, figure: figure() }); mock.timers.tick(90_000); assert.equal(made.length, n, "with nothing to do nobody is watched");
    });
    await threads(async ({ made: [w], order }) => { // a hundred files that never come don't hold up the next one
      order("1", LOOK({})); for (let n = 0; n < 101; n++) w.hear({ is: "need", n, ref: `a${n}.mesh`, format: "" }); await soon(); assert.ok(!w.sent.some((m) => m.do === "file"));
      const beat = setInterval(() => w.hear({ is: "here" }), 500); mock.timers.tick(31_000); await soon(); clearInterval(beat); assert.equal(w.sent.filter((m) => m.do === "file" && !m.bytes).length, 100);
    });
  } finally { mock.timers.reset(); }
});
test("a thread that breaks again and again ends with an error the user can answer, never with a loop", async () => {
  const breaks = (blame, look, others = () => {}) => threads(async ({ made, got, order }) => { others(order); order("it", look); for (let i = 0; i < 40 && !got.some(([n]) => n === "it"); i++) { made.at(-1).hear({ is: "at", id: blame(i) }); made.at(-1).onerror({}); await soon(); } assert.deepEqual(got.at(-1), ["it", "error"]); assert.ok(made.length < 10, `${made.length} threads`); });
  await breaks(() => 7, hatted(7, 8)); await breaks(() => 555, hatted(7, 8)); await breaks((i) => i + 1, hatted(...Array(30).keys())); await breaks(() => 9, hatted(7, 8), (order) => order("other", hatted(9)));
  // one that fails by itself while the thread was busy with an item of another look, which is still being made
  await threads(async ({ made: [w], got, order }) => { order("other", hatted(9)); order("it", hatted(7, 8)); let n = 0; for (; n < 40 && !got.length; n++) { w.hear({ is: "at", id: 9 }); w.hear({ is: "failed", seq: 2 }); await soon(); } assert.deepEqual([got, n < 10], [[["it", "error"]], true], `${n} times`); });
});
test("a file that got no answer is asked for again at once when somebody wants it, one that is gone never", () => threads(async ({ made: [w], link }) => {
  globalThis.fetch = async (url) => { if (/gone/.test(url)) return { ok: false }; throw new TypeError("no answer"); };
  for (const [ref, gone] of [["gone.mesh", true], ["hat.mesh", false]]) { w.hear({ is: "need", n: 1, ref, format: "" }); await soon(); assert.deepEqual(w.sent.at(-1), { do: "file", n: 1, bytes: null, gone }); } link.retry(); assert.equal(w.sent.at(-1).do, "retry");
  const F = await load("features/avatar/editor/engine/files.ts"), asked = [], files = F.makeFiles(async (ref) => { asked.push(ref); throw ref === "gone" ? new F.Gone() : new Error("no answer"); }), both = () => Promise.allSettled(["gone", "lost"].map((r) => files.bytes(r)));
  await both(); await both(); assert.deepEqual(asked, ["gone", "lost"], "a dragged slider doesn't wait for it every time"); files.retry(); await both(); assert.deepEqual(asked, ["gone", "lost", "lost"]);
}));
test("a file server that says nothing is asked again after 8 seconds; a file that has begun is never cut, and what nobody wants any more ends at once", async () => {
  const at = "https://c0.rbxcdn.com/1", was = { fetch: globalThis.fetch, chrome: globalThis.chrome }, asked = [], pass = async (ms) => { mock.timers.tick(ms); for (let i = 0; i < 3; i++) await soon(); }; let told = 0;
  globalThis.fetch = (_, { signal }) => new Promise((answer, no) => { asked.push({ signal, answer }); signal.addEventListener("abort", () => no(signal.reason), { once: true }); }); globalThis.chrome = { runtime: { getURL: () => "chrome-extension://x/", sendMessage: () => { told++; return new Promise(() => {}); } } };
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const file = E.patient(at); await pass(7_900); assert.equal(asked.length, 1); await pass(200); await pass(1_500); assert.equal(asked.length, 2);
    asked[1].answer(new Response("x")); await file; await pass(60_000); assert.equal(asked[1].signal.aborted, false);
    void E.patient("https://assetdelivery.roblox.com/v2/asset?id=1"); await pass(60_000); await pass(60_000); assert.equal(told, 1, "the worker asks again by itself, and a request may wait for its turn there");
    for (const ms of [100, 8_100]) { asked.length = 0; const stop = new AbortController(), p = E.patient(at, { signal: stop.signal }); await pass(ms); stop.abort(); assert.ok(await Promise.race([p, soon().then(soon)]), `stopped after ${ms} ms`); assert.equal(asked.length, 1); }
  } finally { mock.timers.reset(); Object.assign(globalThis, was); }
});
test("a file on a slow line arrives, however long it takes; one that stands still for 30 seconds is given up", () => threads(async ({ made: [w] }) => {
  const pass = async (ms) => { mock.timers.tick(ms); for (let i = 0; i < 12; i++) await soon(); }, file = () => w.sent.find((x) => x.do === "file"); let out;
  globalThis.chrome.runtime.sendMessage = async () => ({ ok: true, value: { status: 200, headers: {}, text: '{"locations":[{"location":"https://c0.rbxcdn.com/1"}]}' } });
  const was = globalThis.fetch; globalThis.fetch = async (u, o) => /rbxcdn/.test(u) ? new Response(new ReadableStream({ start(c) { out = c; o.signal.addEventListener("abort", () => { try { c.error(o.signal.reason); } catch { /* it had ended */ } }); } })) : was(u, o);
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    w.hear({ is: "need", n: 1, ref: 5, format: "" }); await pass(0); for (const x of [1, 2, 3]) { out.enqueue(new Uint8Array([x])); await pass(0); await pass(25_000); } assert.equal(file(), undefined); out.close(); for (let i = 0; i < 500 && !file(); i++) await soon(); assert.deepEqual([...new Uint8Array(file().bytes)], [1, 2, 3]);
    w.sent.length = 0; w.hear({ is: "need", n: 2, ref: 5, format: "" }); await pass(0); out.enqueue(new Uint8Array([1])); await pass(0); await pass(29_000); assert.equal(file(), undefined); await pass(2_000); assert.deepEqual([file().bytes, file().gone], [null, false]);
  } finally { mock.timers.reset(); }
}));
test("a figure keeps its pieces while others come and go", async () => {
  const store = (await load("features/avatar/editor/engine/figure.ts")).makeStore({}, 1), box = (key) => ({ key, pos: new Float32Array(9), nor: new Float32Array(9), uv: new Float32Array(6), idx: Uint32Array.of(0, 1, 2) }), made = (key, more) => figure({ type: "R15", bones: [], geos: [box(key)], pieces: [], hangs: [], tones: [], frames: [], ...more });
  let shut = 0; const late = Promise.withResolvers(), picture = { images: [{ key: "p", bitmap: { close() { shut++; } }, w: 1, h: 1 }] }, wear = (key) => store.during(async (have) => { store.take(made(key), have); store.build(made(key, { pieces: [{ id: 1, geo: key, bone: -1, place: O, skin: { map: null, mode: "over", tone: "body", by: [1, 1, 1], normal: null, rough: null, metal: null, glow: null, alpha: 1, shine: 0, neon: false, double: false } }] })); });
  await wear("old"); const slow = store.during(async (have) => { assert.deepEqual(have, ["old"]); await late.promise; assert.equal(store.take(made("slow", picture), have).length, 1); store.take(made("slow", picture), have); assert.equal(shut, 1, "what came twice is let go"); });
  await store.during(async (have) => { store.take(made("quick"), have); }); for (const k of ["1", "2", "3"]) await wear(k);
  assert.deepEqual(store.have, ["old", "1", "2", "3"], "nobody shows it, but the one on its way counts on it"); late.resolve(); await slow; assert.deepEqual(store.have, ["1", "2", "3"], "then what nobody uses goes"); assert.throws(() => store.take(made("alone"), []), /during/, "and nobody can forget to say so");
  await store.during(async (have) => { store.take(made("3", picture), have); store.forget(); assert.deepEqual([store.have, store.image("p")], [["1", "2", "3"], null], "after a driver reset every picture comes again"); });
});

// ── a head in another shape ──
test("a reshaped head's face lies on the new shape, also while it moves, with the light of its mood", () => {
  /** A bulging front; `tilt`: how much further back it lies towards the top. */
  const sheet = (deep, wide, high, tilt) => {
    const n = 29, spots = Array.from({ length: n * n }, (_, i) => [(i % n) / 20 - 0.7, Math.floor(i / n) / 20 - 0.7]), z = (x, y) => -deep + wide * x * x + high * y * y + tilt * y, way = (x, y) => { const v = [2 * wide * x, 2 * high * y + tilt, -1], l = Math.hypot(...v); return v.map((k) => k / l); };
    const idx = spots.flatMap(([x, y], i) => x < 0.69 && y < 0.69 ? [i, i + 1, i + n, i + 1, i + n + 1, i + n] : []);
    return { z, way, spots, pos: Float32Array.from(spots.flatMap(([x, y]) => [x, y, z(x, y)])), nor: Float32Array.from(spots.flatMap(([x, y]) => way(x, y))), uv: Float32Array.from(spots.flat()), tan: null, col: null, idx: Uint32Array.from(idx), bones: [], joint: null, weight: null, facs: null };
  };
  const plain = sheet(0.5, 0.3, 0, 0), goal = sheet(0.6, 0.3, 0.3, 0.4), lip = ([x, y]) => Math.hypot(x - 0.2, y + 0.2) < 0.08, face = ([x, y]) => Math.abs(x) < 0.48 && Math.abs(y) < 0.48;
  for (const bones of [51, 50]) { // a newer head and an older one
    const by = new Float32Array(bones * 6); by[1] = 0.1; // the lip goes straight up, which on the old head keeps it on the skin
    const head = { ...plain, bones: [{ name: "Root", up: -1, at: O }, { name: "b0", up: 0, at: [0.2, -0.2, -0.3, ...O.slice(3)] }], joint: Uint16Array.from(plain.spots.flatMap((p) => [Number(lip(p)), 0, 0, 0])), weight: Uint8Array.from(plain.spots.flatMap(() => [255, 0, 0, 0])), facs: { bones: Array.from({ length: bones }, (_, i) => `b${i}`), controls: ["Up"], poses: [{ of: [0], by }] } };
    const m = E.mold(head, O, plain, goal, O, "Blockhead", () => 1), go = m.facs.poses[0].by, seen = [0, 0];
    for (let i = 0; i < m.pos.length / 3; i++) {
      const from = [m.uv[i * 2], m.uv[i * 2 + 1]], [x, y, z] = m.pos.subarray(i * 3); if (!face(from)) continue; // the rest of the head has the colour of its back
      const moves = lip(from), [u, v, w] = moves ? [x + go[0], y + go[1], z + go[2]] : [x, y, z]; seen[Number(moves)]++;
      close([z], [goal.z(x, y)], 1e-3, `${bones} bones, at rest at ${from}`); close([w], [goal.z(u, v)], 6e-3, `${bones} bones, moved at ${from}`); if (bones > 50) close(m.nor.subarray(i * 3, i * 3 + 3), goal.way(u, v), 6e-3, `the light at ${from}`);
    }
    assert.ok(seen[0] > 300 && seen[1] > 5, `${seen}`); assert.ok(go[1] > 0.08, "it still moves");
  }
});

// ── strangers' files ──
test("a model file that is a ring, says more than it has, or goes on for ever is refused", () => {
  const wide = (...v) => { const b = new Uint8Array(v.length * 4); v.forEach((x, i) => { const u = (x << 1 ^ x >> 31) >>> 0; for (let k = 0; k < 4; k++) b[k * v.length + i] = u >>> 24 - 8 * k; }); return b; }, refs = (...v) => wide(...v.map((x, i) => x - (v[i - 1] ?? 0)));
  const chunk = (name, ...p) => { const b = join(...p); return [name, u32(0, b.length, 0), b]; }, model = (...c) => join("<roblox!", new Uint8Array(24), ...c, chunk("END\0")), words = (s) => [u32(s.length), s], folders = (...ids) => chunk("INST", u32(0), words("Folder"), u8(0), u32(ids.length), refs(...ids)), tree = (...rows) => chunk("PRNT", u8(0), u32(rows.length), refs(...rows.map((r) => r[0])), refs(...rows.map((r) => r[1])));
  assert.equal([...E.within(E.readModel(model(folders(0, 1, 2), tree([0, -1], [1, 0], [2, 1]))))].length, 3, "an honest one opens");
  const no = (what, ...c) => assert.throws(() => E.readModel(model(...c)), what);
  no(/inside itself/, folders(0, 1), tree([0, 1], [1, 0])); no(/in two places/, folders(0, 1), tree([0, -1], [1, 0], [1, -1])); no(/too deep/, folders(...Array(60).keys()), tree(...Array.from({ length: 60 }, (_, i) => [i, i - 1])));
  no(/objects/, chunk("INST", u32(0), words("Folder"), u8(0), u32(1e9), u8(0))); no(/Broken model file/, folders(0), chunk("PROP", u32(0), words("Size"), u8(0x15), u32(1e9)), tree([0, -1])); no(/too big/, chunk("INST", new Uint8Array(17 << 20))); no(/values/, folders(...Array(20_000).keys()), ...Array(61).fill(chunk("PROP", u32(0), words("Size"), u8(0xff))));
});
test("a saved avatar with far too much in it is refused", async () => {
  const head = [3, 100, 100, 100, 100, 0, 1, 2, 3], form = (n, shape) => Buffer.from([...head, ...Array.from({ length: n }, (_, i) => [0, ...u32(1000 + i)]).flat(), ...(shape ? [128, ...u32(9), ...u32(shape), ...Array(shape).fill(65)] : [])]).toString("base64");
  assert.equal(E.unpackLook(form(200)).items.length, 200); assert.throws(() => E.unpackLook(form(201)), /damaged/); assert.equal(E.unpackLook(form(1, 20)).items[1].meta.headShape.length, 20); assert.throws(() => E.unpackLook(form(1, 1000)), /damaged/); assert.throws(() => E.unpackLook(form(200).slice(0, -2)), /damaged/, "letters are missing");
  const soft = (n) => E.openSaved({ name: "", id: 0, date: 0, buffer: form(n) }, async (ids) => new Map(ids.map((id) => [id, { name: "", type: 67 }]))); assert.equal((await soft(20)).look.assets.length, 20); await assert.rejects(soft(21), /damaged/);
});
