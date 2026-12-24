// How a look gets done in the helper thread: which files it asks for and when, one look at a time, and what is said about files that don't come. And opening saved avatars.
// Breaks if: files are asked for one after the other, a dragged slider leaves the avatar behind or still, a painting that lacks a picture passes for the whole one, a background
// that can't be had leaves the old one standing or isn't named, a hostile mesh fills the memory, or an item leaves a saved avatar because Roblox gave no answer about it.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { SRC } from "../../build/plugins.mjs";
import { later, load } from "../kit.mjs";
import { loadPage } from "./frame.mjs";

const DIR = "./features/avatar/editor/engine", E = await loadPage(["look", "files", "clip", "mesh", "zstd"].map((f) => `export * from "${DIR}/${f}";`).join("\n"));
const enc = new TextEncoder(), xml = (x) => enc.encode(`<roblox version="4">${x}</roblox>`), file = (name, id) => `<Content name="${name}"><url>rbxassetid://${id}</url></Content>`, item = (cls, name, props, ...kids) => `<Item class="${cls}" referent="R${Math.random()}"><Properties><string name="Name">${name}</string>${props}</Properties>${kids.join("")}</Item>`;
const MESH = enc.encode(`version 1.01\n1\n${[[0, 0, 0], [1, 0, 0], [0, 1, 0]].map((p) => `[${p}][0,0,1][0,0,0]`).join("")}`), HAT = 100, SKY = 200, IDLE = 300, SHIRT = 400, HEAD = 500, CUP = 600;
const WORLD = {
  [CUP]: xml(item("Tool", "Cup", "", item("Part", "Handle", `<Vector3 name="size"><X>1</X><Y>1</Y><Z>1</Z></Vector3>`, item("SpecialMesh", "Mesh", file("MeshId", 101) + `<token name="MeshType">5</token>`)))),
  [HAT]: xml(item("Accessory", "Hat", "", item("Part", "Handle", `<Vector3 name="size"><X>1</X><Y>1</Y><Z>1</Z></Vector3>`, item("Attachment", "HatAttachment", ""), item("SpecialMesh", "Mesh", file("MeshId", 101) + file("TextureId", 102) + `<token name="MeshType">5</token>`)))), 101: MESH, 102: enc.encode("a picture"),
  [SKY]: xml(item("Folder", "Sky", "", item("StringValue", "ImageId", `<string name="Value">rbxassetid://201</string>`))), 201: enc.encode("a picture"),
  [IDLE]: xml(item("Folder", "R15Anim", "", item("StringValue", "idle", "", item("Animation", "One", file("AnimationId", 301))))), 301: xml(item("KeyframeSequence", "Stand", "", item("Keyframe", "Keyframe", `<float name="Time">0</float>`, item("Pose", "Head", "")))),
  [SHIRT]: xml(item("Shirt", "Shirt", file("ShirtTemplate", 401))), 401: enc.encode("a picture"), [HEAD]: xml(item("SpecialMesh", "Mesh", file("MeshId", 501) + `<token name="MeshType">5</token>`)), 501: MESH,
};
const KINDS = { [CUP]: 19, [HAT]: 8, [IDLE]: 51, [SHIRT]: 11, [HEAD]: 17 }, LOOK = (...ids) => ({ type: "R15", assets: ids.map((id) => ({ id, name: `${id}`, assetType: { id: KINDS[id], name: "" } })), colors: { headColor3: "#FFCC99", torsoColor3: "#112233", rightArmColor3: "#FFCC99", leftArmColor3: "#FFCC99", rightLegColor3: "#445566", leftLegColor3: "#445566" }, scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 } });
/** Makes a look. Files come in rounds: all that are asked for at one time arrive together. */
async function make(look, { bg = null, world = WORLD, have = [], silent = null } = {}) {
  const rounds = [], shipped = path.join(SRC, "features/avatar/public/avatar/assets/rbxasset"); let asked = [], figure = null;
  const get = (ref) => typeof ref === "string" ? Promise.resolve(new Uint8Array(fs.readFileSync(path.join(shipped, ref)))) : new Promise((ok, no) => { const b = world[ref] ?? (/^74300710|^74300709/.test(ref) ? MESH : null); asked.push({ ref, go: () => ref === silent ? no(new E.Silent("no answer")) : b ? ok(b) : no(new E.Gone("no such file")) }); }); // 7430070991 and so on: the parts of a body
  const files = E.makeFiles(get, () => Promise.reject(new Error("no decoder")), async () => ({ w: 8, h: 8, data: new Uint8ClampedArray(256).fill(255) })), picture = async (ref) => { await files.bytes(ref); return { w: 1, h: 1 }; };
  const kit = { ...files, picture, soon: (ref) => void picture(ref).catch(() => {}), clip: async (id) => E.readClip(id, await files.model(id).catch(() => [])) };
  const run = E.makeFigure(look, bg, kit, new Set(have), false, 0, { over: () => false, begin: async () => {} }, "idle").then((f) => { figure = f; });
  while (!figure) { for (let i = 0; i < 4; i++) await later(); if (asked.length) { rounds.push(asked.map((a) => a.ref)); const all = asked; asked = []; for (const a of all) a.go(); } } await run;
  return { ...figure, rounds, keys: [...figure.geos.map((g) => g.key), ...figure.images.map((i) => i.key)], body: figure.pieces.find((p) => p.id === 0 && p.skin.tone === "body").skin.map };
}

test("everything a look needs is asked for as soon as its name is known", async () => {
  const f = await make(LOOK(HAT, IDLE, SHIRT), { bg: SKY }), [one, two, ...more] = f.rounds; assert.deepEqual([f.lost, f.back.image, f.clips.map((c) => c.id)], [[], "201 back", [301]]);
  for (const id of [HAT, SKY, IDLE, SHIRT]) assert.ok(one.includes(id), `item ${id} at once`); for (const id of [101, 102, 201, 301, 401]) assert.ok(two?.includes(id), `file ${id} with the second round`); assert.deepEqual(more, [], "nothing is left for a third one");
  const again = await make(LOOK(HAT, IDLE, SHIRT), { bg: SKY, have: [...f.keys, "clip 301"] }); assert.ok(![102, 201, 301].some((id) => again.rounds.flat().includes(id)), "what the page has isn't loaded again");
  const head = await make(LOOK(HEAD, SHIRT)); assert.deepEqual([501, 401].filter((id) => !head.rounds[1].includes(id)), [], "the shirt's picture doesn't wait for the shape of the head");
});
test("who holds something stands in Roblox's picture in the pose of a worn idle, and at rest without one", async () => {
  const pose = async (...ids) => { const f = await make(LOOK(...ids)); return [f.armed, !!f.moves.pose]; };
  assert.deepEqual([await pose(CUP), await pose(CUP, IDLE), await pose(HAT)], [[true, false], [true, true], [false, true]]);
});
test("Roblox's camera sees an old hat as big as its mesh on R15; on R6, and for gear, as big as its handle", async () => {
  const seen = async (id, type) => { const { at, size } = (await make({ ...LOOK(id), type })).frames.at(-1); return [size, at[0]]; };
  assert.deepEqual(await seen(HAT, "R15"), [[1, 1, 0], 0.5]); assert.deepEqual(await seen(HAT, "R6"), [[1, 1, 1], 0]); assert.deepEqual((await seen(CUP, "R15"))[0], [1, 1, 1]);
});
test("a painting that lacks a picture never passes for the whole one", async () => {
  const { 401: gone, ...world } = WORLD, half = await make(LOOK(SHIRT), { world }); assert.ok(gone); assert.deepEqual(half.lost, [SHIRT]);
  const same = await make(LOOK(SHIRT), { world, have: half.keys }); assert.deepEqual([same.lost, same.body], [[SHIRT], half.body], "it stays named, whatever else is changed");
  const whole = await make(LOOK(SHIRT), { have: half.keys }); assert.deepEqual(whole.lost, []); assert.notEqual(whole.body, half.body); assert.ok(whole.images.some((i) => i.key === whole.body && i.data), "the shirt is painted as soon as it can be had");
});
test("a background that can't be had is named, and no other one stands in for it", async () => { for (const id of [SKY, 201]) { const f = await make(LOOK(), { bg: SKY, world: { ...WORLD, [id]: undefined } }); assert.deepEqual([f.back, f.lost], [null, [SKY]], `without ${id}`); } });

test("a figure says whether more of it can still come: when one of its own files got no answer, not when it is gone", async () => { // breaks if "Try again" stands beside a deleted item for ever, or is missing where it helps
  for (const id of [HAT, 101, 102, SKY, 201, SHIRT, 401]) for (const silent of [id, null]) { const f = await make(LOOK(HAT, SHIRT), { bg: SKY, silent, world: { ...WORLD, [id]: undefined } }); assert.deepEqual([f.lost.length, f.short], [1, !!silent], `file ${id}`); }
});

// ── one look at a time ──
const until = async (yes) => { for (let i = 0; i < 400 && !yes(); i++) await later(5); };
/** The thread itself, with a stand-in for the making of a figure: `work` runs in its long part, `before` while it still waits for files. */
async function thread(play, { before = async () => {}, work = () => {} } = {}) {
  const said = [], worked = [], was = globalThis.self, scope = globalThis.self = { postMessage: (m) => said.push(m) }; let n = 0;
  const send = (name) => scope.onmessage({ data: { do: "make", seq: ++n, aside: false, look: name, bg: null, exact: false, have: [], who: 0, move: "idle" } }), names = [];
  globalThis.making = async (look, bg, kit, have, exact, who, on) => { await before(look, order); await on.begin(); worked.push(look); work(look, order); return { images: [], geos: [], clips: [], look }; };
  const order = (name) => { names[n + 1] = name; send(name); };
  try { await load(null, { code: `import "${DIR}/worker";`, stub: { "features/avatar/editor/engine/look": "export const makeFigure = (...a) => globalThis.making(...a);" } }); await play({ order, worked, shown: () => said.filter((m) => m.is === "figure").map((m) => m.figure.look), dropped: () => said.filter((m) => m.is === "dropped").map((m) => names[m.seq]) }); } finally { globalThis.self = was; }
}
test("while a slider is dragged the next figure is the newest look, not one from before the last figure", () => thread(async ({ order, worked, shown, dropped }) => {
  order("a"); await until(() => shown().length > 1); assert.deepEqual(worked, ["a", "h"]); assert.deepEqual(shown(), ["a", "h"], "one that was begun is shown"); assert.deepEqual(dropped().sort(), ["b", "c", "d", "e", "f", "g"]);
}, { before: async (x, order) => { if (x === "a") setTimeout(() => setTimeout(() => order("b"))); }, work: (x, order) => { if (x === "a") for (const y of "cdefgh") setTimeout(() => order(y)); } })); // b comes just before the long work, the rest while it runs
test("a look that is about to begin gives way to a newer one whose files are here", () => thread(async ({ order, worked, dropped }) => { order("a"); await until(() => worked.length); assert.deepEqual([worked, dropped()], [["b"], ["a"]]); }, { before: async (x, order) => { if (x === "a") setImmediate(() => order("b")); } }));
test("looks that wait for files: the oldest and the newest go on, and a late one is never shown over a newer one", async () => {
  const gate = {}, before = (x) => new Promise((ok) => { gate[x] = ok; });
  await thread(async ({ order, shown, dropped }) => { for (const x of ["1", "2", "3", "4"]) { order(x); await until(() => gate[x]); } await until(() => dropped().length > 1); assert.deepEqual(dropped(), ["2", "3"]); gate[1](); await until(() => shown().length); assert.deepEqual(shown(), ["1"], "something is shown meanwhile"); gate[4](); await until(() => shown().length > 1); assert.deepEqual(shown(), ["1", "4"]); }, { before });
  for (const k of Object.keys(gate)) delete gate[k];
  await thread(async ({ order, shown, dropped }) => { for (const x of ["1", "2"]) { order(x); await until(() => gate[x]); } gate[2](); await until(() => shown().length); assert.deepEqual([shown(), dropped()], [["2"], ["1"]]); gate[1](); await later(100); assert.deepEqual(shown(), ["2"]); }, { before });
});
test("a computer on which every look is overtaken still shows one now and then", () => thread(async ({ order, worked }) => { order(0); await until(() => worked.length); assert.ok(worked[0] < 10, `the first one made: ${worked[0]}`); }, { before: async (x, order) => { if (x < 30) order(x + 1); } }));

// ── strangers' files ──
test("an old mesh with too many triangles or corners is refused before they fill the memory", () => {
  const tri = (i) => [0, 1, 2].map((k) => `[${i},${k},0][0,0,1][0,0,0]`).join(""), mesh = (n, has = n) => enc.encode(`version 1.01\n${n}\n${Array.from({ length: has }, (_, i) => tri(i)).join("")}`);
  assert.equal(E.readMesh(mesh(50)).idx.length, 150); assert.throws(() => E.readMesh(mesh(1e9, 1)), /too many triangles/); assert.throws(() => E.readMesh(mesh(20_001)), /too many corners/); for (const has of [1, 3]) assert.throws(() => E.readMesh(mesh(2, has)), /cut off/);
});
test("a packed file whose table is zeros without an end is refused after the first few", () => {
  // a frame of one block without letters and with one copy, whose first table says: five steps, a count of 0, and then "three more zeros" for ever
  const long = 1 << 18, body = new Uint8Array(long).fill(255), size = body.length; body.set([0, 1, 0x80, 0x10, 0xfe]);
  const src = Uint8Array.from([0x28, 0xb5, 0x2f, 0xfd, 0x20, 200, (size << 3 | 5) & 255, size >> 5 & 255, size >> 13 & 255, ...body]), real = Array.prototype.push; let n = 0;
  Array.prototype.push = function (...a) { n++; return real.apply(this, a); }; try { assert.throws(() => E.zstd(src, 200)); } finally { Array.prototype.push = real; } assert.ok(n < 2000, `${n} steps`);
});

// ── saved avatars ──
const S = await load(null, { code: `export * from "${DIR}/names"; export * from "${DIR}/pack";`, stub: { "features/avatar/editor/page/wire": "export const patient = (u, i) => globalThis.answer(String(u), i);" } });
/** Roblox's three addresses, each with a number (the status), a text, or an answer. By default all of them say clearly that there is no such thing. */
const says = (o = {}) => { const all = { catalog: { data: [] }, economy: 400, assetdelivery: 404, ...o }, asked = []; globalThis.answer = async (u) => { const at = /^https:\/\/(\w+)/.exec(u)[1], a = all[at]; asked.push(at); return typeof a === "number" ? new Response("{}", { status: a }) : Array.isArray(a) ? new Response(JSON.stringify(a[1]), { status: a[0] }) : new Response(typeof a === "string" ? a : JSON.stringify(a)); }; return asked; };
test("an item counts as gone only when every address says so; without an answer the avatar isn't opened at all", async () => {
  const saved = { name: "x", id: 1, date: 1, buffer: Buffer.from([3, 100, 100, 100, 100, 0, 1, 2, 3, 0, 9, 0, 0, 0]).toString("base64") }, type = async (o) => { says(o); return (await S.askNames([9])).get(9)?.type; };
  assert.equal(await type({ catalog: { data: [null, { id: 9, name: "Hat", assetType: 8 }] } }), 8); assert.equal(await type({ economy: { AssetTypeId: 41, Name: "Old hair" } }), 41); assert.equal(await type({ assetdelivery: { assetTypeId: 27 } }), 27); assert.equal(await type({ catalog: 503, economy: { AssetTypeId: 41 } }), 41, "one that knows it is enough");
  assert.equal(await type({}), undefined); assert.equal(await type({ catalog: 400, economy: 404 }), undefined); says(); const doc = await S.openSaved(saved); assert.deepEqual([doc.look.assets, S.gone.get(doc.look.assets)], [[], [9]]);
  const why = { errors: [{ code: 0, message: "No" }] }; for (const s of [403, 409]) assert.equal(await type({ economy: [s, why], assetdelivery: [s, why] }), undefined, `${s} with a reason, about this one item: moderated`);
  says({ catalog: [403, why] }); await assert.rejects(S.askNames([9]), /Roblox didn't answer/, "that is about the whole question, not about the item");
  for (const at of ["catalog", "economy", "assetdelivery"]) for (const bad of [500, 503, 429, 403, 409, [500, why], [429, why], [403, { errors: [] }], "<html>", "[]", "{}"]) { says({ [at]: bad }); await assert.rejects(S.openSaved(saved), (e) => e.name === "ApiError" && /Roblox didn't answer/.test(e.message), `${at} ${bad}`); }
});
