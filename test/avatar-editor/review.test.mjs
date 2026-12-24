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
const newPage = () => loadPage(["page/save", "page/recovery", "page/state", "page/now", "page/reads", "link", "page/net", "page/wire", "engine/pack"].map((f) => `export * from "./features/avatar/editor/${f}";`).join("\n") + `export { leave } from "./features/avatar/editor/page/tools/settings";`, { "./visible": VISIBLE, "../../../../ui/toast.shared": `export const toast = (o) => globalThis.toast(o);`, "./names": `export const askNames = (ids) => globalThis.names(ids);`, ...Object.fromEntries(["../../../../ui/window.shared", "../../../../../ui/window.shared"].map((f) => [f, `export const confirm = async (o) => globalThis.answer(o), asking = () => false;`])) }), p = await newPage();
p.setCode(CODE); p.setMe(ME);
const D = (...n) => ({ look: look(n.map((x) => A(x))), bg: null }), ids = (d) => (d.look ?? d).assets.map((a) => a.id).sort((a, b) => a - b).join();
/** The editor with `d` read, and Roblox wearing the same. */
function editor(d = D(1, 2), over = {}) {
  step.ahead += 60_000; const w = roblox(); w.worn.assets = d.look.assets; const store = p.makeStore(d); store.reset(d);
  const said = [], e = { store, me: ME, ctx: { signal: new AbortController().signal }, prefs: { recovery: true }, say: (text, kind, action) => said.push({ text, kind, action }), host() {}, ...over }; // no 3D view: what isn't saved is kept without it
  globalThis.toast = (o) => { said.push(o); return { close() { o.closed = true; } }; };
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
const badReads = [["an error", (w, real) => { globalThis.fetch = (u, o) => String(u).endsWith("/v2/avatar/avatar") ? Promise.resolve(new Response("{}", { status: 500 })) : real(u, o); }, /\b500\b/],
  ["an answer that makes no sense", (w) => { w.worn = {}; }, /couldn't be read/], ["another account", (w) => { w.me = 11; }, /^You switched accounts/]];
const start = () => { const told = [], x = editor(); return { ...x, told, bare: p.makeStore(D()), reads: (store) => p.reader({ signal: new AbortController().signal }, ME, store, (s) => told.push(s)) }; };
/** The reader's own waits between two tries, without waiting for them. */
const quick = (t) => { const real = globalThis.setTimeout, waits = []; globalThis.setTimeout = (f, ms, ...a) => real(f, [2000, 4000, 8000].includes(ms) ? (waits.push(ms), 30) : ms, ...a); t.after(() => { globalThis.setTimeout = real; }); return waits; };
test("the first read gets no answer, too many requests or no word on who is logged in: it asks again, and the editor opens", async (t) => {
  const waits = quick(t), net = globalThis.fetch; t.after(() => { globalThis.fetch = net; });
  for (const [name, at, bad, times] of [["two lost answers", "/v2/avatar/avatar", () => Promise.reject(new TypeError("lost")), 2], ["too many requests", "/v2/avatar/avatar", () => Promise.resolve(new Response("{}", { status: 429, headers: { "retry-after": "0.01" } })), 1], ["who is it", "/users/authenticated", () => Promise.resolve(new Response("{}", { status: 503 })), 2]]) {
    const { told, bare, reads } = start(), real = globalThis.fetch; let n = 0; waits.length = 0; globalThis.fetch = (u, o) => String(u).endsWith(at) && n++ < times ? bad() : real(u, o);
    assert.equal(await reads(bare).first(Promise.resolve()), true, name); assert.deepEqual([bare.ready, told, waits], [true, [], [2000]], name);
  }
  const { told, bare, reads } = start(), real = globalThis.fetch; waits.length = 0; globalThis.fetch = (u, o) => String(u).endsWith("/v2/avatar/avatar") ? Promise.resolve(new Response("{}", { status: 429, headers: { "retry-after": "60" } })) : real(u, o);
  assert.equal(await reads(bare).first(Promise.resolve()), false); assert.deepEqual([waits, told.length], [[], 1], "a minute is too long to look at nothing");
});
test("Roblox stays silent: its own editor comes back after 30 s, counted while somebody looks at the tab; without the rules alone ours opens", async (t) => { // breaks if every try has its own 15 s, a tab in the background runs out of time, the rules hold up the avatar, or frame and worker both send a silent read again
  const tick = globalThis.setInterval, time = globalThis.setTimeout, net = globalThis.fetch, clocks = [], soon = (p) => Promise.race([p, new Promise((ok) => { time(ok, 10_000, "still waiting").unref(); })]); let sent = 0, ticks = 0;
  t.after(() => { Object.assign(globalThis, { setInterval: tick, setTimeout: time, fetch: net }); document.hidden = false; for (const c of clocks) clearInterval(c); });
  globalThis.setInterval = (f, ms) => { clocks.push(ms === 1000 ? tick(() => { ticks++; f(); }, 5) : tick(f, ms)); return clocks.at(-1); }; globalThis.setTimeout = (f, ms, ...a) => time(f, ms === 6000 ? 20 : ms, ...a); // a second is over in 5 ms, and the core's 6 s of silence in 20
  const { told, bare, reads } = start(), real = globalThis.fetch; globalThis.fetch = (u, o) => String(u).endsWith("/v2/avatar/avatar") ? (sent++, new Promise(() => {})) : real(u, o);
  document.hidden = true; const first = reads(bare).first(Promise.resolve()); for (let i = 0; i < 200 && ticks < 40; i++) await later(5); assert.deepEqual([told, sent, ticks >= 40], [[], 0, true]);
  document.hidden = false; document.dispatchEvent(new Event("visibilitychange")); assert.equal(await soon(first), false); assert.equal(bare.ready, false); assert.equal(told.length, 1); assert.equal(told[0].rxEditor, "unread"); assert.ok(told[0].why, "with a reason"); assert.equal(sent, 2, "the read and its second copy");
  const other = start(); assert.equal(await soon(other.reads(other.bare).first(new Promise(() => {}))), true); assert.deepEqual([other.bare.ready, other.told], [true, []]);
});
test("the first read fails: the page is told to bring back Roblox's editor, with the reason", async (t) => { // breaks if the editor stays open without an avatar
  const waits = quick(t);
  for (const [name, bend, why] of badReads) {
    const { w, told, bare, reads } = start(); bend(w, globalThis.fetch);
    assert.equal(await reads(bare).first(Promise.resolve()), false, name); assert.equal(bare.ready, false, name); assert.equal(told.length, 1, name);
    const say = p.readSay(told[0]); assert.equal(say?.rxEditor, "unread", name); assert.match(say.why, why, name); assert.equal(waits.length, name === "an error" ? 3 : 0, name); waits.length = 0;
  }
});
test("a later read fails: the draft stays and nobody closes the editor; the next good one counts", async () => { // breaks if a later failure is told to the page, or empties the draft
  for (const [name, bend] of [...badReads, ["suddenly nothing worn", (w) => { w.worn = { ...w.worn, assets: [] }; }]]) {
    const { w, told, bare, reads } = start(), r = reads(bare), real = globalThis.fetch, worn = w.worn; assert.equal(await r.first(Promise.resolve()), true, name);
    bare.set({ ...bare.doc, look: look([A(1), A(2), A(3)]) }); bend(w, real); await assert.rejects(r.again(bare.saved), name);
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
  add(3); await later(400); assert.ok(local[`${KEY}@${ME}`], "mine is kept, before anybody can press a change and leave the page"); for (const k of Object.keys(theirs)) assert.deepEqual(local[k], theirs[k]);
  await press(); await later(20); assert.equal(local[`${KEY}@${ME}`], undefined, "saved: mine is gone"); for (const k of Object.keys(theirs)) assert.deepEqual(local[k], theirs[k]);
  clean(theirs); const b = editor(); await p.offerRecovery(b.e); b.add(3); await b.press(); await later(20); for (const k of Object.keys(theirs)) assert.deepEqual(local[k], theirs[k], "Save before the copy was made");
});
test("0.8.0's copy goes to its owner; what comes back is my changes, on top of what is worn now", async () => {
  clean({ [KEY]: p.savedForm(D(1, 2, 3), "Recovery", ME) }); const a = editor(); await p.offerRecovery(a.e);
  assert.equal(local[KEY], undefined); assert.match(a.said.at(-1).text, /1 unsaved change/); a.said.at(-1).action.onPress(); assert.equal(ids(a.store.doc), "1,2,3");
  assert.equal(a.said[0].ms, 0, "the offer waits for the user"); a.store.undo(); await later(900); assert.ok(!a.said[0].closed, "nothing to save is not an answer"); await a.press(); assert.ok(a.said[0].closed, "a Save ends it");
  clean(); const b = editor(); await p.offerRecovery(b.e); b.add(3); await later(900); // closed here, and 7 put on with the phone
  const c = editor(D(1, 2, 7)); await p.offerRecovery(c.e); c.said.at(-1).action.onPress(); assert.equal(ids(c.store.doc), "1,2,3,7");
});
test("something is put on and taken off again: what was left the last time is still there to bring back", async () => { // breaks if "nothing to save" deletes a copy that this page didn't write
  const mine = `${KEY}@${ME}`, now = await newPage(), { e, store, said, add } = editor(); clean({ [mine]: p.savedForm(D(1, 2, 3), "Recovery", ME) }); now.setCode(CODE); now.setMe(ME);
  await now.offerRecovery(e); add(4); store.undo(); await later(900); assert.ok(local[mine]); said.at(-1).action.onPress(); assert.equal(ids(store.doc), "1,2,3");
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
test("a change made before Roblox has named the items: what was left the last time is still offered, on top of it", async () => { // breaks if the new copy takes the old one's place and nobody says so
  for (const lost of [false, true]) {
    clean(); const a = editor(); await p.offerRecovery(a.e); a.add(3); await p.keepNow(); let go; const gate = new Promise((ok) => { go = ok; }); globalThis.names = async (n) => { await gate; if (lost) throw new p.ApiError(0, "no answer"); return known(n); };
    const b = editor(), offer = p.offerRecovery(b.e); await later(20); b.add(4); await p.keepNow(); go(); await offer; globalThis.names = known;
    if (lost) { assert.equal(b.said.at(-1)?.action.label, "Try again"); b.said.at(-1).action.onPress(); await later(20); }
    assert.match(b.said.at(-1)?.text ?? "", /1 unsaved change/); b.said.at(-1).action.onPress(); assert.equal(ids(b.store.doc), "1,2,3,4"); b.store.undo(); assert.equal(ids(b.store.doc), "1,2,4");
  }
});
