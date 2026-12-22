// The sections of the About dialog: a flipped setting adds or takes away its own section, and leaves the others and a note being typed alone.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const { pieces } = await load("", { code: `export { pieces } from "./features/profile/pieces";` });

function box(settings) {
  const log = [], lives = [];
  const update = pieces(Object.keys(settings).map((k) => ({ on: () => settings[k], load: (live) => { log.push(`+${k}`); lives.push(live); }, clear: () => log.push(`-${k}`) })));
  return { update, lives, said: () => log.splice(0).join() };
}

test("a flip loads or clears its own part only", () => {
  const on = { extras: true, notes: true, verified: false }, b = box(on);
  b.update(); assert.equal(b.said(), "+extras,+notes");
  b.update(); assert.equal(b.said(), "", "nothing changed: nothing is asked or drawn again");
  on.verified = true; b.update(); assert.equal(b.said(), "+verified");
  on.extras = false; b.update(); assert.equal(b.said(), "-extras");
});

test("an answer that comes after the part was switched off is not drawn, also when it is on again", () => {
  const on = { extras: true }, b = box(on);
  b.update(); assert.equal(b.lives[0](), true);
  on.extras = false; b.update(); assert.equal(b.lives[0](), false);
  on.extras = true; b.update();
  assert.deepEqual(b.lives.map((live) => live()), [false, true], "only the newest question may draw");
});

test("when the box closes, every part that was on ends once", () => {
  const b = box({ notes: true, verified: false });
  b.update(); b.said();
  b.update(true); assert.equal(b.said(), "-notes"); assert.equal(b.lives[0](), false);
  b.update(true); assert.equal(b.said(), "");
});
