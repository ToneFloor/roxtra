// What the outside review found in Save and in the recovery copy (2026-12-21). The editor's real Save handler, from the press through the writer and the worker to a
// Roblox with a memory. Breaks if: Save, Undo or a second try takes off what was put on somewhere else, a change made during Save is lost or counts as saved, another
// account's avatar or an empty answer gets into the draft, something Roblox did not say counts as saved, an avatar that can't be read leaves an empty editor open or a later failure closes one, or one account touches the other one's recovery copy.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later } from "../kit.mjs";
import { A, CODE, loadPage, look, ME, roblox, worker } from "./frame.mjs";

fakePage("chrome-extension://roxtra-test/avatar/page/index.html");
const clock = Date.now, step = { ahead: 0 }; Date.now = () => clock() + step.ahead; // the worker lets only a few changes a second through: each test starts a minute later
const shell = await worker(), VISIBLE = `export const COVERED = "covered", sawIt = async () => true, watchBar = (x) => x;`;
const p = await loadPage(["page/save", "page/recovery", "page/state", "page/now", "page/reads", "link", "page/net", "page/wire", "engine/pack"].map((f) => `export * from "./features/avatar/editor/${f}";`).join("\n") + `export { leave } from "./features/avatar/editor/page/tools/settings";`, { "./visible": VISIBLE, "./names": `export const askNames = (ids) => globalThis.names(ids);`, ...Object.fromEntries(["../../../../ui/window.shared", "../../../../../ui/window.shared"].map((f) => [f, `export const confirm = async (o) => globalThis.answer(o), asking = () => false;`])) });
p.setCode(CODE); p.setMe(ME);
const D = (...n) => ({ look: look(n.map((x) => A(x))), bg: null }), ids = (d) => (d.look ?? d).assets.map((a) => a.id).sort((a, b) => a - b).join();
/** The editor with `d` read, and Roblox wearing the same. */
function editor(d = D(1, 2), over = {}) {
  step.ahead += 60_000; const w = roblox(); w.worn.assets = d.look.assets; const store = p.makeStore(d); store.reset(d);
  const said = [], e = { store, me: ME, ctx: { signal: new AbortController().signal }, prefs: { recovery: true }, say: (text, kind, action) => said.push({ text, kind, action }), host() {}, ...over }; // no 3D view: what isn't saved is kept without it
  return { e, w, store, said, press: () => p.pressSave(e, null), add: (n) => store.edit({ assets: [...store.look.assets, A(n)] }), sent: (i) => ids(w.sent.at(i).body.avatarDefinition.updateAvatarModel) };
}
/** `run` right when a change leaves the page. */
function onPut(run) { const real = chrome.runtime.sendMessage; chrome.runtime.sendMessage = (m) => { if (m.type === "rx-editor-put") { chrome.runtime.sendMessage = real; run(); } return real(m); }; }
const known = async (ids) => new Map(ids.map((id) => [id, { name: `Item ${id}`, type: 8 }])); globalThis.names = known;

test("undo after Save takes off what I put on, not what was put on elsewhere; redo puts mine back", async () => {
  const { w, store, press, add } = editor(); add(3); w.worn.assets = [A(1), A(2), A(7)];
  await press(); assert.equal(ids(w.worn), "1,2,3,7"); assert.equal(ids(store.doc), "1,2,3,7"); assert.deepEqual(store.dirty, []);
  store.undo(); assert.equal(ids(store.doc), "1,2,7"); await press(); assert.equal(ids(w.worn), "1,2,7");
  store.redo(); assert.equal(ids(store.doc), "1,2,3,7"); await press(); assert.equal(ids(w.worn), "1,2,3,7");
});
test("the answer was lost and nothing came through: the second try sends the other side's hat along too", async () => {
  const { w, store, said, press, add, sent } = editor(); add(3); w.worn.assets = [A(1), A(2), A(7)]; w.next = "lost";
  await press(); assert.equal(sent(0), "1,2,3,7"); assert.equal(said.at(-1).kind, "bad"); assert.notDeepEqual(store.dirty, []);
  await press(); assert.equal(sent(1), "1,2,3,7"); assert.equal(ids(w.worn), "1,2,3,7"); assert.deepEqual(store.dirty, []);
});
test("the answer was lost and it came through late: undo and Save take mine off again, and only mine", async () => {
  const { w, store, press, add } = editor(); add(3); w.worn.assets = [A(1), A(2), A(7)]; w.next = "lost"; await press();
  w.worn.assets = [A(1), A(2), A(3), A(7)]; store.undo(); assert.ok(store.unsure, "it does not say that everything is saved"); assert.notDeepEqual(store.dirty, []);
  await press(); assert.equal(ids(w.worn), "1,2,7"); assert.equal(store.unsure, null); assert.deepEqual(store.dirty, []);
});
test("the answer was lost, and the editor sees by itself that it came through: undo still takes mine off", async () => {
  const { w, store, press, add } = editor(); add(3); w.worn.assets = [A(1), A(2), A(7)]; w.next = "lost"; await press();
  w.worn.assets = [A(1), A(2), A(3), A(7)]; store.follow(await p.docNow({ signal: new AbortController().signal }, ME)); assert.deepEqual(store.dirty, []); // the tab was shown again
  store.undo(); assert.equal(ids(store.doc), "1,2,7"); await press(); assert.equal(ids(w.worn), "1,2,7");
});
test("a change made while Save runs stays a change, on top of what came from elsewhere", async () => {
  const { w, store, press, add, sent } = editor(); add(3); w.worn.assets = [A(1), A(2), A(7)]; onPut(() => add(4));
  await press(); assert.equal(sent(0), "1,2,3,7"); assert.equal(ids(store.doc), "1,2,3,4,7"); assert.deepEqual(store.dirty, ["UpdateAssets"]);
  await press(); assert.equal(sent(1), "1,2,3,4,7"); store.undo(); assert.equal(ids(store.doc), "1,2,3,7"); store.undo(); assert.equal(ids(store.doc), "1,2,7");
});
test("undo while Save runs: the next Save takes it off again, and only that", async () => {
  const { w, store, press, add } = editor(); add(3); w.worn.assets = [A(1), A(2), A(7)]; onPut(() => store.undo());
  await press(); assert.equal(ids(w.worn), "1,2,3,7"); assert.equal(ids(store.doc), "1,2,7"); await press(); assert.equal(ids(w.worn), "1,2,7");
});
test("both changed the same hat: mine after a yes, and undo still leaves theirs elsewhere alone", async () => {
  const at = (X) => A(2, 8, { version: 1, position: { X, Y: 0, Z: 0 } }), { w, store, press } = editor({ look: look([A(1), at(0)]), bg: null });
  store.edit({ assets: [A(1), at(2)] }); w.worn.assets = [A(1), at(1), A(7)]; let asked = 0; globalThis.answer = () => { asked++; return true; };
  await press(); assert.equal(asked, 1); assert.equal(ids(w.worn), "1,2,7"); assert.equal(w.worn.assets.find((a) => a.id === 2).meta.position.X, 2);
  store.undo(); assert.equal(ids(store.doc), "1,2,7");
});
test("a tool of the Tools menu wears an outfit while the draft has a change: the draft is that outfit with my change", () => {
  const { store, add } = editor(); add(3); store.follow(D(8, 9)); assert.equal(ids(store.doc), "3,8,9"); assert.equal(ids(store.saved), "8,9"); store.undo(); assert.equal(ids(store.doc), "8,9");
});
test("another account signs in while Save runs: nothing is sent, and its avatar stays out of the draft", async () => {
  const { w, store, said, press, add } = editor(); add(3); onPut(() => { w.me = 11; w.worn = { ...w.worn, assets: [A(50), A(51)] }; });
  await press(); assert.equal(w.sent.length, 0); assert.equal(said.at(-1).kind, "bad"); assert.match(said.at(-1).text, /switched accounts/i);
  assert.equal(ids(store.saved), "1,2"); assert.equal(ids(store.doc), "1,2,3");
  await assert.rejects(p.docNow({ signal: new AbortController().signal }, ME), /switched accounts/i, "every other read of the avatar checks it too");
});
test("Roblox suddenly says nothing is worn: nothing is sent, and the draft stays whole", async () => {
  const { w, store, said, press, add } = editor(); add(3); w.worn.assets = [];
  await press(); assert.equal(w.sent.length, 0); assert.match(said.at(-1).text, /wear nothing/); assert.equal(ids(store.doc), "1,2,3"); assert.equal(ids(store.saved), "1,2");
  store.set({ ...store.doc, look: look([]) }); await press(); assert.equal(store.dirty.length, 0, "taking everything off yourself is fine");
});
const badReads = [["an error", (w, real) => { globalThis.fetch = (u, o) => String(u).endsWith("/v2/avatar/avatar") ? Promise.resolve(new Response("{}", { status: 500 })) : real(u, o); }, /error \(500\)/],
  ["an answer that makes no sense", (w) => { w.worn = {}; }, /couldn't be read/], ["another account", (w) => { w.me = 11; }, /^You switched accounts/]];
const start = () => { const told = [], x = editor(); return { ...x, told, bare: p.makeStore(D()), reads: (store) => p.reader({ signal: new AbortController().signal }, ME, store, (s) => told.push(s)) }; };
test("the first read fails: the page is told to bring back Roblox's editor, with the reason", async () => { // breaks if the editor stays open without an avatar
  for (const [name, bend, why] of badReads) {
    const { w, told, bare, reads } = start(); bend(w, globalThis.fetch);
    assert.equal(await reads(bare).first(Promise.resolve()), false, name); assert.equal(bare.ready, false, name); assert.equal(told.length, 1, name);
    const say = p.readSay(told[0]); assert.equal(say?.rxEditor, "unread", name); assert.match(say.why, why, name);
  }
});
test("a later read fails: the draft stays and nobody closes the editor; the next good one counts", async () => { // breaks if a later failure is told to the page, or empties the draft
  for (const [name, bend] of [...badReads, ["suddenly nothing worn", (w) => { w.worn = { ...w.worn, assets: [] }; }]]) {
    const { w, told, bare, reads } = start(), r = reads(bare), real = globalThis.fetch, worn = w.worn; assert.equal(await r.first(Promise.resolve()), true, name);
    bare.set({ ...bare.doc, look: look([A(1), A(2), A(3)]) }); bend(w, real); await r.again(bare.saved);
    assert.deepEqual(told, [], name); assert.equal(ids(bare.doc), "1,2,3", name); assert.equal(ids(bare.saved), "1,2", name); assert.equal(bare.canUndo, true, name);
    globalThis.fetch = real; w.me = ME; w.worn = { ...worn, assets: [A(1), A(2), A(7)] }; await r.again(bare.saved); assert.equal(ids(bare.doc), "1,2,3,7", name);
  }
});
const sky = A(9, 92), good = (said) => said.filter((s) => s.kind === "good");
test("only the background changed and Roblox does not say which one is on: not 'already has it'", async () => {
  for (const bg of [null, undefined]) { // known when the editor opened, or never
    const { w, store, said, press } = editor({ ...D(1, 2), bg }); store.set({ ...store.doc, bg: sky }); w.bgKnown = false;
    await press(); assert.equal(w.sent.length, 0); assert.deepEqual(good(said), []); assert.match(said.at(-1).text, /background/); assert.deepEqual(store.dirty, ["UpdateBackground"]);
    w.bgKnown = true; await press(); assert.equal(w.bg, 9); assert.equal(good(said).length, 1); assert.deepEqual(store.dirty, []);
  }
});
test("Roblox says no, also with a 403, and then does not say which background is on: not saved", async () => {
  for (const status of [400, 403]) {
    const { w, store, said, press } = editor(), real = globalThis.fetch; store.set({ ...store.doc, bg: sky });
    globalThis.fetch = (u, o) => o?.method === "PATCH" ? (w.bgKnown = false, Promise.resolve(new Response(`{"errors":[{"code":0,"message":"No"}]}`, { status }))) : real(u, o);
    await press(); assert.equal(w.bg, 0); assert.deepEqual(good(said), [], String(status)); assert.equal(said.at(-1).kind, "bad"); assert.deepEqual(store.dirty, ["UpdateBackground"]);
  }
});

const KEY = "rxav.recovery-outfit", local = chrome.storage.local.data, other = p.savedForm(D(80), "B", 20);
const clean = (o = {}) => { for (const k of Object.keys(local)) if (k.startsWith("rxav.recovery")) delete local[k]; Object.assign(local, structuredClone(o)); };
test("another account's recovery copy is neither shown, written over nor deleted", async () => {
  const theirs = { [KEY]: other, [`${KEY}@20`]: other }; clean(theirs);
  const { e, said, press, add } = editor(); await p.offerRecovery(e); assert.deepEqual(said, []);
  add(3); await later(900); assert.ok(local[`${KEY}@${ME}`], "mine is kept"); for (const k of Object.keys(theirs)) assert.deepEqual(local[k], theirs[k]);
  await press(); await later(20); assert.equal(local[`${KEY}@${ME}`], undefined, "saved: mine is gone"); for (const k of Object.keys(theirs)) assert.deepEqual(local[k], theirs[k]);
  clean(theirs); const b = editor(); await p.offerRecovery(b.e); b.add(3); await b.press(); await later(20); for (const k of Object.keys(theirs)) assert.deepEqual(local[k], theirs[k], "Save before the copy was made");
});
test("0.8.0's copy goes to its owner; what comes back is my changes, on top of what is worn now", async () => {
  clean({ [KEY]: p.savedForm(D(1, 2, 3), "Recovery", ME) }); const a = editor(); await p.offerRecovery(a.e);
  assert.equal(local[KEY], undefined); assert.match(a.said.at(-1).text, /1 unsaved change/); a.said.at(-1).action.onPress(); assert.equal(ids(a.store.doc), "1,2,3");
  clean(); const b = editor(); await p.offerRecovery(b.e); b.add(3); await later(900); // closed here, and 7 put on with the phone
  const c = editor(D(1, 2, 7)); await p.offerRecovery(c.e); c.said.at(-1).action.onPress(); assert.equal(ids(c.store.doc), "1,2,3,7");
});
test("a change that still waits is kept before the user goes to Roblox's editor; when that fails the user stays", async () => {
  clean(); globalThis.answer = async () => true; const went = [], mine = () => local[`${KEY}@${ME}`], a = editor(undefined, { host: (m) => went.push([m.rxEditor, !!mine()]) }); await p.offerRecovery(a.e); a.add(3); assert.equal(mine(), undefined); await p.leave(a.e); assert.deepEqual(went.at(-1), ["roblox", true]);
  const b = editor(D(1, 2)); await p.offerRecovery(b.e); await p.leave(b.e); assert.equal(ids(await p.openSaved(mine())), "1,2,3", "what was left the last time stays when nothing was changed");
  const set = chrome.storage.local.set, c = editor(undefined, { host: () => assert.fail("still here") }); await p.offerRecovery(c.e); c.add(4); chrome.storage.local.set = async () => { throw new Error("quota"); }; try { await p.leave(c.e); } finally { chrome.storage.local.set = set; } assert.match(c.said.at(-1).text, /couldn't be kept/);
});
test("without an answer about the items the last work is not lost: it can be tried again", async () => {
  clean(); const a = editor(); await p.offerRecovery(a.e); a.add(3); await p.keepNow(); globalThis.names = async () => { throw new p.ApiError(0, "no answer"); };
  const b = editor(); await p.offerRecovery(b.e); assert.equal(b.said.at(-1).action.label, "Try again"); globalThis.names = known; b.said.at(-1).action.onPress(); await later(20); assert.equal(b.said.at(-1).action.label, "Bring back"); b.said.at(-1).action.onPress(); assert.equal(ids(b.store.doc), "1,2,3");
});
