// All 21 tools of 0.8.0 are there and reachable, and each list asks only what the worker lets through. Breaks if: a tool's file is gone or no longer opens, a
// tool has no menu, a list asks an address that is not on the table, a filter hides what it can say nothing about, a list goes on showing what is no longer so, or an unreadable
// picture setting counts as "Roblox's own camera".
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";
import { A, CODE, loadPage, look, ME, roblox, worker } from "./frame.mjs";

fakePage("https://www.roblox.com/my/avatar");
await worker();
const DIR = "./features/avatar/editor/page", FILES = ["adjust", "layers", "colors", "scale", "head", "emotes", "outfits", "device", "looks", "others", "picture", "shot", "render", "settings", "cart", "contents", "more", "play"];
const m = await loadPage(FILES.map((f) => `export * as ${f} from "${DIR}/tools/${f}";`).join("\n") + `
export * as lists from "${DIR}/lists"; export * as add from "${DIR}/add"; export { makeStore } from "${DIR}/state"; export * as app from "${DIR}/app"; export * as browse from "${DIR}/browse"; export { setMe } from "${DIR}/net"; export { setCode } from "${DIR}/wire"; export { pressSave } from "${DIR}/save"; export { offerRecovery } from "${DIR}/recovery"; export { mayRead } from "./features/avatar/editor/allow"; export { gone } from "./features/avatar/editor/engine/pack";`);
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
  for (const [sub, at] of [[recent.subs[0], "n"], [m.lists.INVENTORY.flatMap((c) => c.subs).find((s) => s.by === "inventory"), "0:n"]]) { const n = asked.length, next = m.lists.listOf(ME, "Inventory", recent, sub, m.lists.baseFilter("Inventory")); await next(life, at); await next(life, at); assert.equal(asked.length, n + 2, "your things are never from memory, also further down"); }
  assert.deepEqual(page.cards.map((c) => [c.key, c.type]), [["Asset 5", 8]]); assert.equal(page.next, "n");
  for (const [src, cats] of [["Inventory", m.lists.INVENTORY], ["Favorites", m.lists.FAVORITES]]) for (const cat of cats) for (const sub of cat.subs) if (!sub.tool) await ask(src, cat, sub);
  await ask("Marketplace", { name: "Hair" }, { name: "All", taxonomy: "abc" }, { ...none, q: "a&b#c", creator: "x y", min: 0, max: 5 }); await ask("Marketplace", { name: "Looks" }, { name: "All", taxonomy: m.lists.PUBLISHED });
  assert.ok(asked.length >= 8); for (const [method, url] of asked) assert.ok(m.mayRead(method, url), url); assert.equal(w.sent.length, 0);
  assert.ok(asked.some(([, u]) => u.includes("keyword=a%26b%23c") && u.includes("minPrice=0")));
});
const ui = globalThis.ui = { buttons: {}, chips: {} }, own = (itemId, itemName, itemType, itemSubType) => ({ itemId, itemName, itemCategory: { itemType, itemSubType } });
let lists;
/** The real lists, with stand-ins for the kit: `ui` has what they show and what can be pressed. */
async function show(name, filter = {}) {
  lists ??= await makeLists(); ui.empty = null; ui.list = null;
  const at = { src: "Inventory", cat: m.lists.INVENTORY.findIndex((c) => c.name === name), sub: 0, filter: { ...m.lists.baseFilter("Inventory"), ...filter } }, box = lists.browse({ me: ME, store: { ready: true, on() {} } }, { signal: new AbortController().signal, undo() {}, on() {} }, at);
  for (let i = 0; i < 100 && !ui.list?.length && !ui.empty; i++) await later(20); // a busy computer takes longer than one short wait
  await later(30); return box;
}
async function makeLists() {
  const el = `const el = () => document.createElement("div");`, UI = "../../../../ui", El = document.body.constructor;
  El.prototype.replaceChildren ??= function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }; document.fonts ??= {};
  globalThis.IntersectionObserver = class { constructor(run) { this.run = ui.end = () => run([{ isIntersecting: true }]); } observe() { queueMicrotask(() => { if (!ui.far) this.run(); }); } unobserve() {} disconnect() {} }; // `far`: the end of the list is not in view
  const b = await loadPage(`export { browse } from "${DIR}/browse"; export { setMe } from "${DIR}/net"; export { setCode } from "${DIR}/wire";`, {
    [UI]: `${el} export const button = (o) => { ui.buttons[o.label] = o; return o.it = { el: el(), set(x) { Object.assign(o, x); } }; };`, [`${UI}/flow.shared`]: `${el} export const chip = (o) => { ui.chips[o.label] = o.onPress; return { el: el(), set() {} }; }, segments = chip, tabs = (o) => { for (const t of o.tabs) ui.chips[t.label] = () => o.panel(t.value); return { el: el() }; }, skeleton = el, emptyState = (o) => { ui.empty = o; return el(); }, noMatch = (clear) => { ui.empty = { title: "Nothing matches" }; ui.clear = clear; return el(); }, swap = (box, x) => box.replaceChildren(x);`,
    [`${UI}/float.shared`]: `export const openPopover = () => {}, select = openPopover;`, [`${UI}/forms.shared`]: `${el} export const checkbox = () => ({ el: el(), set() {} }), searchField = checkbox, textField = checkbox;`, [`${UI}/list`]: `${el} export const list = () => ({ el: el(), items(l) { ui.cards = l; ui.list = l.map((c) => c.name); } });`,
    "../../view.shared": `export const failed = (_, x) => { throw x; };`, "./cards": `export const cardEl = 0, cardPicture = 0, mark = 0, priceLine = 0, worn = 0;`, "./worn": `export const catalogLink = 0, openTab = 0;`, ...Object.fromEntries(FILES.map((f) => [`./tools/${f}`, f === "outfits" ? "export const create = (e, again) => { ui.again = again; };" : "export {};"])) });
  b.setCode(CODE); b.setMe(ME); return b;
}
test("a price, Limiteds only: outfits have no such thing, so their list stays and the button says nothing; a list that a filter emptied offers to clear it", async () => {
  globalThis.fetch = async (url, o) => new Response(JSON.stringify(o?.body ? { data: [{ id: 5, itemType: "Asset", assetType: 11, name: "Shirt", price: 5 }] } : { avatarInventoryItems: [String(url).includes("ItemType=Outfit") ? own(7, "Beach", 2, 3) : own(5, "Shirt", 1, 11)] }));
  const none = { min: 100, limited: true, creator: "x" };
  await show("Avatars", none); assert.deepEqual([ui.list, ui.buttons.Filter.label, ui.buttons.Filter.it.el.hidden], [["Beach"], "Filter", true]);
  await show("Clothing", none); assert.deepEqual([ui.list, ui.empty.title, ui.buttons.Filter.label], [[], "Nothing matches", "Filter (3)"]);
  ui.clear(); await later(30); assert.deepEqual([ui.list, ui.buttons.Filter.label], [["Shirt"], "Filter"]);
});
test("back from another tab: your list is read again from its start. The old one stays until then, when it doesn't come, and when you are further down", async (t) => { // breaks if what was bought stays out, or a list you look at empties or jumps
  let have = [own(5, "Shirt", 1, 11)], status = 200, asked = 0; globalThis.fetch = async () => { asked++; return new Response(JSON.stringify({ avatarInventoryItems: have }), { status }); };
  const scroll = Object.assign((await show("Clothing")).querySelector(".scroll"), { scrollTop: 0, clientHeight: 400 }), [shirt] = ui.cards, clock = Date.now, back = async () => { const now = Date.now() + 5000; Date.now = () => now; dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); await later(30); return ui.list; }; t.after(() => { Date.now = clock; });
  have = [own(6, "New", 1, 12), ...have]; assert.deepEqual(await back(), ["New", "Shirt"]); assert.equal(ui.cards[1], shirt, "the same card is not drawn again");
  have = []; status = 400; assert.deepEqual(await back(), ["New", "Shirt"]); assert.equal(asked, 3); status = 200; scroll.scrollTop = 900; assert.deepEqual(await back(), ["New", "Shirt"]); assert.equal(asked, 3);
});
test("scrolled to the end while your list is read again, and that read is lost: the next page comes all the same", async (t) => { // breaks if nobody asks for it until you scroll up and down: the list was busy when its end came into view
  let asked = 0, lose; const clock = Date.now; t.after(() => { Date.now = clock; ui.far = false; });
  globalThis.fetch = async () => { if (++asked === 2) await new Promise((go) => { lose = go; }); else if (asked === 1) ui.far = true; return new Response(JSON.stringify({ avatarInventoryItems: [own(asked, `Page ${asked}`, 1, 11)], ...(asked === 1 ? { nextPageToken: "n" } : {}) }), { status: asked === 2 ? 400 : 200 }); };
  Object.assign((await show("Clothing")).querySelector(".scroll"), { scrollTop: 0, clientHeight: 400 }); assert.deepEqual(ui.list, ["Page 1"]);
  const now = clock() + 5000; Date.now = () => now; dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); await later(30); assert.equal(asked, 2);
  ui.far = false; ui.end(); lose(); await later(30); assert.deepEqual(ui.list, ["Page 1", "Page 3"]);
});
test("an outfit is sent while the user goes on to another list: that one is left alone", async () => { // breaks if the late answer loads, and scrolls up, whatever is open by then
  let asked = 0; globalThis.fetch = async () => { asked++; return new Response(JSON.stringify({ avatarInventoryItems: [own(7, "Beach", 2, 3)] })); };
  await show("Avatars"); await ui.buttons["Save as outfit"].onPress(); const { again } = ui, count = async (run) => { const n = asked; run(); await later(30); return asked - n; };
  assert.equal(await count(again), 1, "its own list is read again"); await count(ui.chips.Clothing); assert.equal(await count(again), 0);
});
const editor = (doc) => { const store = m.makeStore(doc); store.reset(doc); return { store, me: ME, ctx: { signal: new AbortController().signal }, stage: { act() {} } }; };
test("add by link: a change made while it loads is kept, and what is worn stays on", async () => {
  const e = editor({ look: look([A(1)]), bg: null });
  globalThis.fetch = async (_, o) => { const { items } = JSON.parse(o.body); e.store.set({ look: look([A(1), A(2)]), bg: null }); return new Response(JSON.stringify({ data: items.map((i) => ({ id: i.id, itemType: "Asset", assetType: 8, name: `N${i.id}` })) })); };
  const r = await m.add.addRefs(e, [{ id: 31, kind: "asset" }, { id: 1, kind: "asset" }]);
  assert.deepEqual(r.failed, []); assert.deepEqual(e.store.look.assets.map((a) => a.id).sort((a, b) => a - b), [1, 2, 31]);
});
test("a paste of links: one request for all, put on in the order of the paste; one that can't be read puts nothing on", async () => {
  const e = editor({ look: look([A(1)]), bg: null }), refs = [71, 72, 73, 74].map((id) => ({ id, kind: "asset" })); let n = 0;
  globalThis.fetch = async (_, o) => { n++; return new Response(JSON.stringify({ data: JSON.parse(o.body).items.filter((i) => i.id !== 73).reverse().map((i) => ({ id: i.id, itemType: "Asset", assetType: i.id === 74 ? 8 : 11, name: `N${i.id}` })) })); };
  const r = await m.add.addRefs(e, refs); assert.equal(n, 1); assert.equal(r.on, 3); assert.equal(r.failed.length, 1); assert.match(r.failed[0], /73/);
  assert.deepEqual(e.store.look.assets.map((a) => a.id).sort((a, b) => a - b), [1, 72, 74], "of two shirts the later one is on");
  const was = e.store.doc; globalThis.fetch = async () => new Response("{}", { status: 400 }); await assert.rejects(m.add.addRefs(e, [refs[0], { id: 75, kind: "asset" }])); assert.equal(e.store.doc, was);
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
  await wear("a1", []); await wear("a2", [item(52)]); assert.equal(e.store.doc, before); assert.deepEqual(said, Array(2).fill("There is nothing to wear in this look"));
  await wear("a3", [item(51), item(52)]); assert.deepEqual(e.store.look.assets.map((a) => a.id), [51]); assert.deepEqual((await m.add.setOf(e.ctx, { kind: "Look", id: "a3" })).look.assets.map((a) => a.id), [51, 52]);
});
test("a look with an item that the catalog leaves out: the others go on, and the missing one is known", async () => { // breaks if nobody is told that something is not shown
  const e = editor({ look: look([A(1)]), bg: null }), items = [61, 62, 63].map((id) => ({ itemType: "Asset", id, assetType: 8, isPurchasable: true }));
  globalThis.fetch = async (_, o) => new Response(JSON.stringify(o?.body ? { data: JSON.parse(o.body).items.filter((i) => i.id !== 63).map((i) => ({ id: i.id, itemType: "Asset", assetType: 8, name: `N${i.id}` })) } : { look: { lookId: "a4", name: "L", items } }));
  await m.add.wearCard(e, { key: "Look a4", kind: "Look", id: "a4", name: "L", type: 0 }); assert.deepEqual([e.store.look.assets.map((a) => a.id), m.gone.get(e.store.look.assets)], [[61, 62], [63]]);
});
test("the shop's menu is Roblox's as it is sent, after our own entry", () => {
  const sub = (name) => ({ name, taxonomy: name }), menu = m.lists.readMenu({ categories: [{ name: "Clothing", taxonomy: "c", subcategories: [sub("Shirts"), sub("Classic Shirts")] }, { name: "Accessories", taxonomy: "a", subcategories: [sub("Neck Accessory")] }] });
  assert.deepEqual(menu.map((c) => [c.name, ...c.subs.map((s) => s.name)]), [["Looks", "All"], ["Clothing", "All", "Shirts", "Classic Shirts"], ["Accessories", "All", "Neck Accessory"]]); assert.throws(() => m.lists.readMenu({}), /No shop menu/);
});
test("every category has a picture of its own, also Roblox's in the Marketplace", () => {
  for (const names of [m.lists.INVENTORY.map((c) => c.name), m.lists.FAVORITES.map((c) => c.name), ["Looks", "All", "Body", "Clothing", "Accessories", "Backgrounds", "Animations", "Makeup"]]) assert.equal(new Set(names.map(m.lists.pictureOf)).size, names.length, names.join());
  assert.equal(m.lists.pictureOf("Avatar animations"), m.lists.pictureOf("Animations")); assert.ok(m.lists.pictureOf("Something new"));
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
