// BTRoblox-style extras: pure helpers (shared/btrextras.ts) and the model reader (shared/rbxm.ts).
// The binary model below is built here byte by byte (no Roblox file is committed).
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const b = await load("src/shared/btrextras.ts");
const r = await load("src/shared/rbxm.ts");

// ── links ───────────────────────────────────────────────────────────────────
assert.deepEqual(b.cardItem("https://www.roblox.com/catalog/109855952672286/Heavy-Tactical-Vest"), { type: "Asset", id: 109855952672286 });
assert.deepEqual(b.cardItem("/bundles/192/Korblox"), { type: "Bundle", id: 192 });
assert.deepEqual(b.cardItem("/de/catalog/5/x"), { type: "Asset", id: 5 });
assert.equal(b.cardItem("/catalog?Category=11"), null);
assert.equal(b.cardItem("/games/5/x"), null);
assert.equal(b.cardItem(""), null);
assert.equal(b.itemKey({ type: "Bundle", id: 3 }), "Bundle:3");

assert.deepEqual(b.linkTarget("https://www.roblox.com/games/920587237/Adopt-Me?privateServerLinkCode=x"), { kind: "game", id: 920587237, url: "https://www.roblox.com/games/920587237" });
assert.deepEqual(b.linkTarget("https://www.roblox.com/users/156/profile"), { kind: "user", id: 156, url: "https://www.roblox.com/users/156/profile" });
assert.deepEqual(b.linkTarget("https://www.roblox.com/es/groups/7/x"), { kind: "group", id: 7, url: "https://www.roblox.com/communities/7" });
assert.equal(b.linkTarget("https://www.roblox.com/users/friends")?.kind, undefined);
assert.equal(b.linkTarget("https://evil.example/games/1"), null);
assert.equal(b.linkTarget("http://www.roblox.com/games/1"), null);
assert.equal(b.linkTarget("https://www.roblox.com.evil.example/games/1"), null);
assert.ok(b.MENU_PATTERNS.includes("https://www.roblox.com/games/*") && b.MENU_PATTERNS.every((p) => p.startsWith("https://www.roblox.com/")));

assert.equal(b.universeFromHref("https://www.roblox.com/games/1/x?placeId=1&universeId=42&position=3"), 42);
assert.equal(b.universeFromHref("/games/1/x"), null);
assert.equal(b.playingText(12345), "12K playing");
assert.equal(b.playingText(1234), "1.2K playing");
assert.equal(b.playingText(1000), "1K playing");
assert.equal(b.playingText(2_500_000), "2.5M playing");
assert.equal(b.playingText(7), "7 playing");
assert.equal(b.presenceHref({ kind: "ingame", placeId: 5, rootPlaceId: 4 }), "https://www.roblox.com/games/4");
assert.equal(b.presenceHref({ kind: "ingame", placeId: 5, rootPlaceId: 0 }), "https://www.roblox.com/games/5");
assert.equal(b.presenceHref({ kind: "online", placeId: 5 }), null);
assert.equal(b.presenceHref(undefined), null);

// ── owned ───────────────────────────────────────────────────────────────────
assert.equal(b.ownedFromBatch({ data: [{ id: 1, itemType: "Asset", price: 5 }] }), null, "no flag at all -> ask per item");
assert.deepEqual([...b.ownedFromBatch({ data: [{ id: 1, itemType: "Asset", owned: true }, { id: 2, itemType: "Bundle", owned: false }, { id: "x", owned: true }] })], [["Asset:1", true], ["Bundle:2", false]]);
assert.equal(b.ownedFromBatch(null), null);
const raw = b.writeOwnedCache({ "Asset:1": true }, new Map([["Bundle:2", false]]), 10, 1000);
assert.deepEqual(b.readOwnedCache(raw, 10, 2000), { "Asset:1": true, "Bundle:2": false });
assert.deepEqual(b.readOwnedCache(raw, 11, 2000), {}, "another account never sees it");
assert.deepEqual(b.readOwnedCache(raw, 10, 1000 + 11 * 60_000), {}, "expired after 10 minutes");
assert.deepEqual(b.readOwnedCache("{bad", 10, 0), {});
assert.deepEqual(b.readOwnedCache(JSON.stringify({ uid: 10, at: 0, v: { "Asset:1": "yes", "<img>": true, "Asset:2": true } }), 10, 1), { "Asset:2": true });
const many = new Map(Array.from({ length: 30 }, (_, i) => [`Asset:${i + 1}`, true]));
assert.equal(Object.keys(JSON.parse(b.writeOwnedCache({}, many, 1, 0, 10)).v).length, 10, "capped");

// ── badge stats, robux ──────────────────────────────────────────────────────
assert.deepEqual(b.compactBadgeStat("0.0% (Impossible)", "en-US"), { text: "0.0%", title: "Impossible (0.0%)" });
assert.deepEqual(b.compactBadgeStat(" 12.5% (Hard) ", "en-US"), { text: "12.5%", title: "Hard (12.5%)" });
assert.deepEqual(b.compactBadgeStat("1569583", "en-US"), { text: "1,569,583", title: "1569583" });
assert.equal(b.compactBadgeStat("92", "en-US"), null, "short numbers stay");
assert.equal(b.compactBadgeStat("1,569,583", "en-US"), null, "already grouped");
assert.equal(b.compactBadgeStat("12.5%", "en-US"), null);
assert.equal(b.exactRobux(1234567, "en-US"), "R$ 1,234,567");
assert.equal(b.exactRobux(-5, "en-US"), "R$ 0");

// ── item page ───────────────────────────────────────────────────────────────
assert.equal(b.isModelType(8), true);
assert.equal(b.isModelType(12), true);
assert.equal(b.isModelType(1), false, "images are not models");
assert.equal(b.isModelType(3), false, "audio");
assert.equal(b.isModelType(0), false);
assert.equal(b.downloadUrl(5), "https://assetdelivery.roblox.com/v1/asset/?id=5");
assert.equal(b.downloadUrl(5, 3), "https://assetdelivery.roblox.com/v1/asset/?id=5&version=3");
assert.equal(b.fileName('Red: "Cap"/v2', 1, false), "Red Cap v2.rbxm");
assert.equal(b.fileName("", 9, true), "asset-9.rbxmx");
const facts = b.assetFacts({ Created: "2007-05-30T07:25:25.51Z", Updated: "2016-11-16T20:10:01.413Z", Sales: 0, AssetTypeId: 8 });
assert.deepEqual(facts, { updated: "2016-11-16T20:10:01.413Z", created: "2007-05-30T07:25:25.51Z", sales: null, typeId: 8 });
assert.equal(b.assetFacts({ Sales: 42 }).sales, 42);
assert.equal(b.assetFacts(null).typeId, null);
assert.equal(b.wasUpdated("2020-01-01T00:00:00Z", "2020-01-01T00:00:30Z"), false, "same minute");
assert.equal(b.wasUpdated("2020-01-01T00:00:00Z", "2021-01-01T00:00:00Z"), true);
assert.equal(b.wasUpdated("2020-01-01T00:00:00Z", null), false);
const v = b.parseVersions({ data: [{ assetVersionNumber: 1, created: "2020-01-01T00:00:00Z", isPublished: true }, { AssetVersionNumber: 3, Created: "x" }, { assetVersionNumber: 0 }], nextPageCursor: "c2" });
assert.deepEqual(v, { list: [{ n: 3, created: "", published: null }, { n: 1, created: "2020-01-01T00:00:00Z", published: true }], next: "c2" });
assert.deepEqual(b.parseVersions({}), { list: [], next: null });

// ── inventory ───────────────────────────────────────────────────────────────
assert.ok(b.INV_CATEGORIES.every((c) => c.types.length && c.types.every((t) => /^[A-Za-z]+$/.test(t))));
assert.deepEqual(b.parseInventory({ data: [{ assetId: 5, name: "Hat", assetType: "Hat" }, { assetId: 5, name: "dup" }, { assetId: "bad" }, { assetId: 6, assetName: "Old" }], nextPageCursor: "n" }),
  { rows: [{ id: 5, name: "Hat", type: "Hat" }, { id: 6, name: "Old", type: "" }], next: "n" });

// ── LZ4 ─────────────────────────────────────────────────────────────────────
const enc = new TextEncoder(), dec = new TextDecoder();
assert.equal(dec.decode(r.lz4Block(new Uint8Array([0x35, 0x61, 0x62, 0x63, 0x03, 0x00]), 12)), "abcabcabcabc", "overlapping match");
const lit = (bytes) => { const out = []; let n = bytes.length; out.push((Math.min(n, 15)) << 4); if (n >= 15) { n -= 15; while (n >= 255) { out.push(255); n -= 255; } out.push(n); } return new Uint8Array([...out, ...bytes]); };
const long = enc.encode("x".repeat(300) + "end");
assert.deepEqual(r.lz4Block(lit(long), long.length), long, "long literal run");
assert.throws(() => r.lz4Block(new Uint8Array([0x35, 0x61, 0x62, 0x63, 0x09, 0x00]), 12), (e) => e.code === "corrupt", "offset before start");
assert.throws(() => r.lz4Block(new Uint8Array([0x50, 0x61]), 5), (e) => e.code === "corrupt", "truncated literals");
assert.throws(() => r.lz4Block(new Uint8Array([0x10, 0x61]), 9), (e) => e.code === "corrupt", "length mismatch");

// ── binary model, built byte by byte ────────────────────────────────────────
const u32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const str = (s) => { const e = [...enc.encode(s)]; return [...u32(e.length), ...e]; };
const refs = (vals) => { // delta + zigzag + byte-interleave, big-endian
  let prev = 0; const z = vals.map((v) => { const d = v - prev; prev = v; return ((d << 1) ^ (d >> 31)) >>> 0; });
  const n = z.length, out = new Array(n * 4);
  z.forEach((x, i) => { out[i] = x >>> 24; out[n + i] = (x >>> 16) & 255; out[2 * n + i] = (x >>> 8) & 255; out[3 * n + i] = x & 255; });
  return out;
};
const chunk = (name, data, compress) => {
  const nm = [...enc.encode(name.padEnd(4, "\0"))];
  if (!compress) return [...nm, ...u32(0), ...u32(data.length), ...u32(0), ...data];
  const c = [...lit(new Uint8Array(data))];
  return [...nm, ...u32(c.length), ...u32(data.length), ...u32(0), ...c];
};
const header = [0x3c, 0x72, 0x6f, 0x62, 0x6c, 0x6f, 0x78, 0x21, 0x89, 0xff, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, ...u32(3), ...u32(3), 0, 0, 0, 0, 0, 0, 0, 0];
const body = [
  ...chunk("INST", [...u32(0), ...str("Model"), 0, ...u32(1), ...refs([0])], true),
  ...chunk("INST", [...u32(1), ...str("Part"), 0, ...u32(1), ...refs([1])]),
  ...chunk("INST", [...u32(2), ...str("SpecialMesh"), 0, ...u32(1), ...refs([2])], true),
  ...chunk("PROP", [...u32(0), ...str("Name"), 1, ...str("Root")]),
  ...chunk("PROP", [...u32(1), ...str("Name"), 1, ...str("Handle")]),
  ...chunk("PROP", [...u32(1), ...str("Anchored"), 2, 1]), // not a String: skipped
  ...chunk("PROP", [...u32(2), ...str("MeshId"), 1, ...str("rbxassetid://123")], true),
  ...chunk("PROP", [...u32(2), ...str("TextureId"), 1, ...str("http://www.roblox.com/asset/?id=456")]),
  ...chunk("PROP", [...u32(2), ...str("Tags"), 1, ...str("rbxassetid://999")]), // not a content property name: not kept
  ...chunk("PRNT", [0, ...u32(3), ...refs([0, 1, 2]), ...refs([-1, 0, 1])]),
  ...chunk("END", [...enc.encode("</roblox>")]),
];
const model = r.parseModel(new Uint8Array([...header, ...body]));
assert.equal(model.format, "binary");
assert.equal(model.count, 3);
assert.equal(model.roots.length, 1);
assert.equal(model.roots[0].name, "Root");
assert.equal(model.roots[0].children[0].name, "Handle");
const mesh = model.roots[0].children[0].children[0];
assert.equal(mesh.className, "SpecialMesh");
assert.equal(mesh.name, "SpecialMesh", "no Name property -> class name");
assert.deepEqual(mesh.props, [["MeshId", "rbxassetid://123"], ["TextureId", "http://www.roblox.com/asset/?id=456"]]);
assert.deepEqual(r.contentRefs(model), [{ path: "Root.Handle.SpecialMesh", prop: "MeshId", id: 123 }, { path: "Root.Handle.SpecialMesh", prop: "TextureId", id: 456 }]);

// broken and unsupported files fail with a code, never hang
const full = new Uint8Array([...header, ...body]);
assert.throws(() => r.parseModel(full.slice(0, 60)), (e) => e instanceof Error && e.code === "corrupt", "truncated");
assert.throws(() => r.parseModel(new Uint8Array([...header, ...body.slice(0, body.length - 25)])), (e) => e.code === "corrupt", "no END");
const zstd = new Uint8Array([...header, ...enc.encode("INST"), ...u32(8), ...u32(20), ...u32(0), 0x28, 0xb5, 0x2f, 0xfd, 1, 2, 3, 4]);
assert.throws(() => r.parseModel(zstd), (e) => e.code === "zstd");
assert.throws(() => r.parseModel(new Uint8Array([])), (e) => e.code === "empty");
assert.throws(() => r.parseModel(enc.encode("hello")), (e) => e.code === "format");
const hugeCount = new Uint8Array([...header.slice(0, 20), ...u32(5_000_000), ...header.slice(24)]);
assert.throws(() => r.parseModel(hugeCount), (e) => e.code === "too-big");
// a parent loop (0 -> 1 -> 0) does not make an infinite tree
const loop = [...header,
  ...chunk("INST", [...u32(0), ...str("Folder"), 0, ...u32(2), ...refs([0, 1])]),
  ...chunk("PRNT", [0, ...u32(2), ...refs([0, 1]), ...refs([1, 0])]),
  ...chunk("END", [...enc.encode("</roblox>")])];
const lm = r.parseModel(new Uint8Array(loop));
assert.equal(lm.count, 2);
assert.ok(lm.roots.length >= 1);

// ── XML model ───────────────────────────────────────────────────────────────
const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" version="4"><External>null</External>
  <Item class="Accessory" referent="RBX0"><Properties><string name="Name">Cap &amp; Co</string><bool name="Archivable">true</bool></Properties>
    <Item class="Part" referent="RBX1"><Properties><string name="Name">Handle</string></Properties>
      <Item class="SpecialMesh" referent="RBX2"><Properties><Content name="MeshId"><url>http://www.roblox.com/asset/?id=1028604</url></Content>
        <Content name="TextureId"><url>rbxassetid://1028605</url></Content><string name="Name"><![CDATA[Mesh]]></string></Properties></Item>
    </Item></Item>
  <Item class="Pants" referent="RBX3"><Properties><Content name="PantsTemplate"><url>http://www.roblox.com/asset/?id=144076759</url></Content></Properties></Item>
</roblox>`;
const xm = r.parseModel(enc.encode(xml));
assert.equal(xm.format, "xml");
assert.equal(xm.count, 4);
assert.deepEqual(xm.roots.map((n) => n.name), ["Cap & Co", "Pants"]);
assert.equal(xm.roots[0].children[0].children[0].name, "Mesh");
assert.deepEqual(r.contentRefs(xm).map((c) => [c.prop, c.id]), [["MeshId", 1028604], ["TextureId", 1028605], ["PantsTemplate", 144076759]]);
assert.deepEqual(r.assetIdsIn("rbxassetid://5 and http://x/asset/?id=6&id=5"), [5, 6]);
assert.equal(r.xmlText("a &lt;b&gt; &#65;&#x42; &bogus;"), "a <b> AB &bogus;");

console.log("btrextras.test: all assertions passed");
