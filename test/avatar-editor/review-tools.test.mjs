// What the outside review found in the outfit, device and emote tools (2026-12-21). The real screens and handlers; only the kit's windows and cards are stand-ins that
// hand their buttons to the test. Breaks if: an outfit that changed since the question is replaced or deleted, a change of only its background goes unnoticed, two
// device avatars are mixed up, or an emote lands in a slot that was picked after the link was sent.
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
  [UI]: code(`const button = (o) => { ui.buttons[o.label] = o.onPress; return { el: el(), set() {} }; }, iconButton = button, icon = el;`),
  [`${UI}/forms.shared`]: code(`const textField = (o) => { ui.fields[o.label] = o; return { el: el(), input: el(), set() {} }; };`),
  [`${UI}/flow.shared`]: code(`const emptyState = el, skeleton = el;`), [`${UI}/window.shared`]: code(`const confirm = async (o) => ui.confirm(o), openDialog = () => ({ close() {} });`), [`${UI}/icons`]: `export const iClose = "";`,
  "../../../view.shared": code(`const failed = (t, x) => { ui.failed = x; return el(); }, picture = el;`), "../cards": code(`const cardEl = (e, o) => { ui.cards.push(o); return el(); }, drawnPicture = el, mark = () => {};`),
  "../visible": `export const COVERED = "", sawIt = async () => true, watchBar = (x) => x;`, "../file": `export const saveFile = () => {};`, "./contents": `export const showLook = () => {};`, "./stage": `export const readPrefs = async () => ({});`,
};
const DIR = "./features/avatar/editor/page", m = await loadPage(["outfits", "emotes"].map((f) => `export * as ${f} from "${DIR}/tools/${f}";`).join("\n") + `export { makeStore } from "${DIR}/state"; export { setMe } from "${DIR}/net"; export { setCode } from "${DIR}/wire";`, stubs);
const dev = await loadPage(`export * from "${DIR}/tools/device";`, { ...stubs, "./outfits": `export const askName = (title, label, first, max, note, run) => { ui.renamed = run(ui.name()); };` });
m.setCode(CODE); m.setMe(ME);
const D = (...n) => ({ look: look(n.map((x) => A(x))), bg: null }), ctx = () => ({ signal: new AbortController().signal, undo() {}, get: () => "language" });
function editor(d = D(1, 2)) { step.ahead += 60_000; const store = m.makeStore(d), said = []; store.reset(d); return { store, said, me: ME, ctx: ctx(), issues: () => [], say: (text, kind) => said.push({ text, kind }), oops: (text, x) => said.push({ text, kind: "bad", x }), host() {}, stage: { act() {}, started: Promise.resolve({}) } }; }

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

const KEY = "localOutfits", local = chrome.storage.local.data, J = (name, bg, over = {}) => ({ name, id: 1, date: 5, buffer: "PHJvYmxveA==", bg, ...over });
test("two device avatars alike but for their background, renamed to one name: Delete takes the one that was pressed", async () => {
  const odd = { old: true }; local[KEY] = [J("Day", 1), odd, J("Night", 2)]; ui.confirm = () => true; ui.name = () => "Same";
  const show = async () => { ui.cards = []; const c = ctx(); dev.screen(editor(), c); await later(20); assert.equal(ui.failed, undefined); return ui.cards.slice(-2); };
  const press = async (card, label) => { ui.renamed = null; card.menu().find((x) => x.label === label).onPress(); await later(20); await ui.renamed; };
  const list = () => local[KEY].filter((j) => j !== null && j.buffer);
  await press((await show())[0], "Rename"); await press((await show())[1], "Rename"); assert.deepEqual(list().map((j) => j.name), ["Same", "Same"]); assert.equal(new Set(list().map((j) => j.id)).size, 2);
  await press((await show())[1], "Delete"); assert.deepEqual(list().map((j) => j.bg), [1], "the second one, with background 2, is gone"); assert.deepEqual(local[KEY][1], odd, "what we can't read stays");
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
  const box = m.emotes.screen(editor(), ctx()); await later(20); const slot = (n) => box.querySelectorAll("button").find((b) => b.getAttribute("aria-label").startsWith(`Slot ${n}:`)).heard.click({ isTrusted: true });
  slot(1); ui.fields["Emote by link or ID"].onSubmit("777"); await later(20); slot(2); look1(); await later(60);
  assert.equal(sent.length, 1); const at = JSON.stringify(sent[0]); assert.match(at, /777/); const put = sent[0].avatarDefinition.updateAvatarConfig.emoteModels ?? Object.values(sent[0].avatarDefinition.updateAvatarConfig)[0];
  assert.deepEqual(put.filter((x) => (x.assetId ?? x.id) === 777).map((x) => x.position), [1], at); assert.ok(at.includes("102"), "slot 2 keeps its emote");
});
