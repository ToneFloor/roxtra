// 0.8.0's switcher.test.mjs, assertions unchanged. The window's logic is apart from its drawing now, so the helpers below read what it shows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { load } from "../kit.mjs";

const { switcher } = await load("features/accounts/window/model.ts");
const { frameToken } = await load("features/accounts/window/token.ts");
const river = { id: "a", userId: 111, name: "river_sample", displayName: "River" };
const lake = { id: "b", userId: 222, name: "lake_sample", displayName: "Lake" };
const state = { ok: true, enabled: true, locked: true, unlocked: true, signedIn: true, current: river, accounts: [river, lake] };
const changed = { ok: false, code: "changed", error: "The browser login changed." };
const restore = { ok: false, code: "restore", error: "Recovery is unfinished." };

/** The window now asks twice when it opens: what is stored (at once), then who is signed in. The first is answered from the reply to the
 *  second and not counted, so every list of questions below is 0.8.0's. When the first already ends it, there is no second. */
async function open(...responses) {
  const ops = [], sent = []; let view;
  const ask = async (op, input) => {
    const next = responses[0], first = op === "state" && input?.check === false;
    if (first && next?.ok && next.enabled && next.unlocked) return { ...next, current: null };
    ops.push(op); sent.push(input); responses.shift();
    if (next instanceof Error) throw next;
    if (!next?.ok) throw Object.assign(new Error(next?.error), next);
    return next;
  };
  const ui = switcher({ ask, manage: () => ops.push("rx-acct-open"), show: (v) => { view = v; }, busy() {} });
  void ui.start(); await tick(); await tick();
  const rowText = (r) => (r.who.displayName || r.who.name) + "@" + r.who.name;
  const controls = () => [...(view.kind === "list" ? [...(view.warn ? [view.warn.again] : []), ...(view.save ? [view.save] : []), ...view.rows.map((r) => ({ label: rowText(r), run: r.press }))] : view.kind === "lock" ? [{ label: "Unlock" }] : []), ...view.actions];
  return {
    ops, sent, get view() { return view; }, actions: () => controls().map((a) => a.label), current: () => view.kind === "list" && view.now ? { text: rowText(view.now) } : undefined,
    items: () => view.kind === "list" ? view.rows.length + (view.now ? 1 : 0) : 0, text: () => view.kind === "say" ? view.text : view.kind === "list" ? view.warn?.text ?? view.error : view.error,
    press: async (text) => { const a = controls().find((x) => x.label === text); assert.ok(a, controls().map((x) => x.label).join()); void a.run(); await tick(); await tick(); },
  };
}

const TOKEN = "0123456789abcdef".repeat(2), parentWin = {};
/** Which secret the frame takes, given these messages in this order. */
function tokenOf({ hand, top = parentWin, ancestorOrigins }) {
  let hear; const got = [];
  frameToken({ parent: parentWin, top, self: {}, ancestors: ancestorOrigins, listen: (f) => { hear = f; } }, (t) => got.push(t));
  if (hear) hand(hear);
  return got;
}
// M2 (security report 2026-12-19): every request carries the token from the parent window, and only from it.
test("requests carry the window's token, and only a message from the parent at www.roblox.com counts", () => {
  assert.deepEqual(tokenOf({ hand: (msg) => {
    msg({ source: {}, origin: "https://www.roblox.com", data: { rxAcct: 1, token: "f".repeat(32) } }); // not the parent window
    msg({ source: parentWin, origin: "https://evil.example", data: { rxAcct: 1, token: "e".repeat(32) } }); // wrong origin
    msg({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: "not hex" } }); // malformed
    msg({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: TOKEN } });
    msg({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: "d".repeat(32) } }); // later ones are ignored
  } }), [TOKEN]);
});
test("nested inside another frame (not directly under the roblox.com page): nothing is asked", () => {
  const hand = (m) => m({ source: parentWin, origin: "https://www.roblox.com", data: { rxAcct: 1, token: TOKEN } });
  assert.deepEqual(tokenOf({ hand, top: {} }), []);
  assert.deepEqual(tokenOf({ hand, ancestorOrigins: ["https://www.roblox.com", "https://www.roblox.com"] }), []);
  assert.deepEqual(tokenOf({ hand, ancestorOrigins: ["https://www.roblox.com"] }), [TOKEN]);
});

async function switchAccount(...responses) {
  const ui = await open(state, ...responses);
  assert.match(ui.current().text, /River/);
  await ui.press("Lake@lake_sample");
  assert.deepEqual(ui.ops, ["state", "switch"]);
  return ui;
}

function assertCleared(ui) {
  assert.equal(ui.current(), undefined, ui.text());
  assert.equal(ui.items(), 0, ui.text());
  assert.ok(ui.view.kind === "say" && ui.view.bad);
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
  assert.deepEqual(ui.actions(), ["Log in to that account", "Back to accounts"]);
  await ui.press("Log in to that account");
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
  assert.equal(ui.text(), "Tab not available.");
  assert.deepEqual(ui.actions(), ["Refresh accounts", "Manage accounts"]);
  await ui.press("Refresh accounts");
  assert.deepEqual(ui.ops, ["state", "addAnother", "state"]);
  assertCleared(ui);
});

test("a failed first load offers a manual refresh", async () => {
  const ui = await open(new Error("List unavailable."), state);
  assert.deepEqual(ui.ops, ["state"]);
  assertCleared(ui);
  assert.equal(ui.text(), "List unavailable.");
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
    assert.equal(ui.view.actions[0].main, true);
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
  assert.match(ui.text(), /Couldn't verify who's logged in\./);
  assert.equal(ui.current(), undefined);
  assert.equal(ui.items(), 2);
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
  assert.match(off.text(), /turned off/);
  assert.deepEqual(off.actions(), []);
  const locked = await switchAccount(changed, { ...state, unlocked: false, current: null });
  await locked.press("Refresh accounts");
  assert.equal(locked.view.kind, "lock");
  assert.deepEqual(locked.actions(), ["Unlock", "Manage accounts"]);
});

test("the list is there and usable before anybody knows who is signed in; the check then corrects the guess", async () => {
  const ops = []; let view, answer;
  const ask = (op, input) => { ops.push([op, input?.check, input?.id, input?.from]); return op === "state" && input?.check === undefined ? new Promise((r) => { answer = r; }) : Promise.resolve({ ...state, current: null, likely: 111 }); };
  void switcher({ ask, manage() {}, show: (v) => { view = v; }, busy() {} }).start(); await tick(); await tick();
  assert.deepEqual([view.now.who.name, view.rows.map((r) => r.who.name), view.checking, view.warn, view.save], ["river_sample", ["lake_sample"], false, null, null]);
  answer({ ...state, current: lake }); await tick();
  assert.equal(view.now.who.name, "lake_sample");
  await view.rows[0].press(); assert.deepEqual(ops.at(-1), ["switch", undefined, "a", 222]);
});
test("Roblox does not answer the check: the saved accounts stay usable, with a warning", async () => {
  let view;
  const ask = (op, input) => op === "state" && input?.check === undefined ? Promise.reject(Object.assign(new Error("x"), { code: "rate" })) : Promise.resolve({ ...state, current: null });
  void switcher({ ask, manage() {}, show: (v) => { view = v; }, busy() {} }).start(); await tick(); await tick();
  assert.equal(view.rows.length, 2); assert.match(view.warn.text, /Couldn't verify/);
});
test("a passphrase corrected and sent while the wrong one is still checked comes next, and is not called wrong", async () => {
  const sent = [], held = Promise.withResolvers(), errors = []; let view;
  const ask = async (op, input) => {
    if (op !== "unlock") return { ...state, unlocked: sent.includes("right"), current: null };
    sent.push(input.pass); if (sent.length === 1) await held.promise;
    if (input.pass !== "right") throw Object.assign(new Error("Wrong passphrase."), { code: "wrong" });
    return {};
  };
  void switcher({ ask, manage() {}, show: (v) => { view = v; if (v.kind === "lock") errors.push(v.error); }, busy() {} }).start(); await tick(); await tick();
  void view.unlock("wrnog"); void view.unlock("right"); await tick(); held.resolve(); await tick(); await tick();
  assert.deepEqual([sent, errors, view.kind], [["wrnog", "right"], [""], "list"]);
});
test("while something is under way, a press on another account does nothing, unsaved or not", async () => {
  let view; const asked = [], frank = { userId: 3, name: "frank_sample", displayName: "Frank" };
  const ask = async (op) => { asked.push(op); return op === "addAnother" ? new Promise(() => {}) : { ...state, current: frank }; };
  void switcher({ ask, manage() {}, show: (v) => { view = v; }, busy() {} }).start(); await tick(); await tick(); await tick();
  const list = view; assert.ok(list.save); void list.actions[0].run(); await tick(); void list.rows[0].press(); await tick();
  assert.equal(view, list, "no question whose buttons would do nothing"); assert.equal(asked.at(-1), "addAnother");
});
test("the signed-in account isn't saved: ask first, and only the button that says so forces the switch", async () => {
  const frank = { userId: 3, name: "frank_sample", displayName: "Frank" }, ui = await open({ ...state, current: frank }, { ok: false, code: "unsaved", error: "x", current: frank }, { ok: true });
  assert.ok(ui.actions().includes("Save"));
  await ui.press("Lake@lake_sample"); assert.deepEqual(ui.ops, ["state"], "asked before anything is sent"); assert.match(ui.text(), /Frank \(@frank_sample\) is not saved/);
  assert.deepEqual(ui.actions(), ["Save and switch", "Switch without saving", "Back"]);
  assert.deepEqual(ui.view.names, ["Frank (@frank_sample)", "@lake_sample"]); assert.ok(ui.view.names.every((n) => ui.text().includes(n)), "every name in the text is marked, so Streamer mode can mask it");
  await ui.press("Back"); assert.equal(ui.items(), 3); assert.deepEqual(ui.ops, ["state"], "Back sends nothing");
  await ui.press("Lake@lake_sample"); await ui.press("Switch without saving"); assert.deepEqual(ui.ops, ["state", "switch"], "one press, one request"); assert.deepEqual([ui.sent.at(-1).force, ui.sent.at(-1).from], [true, 3]);
});
