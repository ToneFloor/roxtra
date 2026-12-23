// All 21 tools of 0.8.0 are there and reachable, and each list asks only what the worker lets through. Breaks if: a tool's file is gone or no longer opens, a
// tool has no menu, a list asks an address that is not on the table, or an unreadable picture setting counts as "Roblox's own camera".
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { fakePage, load } from "../kit.mjs";
import { A, CODE, loadPage, look, ME, roblox, worker } from "./frame.mjs";

fakePage("https://www.roblox.com/my/avatar");
await worker();
const DIR = "./features/avatar/editor/page", FILES = ["adjust", "layers", "colors", "scale", "head", "emotes", "outfits", "device", "looks", "others", "picture", "shot", "render", "settings", "cart", "contents", "more", "play"];
const m = await loadPage(FILES.map((f) => `export * as ${f} from "${DIR}/tools/${f}";`).join("\n") + `
export * as lists from "${DIR}/lists"; export * as add from "${DIR}/add"; export { makeStore } from "${DIR}/state"; export * as app from "${DIR}/app"; export * as browse from "${DIR}/browse"; export { setMe } from "${DIR}/net"; export { setCode } from "${DIR}/wire"; export { pressSave } from "${DIR}/save"; export { offerRecovery } from "${DIR}/recovery"; export { mayRead } from "./features/avatar/editor/allow";`);
m.setCode(CODE); m.setMe(ME);
const app = fs.readFileSync(new URL("../../src/features/avatar/editor/page/app.ts", import.meta.url), "utf8");

test("every screen loads, and the app or a list opens it", () => {
  const inLists = new Set(m.lists.INVENTORY.flatMap((c) => c.subs).map((s) => s.tool).filter(Boolean));
  for (const f of ["adjust", "layers", "picture", "shot", "render", "settings", "cart", "more"]) { assert.equal(typeof m[f].screen, "function", f); assert.ok(app.includes(`import("./tools/${f}")`), `${f} is in the app's list`); }
  for (const f of ["colors", "scale", "head", "emotes", "device", "looks", "others"]) { assert.equal(typeof m[f].screen, "function", f); assert.ok(inLists.has(f), `${f} has a place in the lists`); }
  for (const f of ["create", "rename", "replace", "remove"]) assert.equal(typeof m.outfits[f], "function", f);
  assert.equal(typeof m.play.playMenu, "function"); assert.equal(typeof m.contents.showLook, "function"); assert.equal(typeof m.app.openEditor, "function"); assert.equal(typeof m.browse.browse, "function"); assert.equal(typeof m.pressSave, "function"); assert.equal(typeof m.offerRecovery, "function");
});
test("the Tools menu has its six, each with a setting of its own", () => { assert.deepEqual(m.more.ENTRIES.map((x) => x.id), ["rotator", "games", "roller", "code", "tester", "ids"]); for (const x of m.more.ENTRIES) assert.equal(typeof x.on(), "boolean", x.id); });
test("0.8.0's link with ?avatarHistory starts at View others, anything else at the first list", () => {
  const { cat, sub } = m.browse.firstSpot(true); assert.equal(m.lists.INVENTORY[cat].subs[sub].tool, "others");
  const first = m.browse.firstSpot(); assert.deepEqual([first.cat, first.sub], [0, 0]);
});
test("the 3D engine is not loaded with the first screen", () => { const dir = new URL("../../src/features/avatar/editor/page/", import.meta.url); for (const f of ["main.ts", "app.ts", "browse.ts", "stage.ts", "worn.ts", "cards.ts", "lists.ts", "saved.ts", "state.ts", "wear.ts"]) assert.doesNotMatch(fs.readFileSync(new URL(f, dir), "utf8"), /^import (?!type)[^\n]*(?:\.\/engine"|"three"|\.\/tools\/)/m, f); });

test("the lists get their answers through the worker", async () => {
  const w = roblox(), life = { signal: new AbortController().signal }, none = m.lists.NO_FILTER, ask = async (src, cat, sub, filter = m.lists.baseFilter(src)) => m.lists.listOf(ME, src, cat, sub, filter)(life, "");
  const body = { avatarInventoryItems: [{ itemId: 5, itemName: "Cap", itemCategory: { itemType: 1, itemSubType: 8 } }], data: [], favorites: [], lookIds: [], widgets: {}, nextPageToken: "n" };
  const asked = [];
  globalThis.fetch = async (url, o) => { asked.push([o?.method ?? "GET", String(url)]); return new Response(JSON.stringify(body), { status: 200 }); };
  const [recent] = m.lists.INVENTORY, page = await ask("Inventory", recent, recent.subs[0]);
  assert.deepEqual(page.cards.map((c) => [c.key, c.type]), [["Asset 5", 8]]); assert.equal(page.next, "n");
  for (const [src, cats] of [["Inventory", m.lists.INVENTORY], ["Favorites", m.lists.FAVORITES]]) for (const cat of cats) for (const sub of cat.subs) if (!sub.tool) await ask(src, cat, sub);
  await ask("Marketplace", { name: "Hair" }, { name: "All", taxonomy: "abc" }, { ...none, q: "a&b#c", creator: "x y", min: 0, max: 5 }); await ask("Marketplace", { name: "Looks" }, { name: "All", taxonomy: m.lists.PUBLISHED });
  assert.ok(asked.length >= 8); for (const [method, url] of asked) assert.ok(m.mayRead(method, url), url); assert.equal(w.sent.length, 0);
  assert.ok(asked.some(([, u]) => u.includes("keyword=a%26b%23c") && u.includes("minPrice=0")));
});
const editor = (doc) => { const store = m.makeStore(doc); store.reset(doc); return { store, me: ME, ctx: { signal: new AbortController().signal }, stage: { act() {} } }; };
test("add by link: a change made while it loads is kept, and what is worn stays on", async () => {
  const e = editor({ look: look([A(1)]), bg: null });
  globalThis.fetch = async (_, o) => { const { items } = JSON.parse(o.body); e.store.set({ look: look([A(1), A(2)]), bg: null }); return new Response(JSON.stringify({ data: items.map((i) => ({ id: i.id, itemType: "Asset", assetType: 8, name: `N${i.id}` })) })); };
  const r = await m.add.addRefs(e, [{ id: 31, kind: "asset" }, { id: 1, kind: "asset" }]);
  assert.deepEqual(r.failed, []); assert.deepEqual(e.store.look.assets.map((a) => a.id).sort((a, b) => a - b), [1, 2, 31]);
});
test("a bundle with an emote in it: its card counts as worn without the emote, and its link takes nothing off", async () => {
  const e = editor({ look: look([A(41)]), bg: null }), part = (id, assetType) => ({ id, assetType, itemType: "Asset", type: "Asset", name: `N${id}` }), bundle = { id: 900, itemType: "Bundle", bundleType: 9, name: "Set", price: 5, bundledItems: [part(41, 8), part(42, 61)] };
  globalThis.fetch = async (_, o) => new Response(JSON.stringify({ data: JSON.parse(o.body).items.map((i) => i.id === 900 ? bundle : part(i.id, i.id === 42 ? 61 : 8)) }));
  const r = await m.add.addRefs(e, [{ id: 900, kind: "bundle" }]); assert.deepEqual(r.failed, []); assert.deepEqual(e.store.look.assets.map((a) => a.id), [41]);
  assert.deepEqual(m.lists.shopCard(bundle).holds, [41]);
});
test("a look: nothing to wear in it changes nothing, and its emote is listed but never worn", async () => {
  const e = editor({ look: look([A(1)]), bg: null }), said = [], types = { 51: 8, 52: 61 }, wear = (id, items) => { globalThis.fetch = async (u, o) => new Response(JSON.stringify(o?.body ? { data: JSON.parse(o.body).items.map((i) => ({ id: i.id, itemType: "Asset", assetType: types[i.id], name: `N${i.id}` })) } : { look: { lookId: id, name: "L", items } })); return m.add.wearCard(e, { key: `Look ${id}`, kind: "Look", id, name: "L", type: 0 }); };
  e.say = (t) => said.push(t); const item = (id) => ({ itemType: "Asset", id, assetType: types[id], isPurchasable: true }), before = e.store.doc;
  await wear("a1", []); await wear("a2", [item(52)]); assert.equal(e.store.doc, before); assert.deepEqual(said, Array(2).fill("There is nothing to wear in this look."));
  await wear("a3", [item(51), item(52)]); assert.deepEqual(e.store.look.assets.map((a) => a.id), [51]); assert.deepEqual((await m.add.setOf(e.ctx, { kind: "Look", id: "a3" })).look.assets.map((a) => a.id), [51, 52]);
});
test("the shop's menu is Roblox's as it is sent, after our own entry", () => {
  const sub = (name) => ({ name, taxonomy: name }), menu = m.lists.readMenu({ categories: [{ name: "Clothing", taxonomy: "c", subcategories: [sub("Shirts"), sub("Classic Shirts")] }, { name: "Accessories", taxonomy: "a", subcategories: [sub("Neck Accessory")] }] });
  assert.deepEqual(menu.map((c) => [c.name, ...c.subs.map((s) => s.name)]), [["Looks", "All"], ["Clothing", "All", "Shirts", "Classic Shirts"], ["Accessories", "All", "Neck Accessory"]]); assert.throws(() => m.lists.readMenu({}), /No shop menu/);
});
test("an outfit whose background Roblox does not name leaves yours on, and says so", async () => {
  const said = [], e = { ...editor({ look: look([A(1)]), bg: A(9, 92) }), say: (text) => said.push(text) };
  globalThis.fetch = async (u) => String(u).includes("/v4/") ? new Response("{}", { status: 500 }) : new Response(JSON.stringify({ id: 5, name: "O", playerAvatarType: "R15", outfitType: "Avatar", assets: [A(3)], bodyColor3s: look([]).colors, scale: look([]).scales }));
  await m.add.wearCard(e, { key: "Outfit 5", kind: "Outfit", id: 5, name: "O", type: 3 }); assert.deepEqual(e.store.look.assets.map((a) => a.id), [3]); assert.equal(e.store.doc.bg?.id, 9); assert.match(said.join(), /background couldn't be loaded/);
});
test("does the user own it: yes, no, or not known", async () => {
  const life = { signal: new AbortController().signal }, say = (text, status = 200) => { globalThis.fetch = async () => new Response(text, { status }); };
  say("true"); assert.equal(await m.cart.owned(life, ME, 5), true); say("false"); assert.equal(await m.cart.owned(life, ME, 6), false); say('{"x":1}'); assert.equal(await m.cart.owned(life, ME, 7).catch(() => null), null);
});

test("profile picture: odd answers are not 'Roblox's own camera'", () => {
  const shot = (over) => ({ avatarConfigurations: { thumbnailCustomizations: [{ thumbnailType: 1, emoteAssetId: 7, camera: { fieldOfViewDeg: 30, yRotDeg: 10, distanceScale: 1 }, ...over }] } });
  assert.deepEqual(m.picture.readShots(shot()).head, { emote: 7, camera: { fieldOfViewDeg: 30, yRotDeg: 10, distanceScale: 1 } }); assert.ok(m.picture.readShots(shot()).body.camera.distanceScale < 0, "never changed");
  for (const bad of [null, {}, { avatarConfigurations: { thumbnailCustomizations: {} } }, shot({ camera: null }), shot({ camera: { fieldOfViewDeg: "30", yRotDeg: 0, distanceScale: 1 } }), shot({ emoteAssetId: null })]) assert.equal(m.picture.readShots(bad), null);
});
test("handles: along the arrow, around the ring, and an arrow that points at you does nothing", () => {
  const { along, around, flip } = m.adjust;
  assert.equal(along({ x: 0, y: 0 }, { x: 100, y: 0 }, 50, 30, 2), 1); assert.equal(along({ x: 0, y: 0 }, { x: 3, y: 3 }, 50, 0, 2), 0);
  const ring = Array.from({ length: 65 }, (_, i) => ({ x: 100 * Math.cos(i * Math.PI / 32), y: 100 * Math.sin(i * Math.PI / 32) })), deg = around(ring, { x: 100, y: 0 }, 0, 10);
  assert.ok(Math.abs(deg - 5.73) < 0.1, String(deg)); assert.ok(around(ring, { x: 100, y: 0 }, 0, -10) < 0); assert.equal(flip("position", "X"), -1); assert.equal(flip("rotation", "X"), 1);
});
