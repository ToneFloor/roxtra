// 0.8.0's accountslauncher.test.mjs, assertions unchanged.
// Roblox's own "Switch Accounts" entry is replaced exactly once, and only when ROXTRA's window can really open.
// Fails if a click is swallowed while the window cannot open (its module did not load, or the extension was updated or reloaded
// under an open tab): Roblox's own switcher must then run as before, never a dead click.
import assert from "node:assert/strict";
import fs from "node:fs";
import { load } from "../kit.mjs";

const { gate } = await load("features/accounts/window/gate.ts");

// The gear menu item and the icon-only button beside the sidebar profile.
class Element {
  constructor(text, props) { this.textContent = text; this.tagName = "BUTTON"; Object.assign(this, props); }
  closest(sel) { return sel.startsWith("button") ? this.button ?? this : null; }
  matches(sel) { return sel.startsWith(":disabled") ? this.disabled : sel === "#left-navigation-container nav li > button" && this.sidebar; }
  getAttribute(name) { return { "aria-label": this.label, role: this.role, "data-state": this.state, "aria-controls": this.controls }[name] ?? null; }
  checkVisibility() { return !this.hidden; }
  click() {}
  querySelector(sel) { return sel === ".icon-regular-chevron-small-down" && this.chevron; }
}
const gear = new Element("Settings", { state: "open", controls: "radix-1" }); // the gear button, its menu open
const arrow = new Element("", { sidebar: true, label: "Switch Accounts", chevron: true,
  parentElement: { querySelector: (sel) => sel.includes("/profile") } });
const icon = new Element("", { button: arrow });
const on = {};
Object.assign(globalThis, { Element, KeyboardEvent: class {}, addEventListener: (t, f) => { on[t] = f; },
  document: { documentElement: { lang: "en" }, querySelector: () => gear, getElementById: (id) => (id === "radix-1" ? menu : null) } });
let opened = 0, back;
// What the gate does "a moment later" runs in later(), step by step: a busy computer cannot change the outcome.
const late = [], after = (_, run) => { late.push(run); };
const later = async () => { for (let i = 0; i < 12; i++) { await new Promise(setImmediate); for (const run of late.splice(0)) run(); } };

let n = 0;
// The core loads this feature only while the setting is on, and only when its files load; until then there is no listener at all.
async function start({ enabled = true, module = true } = {}) {
  globalThis.window = globalThis; globalThis.chrome = { runtime: { id: "x" } };
  opened = 0; back = null; for (const t in on) on[t] = () => {};
  if (enabled && module) gate({ on: (_, type, run) => { on[type] = run; }, after, undo() {} }, async () => (trigger) => { opened++; back = trigger; return () => {}; });
}
const item = new Element("Switch Accounts", { role: "menuitem" });
const logout = new Element("Logout", { role: "menuitem" });
const menuItems = [item, logout];
const menu = { contains: (el) => menuItems.includes(el), querySelectorAll: () => menuItems };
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
await later(); assert.equal(opened, 1, "one window, not two");
assert.equal(back, gear);
assert.equal(press("click"), true); await later(); assert.equal(opened, 1, "already open: no second window");

// The event may start on the chevron or decorative layer. Focus belongs to the button.
await start();
assert.equal(press("pointerup", { target: icon }), true, "nested sidebar press opens the chooser");
assert.equal(press("click", { target: arrow }), true);
await later(); assert.equal(opened, 1); assert.equal(back, arrow);
for (const key of ["Enter", " "]) {
  await start();
  assert.equal(press("keydown", { key, target: arrow }), true);
  await later(); assert.equal(opened, 1); assert.equal(back, arrow);
}
await start();
for (const change of [{ sidebar: false }, { label: "More" }, { label: null }, { chevron: false }, { parentElement: null }, { disabled: true }])
  assert.equal(press("click", { target: new Element("", { ...arrow, ...change }) }), false, JSON.stringify(change));
assert.equal(press("keydown", { key: "Escape", target: arrow }), false);
assert.equal(press("pointerup", { button: 2, target: icon }), false);
assert.equal(press("click", { isTrusted: false, target: icon }), false);
assert.equal(press("click", { target: new Element("", { ...arrow, label: "Changer de compte" }) }), true);
await later(); assert.equal(opened, 1);

// 2. setting off, or a script-made click: Roblox's own entry runs
await start({ enabled: false }); assert.equal(press("click"), false); await later(); assert.equal(opened, 0);
assert.equal(press("click", { target: icon }), false);
await start(); assert.equal(press("click", { isTrusted: false }), false); assert.equal(press("click", { target: new Element("Logout") }), false);

// 3. the window module failed to load: nothing could open, so Roblox's switcher must run (fails on a swallowed click)
await start({ module: false });
assert.equal(press("click", { target: icon }), false);
assert.equal(press("click"), false, "dead click: taken although the window cannot open"); await later(); assert.equal(opened, 0);
// The gate is there, but the window's own file does not load. Fails if the press is lost, or if the gear menu is closed and opened instead.
const broken = await load("features/accounts/window/switcher.feature.ts", { stub: { "features/accounts/window/window": 'throw new Error("gone"); export const open = null;' } });
await start({ module: false });
broken.start({ on: (_, type, run) => { on[type] = run; }, after, undo() {}, each() {} });
let native = [];
for (const [name, el] of Object.entries({ item, arrow, gear })) el.click = () => native.push(name);
for (const [name, target] of [["item", item], ["arrow", arrow], ["item", item]]) {
  native = []; assert.equal(press("pointerup", { target }), true); assert.equal(press("click", { target }), true); await later();
  assert.deepEqual(native, [name], "Roblox's own switcher opens, once, and the gear menu is left alone");
}
for (const el of [item, arrow, gear]) delete el.click;

// 4. the extension was reloaded under this tab (orphaned content script: chrome.runtime.id is gone)
await start(); delete globalThis.chrome.runtime.id;
assert.equal(press("click", { target: icon }), false);
assert.equal(press("click"), false, "dead click after an extension update"); await later(); assert.equal(opened, 0);
// 5. M2 (security report 2026-12-19): only Roblox's item inside the OPEN gear menu, and only when visible. Each line fails before
// the fix, where any element whose text was "Switch Accounts" was taken (a page script's invisible look-alike under the cursor).
await start();
assert.equal(press("click", { target: new Element("Switch Accounts", { role: "menuitem" }) }), false, "a look-alike outside the gear menu");
assert.equal(press("click", { target: new Element("Switch Accounts") }), false, "a plain button with that text");
gear.state = "closed"; assert.equal(press("click"), false, "the gear menu is not open"); gear.state = "open";
item.role = "button"; assert.equal(press("click"), false, "not a menu item"); item.role = "menuitem";
item.hidden = true; assert.equal(press("click"), false, "an invisible item (opacity 0 / visibility hidden)"); item.hidden = false;
assert.equal(press("click", { target: new Element("", { ...arrow, hidden: true }) }), false, "an invisible sidebar arrow");
await later(); assert.equal(opened, 0);
assert.equal(press("click"), true, "the real item still works"); await later(); assert.equal(opened, 1);

// Other languages: the arrow by its place, never a second button beside it.
const row = { querySelector: (sel) => sel === "button" ? german : sel.includes("/profile") }, german = new Element("", { ...arrow, label: "Konto wechseln", parentElement: row });
await start();
assert.equal(press("click", { target: german }), false, "in English the label decides");
document.documentElement.lang = "de";
assert.equal(press("click", { target: german }), true); assert.equal(press("click", { target: new Element("", { ...german, label: "Mehr" }) }), false, "not the first button");
const feature = fs.readFileSync(new URL("../../src/features/accounts/window/switcher.feature.ts", import.meta.url), "utf8");
assert.match(feature, /on: "accounts\.enabled"/, "the setting off: not loaded, so nothing is taken");
