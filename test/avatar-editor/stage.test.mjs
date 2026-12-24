// The 3D view's place in the editor, with a stand-in engine. Breaks if: 3D that couldn't start or that the graphics card took away leaves an empty box, a tool that is
// open doesn't hear that 3D is there again, an item whose file got no answer has no "Try again", or a movement is lost without a word.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, later } from "../kit.mjs";
import { loadPage } from "./frame.mjs";

fakeChrome(); const page = fakePage("chrome-extension://roxtra-test/avatar/page/index.html"), El = page.body.constructor;
El.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); }; document.createElementNS = (_, t) => document.createElement(t);
Object.defineProperty(El.prototype, "classList", { get() { const all = new Set((this.getAttribute("class") ?? "").split(" ")), put = () => this.setAttribute("class", [...all].join(" ")); return { add(c) { all.add(c); put(); }, remove(c) { all.delete(c); put(); }, contains: (c) => all.has(c) }; } });
const ui = globalThis.ui = {}, el = `const el = () => document.createElement("div");`, stage = await loadPage(`export { makeStage, readPrefs } from "./features/avatar/editor/page/stage";`, {
  "../../../../ui": `${el} export const enter = () => {}, exit = () => {}, iconButton = () => ({ el: el() });`, "../../../../ui/flow.shared": `${el} export const failed = (what, e, again) => { ui.failed = { what, e, again }; return el(); };`, "../../../../core/lookups": `export const thumb = async () => { await ui.picture; return "still.png"; };`,
  "../../../../ui/toast.shared": `export const toast = (o) => { ui.said = o.text; };`,
  "./engine": `export const startEngine = async (box, o, say, signal) => ui.start(o, say, signal);`, "../engine/link": `export const makeLink = () => ({ make: async () => ({}) });`,
});

test("Roblox's picture fills the box also when it comes after the engine, until the first figure is there", async () => {
  let come, say; ui.picture = new Promise((ok) => { come = ok; }); ui.start = (_, s) => { say = s; return { show() {}, onFree() {} }; };
  const s = stage.makeStage({ signal: new AbortController().signal, on() {} }, 10, stage.readPrefs(), true), [still] = s.el.children, on = () => still.classList.contains("on"); await later(30); assert.ok(s.engine); assert.equal(on(), false);
  come(); await later(5); assert.equal(on(), true); say({ state: "ready" }); assert.equal(on(), false); ui.picture = null;
});
test("a movement chosen while 3D loads plays when it is there, and one that can't be loaded is said", async () => {
  let go, say; const wait = new Promise((ok) => { go = ok; }), played = []; ui.start = async (_, s) => { say = s; await wait; return { show() {}, onFree() {}, play: (p) => played.push(p) }; };
  const s = stage.makeStage({ signal: new AbortController().signal, on() {} }, 10, stage.readPrefs(), true); s.act({ move: "walk" }, "R15"); s.act({ emote: 4 }, "R6"); await later(30); assert.deepEqual(played, []);
  go(); await later(30); assert.deepEqual(played, [{ move: "dance2" }], "the last one counts"); s.act({ move: "run" }, "R15"); assert.deepEqual(played.at(-1), { move: "run" });
  ui.said = null; say({ state: "unmoved" }); assert.match(ui.said, /movement couldn't be loaded/);
});
test("a way back from every kind of missing 3D, and the open tool hears each engine", async () => {
  const engines = [], heard = [], one = { look: "one" }, two = { look: "two" }, closed = new AbortController(), again = async () => { const { again: run } = ui.failed; ui.failed = null; run(); await later(30); }; let works = false;
  ui.start = (o, say, signal) => { if (!works) throw new Error("no 3D here"); const e = { o, say, signal, shown: [], show: (d) => e.shown.push(d), onFree() {} }; engines.push(e); return e; };
  const s = stage.makeStage({ signal: new AbortController().signal, on() {} }, 10, stage.readPrefs(), true), [still] = s.el.children; s.on3D((e) => heard.push(e), new AbortController().signal); s.on3D(() => heard.push("closed"), closed.signal); closed.abort();
  s.show(one); await later(30); assert.deepEqual([heard, still.classList.contains("on")], [[null], true]); assert.match(ui.failed.what, /couldn't start/);
  works = true; const { again: twice } = ui.failed; await again(); twice(); await later(30); assert.equal(engines.length, 1, "one engine for two presses"); const [a] = engines; assert.deepEqual([heard, a.shown], [[null, a], [one]], "it follows the second try");
  a.say({ state: "ready" }); assert.equal(still.classList.contains("on"), false); a.say({ state: "ready", text: "Not shown: Cap." }); assert.equal(ui.failed, null, "gone is gone");
  a.say({ state: "ready", text: "Not shown: Cap.", again: true }); assert.ok(ui.failed.e, "asked again by itself too"); await again(); assert.deepEqual(a.shown, [one, one]);
  a.say({ state: "lost" }); assert.deepEqual([a.signal.aborted, s.engine, heard.at(-1), still.classList.contains("on")], [true, null, null, true]); assert.match(ui.failed.what, /stopped/);
  s.show(two); await chrome.storage.local.set({ "rxav.s-mute-sounds": true }); await again(); const b = engines[1]; assert.deepEqual([heard.at(-1) === b, b.shown, b.o.muted, a.shown.length], [true, [two], true, 2], "a new engine, with what changed meanwhile");
  s.on3D((e) => heard.push(e, "late"), new AbortController().signal); assert.deepEqual(heard.slice(-2), [b, "late"], "a tool opened now has it at once");
});
