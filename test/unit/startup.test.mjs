// Run separate content bundles in one isolated world, with synthetic storage and DOM events.
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { build } from "esbuild";

async function bundle(file, world) {
  const out = await build({ entryPoints: ["src/" + file + ".ts"], bundle: true, format: "iife", globalName: "entry", write: false });
  return vm.runInContext(out.outputFiles[0].text + "\nentry", world);
}

test("two bundles waiting for the same element scan once, with independent deadlines", async () => {
  let changed, target = null, scans = 0, observers = 0;
  const world = vm.createContext({
    setTimeout, clearTimeout,
    document: { querySelector() { scans++; return target; } },
    MutationObserver: class {
      constructor(cb) { changed = cb; }
      observe() { observers++; }
      disconnect() { observers--; }
    },
  });
  const a = await bundle("shared/dom", world);
  const b = await bundle("shared/dom", world);
  const early = a.waitFor(".profile-content", 0);
  const late = b.waitFor(".profile-content");
  const other = a.waitFor(".profile-content");
  scans = 0;
  changed([{ addedNodes: [{ nodeType: 3 }] }, { addedNodes: [] }]);
  assert.equal(scans, 0, "text and removals cannot create a .profile-content element");
  changed([{ addedNodes: [{ nodeType: 1 }] }]);
  const missing = scans;
  assert.equal(await early, null);
  assert.equal(observers, 1);
  target = {};
  scans = 0;
  changed([{ addedNodes: [{ nodeType: 1 }] }]);
  assert.equal(await late, target);
  assert.equal(await other, target);
  assert.equal(observers, 0);
  assert.deepEqual([missing, scans], [1, 1]);
});

async function gates(path) {
  const document = new EventTarget();
  document.querySelectorAll = () => [];
  const location = { pathname: path };
  const imports = [];
  const world = vm.createContext({
    document, location, navigator: {}, HTMLVideoElement: EventTarget,
    chrome: { runtime: { getURL(file) { imports.push(file); return file; } } },
  });
  const { gateLazy } = await bundle("content/lazyfeatures", world);
  return { gateLazy, location, document, imports };
}

test("disabling exact balance before hovering cancels the pending import", async () => {
  const { gateLazy, document, imports } = await gates("/home");
  const hover = () => {
    const e = new Event("mouseover");
    Object.defineProperty(e, "target", { value: { closest: () => true } });
    document.dispatchEvent(e);
  };
  gateLazy({ "ui.robuxExact": true });
  gateLazy({ "ui.robuxExact": false });
  hover();
  assert.deepEqual(imports, []);
  gateLazy({ "ui.robuxExact": true });
  hover();
  hover();
  assert.deepEqual(imports, ["content/robuxconv-ui.js"]);
});

test("autoplay follows the current route across same-document navigation", async () => {
  const { gateLazy, document, location } = await gates("/home");
  let paused = 0;
  const play = (path) => {
    location.pathname = path;
    const e = new Event("play");
    Object.defineProperty(e, "target", { value: Object.assign(new EventTarget(), { pause() { paused++; } }) });
    document.dispatchEvent(e);
  };
  gateLazy({ "ui.noVideoAutoplay": true });
  play("/pt-br/games/2");
  assert.equal(paused, 1);
  play("/home");
  assert.equal(paused, 1);
  play("/pt-br/games/2");
  assert.equal(paused, 2);
  gateLazy({ "ui.noVideoAutoplay": false });
  play("/games/3");
  assert.equal(paused, 2);
});
