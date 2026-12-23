// Quick play on a tile whose link has no place id. Breaks if: a press before the lookup's answer, or after a failed lookup, does nothing.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { load } from "../kit.mjs";

globalThis.Node = class {}; globalThis.ResizeObserver = class { observe() {} disconnect() {} };
const T = globalThis.T = {}, tick = () => new Promise((r) => setTimeout(r, 5));
const el = (tag) => Object.assign(new Node(), { tag, style: {}, isConnected: false, parentElement: null, contains(x) { return x === this; }, remove() { this.isConnected = false; }, setAttribute() {}, removeAttribute() {} });
const m = await load("features/servers/tiles/play.feature.ts", { stub: {
  "core": `export const h = (tag) => globalThis.T.made[tag + globalThis.T.n++] = globalThis.T.el(tag);`,
  "core/net": `export const viewer = () => 10;`,
  "core/lookups": `export const experience = (_, uni) => { globalThis.T.asked.push(uni); return globalThis.T.answer(); };`,
  "ui": `export const enter = async () => {}, icon = () => null, oops = (e) => { throw e; }, pageCss = () => {};`,
  "ui/icons": `export const iLock = "";`,
  "ui/toast.shared": `export const toast = (o) => { globalThis.T.toasts.push(o.text); };`,
  "features/catalog-buying/public": `export const TILE = "li", tileHasPlay = () => false;`,
  "features/servers/public": `export const join = async (t) => { globalThis.T.joined.push(await t); }, shownThumb = () => null;`,
  "features/servers/tiles/privateMenu": `export const privateMenu = async (c, from, title, place) => { globalThis.T.place = place; };`,
} });
let btn, lock, press;
/** Points at a tile that only names its universe. */
beforeEach(() => {
  Object.assign(T, { made: {}, n: 0, el, asked: [], toasts: [], joined: [], place: null, answer: async () => ({ rootPlaceId: 9000 }) });
  globalThis.document = {};
});
function point() {
  const on = {}, a = { getAttribute: () => "/games/?universeId=900" };
  const tile = Object.assign(el("li"), { closest: () => tile, querySelector: (s) => s.includes("a[href") ? a : null, append(...l) { for (const x of l) { x.isConnected = true; x.parentElement = tile; } } });
  m.start({ hit: tile, signal: new AbortController().signal, get: (id) => id === "discover.quickPlayPrivate", frame() {}, undo() {}, watch() {}, on: (_, type, run) => { on[type] = run; } });
  [btn, lock] = Object.values(T.made);
  press = (target) => on.click({ target, isTrusted: true, preventDefault() {}, stopPropagation() {} });
}

test("pressed before the answer: it goes when the answer is there", async () => {
  let ready; const wait = new Promise((r) => { ready = r; }); T.answer = () => wait;
  point(); press(btn); await tick(); assert.deepEqual(T.joined, []);
  ready({ rootPlaceId: 9000 }); await tick(); assert.deepEqual(T.joined, [{ kind: "public", placeId: 9000 }]);
});
test("a failed lookup: the press asks again; still nothing: it says so", async () => {
  let ok = false; T.answer = async () => { if (!ok) throw new Error("lost"); return { rootPlaceId: 9000 }; };
  point(); await tick(); press(btn); await tick(); assert.deepEqual(T.joined, [null]); assert.deepEqual(T.toasts, ["Couldn't find this game's place."]);
  ok = true; press(btn); await tick(); assert.deepEqual(T.joined.at(-1), { kind: "public", placeId: 9000 }); assert.equal(T.toasts.length, 1);
});
test("the lock's list waits for the lookup too", async () => {
  T.answer = async () => { throw new Error("lost"); };
  point(); await tick(); press(lock); await tick(); await assert.rejects(T.place(), /lost/);
  T.answer = async () => ({ rootPlaceId: 9000 }); assert.equal(await T.place(), 9000);
});
