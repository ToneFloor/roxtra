// Floating ROXTRA UI keeps clear of Roblox's chat, the left navigation column and each other (src/shared/dock.ts placeAll).
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const { placeAll, MARGIN: M, GAP: G } = await load("src/shared/dock.ts");

const view = { w: 1280, h: 800 };
const B = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const inView = (r) => r.left >= 0 && r.top >= 0 && r.right <= view.w && r.bottom <= view.h;
const clear = (spots, obstacles, msg) => {
  for (const [i, r] of spots.entries()) {
    assert.ok(inView(r), `${msg}: item ${i} inside the window ${JSON.stringify(r)}`);
    for (const o of obstacles) assert.ok(!overlap(r, o), `${msg}: item ${i} ${JSON.stringify(r)} hits ${JSON.stringify(o)}`);
    for (const [j, s] of spots.entries()) if (j !== i) assert.ok(!overlap(r, s), `${msg}: items ${i} and ${j} overlap`);
  }
};

// nothing around: bottom-right corner, MARGIN from both edges
{
  const [r] = placeAll(view, [], [{ w: 140, h: 36, side: "right" }]);
  assert.deepEqual(r, B(view.w - M - 140, view.h - M - 36, 140, 36));
}
// collapsed chat bar bottom right (Roblox: about 260 x 48): the pill rises above it, same right edge
const bar = B(view.w - 280, view.h - 48, 280, 48);
{
  const [r] = placeAll(view, [bar], [{ w: 140, h: 36, side: "right" }]);
  clear([r], [bar], "collapsed chat");
  assert.equal(r.right, view.w - M);
  assert.equal(r.bottom, bar.top - G);
}
// open chat window (360 x 520): a small pill still fits above it, a tall panel moves left of it instead
const win = B(view.w - 376, view.h - 536, 360, 536);
{
  const [pill, panel] = placeAll(view, [win], [{ w: 140, h: 36, side: "right" }, { w: 440, h: 600, side: "right" }]);
  clear([pill, panel], [win], "open chat");
  assert.equal(pill.bottom, win.top - G, "pill sits right above the chat window");
  assert.equal(panel.right, win.left - G, "panel sits beside the chat window");
  assert.equal(panel.bottom, view.h - M, "beside, at the normal bottom margin");
}
// several items on the same side stack and never overlap; other sides are independent
{
  const items = [{ w: 140, h: 36, side: "right" }, { w: 200, h: 60, side: "right" }, { w: 300, h: 80, side: "left" }, { w: 260, h: 44, side: "left" }, { w: 320, h: 40, side: "center" }];
  const spots = placeAll(view, [bar], items);
  clear(spots, [bar], "stack");
  assert.ok(spots[1].bottom <= spots[0].top - G, "second right item above the first");
  assert.ok(spots[3].bottom <= spots[2].top - G, "second left item above the first");
  assert.equal(spots[2].bottom, view.h - M, "left column starts at the bottom");
}
// left navigation column (full height): left items move right of it
{
  const nav = B(0, 40, 220, view.h - 40);
  const spots = placeAll(view, [nav, bar], [{ w: 360, h: 80, side: "left" }, { w: 180, h: 36, side: "left" }]);
  clear(spots, [nav, bar], "left nav");
  assert.equal(spots[0].left, nav.right + G);
  assert.equal(spots[1].left, nav.right + G);
}
// no clean spot (wide panel, open chat window, left menu): the chat is never covered; the left menu (soft) gives way first,
// then other ROXTRA floaters
{
  const nav = B(0, 40, 200, view.h - 40);
  const [panel, editor] = placeAll(view, [win, bar], [{ w: 760, h: 688, side: "right" }, { w: 380, h: 500, side: "left" }], M, G, [nav]);
  for (const r of [panel, editor]) for (const c of [win, bar]) assert.ok(!overlap(r, c), `never on the chat ${JSON.stringify(r)}`);
  assert.ok(overlap(panel, nav), "the panel had to cover the left menu, not the chat");
  assert.ok(inView(panel) && inView(editor));
  // with room, the soft box is respected
  const [small] = placeAll(view, [win, bar], [{ w: 300, h: 200, side: "left" }], M, G, [nav]);
  assert.ok(!overlap(small, nav) && small.left === nav.right + G);
}
// centred toast: keeps its centre and rises above the chat when a narrow window puts them on the same line
{
  const narrow = { w: 700, h: 700 };
  const chat = B(narrow.w - 280, narrow.h - 48, 280, 48);
  const [r] = placeAll(narrow, [chat], [{ w: 420, h: 40, side: "center" }]);
  assert.equal((r.left + r.right) / 2, narrow.w / 2);
  assert.ok(!overlap(r, chat));
}
// a window too small for anything: the base spot, no exception, no NaN
{
  const tiny = { w: 200, h: 120 };
  const [r] = placeAll(tiny, [B(0, 0, 200, 120)], [{ w: 400, h: 300, side: "right" }]);
  for (const v of Object.values(r)) assert.ok(Number.isFinite(v));
}
// zero-size obstacles (a logged-out empty sidebar strip) are ignored
{
  const [r] = placeAll(view, [B(0, 40, 1265, 0)], [{ w: 140, h: 36, side: "left" }]);
  assert.equal(r.left, M);
}
console.log("dock: ok");
