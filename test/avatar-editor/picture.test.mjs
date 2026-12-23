// The profile picture is the user's public face. Breaks if: a picture that was changed elsewhere is overwritten without a word, the other picture is sent along, a lost
// answer is sent again or called a failure when it worked, a covered button sends, two presses send twice, an unreadable answer leaves a button that sends, or a choice that was not sent yet is gone after a look at another panel.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, fakeRoblox, later } from "../kit.mjs";
import { A, CODE, loadPage, look, ME, worker } from "./frame.mjs";

const page = fakePage("chrome-extension://roxtra-test/avatar/page/index.html"), El = page.body.constructor;
El.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); };
El.prototype.setPointerCapture = () => {};
const clock = Date.now, step = { ahead: 0 }; Date.now = () => clock() + step.ahead; // the worker lets only a few changes a second through
await worker();
const ui = globalThis.ui = { seen: true }, UI = "../../../../../ui", part = (names) => `const el = () => document.createElement("div"), make = (o) => { const x = { o, last: {} }; ui[o.label] = x; return { el: el(), input: el(), set(p) { Object.assign(x.last, p); } }; }; export const ${names.map((n) => `${n} = make`).join(", ")};`;
const DIR = "./features/avatar/editor/page", m = await loadPage(`export { screen } from "${DIR}/tools/picture"; export { makeStore } from "${DIR}/state"; export { setMe } from "${DIR}/net"; export { setCode } from "${DIR}/wire";`, {
  [UI]: part(["button"]), [`${UI}/forms.shared`]: part(["slider", "textField"]), [`${UI}/flow.shared`]: `${part(["segments"])} export const skeleton = el;`,
  "../../../view.shared": `const el = () => document.createElement("div"); export const failed = (t) => { ui.failed = t; return el(); }, picture = el;`, "../cards": `export const cardEl = () => document.createElement("div"), mark = () => {};`,
  "../visible": `export const COVERED = "covered", sawIt = async () => ui.seen, watchBar = (x) => x;`,
});
m.setCode(CODE); m.setMe(ME);

const row = (thumbnailType, yRotDeg, over = {}) => ({ thumbnailType, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg, distanceScale: 1.3500000238 }, ...over });
/** Roblox with two pictures, and the panel open on them. `lost`: "before" or "after" Roblox took the change. */
async function open(rows = [row(1, 10), row(2, 20)]) {
  step.ahead += 60_000; for (const k of Object.keys(ui)) delete ui[k]; ui.seen = true;
  const r = { rows, sent: [], redrawn: 0, reads: 0, lost: null };
  fakeRoblox((q) => {
    const u = new URL(q.url);
    if (u.pathname.endsWith("/users/authenticated")) return { json: { id: ME } };
    if (u.pathname.endsWith("/redraw-thumbnail")) { r.redrawn++; return { json: { success: true } }; }
    if (q.method === "PATCH") {
      const l = q.body.avatarDefinition.updateAvatarConfig.thumbnailCustomizationModels; r.sent.push(l);
      if (r.lost !== "before") r.rows = r.rows.map((x) => l.find((n) => n.thumbnailType === x.thumbnailType) ?? x);
      return r.lost ? "lost" : { json: { success: true } };
    }
    if (u.pathname === "/v4/avatar") { r.reads++; return { json: { avatarConfigurations: { thumbnailCustomizations: r.rows } } }; }
    return { json: { avatarInventoryItems: [] } };
  });
  const store = m.makeStore({ look: look([A(1)]), bg: null }), ends = [], life = () => ({ signal: new AbortController().signal, undo: (run) => { ends.push(run); }, on() {} }), said = []; store.reset(store.doc);
  const e = { store, me: ME, ctx: life(), host: (x) => said.push(x), say: (text) => said.push(text), stage: { box: document.createElement("div"), engine: null, on3D() {}, act() {} } }, root = m.screen(e, life());
  await later(20);
  return Object.assign(r, { said, again: async () => { for (const run of ends.splice(0)) run(); m.screen(e, life()); await later(20); }, turn: (v) => ui["Turn"].o.onInput(v), can: () => ui["Use this picture"].last.disabled === false, press: async () => { step.ahead += 60_000; ui["Use this picture"].o.onPress(); await later(80); }, text: () => root.textContent });
}

test("only the picture in view is sent, once, and then there is nothing left to send", async () => {
  const r = await open(); assert.equal(r.can(), false, "opening changes nothing");
  r.turn(33); assert.equal(r.can(), true); ui["Use this picture"].o.onPress(); await r.press();
  assert.deepEqual(r.sent, [[{ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 33, distanceScale: 1.3500000238 } }]]); assert.equal(r.redrawn, 1); assert.equal(r.can(), false); assert.match(r.text(), /draws your new picture now/);
});
test("changed somewhere else: nothing is sent, and a second press sends", async () => {
  const r = await open(); r.turn(33); r.rows = [row(1, -5), row(2, 44)]; await r.press();
  assert.equal(r.sent.length, 0); assert.match(r.text(), /changed somewhere else/); await r.press(); assert.equal(r.sent.length, 1); assert.equal(r.sent[0][0].camera.yRotDeg, 33);
  ui["Picture"].o.onChange("body"); assert.equal(ui["Turn"].last.value, 44, "the other picture follows"); assert.equal(r.can(), false);
});
test("no answer: looked at once, never sent again. When it is there it worked, else it says that nobody knows", async () => {
  let r = await open(); r.turn(33); r.lost = "after"; await r.press(); assert.equal(r.sent.length, 1); assert.equal(r.reads, 3); assert.equal(r.redrawn, 1); assert.equal(r.can(), false);
  r = await open(); r.turn(33); r.lost = "before"; await r.press(); assert.equal(r.sent.length, 1); assert.equal(r.redrawn, 0); assert.match(r.text(), /may have worked/); assert.equal(r.can(), true);
});
test("a covered button, or settings nobody can read: nothing is sent", async () => {
  let r = await open(); r.turn(33); ui.seen = false; await r.press(); assert.equal(r.sent.length, 0); assert.match(r.text(), /covered/);
  r = await open([row(1, 10), row(1, 20)]); assert.match(ui.failed, /Couldn't load your profile picture/); assert.equal(r.can(), false); await r.press(); assert.equal(r.sent.length, 0);
});
test("a choice that was not sent waits for the user to come back; the picture they left alone follows Roblox", async () => {
  const r = await open(); r.turn(33); r.rows = [row(1, 10), row(2, 77)]; await r.again();
  assert.equal(ui["Turn"].last.value, 33); assert.equal(r.can(), true); ui["Picture"].o.onChange("body"); assert.equal(ui["Turn"].last.value, 77); assert.equal(r.can(), false);
  ui["Picture"].o.onChange("head"); await r.press(); assert.equal(r.sent.length, 1); await r.again(); assert.equal(ui["Turn"].last.value, 33); assert.equal(r.can(), false, "sent: nothing is left over");
});
