// The model reader. The first part is the reader half of test/unit/btrextras.test.mjs from 0.8.0 with its assertions unchanged.
// The binary model is built here byte by byte (no Roblox file is in the repo).
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const r = await load("features/items/files/rbxm.shared.ts"), kind = await load("features/items/files/kind.ts");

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

/** Processor time, not the clock, so a busy computer does not fail it. Normal: under 450 ms for every file here. 0.8.0 took 10 s or more for the ones that
 *  froze the tab. The limit lies far from both. */
const cpu = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };
const quick = (what, run) => { const t = cpu(); run(); const took = cpu() - t; assert.ok(took < 3000, `${what}: ${took.toFixed(0)} ms of processor time, limit 3000`); };

// ── work bombs (security report 2026-12-19): declared lengths are checked before anything is allocated ──
{
  const end = chunk("END", [...enc.encode("</roblox>")]);
  const raw = (name, comp, len, data) => [...enc.encode(name.padEnd(4, "\0")), ...u32(comp), ...u32(len), ...u32(0), ...data];
  // a raw chunk claiming more bytes than the file has
  assert.throws(() => r.parseModel(new Uint8Array([...header, ...raw("INST", 0, 1_000_000, [1, 2, 3]), ...end])), (e) => e.code === "corrupt" && /longer than the file/.test(e.message), "raw length past the file");
  // a compressed chunk claiming more compressed bytes than the file has
  assert.throws(() => r.parseModel(new Uint8Array([...header, ...raw("PROP", 50_000, 10, [1, 2, 3]), ...end])), (e) => e.code === "corrupt" && /longer than the file/.test(e.message), "compressed length past the file");
  // 6 compressed bytes cannot honestly decode to 30 MB: refused before the 30 MB buffer is made
  assert.throws(() => r.parseModel(new Uint8Array([...header, ...raw("PROP", 6, 30_000_000, [0x10, 0x61, 0, 0, 0, 0]), ...end])), (e) => e.code === "corrupt" && /does not fit/.test(e.message), "LZ4 ratio lie");
  assert.throws(() => r.lz4Block(new Uint8Array(6), 30_000_000), (e) => e.code === "corrupt" && /does not fit/.test(e.message), "lz4Block itself refuses a ratio lie");
  assert.throws(() => r.lz4Block(new Uint8Array(1), r.LIMITS.chunk + 1), (e) => e.code === "too-big", "per-chunk cap");
  // one honest chunk above the per-chunk cap (a real LZ4 run: 1 literal + a long match, ~255x) is refused as too big
  const runLz4 = (outLen) => { // one zero literal, one long match at offset 1, 5 closing literals: outLen zero bytes (a PROP of class 0 = skipped)
    const m = outLen - 1 - 5, out = [0x1f, 0, 1, 0]; let n = m - 4 - 15; while (n >= 255) { out.push(255); n -= 255; } out.push(n); out.push(0x50, 0, 0, 0, 0, 0); return out; };
  assert.equal(r.lz4Block(new Uint8Array(runLz4(5000)), 5000).length, 5000, "the run helper is valid LZ4");
  const big = runLz4(r.LIMITS.chunk + 1024);
  assert.throws(() => r.parseModel(new Uint8Array([...header, ...raw("PROP", big.length, r.LIMITS.chunk + 1024, big), ...end])), (e) => e.code === "too-big", "honest chunk over the per-chunk cap");
  // total cap: many chunks each under the per-chunk cap but adding up past LIMITS.total
  const per = 24 * 1024 * 1024, one = runLz4(per), many = [];
  for (let i = 0; i * per <= r.LIMITS.total; i++) many.push(...raw("PROP", one.length, per, one));
  const bomb = new Uint8Array([...header, ...many, ...end]);
  quick("96 MB when unpacked", () => assert.throws(() => r.parseModel(bomb), (e) => e.code === "too-big", "total across chunks"));
  // chunks the reader does not use (META, SSTR, ...) are skipped without being decompressed, even if their data is garbage
  const meta = raw("META", 4, 1000, [0xff, 0xff, 0xff, 0xff]);
  const ok = r.parseModel(new Uint8Array([...header, ...meta, ...chunk("INST", [...u32(0), ...str("Folder"), 0, ...u32(1), ...refs([0])]), ...end]));
  assert.equal(ok.count, 1);
}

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

// a real classic shirt file (live 2026-12-20, asset 607785314); 0.8.0 read it with its own small pattern
const shirt = '<roblox version="4">\r\n  <Item class="Shirt" referent="RBX0">\r\n    <Properties>\r\n      <Content name="ShirtTemplate">\r\n        <url>http://www.roblox.com/asset/?id=607785311</url>\r\n      </Content>\r\n      <string name="Name">Shirt</string>\r\n    </Properties>\r\n  </Item>\r\n</roblox>';
assert.deepEqual(kind.pickRefs(r.contentRefs(r.parseModel(enc.encode(shirt)))), { textures: [607785311], meshes: [], icons: [] });

// ── files made to freeze the tab ──
const MB = 1024 * 1024, open = '<roblox version="4">';
test("1 MB of things that never close", () => { // breaks when a search for an end that is not there starts again at every "<". 0.8.0: 6 s for a quarter of this
  for (const piece of ["<a ", "<!-- ", "<![CDATA[ ", "<? ", "<", "</", "&#x", '<Item class="', "<Item name="]) quick(piece, () => { try { r.parseModel(enc.encode(open + piece.repeat(MB / piece.length))); } catch (e) { assert.ok(["corrupt", "too-big"].includes(e.code), piece + " " + e.message); } });
  quick("16 MB of tags", () => { try { const steps = r.parseModel(enc.encode(open + "<a>".repeat(5 * MB))); assert.equal(steps.count, 0); } catch (e) { assert.equal(e.code, "corrupt"); } });
});
const deep = open + '<Item class="Part"><Properties><Content name="MeshId"><url>rbxassetid://7</url></Content></Properties>'.repeat(20000) + "</Item>".repeat(20000) + "</roblox>";
test("20,000 parts inside each other", () => { // breaks when linking walks to the top for every part, or when the tree is walked by a function that calls itself
  quick("xml", () => { const m = r.parseModel(enc.encode(deep)); assert.equal(m.count, 20000); assert.equal(m.roots.length, 1); assert.equal(r.contentRefs(m)[0].id, 7); });
  const n = 20000, ids = Array.from({ length: n }, (_, i) => i), file = (parents) => new Uint8Array([...header.slice(0, 20), ...u32(n), ...header.slice(24), ...chunk("INST", [...u32(0), ...str("Part"), 0, ...u32(n), ...refs(ids)]), ...chunk("PRNT", [0, ...u32(n), ...refs(ids), ...refs(parents)]), ...chunk("END", [])]);
  const chain = file(ids.map((i) => i - 1)), ring = file(ids.map((i) => (i + n - 1) % n));
  quick("binary", () => assert.equal(r.parseModel(chain).roots.length, 1));
  quick("a circle of 20,000", () => { const m = r.parseModel(ring); assert.equal(m.roots.length, 1, "cut once"); let c = 0; for (let x = m.roots[0]; x; x = x.children[0]) c++; assert.equal(c, n, "nothing lost"); });
});
test("very long names don't pile up in the paths", () => { // breaks without the caps: 200 links x 16 MB of path
  const long = open + `<Item class="Part"><Properties><string name="Name">${"n".repeat(5000)}</string><Content name="MeshId"><url>rbxassetid://7</url></Content></Properties>`.repeat(300) + "</roblox>";
  assert.ok(r.contentRefs(r.parseModel(enc.encode(long)))[0].path.length <= 200);
});
test("reading in steps gives the same tree, stops when asked, and gives up in time", async () => {
  const never = new AbortController().signal;
  assert.equal((await r.readModel(enc.encode(xml), never)).count, 4);
  const stop = new AbortController(), busy = r.readModel(enc.encode(open + "<a></a>".repeat(MB)), stop.signal);
  stop.abort();
  await assert.rejects(busy, { name: "AbortError" });
  r.LIMITS.ms = 20;
  await assert.rejects(r.readModel(enc.encode(open + "<a></a>".repeat(2 * MB)), never), (e) => e.code === "too-big");
});
const joined = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
/** The longest step in processor time, and how many there were. */
const steps = (bytes) => { let most = 0, n = 0; for (const all = r.parse(bytes); ; n++) { const t = cpu(), s = all.next(); most = Math.max(most, cpu() - t); if (s.done) return { most, n, model: s.value }; } };
test("no single step holds the page up", () => { // breaks when a whole text is decoded before it is cut (1,600 ms), or a chunk is unpacked in one go (490 ms)
  const item = (inside) => enc.encode(`${open}<Item class="Part"><Properties>${inside}</Properties></Item></roblox>`), id = '<Content name="MeshId">', M = 15 * MB;
  for (const [what, file, least] of [["one long text", item(id + "&#1;".repeat(M / 4) + "</Content>"), 1], ["many long texts", item((id + "&#1;".repeat(5000) + "</Content>").repeat(700)), 100]]) {
    const s = steps(file); assert.ok(s.n >= least, `${what}: ${s.n} steps`); assert.ok(s.most < 500, `${what}: ${s.most.toFixed(0)} ms`); assert.equal(s.model.roots[0].props.length, 0, "too long to be a link");
  }
  const tiny = new Uint8Array(M); tiny.set([0x10, 0, 1, 0]); for (let i = 4; i + 3 <= M; i += 3) tiny.set([0, 1, 0], i); // 5 million copies of 4 bytes
  let n = 0; for (const all = r.parse(joined([header, enc.encode("PROP"), u32(M), u32(20_000_000), u32(0), tiny])); ; n++) try { if (all.next().done) break; } catch { break; }
  assert.ok(n > 100, `${n} steps`);
});
test("a part with a million properties shows 200", () => { // breaks without the cap: a click would build two million elements
  const m = r.parseModel(enc.encode(`${open}<Item class="Part"><Properties>${'<Content name="MeshId">rbxassetid://7</Content>'.repeat(100_000)}</Properties></Item></roblox>`));
  assert.equal(m.roots[0].props.length, r.LIMITS.props);
});
