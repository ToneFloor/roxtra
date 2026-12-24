// What the region part sends, and when: nothing in a pause, after Stop, after the setting went off or above the 12 of a page load.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";

// a clock of our own, so that minutes pass at once
let now = 1e12, timers = [];
Date.now = () => now;
const after = (ms, run) => { const t = { at: now + ms, run }; timers.push(t); return () => { timers = timers.filter((x) => x !== t); }; };
const every = (ms, run) => { let off, over = false; const go = () => { off = after(ms, () => { run(); if (!over) go(); }); }; go(); return () => { over = true; off(); }; };
const settle = () => new Promise((r) => setImmediate(r));
const pass = async (ms) => { const end = now + ms; await settle(); for (;;) { const t = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!t) break; now = Math.max(now, t.at); timers.splice(timers.indexOf(t), 1); t.run(); await settle(); } now = end; };

const el = (props = {}) => ({ style: {}, dataset: { rid: props?.["data-rid"] }, classList: { add() {} }, textContent: "", getRootNode: () => ({ activeElement: null }), focus() {} });
const saved = new Map();
globalThis.sessionStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v) };
globalThis.IntersectionObserver = class { constructor(run) { t.eyes = run; } observe() {} unobserve() {} disconnect() { t.blind = true; } };
const t = globalThis.regionTest = { h: (_, p, ...kids) => Object.assign(el(p), { cls: p?.class, id: p?.id, title: p?.title, kids }), el, after, sent: [], toasts: [], watch: new Set(), answer: () => ({}) };
const stub = {
  "core/index": "", "core": "export const h = regionTest.h; export const watchSettings = (f) => { regionTest.watch.add(f); return () => regionTest.watch.delete(f); };",
  "core/net": `export const read = async ({ signal }, url, o) => { regionTest.sent.push(o.body.gameId); const v = await Promise.race([regionTest.answer(o.body.gameId), new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))))]); if (v.fail) throw v.fail; return v; };
    export const sleep = ({ signal }, ms) => new Promise((ok, no) => { if (signal.aborted) return no(new Error("aborted")); regionTest.after(ms, ok); signal.addEventListener("abort", () => no(new Error("aborted"))); });`,
  "ui": "export const button = (o) => { const el = regionTest.el(), b = { el, s: { ...o }, set: (p) => Object.assign(b.s, p) }; el.b = b; return b; }; export const oops = () => {};",
  "ui/flow.shared": "export const fill = (box, kid) => { box.kid = kid; }; export const swap = fill; export const badge = () => null;",
  "ui/toast.shared": "export const toast = (o) => { regionTest.toasts.push(o.text); };",
  "features/servers/game/store.shared": "export const goTo = async () => {};",
};
const fresh = async (autoOn) => {
  saved.clear(); t.sent = []; t.toasts = []; t.watch.clear(); timers = []; now += 1e6;
  const file = await load("features/servers/game/region.ts", { stub }), on = { auto: autoOn };
  const make = () => {
    const store = { placeId: 7, all: [], region: null }, part = file.regionPart({ get: () => on.auto, every, after, undo() {}, signal: new AbortController().signal }, store);
    const [all, , msg, stop] = part.bar.kids.flatMap((half) => half.kids), cells = new Map();
    const show = (ids) => { for (const id of ids) if (!cells.has(id)) cells.set(id, part.cell({ id, playing: 1, max: 9 })); part.shown(ids.map((id) => ({ id, playing: 1, max: 9 }))); };
    return { part, store, show, all: all.b, stop: stop.b, line: () => msg.textContent, see: (ids, yes = true) => t.eyes(ids.map((id) => ({ target: cells.get(id), intersectionRatio: yes ? 1 : 0 }))), press: (id) => cells.get(id).kid.kids[0].b.s.onPress(), text: (id) => cells.get(id).kid.title };
  };
  const set = (v) => { on.auto = v; for (const f of [...t.watch]) f(() => true); };
  return { make, set };
};
const ids = (n) => Array.from({ length: n }, (_, i) => `s${i}`), city = { status: 2, joinScript: { DataCenterId: 5, MachineAddress: "128.116.115.4" }, ticket: "SECRET" }, limit = (s) => ({ fail: { status: 429, retryAfter: s } });

{ // automatic: 1.5 s apart, only what is on screen now, 12 for the page load, also over a new part
  const f = await fresh(true); t.answer = () => city;
  let p = f.make(); p.show(ids(20)); p.see(ids(20)); await pass(1000); assert.deepEqual(t.sent, ["s0"]);
  p.see(["s1"], false); await pass(600); assert.deepEqual(t.sent, ["s0", "s2"], "a card that left is not asked about");
  assert.equal(p.store.region("s0"), "Seattle, United States"); assert.ok(!JSON.stringify([...saved]).includes("SECRET"));
  await pass(6000); p.part.end(); const n = t.sent.length; await pass(60_000); assert.equal(t.sent.length, n, "nothing after end()"); assert.equal(p.store.region, null); assert.equal(t.watch.size, 0); assert.equal(timers.length, 0, "no timer is left");
  p = f.make(); p.show(ids(20)); p.see(ids(20)); await pass(120_000); assert.equal(t.sent.length, 12, "12 for the page load, not for each part");
}
{ // three refusals stop it, and a new part does not start over. A lost answer comes back by itself
  let f = await fresh(true); t.answer = () => ({ fail: { status: 403 } });
  let p = f.make(); p.show(ids(9)); p.see(ids(9)); await pass(60_000); assert.deepEqual(t.sent, ["s0", "s1", "s2"]); assert.match(p.line(), /automatic/);
  p.part.end(); p = f.make(); p.show(ids(9)); p.see(ids(9)); await pass(60_000); assert.equal(t.sent.length, 3);
  f = await fresh(true); t.answer = () => ({ fail: { status: 0 } }); p = f.make(); p.show(["a"]); p.see(["a"]); await pass(9000); assert.equal(t.sent.length, 1);
  assert.match(p.line(), /could not be reached/); t.answer = () => city; await pass(60_000); assert.deepEqual(t.sent, ["a", "a"]); assert.equal(p.line(), "", "an old error goes with the next answer");
}
{ // a no that holds for a minute: not asked again while the card stays, once more after it left and came back, and one server never fills the row of three
  const f = await fresh(true); t.answer = () => ({ status: 6, message: "Full" }); const p = f.make(); p.show(["a", "b", "c"]); p.see(["a"]); await pass(5000); p.see(["a"], false); p.see(["a"]); await pass(200_000);
  assert.deepEqual(t.sent, ["a"]); assert.equal(p.text("a"), undefined, "the button is back"); assert.equal(timers.length, 0);
  for (let i = 0; i < 3; i++) { p.see(["a"], false); p.see(["a"]); await pass(70_000); }
  assert.equal(t.sent.length, 4); p.see(["b", "c"]); await pass(5000); assert.deepEqual(t.sent.slice(4), ["b", "c"]); assert.match(p.line(), /automatic/, "three servers do");
}
{ // a refusal waits for a scroll too, and counts each time
  const f = await fresh(true); t.answer = () => ({ fail: { status: 403 } }); const p = f.make(); p.show(["a"]); p.see(["a"]); await pass(60_000); assert.equal(t.sent.length, 1);
  for (let i = 0; i < 4; i++) { p.see(["a"], false); p.see(["a"]); await pass(5000); }
  assert.equal(t.sent.length, 3); assert.match(p.line(), /automatic/);
}
{ // switched off: an automatic lookup on its way is dropped, the next one never goes
  const f = await fresh(true); t.answer = () => new Promise(() => {}); const p = f.make(); p.show(ids(5)); p.see(ids(5)); await pass(100);
  f.set(false); await pass(60_000); assert.equal(t.sent.length, 1); assert.equal(p.line(), ""); t.answer = () => city; f.set(true); await pass(1000); assert.equal(t.sent.length, 2);
}
{ // two pauses: the longer one counts, nothing goes out in it, and a run ends in it
  const f = await fresh(false); let go; t.answer = (id) => id === "x" ? limit(20) : id === "y" ? new Promise((r) => { go = () => r(limit(3)); }) : city;
  const p = f.make(); p.show([...ids(9), "x", "y"]); void p.all.s.onPress(); await pass(100); assert.deepEqual(t.sent, ["s0"]); assert.equal(p.all.s.disabled, true);
  void p.press("y"); void p.press("x"); await pass(100); go(); await pass(100);
  assert.match(p.line(), /limiting requests\. Try again in 20 seconds/); const n = t.sent.length;
  void p.all.s.onPress(); void p.press("s5"); await pass(18_000); assert.equal(t.sent.length, n, "nothing in the pause"); assert.equal(p.all.s.disabled, true); assert.equal(t.toasts.length, 2);
  await pass(5000); assert.equal(p.line(), ""); assert.equal(p.all.s.disabled, false); assert.equal(t.sent.length, n, "the run is over"); assert.equal(timers.length, 0);
}
{ // Stop between two; an answer that holds for a minute gives the button back
  const f = await fresh(false); t.answer = () => ({ status: 6, message: "Full" }); const p = f.make(); p.show(ids(5));
  void p.all.s.onPress(); await pass(1700); p.stop.s.onPress(); await pass(100); assert.match(p.line(), /Stopped after 2 of 5/); await pass(9000); assert.equal(t.sent.length, 2);
  assert.match(p.text("s0"), /Full/); await pass(60_000); assert.equal(p.text("s0"), undefined);
  void p.all.s.onPress(); await pass(60_000); assert.deepEqual(t.sent.slice(2), ["s2", "s3", "s4", "s0", "s1"]); assert.match(p.line(), /Asked about 5 servers/);
}
{ // the third no comes back during a run: said once, with the run's result
  const f = await fresh(true); let go; t.answer = (id) => id === "s2" ? new Promise((r) => { go = () => r({ status: 6, message: "Full" }); }) : id < "s2" ? { status: 6, message: "Full" } : city;
  const p = f.make(); p.show(ids(6)); p.see(ids(6)); await pass(4000); assert.deepEqual(t.sent, ["s0", "s1", "s2"]);
  void p.all.s.onPress(); await pass(100); go(); await pass(100); assert.match(p.line(), /^Asking about server/); await pass(9000);
  assert.match(p.line(), /^Asked about 3 servers\. ROXTRA stopped its automatic lookups/);
  t.answer = () => city; await pass(60_000); void p.all.s.onPress(); await pass(9000); assert.match(p.line(), /^Asked about 3 servers\.$/, "not said again");
}
console.log("region ok");
