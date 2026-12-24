// What the outside review found in the outfit, device and emote tools (2026-12-21). The real screens and handlers; only the kit's windows and cards are stand-ins that
// hand their buttons to the test. Breaks if: an outfit that changed since the question is replaced or deleted, a change of only its background goes unnoticed, two
// device avatars are mixed up, or an emote lands in a slot that was picked after the link was sent. Also what putting on a whole set may not do, and what a color being picked may not.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, fakeRoblox, later } from "../kit.mjs";
import { A, CODE, loadPage, look, ME, worker } from "./frame.mjs";

const page = fakePage("chrome-extension://roxtra-test/avatar/page/index.html"), El = page.body.constructor;
El.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); };
const listen = El.prototype.addEventListener; El.prototype.addEventListener = function (t, f, o) { (this.heard ??= {})[t] = f; listen.call(this, t, f, o); };
const clock = Date.now, step = { ahead: 0 }; Date.now = () => clock() + step.ahead; // the worker lets only a few changes a second through
await worker();
const ui = globalThis.ui = { cards: [], fields: {}, buttons: {}, confirm: () => true, name: () => "" };
const UI = "../../../../../ui", EL = `const el = () => document.createElement("div");`, code = (js) => `${EL} export ${js}`;
const stubs = {
  [UI]: code(`const button = (o) => { ui.buttons[o.label] = o.onPress; return { el: el(), set() {} }; }, iconButton = button, icon = el, mount = () => ({ box: el() });`), [`${UI}/list`]: code(`const list = (o) => { let was = [], all = []; const row = (x) => { o.row(x); }; return { el: el(), items(l) { all = l; for (const x of l) if (!was.includes(x)) row(x); was = l; }, refresh() { all.forEach(row); } }; };`),
  [`${UI}/toast.shared`]: `export const undoable = (text, undo) => { ui.undo = { text, undo }; }, toast = () => ({ close() {} });`,
  [`${UI}/forms.shared`]: code(`const textField = (o) => { const input = o.input = Object.assign(el(), { focus() {}, select() {} }); ui.fields[o.label] = o; return { el: el(), input, set(p) { Object.assign(o, p); } }; }, colorField = textField;`),
  [`${UI}/flow.shared`]: code(`const emptyState = el, skeleton = el, chip = () => ({ el: el(), set() {} }), segments = chip;`), [`${UI}/window.shared`]: code(`const confirm = async (o) => ui.confirm(o), openDialog = () => ({ el: el(), close() {} });`), [`${UI}/icons`]: `export const iClose = "", iDice = "";`,
  "../../../view.shared": code(`const failed = (t, x, again) => { ui.failed = x; ui.again = again; return el(); }, picture = el, pricesOf = async () => ui.prices(), copyButton = el, VIEW_CSS = "";`), "../cards": code(`const cardEl = (e, o) => { ui.cards.push(o); return el(); }, drawnPicture = el, mark = () => {};`),
  "../visible": `export const COVERED = "", sawIt = async () => true, watchBar = (x) => x;`, "../file": `export const saveFile = () => {};`, "./contents": `export const showLook = () => {};`, "./stage": `export const readPrefs = async () => ({});`,
};
const DIR = "./features/avatar/editor/page", m = await loadPage(["outfits", "emotes", "contents", "colors", "cart", "more"].map((f) => `export * as ${f} from "${DIR}/tools/${f}";`).join("\n") + `export * as add from "${DIR}/add"; export { makeStore } from "${DIR}/state"; export { encodeLook } from "./features/avatar/look/code"; export { setMe } from "${DIR}/net"; export { setCode } from "${DIR}/wire";`, stubs);
const dev = await loadPage(`export * from "${DIR}/tools/device"; export { savedForm, gone } from "./features/avatar/editor/engine/pack"; export { setCode } from "${DIR}/wire";`, { ...stubs, "./outfits": `export const askName = (title, label, first, max, note, run) => { ui.renamed = run(ui.name()); };` });
m.setCode(CODE); dev.setCode(CODE); m.setMe(ME);
const D = (...n) => ({ look: look(n.map((x) => A(x))), bg: null }), ctx = () => ({ signal: new AbortController().signal, undo() {}, back(ms, run) { ui.back = run; }, again: (run) => run().catch(() => {}), get: () => "language" });
function editor(d = D(1, 2), here = true) {
  step.ahead += 60_000; const store = m.makeStore(d), said = [], say = (text, kind) => said.push({ text, kind }); if (here) store.reset(d);
  return { store, said, me: ME, ctx: ctx(), loaded: () => store.ready || void say("still loading"), issues: () => [], say, oops: (text, x) => said.push({ text, kind: "bad", x }), host() {}, stage: { act() {}, on3D(run) { ui.on3D = run; }, started: Promise.resolve({}) } };
}

/** Roblox with one outfit, 5. */
function outfits() {
  const o = { name: "Beach", assets: [A(20)], bg: 8, reads: 0, sent: [] };
  fakeRoblox((q) => {
    const u = new URL(q.url);
    if (u.pathname.endsWith("/users/authenticated")) return { json: { id: ME } };
    if (q.method !== "GET") { o.sent.push({ url: u.pathname, body: q.body }); return { json: { success: true } }; }
    if (u.pathname === "/v3/outfits/5/details") { o.reads++; return { json: { id: 5, name: o.name, outfitType: "Avatar", playerAvatarType: "R15", assets: o.assets, bodyColor3s: look([]).colors, scale: look([]).scales } }; }
    if (u.pathname === "/v4/outfits/5/details") return o.bg === undefined ? { status: 500, json: {} } : { json: { outfitConfigurations: { background: { backgroundAsset: { id: o.bg, name: "Sky" } } } } };
    return { status: 404, json: {} };
  });
  return o;
}
/** Answers the windows one after the other; each may change the outfit first, as another tab would. */
const answers = (...list) => { const titles = []; ui.confirm = (o) => { titles.push(o.title); return list.length ? list.shift()() : false; }; return titles; };
for (const tool of ["remove", "replace"]) {
  test(`${tool}: changed while the window was open: nothing is sent, it asks again with what it is now`, async () => {
    for (const change of [(o) => { o.name = "Party"; o.assets = [A(30), A(31)]; }, (o) => { o.assets = [A(20, 8, { version: 1, position: { X: 1, Y: 0, Z: 0 } })]; }, (o) => { o.bg = 9; }, (o) => { o.bg = undefined; }]) {
      const o = outfits(), e = editor(), titles = answers(() => { change(o); return true; }, () => false); await m.outfits[tool](e, 5, () => {});
      assert.equal(o.sent.length, 0, String(change)); assert.equal(titles.length, 2, String(change)); assert.ok(titles[1].includes(`"${o.name}"`)); assert.deepEqual(e.said, []);
    }
  });
  test(`${tool}: a yes to what it is now sends it once, after reading it again`, async () => {
    const o = outfits(), e = editor(), titles = answers(() => { o.bg = 9; return true; }, () => true); await m.outfits[tool](e, 5, () => {});
    assert.equal(titles.length, 2); assert.equal(o.sent.length, 1); assert.equal(o.reads, 3); assert.equal(e.said.at(-1).kind, "good", JSON.stringify(e.said));
  });
}

test("an outfit gets what is on the avatar when it is asked about or named, also what came after the press", async () => { // breaks if a set that was still loading is on the avatar and not in the outfit, or is sent although it is too much for one avatar
  const o = outfits(), e = editor(), put = (id) => e.store.edit({ assets: [A(id)] }), sent = () => o.sent.map((s) => s.body.outfitDefinition.updateOutfitModel.assets.map((a) => a.id).join()); answers(() => true);
  const asked = m.outfits.replace(e, 5, () => {}); put(7); await asked; assert.deepEqual(sent(), ["7"]);
  m.outfits.create(e, () => {}); put(9); ui.fields.Name.input.value = "Mine"; ui.fields.Name.onSubmit(); await until(() => o.sent.length > 1); assert.deepEqual(sent(), ["7", "9"]);
  let full = []; e.issues = () => full; const over = [{ text: "11 accessories", ids: [] }], told = () => e.said.filter((s) => s.text === "11 accessories").length;
  const late = m.outfits.replace(e, 5, () => {}); full = over; await late; assert.equal(told(), 1); full = [];
  m.outfits.create(e, () => {}); full = over; ui.fields.Name.input.value = "More"; ui.fields.Name.onSubmit(); await until(() => told() > 1); assert.equal(o.sent.length, 2);
});

const KEY = "localOutfits", local = chrome.storage.local.data, J = (name, bg, over = {}) => ({ name, id: 1, date: 5, buffer: "PHJvYmxveA==", bg, ...over });
test("two device avatars alike but for their background, renamed to one name: Delete takes the one that was pressed", async () => {
  const odd = { old: true }; local[KEY] = [J("Day", 1), odd, J("Night", 2)]; ui.confirm = () => true; ui.name = () => "Same";
  const show = async () => { ui.cards = []; const c = ctx(); dev.screen(editor(), c); await later(20); assert.equal(ui.failed, undefined); return ui.cards.slice(-2); };
  const press = async (card, label) => { ui.renamed = null; card.menu().find((x) => x.label === label).onPress(); await later(20); await ui.renamed; };
  const list = () => local[KEY].filter((j) => j !== null && j.buffer);
  await press((await show())[0], "Rename"); await press((await show())[1], "Rename"); assert.deepEqual(list().map((j) => j.name), ["Same", "Same"]); assert.equal(new Set(list().map((j) => j.id)).size, 2);
  await press((await show())[1], "Delete"); assert.deepEqual(list().map((j) => j.bg), [1], "the second one, with background 2, is gone"); assert.deepEqual(local[KEY][1], odd, "what we can't read stays");
  assert.equal(ui.undo.text, "\"Same\" deleted"); ui.undo.undo(); await later(20); assert.deepEqual(local[KEY].map((j) => j.bg), [1, undefined, 2], "Undo: back in its place");
});
test("the avatar is not here yet: Keep and Replace store no empty one, and say why", async () => {
  local[KEY] = [J("Day", 1)]; ui.cards = []; ui.renamed = null; ui.name = () => "New"; ui.confirm = () => true;
  const e = editor(D(), false); e.stage.started = Promise.resolve({ picture: async () => null });
  dev.screen(e, ctx()); await later(20); ui.cards.at(-1).menu().find((x) => x.label === "Replace with this avatar").onPress(); ui.buttons["Keep this avatar"](); await later(20); await ui.renamed;
  assert.deepEqual(local[KEY], [J("Day", 1)]); assert.deepEqual(e.said.map((s) => s.text), ["still loading", "still loading"]);
});
test("3D can't start: an avatar is kept all the same, only without a picture", async () => {
  local[KEY] = [J("Day", 1)]; ui.renamed = null; ui.name = () => "New"; const e = editor(D(7, 8)); e.stage.started = Promise.reject(new Error("no 3D")); e.stage.started.catch(() => {});
  dev.screen(e, ctx()); await later(20); ui.buttons["Keep this avatar"](); await later(20); await ui.renamed;
  const kept = local[KEY].find((j) => j.name === "New"); assert.deepEqual([local[KEY].length, kept?.creator, kept?.bg, "image" in (kept ?? {})], [2, ME, 0, false]); assert.ok(kept.buffer.length > 8);
});
test("3D is back after it was lost: the kept avatars are drawn again, for the pictures they miss", async () => { // breaks if tiles stay on "no picture", or the list is drawn twice at the start
  local[KEY] = [J("Day", 1)]; ui.cards = []; dev.screen(editor(), ctx()); ui.on3D({}); await later(20); assert.equal(ui.cards.length, 1);
  ui.on3D(null); await later(20); assert.equal(ui.cards.length, 1); ui.on3D({}); await later(20); assert.equal(ui.cards.length, 2);
});
test("ids: the first keeps its own, the others get new ones, and when two still fit nobody is touched", () => {
  const l = dev.numbered([J("A", 1), J("A", 2), J("B", 1, { id: 0 }), null]); assert.equal(l[0].id, 1); assert.equal(new Set(l.slice(0, 3).map((j) => j.id)).size, 3); assert.ok(l.slice(0, 3).every((j) => Number.isSafeInteger(j.id) && j.id > 0));
  assert.equal(dev.numbered(l), null, "once is enough"); assert.equal(dev.at(l, l[1]), 1); assert.equal(dev.at([J("A", 1), J("A", 1)], J("A", 1)), -1); assert.equal(dev.at(l, { ...l[1], name: "Z" }), -1);
});

test("an emote by link goes into the slot that was picked when it was sent", async () => {
  let look1; const found = new Promise((ok) => { look1 = ok; }), sent = [], emote = (n) => ({ assetId: 100 + n, assetName: `E${n}`, position: n }); let emotes = [emote(1), emote(2), emote(3)];
  fakeRoblox(async (q) => {
    const u = new URL(q.url);
    if (u.pathname.endsWith("/users/authenticated")) return { json: { id: ME } };
    if (q.method === "PATCH") { sent.push(q.body); return { json: { success: true } }; }
    if (u.pathname === "/v2/avatar/avatar") return { json: { playerAvatarType: "R15", assets: [], emotes } };
    if (/items\/details/.test(u.pathname)) { await found; return { json: { data: [{ id: 777, itemType: "Asset", assetType: 61, name: "Wave" }] } }; }
    return { json: { avatarInventoryItems: [], data: [] } };
  });
  const box = m.emotes.screen(editor(), ctx()); await later(20); const button = (n) => box.querySelectorAll("button").find((b) => b.getAttribute("aria-label").startsWith(`Slot ${n}:`)), slot = (n) => button(n).heard.click({ isTrusted: true });
  slot(1); ui.fields["Emote by link or ID"].onSubmit("777"); await later(20); slot(2); look1(); await later(60);
  assert.equal(sent.length, 1); const at = JSON.stringify(sent[0]); assert.match(at, /777/); const put = sent[0].avatarDefinition.updateAvatarConfig.emoteModels ?? Object.values(sent[0].avatarDefinition.updateAvatarConfig)[0];
  assert.deepEqual(put.filter((x) => (x.assetId ?? x.id) === 777).map((x) => x.position), [1], at); assert.ok(at.includes("102"), "slot 2 keeps its emote");
  const three = button(3); slot(3); assert.equal(button(3), three, "a new button in its place would lose the focus"); assert.equal(three.getAttribute("aria-pressed"), "true"); assert.equal(button(2).getAttribute("aria-pressed"), "false");
});

/** On a busy computer a fixed wait is too short. */
const until = async (ok) => { for (let i = 0; i < 150 && !ok(); i++) await later(20); };
test("emotes pressed quickly: each is saved, one after the other, into a slot of its own", async () => { // breaks if the second press is lost, takes the first one's slot, is sent although the first was refused, or is sent before the slots are known; or if Roblox is a moment behind the first and that passes for a change from somewhere else, or a real one is overwritten
  let open, emotes = [], old, refuse = false; const gate = new Promise((ok) => { open = ok; }), sent = [];
  fakeRoblox(async (q) => {
    const u = new URL(q.url);
    if (u.pathname.endsWith("/users/authenticated")) return { json: { id: ME } };
    if (q.method === "PATCH") { const l = q.body.avatarDefinition.updateAvatarConfig.emoteRequestModels; sent.push(l.map((x) => [x.assetId, x.position])); if (refuse) return { status: 400, json: {} }; if (old === undefined) old = emotes; emotes = l.map((x) => ({ ...x, assetName: `E${x.assetId}` })); return { json: { success: true } }; }
    if (u.pathname === "/v2/avatar/avatar") { await gate; const now = old ?? emotes; if (old) old = null; return { json: { playerAvatarType: "R15", assets: [], emotes: now } }; }
    return { json: { avatarInventoryItems: [801, 802, 803, 804].map((id) => ({ itemId: id, itemName: `E${id}`, itemCategory: { itemType: 1, itemSubType: 61 } })) } };
  });
  ui.cards = []; const box = m.emotes.screen(editor(), ctx()), press = (id) => ui.cards.find((c) => c.name === `E${id}`).press(), note = () => box.querySelector("[role=status]").textContent;
  await until(() => ui.cards.length > 3); await press(801); assert.match(note(), /not here yet/); open(); await until(() => box.querySelectorAll("button").length > 7); assert.equal(sent.length, 0);
  await Promise.all([press(801), press(802)]); assert.deepEqual(sent, [[[801, 1]], [[801, 1], [802, 2]]]); assert.equal(note(), "E802 is in slot 2");
  refuse = true; await Promise.all([press(803), press(804)]); assert.equal(sent.length, 3); assert.match(note(), /E804 was not saved either/);
  // "Empty slot N": the next slot can be emptied while the first is still being saved, and a second press on the same one sends nothing more
  refuse = false; sent.length = 0; const pick = (n) => box.querySelectorAll("button").find((b) => b.getAttribute("aria-label").startsWith(`Slot ${n}:`)).heard.click({ isTrusted: true }), empty = ui.buttons["Empty slot 1"];
  pick(1); assert.equal(empty(), undefined, "with a promise in hand the kit's button takes no other press"); empty(); pick(2); empty(); await until(() => note() === "Slot 2 is empty"); assert.deepEqual(sent, [[[802, 2]], []]);
  emotes = [{ assetId: 900, assetName: "E900", position: 1 }]; await press(801); assert.equal(sent.length, 2); assert.match(note(), /changed somewhere else/); assert.equal(box.querySelectorAll("button")[0].getAttribute("aria-label"), "Slot 1: E900");
});
test("an emote is saved also when the panel is left meanwhile, and the editor says so", async () => {
  let answer, reads = 0; const wait = new Promise((ok) => { answer = ok; }), sent = [], stop = new AbortController(), e = editor();
  fakeRoblox(async (q) => {
    const u = new URL(q.url);
    if (u.pathname.endsWith("/users/authenticated")) return { json: { id: ME } };
    if (q.method === "PATCH") { sent.push(q.body); return { json: { success: true } }; }
    if (u.pathname === "/v2/avatar/avatar") { if (reads++) await wait; return { json: { playerAvatarType: "R15", assets: [], emotes: [] } }; }
    return { json: { avatarInventoryItems: [], data: /items\/details/.test(u.pathname) ? [{ id: 778, itemType: "Asset", assetType: 61, name: "Bow" }] : [] } };
  });
  m.emotes.screen(e, { ...ctx(), signal: stop.signal }); await later(20); ui.fields["Emote by link or ID"].onSubmit("778"); await until(() => reads > 1); assert.equal(sent.length, 0); stop.abort(); answer(); await until(() => e.said.length);
  assert.equal(sent.length, 1); assert.deepEqual(e.said, [{ text: "Bow is in slot 1", kind: "good" }]);
  const left = new AbortController(), e2 = editor(); m.emotes.screen(e2, { ...ctx(), signal: left.signal }); await later(20); ui.fields["Emote by link or ID"].onSubmit("779"); left.abort(); await until(() => e2.said.length);
  assert.equal(sent.length, 1); assert.match(e2.said[0]?.text ?? "", /not saved/, "left while the link was still looked up");
});

const ids = (e) => e.store.look.assets.map((a) => a.id).sort((a, b) => a - b), outfit = (id) => ({ key: `Outfit ${id}`, kind: "Outfit", id, name: "O", type: 3 });
test("\"Put everything on\" does what the card does: a bundle leaves the other clothes on and never comes off, an outfit brings its background", async () => {
  const e = editor({ look: look([A(1), A(2, 11), A(3, 70), A(4, 71)]), bg: null }), part = (id) => ({ id, type: "Asset", name: `N${id}` });
  fakeRoblox((q) => ({ json: { data: (q.body?.items ?? []).map((i) => i.itemType === "Bundle" ? { id: i.id, itemType: "Bundle", bundleType: 9, name: "Shoes", bundledItems: [part(320), part(321)] } : { id: i.id, itemType: "Asset", assetType: i.id === 320 ? 70 : 71, name: `N${i.id}` }) } }));
  const all = async (c) => { ui.cards = []; m.contents.contents(e, c); await until(() => ui.cards.length); ui.buttons["Put everything on"](); }, shoes = { kind: "Bundle", id: 319, name: "Shoes", type: 0 };
  await all(shoes); assert.deepEqual(ids(e), [1, 2, 320, 321], "hat and shirt stay, the old shoes go");
  await all(shoes); assert.deepEqual(ids(e), [1, 2, 320, 321], "it is on already");
  outfits(); await all(outfit(5)); assert.deepEqual(ids(e), [20]); assert.equal(e.store.doc.bg?.id, 8);
});
test("an outfit that was just replaced goes on with its background of now", async () => {
  const o = outfits(), e = editor(); await m.add.wearCard(e, outfit(5)); assert.equal(e.store.doc.bg.id, 8);
  answers(() => true); const other = editor(); await m.outfits.replace(other, 5, () => {}); assert.equal(o.sent.length, 1, JSON.stringify(other.said)); o.bg = 9; await m.add.wearCard(e, outfit(5)); assert.equal(e.store.doc.bg.id, 9);
});
test("a hat put on while an outfit still loads stays on, and of two outfits pressed at once the newer one stays", async () => {
  const late = {}, slow = (id) => new Promise((ok) => { late[id] = ok; }), wait = { 61: slow(61), 62: slow(62) }, e = editor({ look: look([A(1)]), bg: null });
  fakeRoblox(async (q) => { const [, v, , id] = new URL(q.url).pathname.split("/"); await wait[id]; return v === "v4" ? { json: { outfitConfigurations: { background: { backgroundAsset: { id: 0 } } } } } : { json: { id: Number(id), name: "O", outfitType: "Avatar", playerAvatarType: "R15", assets: [A(id * 10)], bodyColor3s: look([]).colors, scale: look([]).scales } }; });
  const first = m.add.wearCard(e, outfit(61)); await m.add.wearCard(e, { key: "Asset 7", kind: "Asset", id: 7, name: "Hat", type: 8 }); late[61](); await first; assert.deepEqual(ids(e), [7, 610]);
  const second = m.add.wearCard(e, outfit(62)); await m.add.wearCard(e, outfit(63)); assert.deepEqual(ids(e), [630]); await m.add.wearCard(e, { key: "Asset 8", kind: "Asset", id: 8, name: "Hat", type: 8 }); late[62](); await second; assert.deepEqual(ids(e), [8, 630]);
});
test("whichever answer comes first, the avatar ends as if all of them had been there at once", async () => {
  const own = (...a) => ({ kind: "own", bg: null, look: look(a) }), part = (kind, ...a) => ({ kind, look: { type: null, colors: null, scales: null, assets: a } }), hat = { key: "Asset 7", kind: "Asset", id: 7, name: "Hat", type: 8 }, lace = { ...hat, key: "Asset 9", id: 9, type: 70 };
  const sets = [own(A(610), A(611, 70), A(612, 71)), own(A(620)), part("shoes", A(310, 70), A(311, 71)), part("shoes", A(320, 70), A(321, 71)), part("moves", A(330, 55)), hat, lace];
  const run = async (press, land) => { // presses in this order, answers in that one. land null: every answer is there at once
    const e = editor({ look: look([A(1), A(2, 70), A(3, 55)]), bg: null }), here = [], all = [];
    for (const [i, s] of press.entries()) { const p = s.kind === "Asset" ? m.add.wearCard(e, s) : m.add.wearLater(e, s.kind === "own", land ? () => new Promise((ok) => { here[i] = () => ok(s); }) : async () => s); all.push(p); if (!land) await p; }
    for (const i of land ?? []) { here[i]?.(); await all[i]; }
    return ids(e);
  };
  const turns = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]; let n = 0;
  for (const a of sets) for (const b of sets) for (const c of sets) if (a !== b && b !== c && a !== c) { const want = await run([a, b, c], null); for (const t of turns) { n++; assert.deepEqual(await run([a, b, c], t), want, JSON.stringify([[a, b, c].map((s) => sets.indexOf(s)), t])); } }
  assert.equal(n, 1260);
});
test("a set that can't be read any more after a newer whole avatar says nothing; without a newer one it says so", async () => {
  const e = editor(), lost = () => new Promise((_, no) => { setTimeout(() => no(new Error("lost")), 5); }), old = m.add.wearLater(e, true, lost); await m.add.wearLater(e, true, async () => ({ kind: "own", bg: null, look: look([A(5)]) })); await old; assert.deepEqual(ids(e), [5]);
  await assert.rejects(m.add.wearLater(e, true, lost), /lost/); assert.deepEqual(ids(e), [5]);
});
const NEWER = { Discard: (e) => e.store.set(e.store.saved, "undo"), Undo: (e) => e.store.undo(), Redo: (e) => { e.store.undo(); e.store.redo(); }, "another avatar": (e) => m.add.wearSet(e, { kind: "own", look: look([A(50)]) }) };
test("what was pressed before Discard, Undo, Redo or another avatar never comes on after it, and can be pressed again at once", async () => {
  const slow = (e) => ({ outfit: () => m.add.wearCard(e, outfit(5)), shoes: () => m.add.wearCard(e, { key: "Bundle 319", kind: "Bundle", id: 319, name: "Shoes", type: 9 }), link: async () => (await m.add.addRefs(e, [{ id: 31, kind: "asset" }])).on,
    code: () => { m.more.ENTRIES.find((x) => x.id === "code").open(e, ctx()); ui.fields["Paste a look code"].input.value = m.encodeLook(look([A(32)])); return ui.buttons["Try it on"](); }, roll: () => { m.more.ENTRIES.find((x) => x.id === "roller").open(e, ctx()); return ui.buttons.Roll(); } });
  for (const what of Object.keys(slow())) for (const [name, choose] of [...Object.entries(NEWER), ["nothing newer", () => {}]]) {
    let come; const wait = new Promise((ok) => { come = ok; }), e = editor(D(1)); step.ahead += 3_600_000; e.store.edit({ assets: [A(1), A(2)] }); // an hour later: no answer of before counts
    fakeRoblox(async (q) => { await wait; const u = new URL(q.url); return { json: u.pathname.includes("/outfits/") ? { id: 5, name: "O", outfitType: "Avatar", playerAvatarType: "R15", assets: [A(20)], bodyColor3s: look([]).colors, scale: look([]).scales } : { avatarInventoryItems: [{ itemId: 40, itemName: "Mine", itemCategory: { itemType: 1, itemSubType: 8 } }], data: (q.body?.items ?? []).map((i) => i.itemType === "Bundle" ? { id: i.id, itemType: "Bundle", bundleType: 9, name: "Shoes", bundledItems: [{ id: 320, type: "Asset" }] } : { id: i.id, itemType: "Asset", assetType: i.id === 320 ? 70 : 8, name: `N${i.id}` }) } }; });
    const pressed = slow(e)[what](); await later(5); choose(e); const was = e.store.doc;
    if (name === "nothing newer") { come(); await until(() => e.store.doc !== was); continue; }
    assert.ok(await Promise.race([Promise.resolve(pressed).then(() => true), later(50)]), `${what}, then ${name}: it still waits`); come(); await later(40); assert.equal(e.store.doc, was, `${what}, then ${name}`); assert.deepEqual(e.said, []);
  }
});
test("two avatars of this device pressed at once: the newer one stays, with what was put on since, and an item that is gone is still named", async () => {
  let come; const wait = new Promise((ok) => { come = ok; }), e = editor(); local[KEY] = [dev.savedForm(D(51), "Slow", ME), dev.savedForm(D(52, 53), "Quick", ME)];
  fakeRoblox(async (q) => { const all = (q.body?.items ?? []).map((i) => i.id); if (all.includes(51)) await wait; return q.method === "GET" ? { status: 404, json: {} } : { json: { data: all.filter((id) => id !== 53).map((id) => ({ id, itemType: "Asset", assetType: 8, name: `N${id}` })) } }; });
  ui.cards = []; dev.screen(e, ctx()); await until(() => ui.cards.length > 1); const card = (name) => ui.cards.findLast((c) => c.name === name), slow = card("Slow").press(); await card("Quick").press();
  assert.deepEqual([ids(e), dev.gone.get(e.store.look.assets)], [[52], [53]]); e.store.edit({ assets: [...e.store.look.assets, A(7)] }); come(); await slow; assert.deepEqual(ids(e), [7, 52]);
});

/** An outfit is pressed, `during` happens before Roblox answers, then the outfit is there. */
async function meanwhile(e, id, assets, during) {
  let late; const wait = new Promise((ok) => { late = ok; });
  fakeRoblox(async (q) => { await wait; return q.url.includes("/v4/") ? { json: { outfitConfigurations: { background: { backgroundAsset: { id: 0 } } } } } : { json: { id, name: "O", outfitType: "Avatar", playerAvatarType: "R15", assets, bodyColor3s: look([]).colors, scale: look([]).scales } }; });
  const set = m.add.wearCard(e, outfit(id)); await during((n, type) => m.add.wearCard(e, { key: `Asset ${n}`, kind: "Asset", id: n, name: "New", type })); late(); await set;
}
test("what is put on while an outfit loads takes its place from the outfit: one head at the end, no brows under a classic one, one left shoe", async () => {
  const holds = { 71: [A(710, 17)], 72: [A(720, 79), A(721, 76)], 73: [A(730, 70), A(731, 71)] };
  for (const [id, type, on] of [[71, 79, [7]], [72, 17, [7]], [73, 70, [7, 731]]]) { const e = editor({ look: look([A(1)]), bg: null }); await meanwhile(e, id, holds[id], (press) => press(7, type)); assert.deepEqual(ids(e), on, String(id)); }
});
test("two jackets put on while an outfit loads keep their order, also one made by hand, and the jacket from before goes with the look it was on", async () => {
  for (const [hand, on] of [[{}, [8, 7]], [{ 7: { order: 12, puffiness: 0.5 }, 8: { order: 13 } }, [7, 8]]]) {
    const e = editor({ look: look([A(5, 67, { order: 12 })]), bg: null });
    await meanwhile(e, 74, [A(740, 67, { order: 12 })], async (press) => { await press(7, 67); await press(8, 67); e.store.edit({ ...e.store.look, assets: e.store.look.assets.map((a) => ({ ...a, meta: { ...a.meta, ...hand[a.id] } })) }); });
    const all = [...e.store.look.assets].sort((a, b) => a.meta.order - b.meta.order); assert.deepEqual(all.map((a) => a.id).filter((n) => n !== 740), on);
    assert.equal(new Set(all.map((a) => a.meta.order)).size, 3, "no two with one number"); assert.equal(all.find((a) => a.id === 7).meta.puffiness, hand[7]?.puffiness);
  }
});

test("the prices don't come: what you don't own is listed all the same, and only the prices are asked for again", async () => { // breaks if lost prices hide the list, or read as "not on the Marketplace"
  fakeRoblox((q) => ({ json: /\/1\/is-owned/.test(q.url) })); let down = true; ui.failed = undefined; ui.prices = () => { if (down) throw new Error("No answer"); return new Map([[2, { price: 75 }]]); };
  const box = m.cart.screen(editor(D(1, 2)), ctx()), text = () => box.textContent.replaceAll("\u00a0", " "); await until(() => ui.failed); await later(20);
  assert.match(text(), /1 item you don't own/); assert.match(text(), /Price unknown/); assert.doesNotMatch(text(), /Marketplace|not found/); assert.match(ui.failed.message, /No answer/);
  down = false; ui.again(); await until(() => /R\$ 75/.test(text())); assert.match(text(), /1 item you don't ownR\$ 75/); ui.failed = undefined;
});
test("back from an item's page: what you didn't own is asked again, and only that", async () => { // breaks if something you just bought stays on the list, also when it was off in between
  let bought = false; const asked = []; ui.prices = () => new Map([[12, { price: 75 }]]); fakeRoblox((q) => { const id = Number(/(\d+)\/is-owned/.exec(q.url)?.[1]); if (id) asked.push(id); return { json: id === 11 || bought }; });
  const e = editor(D(11, 12)), box = m.cart.screen(e, ctx()), listed = () => /don't own/.test(box.textContent), wear = (...n) => e.store.edit({ assets: n.map((x) => A(x)) }); await until(listed); assert.deepEqual(asked.splice(0), [11, 12]);
  wear(11); await until(() => !listed()); bought = true; step.ahead += 120_000; ui.back(); await later(20); assert.deepEqual(asked, [], "what you own is not asked again");
  wear(11, 12); await until(() => asked.length); await later(20); assert.deepEqual([asked.splice(0), listed()], [[12], false]);
});
test("your own color: shown while it moves, one undo step when it rests, and kept when the panel closes", () => {
  fakeRoblox(() => ({ status: 404, json: {} }));
  let rest = null; const e = editor(D(1)), ends = [], head = () => e.store.look.colors.headColor3;
  m.colors.screen(e, { ...ctx(), undo: (run) => ends.push(run), after: (ms, run) => { rest = run; return () => { rest = null; }; } }); const { onChange } = ui.fields["Your own color"];
  const steps = () => { let n = 0; for (; e.store.canUndo; n++) e.store.undo(); while (e.store.canRedo) e.store.redo(); return n; };
  for (const n of [2, 3, 4]) e.store.set(D(1, n));
  for (let i = 100; i < 250; i++) onChange(`#0000${i.toString(16)}`);
  assert.equal(head(), "#0000F9", "seen before it rests"); rest(); assert.equal(steps(), 4, "the three edits before it can still be undone"); assert.equal(head(), "#0000F9");
  onChange("#112233"); for (const run of ends) run(); assert.equal(steps(), 5); assert.equal(head(), "#112233");
});
