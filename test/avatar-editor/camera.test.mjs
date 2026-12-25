// The camera of Roblox's own headshot. Breaks if: hats move the camera instead of opening its lens, or something else than what hangs on the head opens it.
// Or: a reset from behind flies through the figure, or turns it the long way round.
// Measured on Roblox's pictures of 9 public avatars.
import assert from "node:assert/strict";
import test from "node:test";
import { Bone, Group, PerspectiveCamera } from "three";
import { load } from "../kit.mjs";

const DIR = "features/avatar/editor/engine", E = { ...await load(`${DIR}/view.ts`), ...await load(`${DIR}/figure.ts`) };
const close = (a, b, by, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= by, `${what} [${i}] is ${v}, not ${b[i]}`));
const BOX = { lo: [-2, 0, -1], hi: [2, 5, 1] }, HEAD = { lo: [-0.6, 4, -0.6], hi: [0.6, 5.2, 0.6] };

test("Roblox's headshot stands 3 studs from the head, and what is worn on it only opens the lens", () => {
  const at = (reach) => E.poseShot({ kind: "head", old: true, fov: 70, turn: 0, distance: 1 }, BOX, HEAD, [0, 4.6, 0], 5, reach);
  for (const [reach, fov] of [[0, 30], [1.772, 54.2], [2.556, 80.9], [9, 100]]) { const s = at(reach); close(s.eye, [0, 4.6, -3], 1e-9, "eye"); assert.ok(Math.abs(s.fov - fov) < 1.5, `${reach}: ${s.fov}`); close(s.at, [0, 4.6 + (s.fov - 30) / 140, 0], 1e-9, "aim"); } // bare head, long hair, antlers (measured), and a giant hat
});
test("how far things reach on the head: the upper corner of a turned box counts; what hangs down, the head and the hand don't", () => {
  const root = new Group(), bones = ["Head", "RightHand"].map((name) => Object.assign(new Bone(), { name })), c = Math.SQRT1_2, turned = [0, 1, 0, c, -c, 0, c, c, 0, 0, 0, 1], flat = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]; root.add(...bones);
  const reach = (...more) => E.bounds({ root, bones, items: new Map(), figure: { bones: bones.map(({ name }) => ({ name, at: flat })), frames: [{ bone: 0, at: flat, size: [2, 2, 2] }, { bone: 1, at: flat, size: [1, 9, 1] }, ...more] } }).reach;
  assert.equal(reach(), 0); assert.ok(Math.abs(reach({ bone: 0, at: turned, size: [1, 1, 5] }) - Math.hypot(c, 1 + c)) < 1e-6);
  assert.ok(Math.abs(reach({ bone: 0, at: [-1, -2, 0, ...flat.slice(3)], size: [3, 6, 1] }) - Math.hypot(0.5, 1)) < 1e-6, "long hair");
});
test("Reset view from behind goes around the figure, and turns it back the short way", () => {
  const hear = {}, el = { clientHeight: 600, addEventListener: (type, f) => { hear[type] = f; }, setPointerCapture() {} }, free = [], view = E.makeView(el, new PerspectiveCamera(), { moved() {}, free: (on) => free.push(on), still: () => false }, new AbortController().signal);
  const drag = (button, dx) => { hear.pointerdown({ pointerId: 1, button, clientX: 0, clientY: 0 }); hear.pointermove({ pointerId: 1, clientX: dx, clientY: 0 }); hear.pointerup({ pointerId: 1 }); }, now = performance.now(), far = () => Math.hypot(...view.shown.eye.map((v, i) => v - view.shown.at[i]));
  view.step(now); const start = view.shown; drag(2, 400); drag(0, 500); view.step(now); assert.ok(Math.abs(view.shown.spin - -160) < 1e-9); assert.ok(view.shown.eye[2] > 5, "behind"); view.recentre();
  for (let t = 0; t <= 250; t += 10) { view.step(performance.now() + t); assert.ok(Math.abs(far() - 7.7) < 1e-6, `${far()} studs away`); assert.ok(view.shown.spin <= 1e-9 && view.shown.spin >= -160.001); }
  view.step(performance.now() + 300); close(view.shown.eye, start.eye, 1e-9, "eye"); assert.equal(view.shown.spin, 0); assert.deepEqual(free, [true, false]);
});
