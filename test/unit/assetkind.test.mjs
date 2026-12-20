import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/assetkind.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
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
const shirt = '<roblox version="4">\r\n  <Item class="Shirt" referent="RBX0">\r\n    <Properties>\r\n      <Content name="ShirtTemplate">\r\n        <url>http://www.roblox.com/asset/?id=607785311</url>\r\n      </Content>\r\n      <string name="Name">Shirt</string>\r\n    </Properties>\r\n  </Item>\r\n</roblox>';
assert.deepEqual(m.refsInXml(shirt), [{ prop: "ShirtTemplate", id: 607785311 }]);
assert.deepEqual(m.pickRefs(m.refsInXml(shirt)), { textures: [607785311], meshes: [] });
assert.deepEqual(m.pickRefs([{ prop: "MeshId", id: 5 }, { prop: "TextureID", id: 6 }, { prop: "TextureID", id: 6 }, { prop: "SoundId", id: 7 }]), { textures: [6], meshes: [5] });

// names are made safe
assert.equal(m.safeName('a/b:c*"d"', 1, "png"), "a b c d .png".replace(" .", "."));
assert.equal(m.safeName("", 42, "mp3"), "asset-42.mp3");
console.log("assetkind ok");
