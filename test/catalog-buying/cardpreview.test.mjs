// The moving preview on item cards. Ported from test/unit/cardpreview.test.mjs with the same assertions; what changed is how it is wired:
// the gate and the preview get what they need as functions instead of mocked files, and the outfit comes from the avatar area's reader.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const gate = await load("features/catalog-buying/preview/dwell.ts"), play = await load("features/catalog-buying/preview/show.ts");
/** Put the fixture's browser in place of Node's globals. */
const use = (world) => { for (const [k, v] of Object.entries(world)) globalThis[k] = v; };
const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };

test("card gate waits for intent and cancels on leave, reuse, reduced motion and settings changes", async () => {
  const motion = new EventTarget();
  const document = new EventTarget();
  const target = new EventTarget();
  const card = Object.assign(new EventTarget(), { isConnected: true, href: "https://www.roblox.com/catalog/1", contains: el => el === card });
  target.closest = () => card;
  card.matches = () => true;
  card.querySelector = () => card.native;
  const imports = [];
  const timers = new Map();
  const world = {
    document, window: new EventTarget(), Element: EventTarget,
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; }, clearTimeout(fn) { timers.delete(fn); },
  };
  use(world);
  const dwellGate = gate.createDwell(".card", { still: () => !!motion.matches, run: () => imports.push("content/card-preview.js") });
  world.update = (s) => { // what the core does with the setting: start and stop the feature
    if (s["items.hover"]) for (const e of ["pointerover", "focusin"]) document.addEventListener(e, dwellGate.enter);
    else { dwellGate.stop(); for (const e of ["pointerover", "focusin"]) document.removeEventListener(e, dwellGate.enter); }
  };
  world.update({ "items.hover": true });
  const over = (type = "pointerover", pointerType = "mouse") => {
    const event = new Event(type);
    Object.defineProperties(event, { target: {value: target}, pointerType: {value:pointerType} });
    document.dispatchEvent(event);
  };
  const dwell = () => {
    for (const [fn, ms] of timers) { assert.ok(ms >= 250); timers.delete(fn); fn(); }
  };
  over();
  assert.equal(timers.size, 1);
  assert.equal(imports.length, 0);
  card.dispatchEvent(new Event("pointerleave"));
  dwell();
  over("pointerover", "touch"); dwell();
  motion.matches = true; over(); dwell();
  motion.matches = false; over(); card.href += "2"; dwell();
  card.native = true; over(); dwell(); card.native = false;
  world.update({ "items.hover":false }); over(); dwell();
  assert.equal(imports.length, 0);
  world.update({ "items.hover":true }); over("focusin"); dwell();
  await Promise.resolve();
  assert.deepEqual(imports, ["content/card-preview.js"]);
  use(real);
});

async function fixture(hint = "Hat") {
  const ac = new AbortController();
  const link = new URL("https://www.roblox.com/catalog/42");
  const img = { style: { opacity: ".8" }, offsetWidth: 120, offsetHeight: 120, after(host) { host.isConnected = true; } };
  const host = Object.assign(new EventTarget(), { style: {}, setAttribute() {}, remove() { this.isConnected = false; } });
  const calls = [];
  const card = {
    isConnected: true, contains: () => true, dataset: { assetType: hint }, closest: () => null,
    querySelector: selector => selector.includes("img") ? img : card.native,
  };
  const watch = {};
  const observer = key => class {
    constructor(fn) { watch[key] = fn; }
    observe() {}
    disconnect() { delete watch[key]; }
  };
  const world = {
    document: { createElement: () => host }, location: link, ...real,
    IntersectionObserver: observer("visible"), ResizeObserver: observer("resize"), MutationObserver: observer("change"),
    api: async url => { calls.push(url); return { state:"Completed", imageUrl:"3d" }; },
    mount(_, source, opts) { calls.push({source,opts}); return { ready: Promise.resolve(), destroy: () => calls.push("destroy") }; },
  };
  use(world);
  const preview = play.createPreview({
    api: (url, ok, signal) => world.api(url, signal), emote: async (_, id) => { calls.push(["content/emote-preview.js", id]); return true; },
    outfit: (id, signal) => world.api(`https://avatar.roblox.com/v3/outfits/${id}/details`, signal),
    viewer: async () => (...a) => world.mount(...a), fadeIn: async () => {}, leave: (h) => h.remove(),
  });
  return { world, card, link, img, host, calls, watch, ac, show: (controller = ac) => preview(card, link, controller) };
}

test("only replace the still after a frame, restore and dispose on scroll or native takeover", async () => {
  const f = await fixture();
  f.card.native = true;
  await f.show();
  assert.deepEqual(f.calls, []);
  for (const cancel of [
    f => f.watch.visible([{isIntersecting:false}]),
    f => { f.card.native = true; f.watch.change([]); },
    f => { f.link.pathname = "/catalog/7"; f.watch.change([]); },
    f => { f.card.isConnected = false; f.watch.visible([{isIntersecting:false}]); },
    f => { f.card.dataset.assetType = "61"; f.watch.change([{target: f.card, attributeName:"data-asset-type"}]); },
    f => f.ac.abort(),
  ]) {
    const f = await fixture();
    await f.show();
    assert.equal(f.img.style.opacity, "0");
    assert.equal(f.host.style.opacity, "1");
    assert.equal(f.calls[1].opts.preview, true);
    cancel(f);
    assert.equal(f.img.style.opacity, ".8");
    assert.equal(f.host.isConnected, false);
    assert.deepEqual(f.watch, {});
    assert.equal(f.calls.at(-1), "destroy");
    assert.equal(f.calls.length, 3);
  }
});

test("leave during pending lookup, unavailable model and rate limit keep the still", async () => {
  const f = await fixture("");
  const { promise, resolve } = Promise.withResolvers();
  f.world.api = () => promise;
  const pending = f.show();
  assert.equal(f.img.style.opacity, ".8");
  f.ac.abort();
  resolve({assetType:8});
  await pending;
  assert.deepEqual(f.calls, []);
  assert.equal(f.host.isConnected, false);
  for (const result of [{state:"Blocked"}, {status:401}, {status:429}]) {
    const g = await fixture();
    let requests = 0;
    g.world.api = async () => { requests++; if (result.status) throw result; return result; };
    await g.show();
    assert.equal(g.img.style.opacity, ".8");
    assert.equal(g.host.isConnected, false);
    if (result.status === 429) await g.show(new AbortController());
    assert.equal(requests, 1);
  }
});

test("nothing more is asked once the pointer left", async () => { // breaks when a request gets the life of the page instead of the hover's
  const f = await fixture(""), urls = [];
  f.link.pathname = "/bundles/10";
  f.world.api = async (url, signal) => { urls.push(url); f.ac.abort(); signal.throwIfAborted(); return {items:[{type:"UserOutfit", id:12}]}; }; // as the core's read() does
  await f.show();
  assert.equal(urls.length, 1);
});

test("known emotes skip metadata, classic clothes use the mannequin, and unsupported items stay still", async () => {
  for (const type of ["61", "EmoteAnimation"]) {
    const f = await fixture(type);
    await f.show();
    assert.deepEqual(f.calls, [["content/emote-preview.js",42]]);
    f.ac.abort();
  }
  const shirt = await fixture("11");
  await shirt.show();
  assert.equal(shirt.calls[0].source.avatarDefinition.assets[0].id,42);
  shirt.ac.abort();
  const unsupported = await fixture("50");
  await unsupported.show();
  assert.deepEqual(unsupported.calls, []);
  assert.equal(unsupported.img.style.opacity,".8");
});

test("a stalled renderer times out and a late frame cannot replace the original", async () => {
  const f = await fixture("Gear");
  const frame = Promise.withResolvers();
  const mounted = Promise.withResolvers();
  let expire;
  globalThis.setTimeout = (fn, delay) => { assert.equal(delay, 12000); expire = fn; };
  f.world.mount = () => {
    mounted.resolve();
    return { ready: frame.promise, destroy: () => f.calls.push("destroy") };
  };
  const pending = f.show();
  await mounted.promise;
  expire();
  assert.equal(f.host.isConnected, false);
  assert.equal(f.calls.at(-1), "destroy");
  frame.resolve();
  await pending;
  assert.equal(f.img.style.opacity, ".8");
  assert.deepEqual(f.watch, {});
  use(real);
});

test("bundle previews use only a supported public outfit", async () => {
  const f = await fixture("");
  f.link.pathname = "/bundles/10";
  const urls = [];
  f.world.api = async url => {
    urls.push(url);
    return urls.length === 1 ? {items:[{type:"UserOutfit", id:12}]} :
      {assets:[{id:42, assetType:{id:27, name:"Torso"}}], playerAvatarType:"R15"};
  };
  await f.show();
  assert.deepEqual(urls, ["https://catalog.roblox.com/v1/bundles/10/details", "https://avatar.roblox.com/v3/outfits/12/details"]);
  assert.equal(f.calls[0].source.avatarDefinition.assets[0].id,42);
  f.ac.abort();
});
