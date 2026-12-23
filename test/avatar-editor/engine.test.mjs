// Our 3D engine without a screen: files, the body, movements, the saved form and the camera.
// Breaks if: a higher `turn` moves the camera the wrong way, so a drag in the picture panel turns the figure away from the mouse.
import assert from "node:assert/strict";
import test from "node:test";
import { loadPage } from "./frame.mjs";

const E = await loadPage(["view"].map((f) => `export * from "./features/avatar/editor/engine/${f}";`).join("\n"));
const BOX = { lo: [-2, 0, -1], hi: [2, 5, 1] }, HEAD = { lo: [-0.6, 4, -0.6], hi: [0.6, 5.2, 0.6] };

test("a higher turn moves the camera to the viewer's right, for both pictures", () => {
  for (const kind of ["body", "head"]) { const x = (turn) => E.poseShot({ kind, old: false, fov: 50, turn, distance: 1 }, BOX, HEAD, [0, 4.6, 0], false).eye[0]; assert.ok(x(30) < -0.5, kind); assert.ok(x(-30) > 0.5, kind); }
});
test("a wider lens keeps the figure's size on the picture", () => {
  const tall = (fov) => { const s = E.poseShot({ kind: "body", old: false, fov, turn: 0, distance: 1 }, BOX, HEAD, [0, 4.6, 0], false); return Math.hypot(...s.eye.map((v, i) => v - s.at[i])) * Math.tan(fov * Math.PI / 360); }; assert.ok(Math.abs(tall(30) - tall(80)) < 1e-6);
});
