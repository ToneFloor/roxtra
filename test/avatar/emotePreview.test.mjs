import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";

const { outputFiles } = await build({ entryPoints: ["src/features/avatar/pieces/emote.ts"], bundle: true, format: "cjs", write: false });
const meta = { targetId: 42, state: "Completed", imageUrl: "https://t1.rbxcdn.com/preview" };
const limbs = ["UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot"];
const names = ["Head", "UpperTorso", "LowerTorso", ...limbs.flatMap((s) => ["Left" + s, "Right" + s])];
const still = Object.fromEntries(names.map((name, i) => [name, {
  Position: { x: i % 3, y: 100 - Math.floor(i / 3), z: 0 },
  Rotation: { x: 0, y: 0, z: 0, w: 1 },
}]));
const turned = { ...still, RightHand: { ...still.RightHand, Rotation: { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 } } };
const clip = { frames: [still, turned] };

function fixture(...responses) {
  const controller = new AbortController(), requests = [], callbacks = new Map();
  let id = 0, pixels, seen;
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(image) { pixels = image.data.slice(); },
  };
  const host = { isConnected: true, clientWidth: 52, append(el) { el.isConnected = true; }, addEventListener(type, run) { this[type] = run; } };
  const env = {
    module: { exports: {} }, URL, TextDecoder, AbortSignal, Math, performance: { now: () => 0 },
    document: { createElement() { return ctx.canvas = {
      style: {}, setAttribute() {}, getContext: () => ctx, remove() { this.isConnected = false; },
    }; } },
    IntersectionObserver: class { constructor(run) { seen = (on) => run([{ isIntersecting: on }]); } observe() {} disconnect() {} },
    requestAnimationFrame(fn) { callbacks.set(++id, fn); return id; },
    cancelAnimationFrame(handle) { callbacks.delete(handle); },
    async fetch(url, options) {
      requests.push({ url, options });
      const next = responses.shift();
      if (typeof next === "function") return next(options.signal);
      return next instanceof Response ? next : Response.json(next);
    },
  };
  runInNewContext(outputFiles[0].text, env);
  return {
    play: (signal = controller.signal, still = false) => env.module.exports.play(host, 42, signal, still),
    controller, requests, callbacks, ctx, host, pixels: () => pixels, seen: (on) => seen(on),
    tick(time) { const fn = callbacks.get(id); callbacks.delete(id); fn(time); },
  };
}

test("real part rotations drive frames, repeat hover reuses data, abort removes the canvas and stops frames", async () => {
  const f = fixture(meta, clip);
  assert.equal(await f.play(), true);
  assert.deepEqual(f.requests.map((r) => r.url), ["https://thumbnails.roblox.com/v1/asset-thumbnail-animated?assetId=42", meta.imageUrl]);
  for (const { options } of f.requests) {
    assert.equal(options.credentials, "omit");
    assert.equal(options.signal.aborted, false);
  }
  const first = f.pixels();
  assert.ok(first.some((value) => value !== 0));
  f.tick(34);
  assert.notDeepEqual(f.pixels(), first);
  f.tick(67);
  assert.deepEqual(f.pixels(), first);
  f.controller.abort();
  assert.ok(f.requests.every(({ options }) => options.signal.aborted), "a stop reaches the requests");
  assert.equal(f.callbacks.size, 0);
  assert.equal(f.ctx.canvas.isConnected, false);

  assert.equal(await f.play(new AbortController().signal), true);
  assert.equal(f.requests.length, 2);
  f.ctx.canvas.remove();
  f.tick(100);
  assert.equal(f.callbacks.size, 0);
});

test("it rests off the screen and after 20 seconds, and goes on when it is seen or pointed at", async () => {
  const f = fixture(meta, clip); let t = 34, n;
  const rests = () => { for (n = 0; f.callbacks.size && n < 300; n++) f.tick(t += 100); return f.callbacks.size === 0; };
  assert.equal(await f.play(), true); f.seen(false); f.tick(t); assert.equal(f.callbacks.size, 0, "nobody looks");
  t = 60_000; f.seen(true); assert.equal(f.callbacks.size, 1, "back on the screen"); assert.equal(rests(), true); assert.ok(n > 190, `its 20 seconds are those it was seen: ${n}`);
  f.host.pointerenter(); assert.equal(rests(), false, "under the pointer it goes on"); f.host.pointerleave(); assert.equal(rests(), true);
});

test("the same hand turn is hidden behind the torso and visible in front", async () => {
  const body = Object.fromEntries(names.map((part) => [part, { ...still.Head, Position: { x: 0, y: 0, z: 0 } }]));
  const frame = (side, hand) => ({ ...body,
    RightHand: { ...hand, Position: { x: .68 * side, y: -.35 * side, z: 1.85 * side } },
  });
  const f = fixture(meta, { frames: [frame(1, still.RightHand), frame(1, turned.RightHand), frame(-1, turned.RightHand)] });
  assert.equal(await f.play(), true);
  const back = f.pixels();
  f.tick(34);
  assert.deepEqual(f.pixels(), back);
  f.tick(67);
  assert.notDeepEqual(f.pixels(), back);
  f.controller.abort();
});

test("unavailable, mismatched, incomplete or still previews keep the original thumbnail", async () => {
  for (const responses of [
    [new Response("", { status: 403 })], [{ ...meta, targetId: 7 }],
    [meta, { frames: [still, still] }], [meta, { frames: [still, { ...turned, Head: null }] }],
  ]) {
    const f = fixture(...responses);
    assert.equal(await f.play(), false);
    assert.equal(f.requests.length, responses.length);
    assert.equal(f.ctx.canvas, undefined);
    assert.equal(f.callbacks.size, 0);
  }
  // no usable answer is not "no preview": the caller hears it
  for (const responses of [[new Response("", { status: 429 })], [new Response("", { status: 503 })], [{ ...meta, state: "Pending" }], [{ ...meta, imageUrl: "https://t1.rbxcdn.com.invalid/preview" }], [meta, new Response("broken")]]) {
    const f = fixture(...responses);
    await assert.rejects(f.play());
    assert.equal(f.requests.length, responses.length);
    assert.equal(f.ctx.canvas, undefined);
  }
});

test("with less motion the first pose stands still, and a stop removes it too", async () => {
  const f = fixture(meta, clip);
  assert.equal(await f.play(undefined, true), true);
  assert.equal(f.callbacks.size, 0);
  assert.equal(f.ctx.canvas.isConnected, true);
  f.controller.abort();
  assert.equal(f.ctx.canvas.isConnected, false);
});

test("a recycled target cannot start playback from a late response", async () => {
  const f = fixture(meta, () => { f.controller.abort(); return Response.json(clip); });
  assert.equal(await f.play(), false);
  assert.equal(f.ctx.canvas, undefined);
  assert.equal(f.callbacks.size, 0);
  assert.equal(await f.play(), false);
  assert.equal(f.requests.length, 2);
});
