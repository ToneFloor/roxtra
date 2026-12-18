// Roblox's own "Switch Accounts" entry is replaced exactly once, and only when ROXTRA's window can really open.
// Fails if a click is swallowed while the window cannot open (its module did not load, or the extension was updated or reloaded
// under an open tab): Roblox's own switcher must then run as before, never a dead click.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const stub = { name: "settings-stub", setup(b) {
  b.onResolve({ filter: /settingsCore$/ }, () => ({ path: "settings", namespace: "stub" }));
  b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ loader: "js", contents: "export const loadSettings = async () => globalThis.__settings; export const watchSettings = () => {};" }));
} };
const out = await esbuild.build({ entryPoints: ["src/content/accountsLauncher.ts"], bundle: true, format: "esm", write: false, plugins: [stub] });

// The gear menu item and the icon-only button beside the sidebar profile.
class Element {
  constructor(text, props) { this.textContent = text; this.tagName = "BUTTON"; Object.assign(this, props); }
  closest(sel) { return sel.startsWith("button") ? this.button ?? this : null; }
  matches(sel) { return sel.startsWith(":disabled") ? this.disabled : sel === "#left-navigation-container nav li > button" && this.sidebar; }
  getAttribute(name) { return name === "aria-label" ? this.label : null; }
  querySelector(sel) { return sel === ".icon-regular-chevron-small-down" && this.chevron; }
}
const gear = new Element("Settings");
const arrow = new Element("", { sidebar: true, label: "Switch Accounts", chevron: true,
  parentElement: { querySelector: (sel) => sel.includes("/profile") } });
const icon = new Element("", { button: arrow });
const on = {};
Object.assign(globalThis, { Element, KeyboardEvent: class {}, addEventListener: (t, f) => { on[t] = f; },
  document: { documentElement: { lang: "en" }, querySelector: () => gear, getElementById: () => null } });
let opened = 0, back;
const WIN_OK = "data:text/javascript," + encodeURIComponent("export function open(trigger) { globalThis.__opened(trigger); return () => {}; }");
const WIN_BAD = "data:text/javascript," + encodeURIComponent("throw new Error('module gone');");
globalThis.__opened = (trigger) => { opened++; back = trigger; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
console.warn = () => {};

let n = 0;
async function start({ enabled = true, module = WIN_OK } = {}) {
  globalThis.__settings = { "accounts.enabled": enabled };
  globalThis.chrome = { runtime: { id: "x", getURL: () => module } };
  opened = 0; back = null;
  await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text + "\n//" + n++).toString("base64"));
  await wait(20); // settings read, window module loaded (or failed)
}
const item = new Element("Switch Accounts");
/** A trusted press on the item; true when ROXTRA took it (Roblox's own handler would not run). */
const press = (type, extra = {}) => {
  let taken = false;
  const event = type === "keydown" ? new KeyboardEvent() : {};
  on[type](Object.assign(event, { type, isTrusted: true, target: item, button: 0, ...extra,
    preventDefault() { taken = true; }, stopImmediatePropagation() {} }));
  return taken;
};

// 1. normal: the press and the click it turns into are both taken, and ONE window opens
await start();
assert.equal(press("pointerup"), true); assert.equal(press("click"), true, "the click after the press must not reach Roblox either");
await wait(120); assert.equal(opened, 1, "one window, not two");
assert.equal(back, gear);
assert.equal(press("click"), true); await wait(120); assert.equal(opened, 1, "already open: no second window");

// The event may start on the chevron or decorative layer. Focus belongs to the button.
await start();
assert.equal(press("pointerup", { target: icon }), true, "nested sidebar press opens the chooser");
assert.equal(press("click", { target: arrow }), true);
await wait(120); assert.equal(opened, 1); assert.equal(back, arrow);
for (const key of ["Enter", " "]) {
  await start();
  assert.equal(press("keydown", { key, target: arrow }), true);
  await wait(120); assert.equal(opened, 1); assert.equal(back, arrow);
}
await start();
for (const change of [{ sidebar: false }, { label: "More" }, { label: null }, { chevron: false }, { parentElement: null }, { disabled: true }])
  assert.equal(press("click", { target: new Element("", { ...arrow, ...change }) }), false, JSON.stringify(change));
assert.equal(press("keydown", { key: "Escape", target: arrow }), false);
assert.equal(press("pointerup", { button: 2, target: icon }), false);
assert.equal(press("click", { isTrusted: false, target: icon }), false);
assert.equal(press("click", { target: new Element("", { ...arrow, label: "Changer de compte" }) }), true);
await wait(120); assert.equal(opened, 1);

// 2. setting off, or a script-made click: Roblox's own entry runs
await start({ enabled: false }); assert.equal(press("click"), false); await wait(120); assert.equal(opened, 0);
assert.equal(press("click", { target: icon }), false);
await start(); assert.equal(press("click", { isTrusted: false }), false); assert.equal(press("click", { target: new Element("Logout") }), false);

// 3. the window module failed to load: nothing could open, so Roblox's switcher must run (fails on a swallowed click)
await start({ module: WIN_BAD });
assert.equal(press("click", { target: icon }), false);
assert.equal(press("click"), false, "dead click: taken although the window cannot open"); await wait(120); assert.equal(opened, 0);

// 4. the extension was reloaded under this tab (orphaned content script: chrome.runtime.id is gone)
await start(); delete globalThis.chrome.runtime.id;
assert.equal(press("click", { target: icon }), false);
assert.equal(press("click"), false, "dead click after an extension update"); await wait(120); assert.equal(opened, 0);
console.log("accountslauncher ok");
