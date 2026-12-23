// Downloads: where they may go, what leaves with them, and what the user reads when one fails.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, load } from "../kit.mjs";
const m = await load("features/items/files/fetch.shared.ts");

const at = (...urls) => ({ locations: urls.map((location) => ({ location })) }), never = new AbortController().signal;
test("only Roblox's own hosts", () => { // breaks when the host check looks at the text instead of the host
  for (const ok of ["https://c0.rbxcdn.com/abc", "https://contentdelivery.roblox.com/v1/x?y=1"]) assert.equal(m.fileAddress(at(ok)), ok);
  for (const bad of ["http://c0.rbxcdn.com/a", "https://c0.rbxcdn.com.evil.example/a", "https://evil.example/c0.rbxcdn.com/", "https://evilrbxcdn.com/a", "https://c0.rbxcdn.com:8443/a", "https://u:p@c0.rbxcdn.com/a", "https://c0.rbxcdn.com@evil.example/a", "//c0.rbxcdn.com/a", "file:///etc/passwd", 5, null])
    assert.throws(() => m.fileAddress(at(bad)), (e) => e.why === "missing", String(bad));
  assert.equal(m.fileAddress(at("http://no.example/", "https://c1.rbxcdn.com/b")), "https://c1.rbxcdn.com/b");
  for (const none of [null, {}, { locations: "x" }, { locations: [null] }]) assert.throws(() => m.fileAddress(none));
});

const realFetch = globalThis.fetch;
/** A download of `size` bytes in 1 MB pieces, whatever its header says. */
const server = (size, { status = 200, says } = {}) => { const seen = []; globalThis.fetch = async (url, o) => { seen.push({ url, ...o }); let left = size; return new Response(new ReadableStream({ pull(c) { if (left <= 0) return c.close(); const n = Math.min(left, 1 << 20); seen.sent = (seen.sent ?? 0) + n; left -= n; c.enqueue(new Uint8Array(n)); } }), { status, headers: says === undefined ? {} : { "content-length": String(says) } }); }; return seen; };
test.after(() => { globalThis.fetch = realFetch; });
let id = 0;
const from = (answer, signal = never) => ({ signal, asked: 0, async ask(_url, o) { this.asked++; if (typeof answer === "number") throw { status: answer }; return o.parse(answer); } });
const get = (answer, signal) => { const f = from(answer, signal); return m.fileBytes({ ask: () => f.ask.bind(f), signal: f.signal }, ++id); };
const CDN = at("https://c0.rbxcdn.com/a");

test("no cookies and no address of the page go with a download", async () => {
  const seen = server(10);
  assert.equal((await get(CDN)).length, 10);
  assert.equal(seen[0].credentials, "omit"); assert.equal(seen[0].referrerPolicy, "no-referrer");
});
test("16 MB at most, even when the server lies about it", async () => { // breaks when only the header is checked
  await assert.rejects(get((server(100, { says: 17 << 20 }), CDN)), (e) => e.why === "too-big");
  const seen = server(1 << 30, { says: 5 });
  await assert.rejects(get(CDN), (e) => e.why === "too-big");
  assert.ok(seen.sent <= 20 << 20, "stopped reading");
});
test("every failure has its own words", async () => {
  const words = new Set();
  for (const [answer, why] of [[401, "login"], [403, "denied"], [404, "missing"], [500, "network"], [0, "network"]]) await assert.rejects(get(answer), (e) => { words.add(m.fileMessage(e)); return e.why === why; });
  await assert.rejects(get((server(17 << 20), CDN)), (e) => !!words.add(m.fileMessage(e)));
  assert.equal(words.size, 5);
  assert.equal(m.fileMessage(new m.NoImage()), "This item has no image inside it.");
  assert.equal(m.fileMessage(new Error("bad chunk")), "ROXTRA couldn't read this file.", "it came: Roblox was reached");
});
test("the same file is fetched once; a failed one again; leaving the page stops it", async () => {
  const seen = server(10), f = from(CDN), o = { ask: () => f.ask.bind(f), signal: never };
  await Promise.all([m.fileBytes(o, 900), m.fileBytes(o, 900)]); await m.fileBytes(o, 900);
  assert.equal(seen.length, 1);
  await m.fileBytes(o, 900, 2); assert.equal(seen.length, 2, "another version is another file");
  server(1, { status: 500 }); await assert.rejects(m.fileBytes(o, 901)); server(3); assert.equal((await m.fileBytes(o, 901)).length, 3);
  const stop = new AbortController(); globalThis.fetch = async (_u, i) => new Promise((_, no) => i.signal.addEventListener("abort", () => no(i.signal.reason)));
  const waiting = get(CDN, stop.signal); setTimeout(() => stop.abort(), 5);
  await assert.rejects(waiting, { name: "AbortError" });
});

test("more textures than are saved at once: it says how many there are", async () => { // breaks when the rest is left out without a word
  server(4); const saved = [], make = globalThis.document, from2 = (n) => { const f = from(CDN); return { ask: () => f.ask.bind(f), signal: never, refs: async () => Array.from({ length: n }, (_, i) => ({ prop: "TextureId", id: 7000 + i, path: "Cap.Handle" })) }; };
  const wait = globalThis.setTimeout; globalThis.setTimeout = (...a) => wait(...a).unref(); // a saved file is let go of after a minute
  globalThis.document = { createElement: () => ({ click() { saved.push(this.download); } }) };
  try {
    assert.equal(await m.saveParts(from2(14), 960, "Cap", "textures"), "Saved 6 of 14 textures"); assert.equal(saved.length, 6);
    assert.equal(await m.saveParts(from2(6), 961, "Cap", "textures"), "Saved 6 textures"); assert.equal(await m.saveParts(from2(1), 962, "Cap", "textures"), "Saved 1 texture");
  } finally { globalThis.document = make; globalThis.setTimeout = wait; }
});

test("closing the window ends its download, unless someone else waits for the same file", async () => { // breaks when the download belongs to the page
  let wire; const open = []; globalThis.fetch = (_u, i) => new Promise((ok, no) => { wire = i.signal; open.push(ok); i.signal.addEventListener("abort", () => no(i.signal.reason)); });
  const f = from(CDN), use = (c) => m.fileBytes({ ask: () => f.ask.bind(f), signal: c.signal }, 950), tick = () => new Promise((r) => setTimeout(r, 5));
  const a = new AbortController(), alone = assert.rejects(use(a), { name: "AbortError" }); await tick(); a.abort(); await alone;
  assert.equal(wire.aborted, true, "nobody waits: up to 16 MB saved");
  const b = new AbortController(), c = new AbortController(), closed = assert.rejects(use(b), { name: "AbortError" }), saving = use(c); await tick(); b.abort(); await closed;
  assert.equal(wire.aborted, false, "Download goes on"); open.at(-1)(new Response(new Uint8Array(4))); assert.equal((await saving).length, 4); assert.equal(open.length, 2);
});

// ── owned since ──
const own = await load(null, { code: `export * from "./features/items/owned"; export { settingsReady } from "./core/settings/store";` });
fakeChrome(); await own.settingsReady(); // dates follow the "Date format" setting
const pages = (bysort) => { const asked = []; return { asked, ask: async (url, o) => { const u = new URL(url), sort = u.searchParams.get("sortOption"), n = Number(u.searchParams.get("pageToken") ?? 0); asked.push(sort + n); const list = bysort[sort]; return o.parse({ avatarInventoryItems: list[n] ?? [], nextPageToken: n + 1 < list.length ? String(n + 1) : "" }); } }; };
const hat = { type: "Asset", id: 5 }, d = { assetType: 8 }, other = [{ itemId: 1 }];
test("owned since: found on page 2, the second list adds when it was worn", async () => {
  const p = pages({ recentAdded: [other, [{ itemId: 5, acquisitionTime: "2020-01-05T12:00:00Z" }]], recentEquipped: [[{ itemId: 5, lastEquipTime: "2021-01-05T12:00:00Z" }]] });
  assert.match(await own.ownedSince(p.ask, hat, d), /^Owned since .*2020 .*Last equipped \d+y ago$/);
  assert.deepEqual(p.asked, ["recentAdded0", "recentAdded1", "recentEquipped0"]);
});
test("owned since: the date stays when the second list fails", async () => { // breaks when a found date is thrown away, or a failed lookup reads as "never worn"
  const p = pages({ recentAdded: [[{ itemId: 5, acquisitionTime: "2020-01-05T12:00:00Z" }]] }), said = await own.ownedSince(p.ask, hat, d);
  assert.match(said, /^Owned since .*2020 /); assert.doesNotMatch(said, /Never equipped/);
  await assert.rejects(own.ownedSince(pages({}).ask, hat, d), "nothing found and no answer is not \"not in your inventory\"");
});
test("owned since: past the first 800 it says so", async () => { // 0.8.0 said "Never equipped"
  const far = Array.from({ length: 20 }, () => other), p = pages({ recentAdded: far, recentEquipped: far });
  assert.equal(await own.ownedSince(p.ask, hat, d), "Not found in your newest 800 items of this type."); assert.equal(p.asked.length, 16);
  assert.equal(await own.ownedSince(pages({ recentAdded: [other], recentEquipped: [other] }).ask, hat, d), "Not found in your inventory.");
});
test("owned since: a bundle is looked up through its first item", async () => {
  const p = pages({ recentAdded: [[{ itemId: 7, acquisitionTime: "2020-01-05T12:00:00Z", lastEquipTime: "2020-02-05T12:00:00Z" }]], recentEquipped: [] });
  assert.match(await own.ownedSince(p.ask, { type: "Bundle", id: 5 }, { bundledItems: [{ id: 9, type: "UserOutfit" }, { id: 7, type: "Asset", name: "Arm", assetType: 27 }] }), /\(based on Arm\)$/);
  assert.match(await own.ownedSince(p.ask, { type: "Bundle", id: 5 }, {}), /can't be looked up/);
});
