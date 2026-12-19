import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";

const { outputFiles } = await build({ entryPoints: ["src/options/switcher.ts"], bundle: true, write: false });
const river = { id: "a", userId: 111, name: "river_sample", displayName: "River" };
const lake = { id: "b", userId: 222, name: "lake_sample", displayName: "Lake" };
const state = { ok: true, enabled: true, locked: true, unlocked: true, signedIn: true, current: river, accounts: [river, lake] };
const changed = { ok: false, code: "changed", error: "The browser login changed." };
const restore = { ok: false, code: "restore", error: "Recovery is unfinished." };

// Only the DOM used by the switcher and shared h().
class Element {
  children = [];
  constructor(tag) { this.tag = tag; }
  setAttribute(k, v) { this[k] = v; }
  addEventListener(k, fn) { this[k] = fn; }
  focus() {}
  append(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
  get text() { return this.children.map(c => c.text ?? c).join(""); }
  querySelectorAll(tags) {
    return this.children.flatMap(c => typeof c === "string" ? [] :
      [...(tags.split(",").includes(c.tag) ? [c] : []), ...c.querySelectorAll(tags)]);
  }
  querySelector(tag) { return this.querySelectorAll(tag)[0]; }
}

const TOKEN = "0123456789abcdef".repeat(2);
async function open(...responses) { return openWith({ hand: (msg) => msg({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: TOKEN } }) }, ...responses); }
const parentWin = { postMessage() {} };
async function openWith({ hand, top = parentWin, ancestorOrigins }, ...responses) {
  const root = new Element("main"), ops = [], tokens = [];
  const listeners = {};
  const document = {
    body: {}, head: new Element("head"), getElementById: id => id === "root" ? root : null,
    createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag),
    createTextNode: text => text,
  };
  const sendMessage = async ({ op, type, token }) => {
    ops.push(op ?? type); tokens.push(token);
    const reply = responses.shift();
    if (reply instanceof Error) throw reply;
    return reply;
  };
  runInNewContext(outputFiles[0].text, {
    document, Node: Element, location: { search: "", ...(ancestorOrigins ? { ancestorOrigins } : {}) }, top, window: {}, URLSearchParams, addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    setTimeout: () => 0, ResizeObserver: class { observe() {} }, chrome: { runtime: { sendMessage } }, parent: parentWin,
  });
  // the window's content script hands the frame its per-window token by postMessage once it loads
  hand((e) => { for (const f of listeners.message ?? []) f(e); });
  await tick(); await tick();
  const buttons = () => root.querySelectorAll("button").filter(b => !b.disabled);
  const click = async button => { assert.ok(button, root.text); button.click({ currentTarget: button }); await tick(); };
  const current = () => root.querySelectorAll("div").find(el => el["aria-current"]);
  const actions = () => buttons().map(b => b.text);
  const press = text => click(buttons().find(b => b.text === text));
  return { root, ops, tokens, current, actions, press };
}

// M2 (security report 2026-12-19): every request carries the token from the parent window, and only from it. Fails before the
// fix (no token was ever sent, so the worker could not tell ROXTRA's frame from one a page script made).
test("requests carry the window's token, and only a message from the parent at www.roblox.com counts", async () => {
  const ui = await openWith({ hand: (msg) => {
    msg({ source: {}, origin: "https://www.roblox.com", data: { rxAcct: 1, token: "f".repeat(32) } }); // not the parent window
    msg({ source: parentWin, origin: "https://evil.example", data: { rxAcct: 1, token: "e".repeat(32) } }); // wrong origin
    msg({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: "not hex" } }); // malformed
    msg({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: TOKEN } });
    msg({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: "d".repeat(32) } }); // later ones are ignored
  } }, state);
  assert.deepEqual(ui.ops, ["state"]); assert.deepEqual(ui.tokens, [TOKEN]);
});
test("nested inside another frame (not directly under the roblox.com page): nothing is asked", async () => {
  assert.deepEqual((await openWith({ hand: (m) => m({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: TOKEN } }), top: {} }, state)).ops, []);
  assert.deepEqual((await openWith({ hand: (m) => m({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: TOKEN } }), ancestorOrigins: ["https://www.roblox.com", "https://www.roblox.com"] }, state)).ops, []);
  assert.deepEqual((await openWith({ hand: (m) => m({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: TOKEN } }), ancestorOrigins: ["https://www.roblox.com"] }, state)).ops, ["state"]);
});
test("no token yet: nothing is asked", async () => {
  const ui = await openWith({ hand: () => {} }, state);
  assert.deepEqual(ui.ops, []);
});

async function switchAccount(...responses) {
  const ui = await open(state, ...responses);
  assert.match(ui.current().text, /River/);
  await ui.press("Lake@lake_sample");
  assert.deepEqual(ui.ops, ["state", "switch"]);
  return ui;
}

function assertCleared(ui) {
  assert.equal(ui.current(), undefined, ui.root.text);
  assert.equal(ui.root.querySelectorAll("li").length, 0, ui.root.text);
  assert.ok(ui.root.querySelector("p").role === "alert");
}

test("changed clears the old list until an explicit state refresh", async () => {
  const ui = await switchAccount(changed, { ...state, current: lake });
  assertCleared(ui);
  assert.deepEqual(ui.actions(), ["Refresh accounts", "Manage accounts"]);
  await ui.press("Refresh accounts");
  assert.deepEqual(ui.ops, ["state", "switch", "state"]);
  assert.match(ui.current().text, /Lake/);
});

for (const code of ["expired", "moderated"]) test(`${code}: offers a real sign-in (Add an account) without retrying the switch`, async () => {
  const ui = await switchAccount({ ok: false, code, error: "Roblox no longer accepts that saved login." }, state, {});
  assertCleared(ui);
  assert.deepEqual(ui.actions(), ["Sign in to that account", "Back to accounts"]);
  await ui.press("Sign in to that account");
  assert.deepEqual(ui.ops, ["state", "switch", "addAnother"]);
});

test("Back to accounts after a dead login reloads the list", async () => {
  const ui = await switchAccount({ ok: false, code: "expired", error: "Roblox no longer accepts that saved login." }, state);
  await ui.press("Back to accounts");
  assert.deepEqual(ui.ops, ["state", "switch", "state"]);
  assert.match(ui.current().text, /River/);
});

test("failed Add clears the list and refresh never repeats Add", async () => {
  const ui = await open(state, { ok: false, error: "Tab not available." }, new Error("Unavailable"));
  assert.match(ui.current().text, /River/);
  await ui.press("Add an account");
  assert.deepEqual(ui.ops, ["state", "addAnother"]);
  assertCleared(ui);
  assert.equal(ui.root.querySelector("p").text, "Tab not available.");
  assert.deepEqual(ui.actions(), ["Refresh accounts", "Manage accounts"]);
  await ui.press("Refresh accounts");
  assert.deepEqual(ui.ops, ["state", "addAnother", "state"]);
  assertCleared(ui);
});

test("a failed first load offers a manual refresh", async () => {
  const ui = await open(new Error("List unavailable."), state);
  assert.deepEqual(ui.ops, ["state"]);
  assertCleared(ui);
  assert.equal(ui.root.querySelector("p").text, "List unavailable.");
  assert.deepEqual(ui.actions(), ["Refresh accounts", "Manage accounts"]);
  await ui.press("Refresh accounts");
  assert.deepEqual(ui.ops, ["state", "state"]);
  assert.match(ui.current().text, /River/);
});

test("restore leaves only Manage accounts on open, switch or refresh", async () => {
  const refreshed = await switchAccount(changed, restore);
  await refreshed.press("Refresh accounts");
  for (const ui of [await switchAccount(restore), await open(restore), refreshed]) {
    assertCleared(ui);
    assert.deepEqual(ui.actions(), ["Manage accounts"]);
    assert.match(ui.root.querySelector("button").className, /pri/);
    const before = [...ui.ops];
    await ui.press("Manage accounts");
    assert.deepEqual(ui.ops, [...before, "rx-acct-open"]);
  }
});

test("a failed refresh cannot revive the list", async () => {
  for (const reply of [new Error("Unavailable"), changed]) {
    const ui = await switchAccount(changed, reply);
    await ui.press("Refresh accounts");
    assert.deepEqual(ui.ops, ["state", "switch", "state"]);
    assertCleared(ui);
    assert.deepEqual(ui.actions(), ["Refresh accounts", "Manage accounts"]);
  }
});

test("an unverified login keeps saved accounts clickable with a warning", async () => {
  const ui = await open({ ...state, current: null }, state);
  assert.match(ui.root.text, /Couldn't verify who's signed in\./);
  assert.equal(ui.current(), undefined);
  assert.equal(ui.root.querySelectorAll("li").length, 2);
  assert.ok(ui.actions().includes("Refresh"));
  assert.ok(ui.actions().includes("River@river_sample"));
  assert.ok(ui.actions().includes("Lake@lake_sample"));
  await ui.press("Refresh");
  assert.deepEqual(ui.ops, ["state", "state"]);
  assert.match(ui.current().text, /River/);
  const sw = await open({ ...state, current: null }, state);
  await sw.press("Lake@lake_sample");
  assert.deepEqual(sw.ops, ["state", "switch"]);
});

test("refresh respects sender refusal, disabled and locked states", async () => {
  const refused = await switchAccount(changed, { ok: false, code: "sender" });
  await refused.press("Refresh accounts");
  assertCleared(refused);
  assert.deepEqual(refused.actions(), []);
  const off = await open(changed, { ...state, enabled: false });
  await off.press("Refresh accounts");
  assert.match(off.root.text, /turned off/);
  assert.deepEqual(off.actions(), []);
  const locked = await switchAccount(changed, { ...state, unlocked: false, current: null });
  await locked.press("Refresh accounts");
  assert.equal(locked.root.querySelector("input").type, "password");
  assert.deepEqual(locked.actions(), ["Unlock", "Manage accounts"]);
});
