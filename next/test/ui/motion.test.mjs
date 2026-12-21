// The motion engine with a fake browser, and the rules no eye would catch: what may be animated, for how long, and that no old name got lost.
//   node --test next/test/ui/motion.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs"; import path from "node:path"; import { test } from "node:test"; import { fileURLToPath } from "node:url";
import { load } from "../kit.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."), ui = path.join(root, "next/src/ui");

// ── fakes: elements whose animations finish when the test says so ─────────────
const media = { matches: false, addEventListener(_, f) { this.f = f; } }, ears = {};
class El {
  constructor() { Object.assign(this, { isConnected: true, hidden: false, inert: false, now: { translate: "none", scale: "none", opacity: "1" }, anims: [], removed: false }); }
  animate(frames, o) { const a = { frames, o, live: true, cancel() { this.live = false; } }; this.anims.push(a); return a; }
  remove() { this.removed = true; this.isConnected = false; }
  get last() { return this.anims.at(-1); }
  get moving() { return this.anims.filter((a) => a.live).length; }
}
Object.assign(globalThis, { HTMLElement: El, matchMedia: () => media, getComputedStyle: (e) => e.now, document: { hidden: false, addEventListener: (k, f) => { ears[k] = f; }, documentElement: { still: false, toggleAttribute(_, on) { this.still = on; }, hasAttribute() { return this.still; } } } });
const M = await load(null, { code: `export * from "./ui/motion/engine"; export { enter, exit } from "./ui/motion/enter"; export { spot } from "./ui/float"; export { range } from "./ui/list"; export { slot } from "./ui/motion/sortable"; export { TOKENS, BASE } from "./ui/tokens";` });

test("enter runs to the end and leaves nothing behind", async () => {
  const el = new El(), p = M.enter(el);
  assert.equal(M.running(), 1);
  assert.deepEqual(el.last.frames, [{ offset: 0, translate: "0px 8px", opacity: 0 }]);
  el.last.onfinish();
  assert.equal(await p, true);
  assert.equal(M.running(), 0); assert.equal(el.moving, 0);
});

test("leaving halfway in starts from the place on screen, takes less time, and the first run never finishes", async () => {
  const el = new El(), a = M.enter(el);
  el.now = { translate: "0px 4px", scale: "none", opacity: "0.5" };
  const b = M.exit(el);
  assert.equal(await a, false);
  assert.equal(el.moving, 1);
  assert.equal(el.last.frames[0].opacity, 0.5); assert.equal(el.last.frames[0].translate, "0px 4px");
  assert.ok(el.last.o.duration < M.MS.fast, `${el.last.o.duration}`);
  assert.equal(el.inert, true); assert.equal(el.removed, false);
  el.last.onfinish(); assert.equal(await b, true); assert.equal(el.removed, true); assert.equal(M.running(), 0);
});

test("a window that draws no frames: the leaving element still goes, once its time is well over", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const el = new El(), out = M.exit(el);
  t.mock.timers.tick(500); assert.equal(el.removed, false);
  t.mock.timers.tick(300); assert.equal(await out, true); assert.equal(el.removed, true); assert.equal(M.running(), 0);
});

test("coming back halfway out keeps the element", async () => {
  const el = new El(), out = M.exit(el);
  el.now = { translate: "0px 4px", scale: "none", opacity: "0.4" };
  const back = M.enter(el);
  el.last.onfinish();
  assert.equal(await out, false); assert.equal(await back, true);
  assert.equal(el.removed, false); assert.equal(el.inert, false); assert.equal(el.moving, 0);
});

test("the leaving element is removed before its last frame is let go, so it can't flash", () => {
  const el = new El(); M.exit(el);
  const a = el.last; let order = ""; el.remove = () => { order += "remove "; }; a.cancel = () => { order += "cancel"; };
  a.onfinish(); assert.equal(order, "remove cancel");
});

test("a neighbour taken over does not stop the owner from finishing", async () => {
  const el = new El(), near = new El(); let ended = false;
  const p = M.run([{ el, to: { y: -40 } }, { el: near, to: { y: -40 } }], () => { ended = true; });
  const own = el.last; void M.enter(near);
  own.onfinish(); assert.equal(await p, true); assert.equal(ended, true);
  near.last.onfinish(); assert.equal(M.running(), 0);
});

for (const [name, on, off] of [
  ["the ROXTRA setting", () => M.setReduced(true), () => M.setReduced(false)],
  ["the system setting", () => { media.matches = true; media.f(); }, () => { media.matches = false; }],
  ["a hidden tab", () => { document.hidden = true; ears.visibilitychange(); }, () => { document.hidden = false; }],
]) test(`${name}: what is moving lands at once, and nothing new starts`, async () => {
  const a = new El(), b = new El(), p = M.exit(a);
  on();
  assert.equal(await p, true); assert.equal(a.removed, true); assert.equal(M.running(), 0);
  assert.equal(await M.exit(b), true); assert.equal(b.removed, true); assert.equal(b.anims.length, 0);
  off();
  void M.enter(new El()); assert.equal(M.running(), 1); M.setReduced(true); M.setReduced(false);
});

// ── rules for the style sheets ────────────────────────────────────────────────
const files = fs.readdirSync(ui, { recursive: true }).filter((f) => f.endsWith(".ts")).map((f) => [f, fs.readFileSync(path.join(ui, f), "utf8")]);
test("only opacity and transforms are animated, only for the shared durations, never for ever", () => {
  const ok = /^(opacity|translate|scale|rotate) var\(--rx-dur-[123]\) var\(--rx-ease(-in|-out)?\)$/; let n = 0;
  for (const [f, text] of files) {
    for (const [, v] of text.matchAll(/transition:([^;}]+)/g)) for (const one of v.replace("!important", "").split(/,(?![^(]*\))/)) { n++; assert.match(one.trim(), ok, `${f}: ${one}`); }
    for (const [, body] of text.matchAll(/@keyframes [\w-]+\{((?:[^{}]*\{[^{}]*\})+)\}/g)) for (const [, prop] of body.matchAll(/[{;]\s*([a-z-]+):/g)) assert.match(prop, /^(opacity|translate|scale|rotate)$/, `${f}: ${prop}`);
    assert.doesNotMatch(text, /infinite|setInterval|iterations/, f);
  }
  assert.ok(n > 15, `only ${n} transitions found: the check looks at nothing`);
  for (const ms of Object.values(M.MS)) assert.ok(ms >= 120 && ms <= 320);
});

test("every variable 0.8.0 had is still there: saved theme packs use them", () => {
  const names = (t) => new Set([...t.matchAll(/(?:^|[;{\n])\s*(--rx-[\w-]+):/g)].map((m) => m[1]));
  const old = names(fs.readFileSync(path.join(root, "src/shared/theme.ts"), "utf8")), now = names(M.TOKENS);
  assert.ok(old.size > 30);
  assert.deepEqual([...old].filter((v) => !now.has(v)), []);
});

test("text colours are readable on every Roblox surface, both themes", () => {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.ok(ratio("#ff8a80", "#ffffff") < 4.5, "the check itself can fail");
  const get = (part, k) => new RegExp(`--rx-${k}:(#[0-9a-f]{6})`).exec(part)?.[1], [light, dark] = [M.TOKENS.split(":where(body.dark-theme)")[0], M.TOKENS.split(":where(body.dark-theme)")[1]];
  for (const [part, surfaces] of [[light, ["#ffffff", "#f7f7f8"]], [dark, ["#121215", "#191a1f", "#202227"]]]) for (const k of ["pos", "neg", "warn", "brand"]) for (const s of surfaces) assert.ok(ratio(get(part, k), s) >= 4.5, `${k} on ${s}`);
});

// ── plain logic ───────────────────────────────────────────────────────────────
test("a float flips when there is no room and never leaves the window", () => {
  const view = { w: 1000, h: 800 }, at = (left, top) => ({ left, top, right: left + 100, bottom: top + 40 });
  assert.deepEqual(M.spot(at(100, 100), 200, 300, view), { left: 100, top: 146, origin: "50px top" });
  assert.equal(M.spot(at(100, 700), 200, 300, view).top, 394);
  assert.equal(M.spot(at(880, 100), 200, 300, view).left, 780);
  for (const [x, y] of [[-50, -20], [950, 790], [0, 400]]) for (const side of ["up", "down", "left", "right"]) { const s = M.spot(at(x, y), 200, 300, view, side); assert.ok(s.left >= 8 && s.left <= 792 && s.top >= 8 && s.top <= 492, `${side} ${x},${y}: ${JSON.stringify(s)}`); }
});
test("a list draws what is in view plus half a screen, and nothing outside its ends", () => {
  assert.deepEqual(M.range(0, 0, 800, 50, 1, 1000), [0, 24]);
  assert.deepEqual(M.range(-10000, 0, 800, 50, 4, 1000), [768, 896]);
  assert.deepEqual(M.range(5000, 0, 800, 50, 1, 1000), [0, 0]);
  const [a, b] = M.range(-90000, 0, 800, 50, 1, 1000); assert.ok(a >= b, "scrolled past the end draws nothing");
});
test("a dragged row takes the place whose middle it passed", () => {
  const mids = [20, 60, 100, 140];
  assert.equal(M.slot(mids, 1, 60), 1); assert.equal(M.slot(mids, 1, 101), 2); assert.equal(M.slot(mids, 1, 500), 3); assert.equal(M.slot(mids, 3, 19), 0); assert.equal(M.slot(mids, 0, -50), 0);
});
