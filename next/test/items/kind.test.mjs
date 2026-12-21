import assert from "node:assert/strict";

import { load } from "../kit.mjs";
const m = await load("features/items/files/kind.ts");
const B = (...xs) => new Uint8Array(xs.flatMap((x) => typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x]));

// file type from the first bytes
assert.equal(m.sniffExt(B(0x89, "PNG\r\n", 0x1a, "\n")), "png");
assert.equal(m.sniffExt(B(0xff, 0xd8, 0xff, 0xe0)), "jpg");
assert.equal(m.sniffExt(B("ID3", 4, 0, 0)), "mp3");
assert.equal(m.sniffExt(B(0xff, 0xfb, 0x90, 0x00)), "mp3");
assert.equal(m.sniffExt(B("OggS", 0, 2)), "ogg");
assert.equal(m.sniffExt(B("RIFF", 0, 0, 0, 0, "WAVEfmt ")), "wav");
assert.equal(m.sniffExt(B("version 4.00\n")), "mesh");
assert.equal(m.sniffExt(B("<roblox!", 0x89, 0xff)), "rbxm");
assert.equal(m.sniffExt(B('<roblox xmlns:xmime="x">')), "rbxmx");
assert.equal(m.sniffExt(B(1, 2, 3)), "bin");
assert.equal(m.sniffExt(new Uint8Array()), "bin");

// kinds and labels
assert.equal(m.fileKind(11), "clothing"); assert.equal(m.fileKind(12), "clothing"); assert.equal(m.fileKind(2), "clothing");
assert.equal(m.fileKind(3), "audio"); assert.equal(m.fileKind(13), "decal"); assert.equal(m.fileKind(8), "textured"); assert.equal(m.fileKind(19), "textured");
assert.equal(m.fileKind(10), "textured"); assert.equal(m.fileKind(9), "other");
assert.equal(m.primaryLabel("clothing").label, "Template"); assert.equal(m.primaryLabel("audio").label, "Audio"); assert.equal(m.primaryLabel("other").label, "Download");

// a real classic shirt file (live 2026-12-20, asset 607785314)
assert.deepEqual(m.pickRefs([{ prop: "MeshId", id: 5 }, { prop: "TextureID", id: 6 }, { prop: "TextureID", id: 6 }, { prop: "SoundId", id: 7 }]), { textures: [6], meshes: [5], icons: [] });
// gear (Bloxy Cola, live 2026-12-20): the Tool's own TextureId is its backpack icon; the can texture sits next to the mesh
const cola = [{ path: "BloxyCola", prop: "TextureId", id: 10472127 }, { path: "BloxyCola.Handle.Mesh", prop: "MeshId", id: 10470609 },
  { path: "BloxyCola.Handle.Mesh", prop: "TextureId", id: 10470600 }, { path: "BloxyCola.Handle.OpenSound", prop: "SoundId", id: 10721950 }];
assert.deepEqual(m.pickRefs(cola), { textures: [10470600], meshes: [10470609], icons: [10472127] });
// a hat: Accessory > Handle (MeshPart-style TextureID beside MeshId) is a texture, not an icon
assert.deepEqual(m.pickRefs([{ path: "Cap", prop: "AttachmentPoint", id: 1 }, { path: "Cap.Handle", prop: "TextureID", id: 9 }, { path: "Cap.Handle", prop: "MeshId", id: 8 }]), { textures: [9], meshes: [8], icons: [] });

// names are made safe
assert.equal(m.safeName('a/b:c*"d"', 1, "png"), "a b c d .png".replace(" .", "."));
assert.equal(m.safeName("", 42, "mp3"), "asset-42.mp3");
assert.equal(m.safeName("a\u202egnp.exe", 1, "rbxm"), "a gnp.exe.rbxm", "nothing turns the name around");
assert.equal(m.safeName("..", 1, "png"), "asset-1.png");
