// The summary on Roblox's private server page: what stands there after a change, also when Roblox still shows the state from before it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, later, load } from "../kit.mjs";
const PAGE = "https://www.roblox.com/private-server/configure/";
fakeChrome(); fakePage(PAGE);
// the few things of an element that the kit's page lacks
Object.defineProperties(HTMLElement.prototype, {
  dataset: { get() { return this.data ??= {}; } }, classList: { get: () => ({ toggle() {} }) },
  replaceChildren: { value(...l) { for (const k of [...this.children]) k.remove(); this.kids = []; this.append(...l); } }, replaceWith: { value() {} },
  insertBefore: { value(el, before) { this.put(before ? this.kids.indexOf(before) : this.kids.length, el); } },
});
const EL = "const el = () => document.createElement('div');";
const { start, settingsReady } = await load(null, { code: `export { start } from "./features/servers/private/overview.feature"; export { settingsReady } from "./core/settings/store";`, stub: {
  "core/net": "export class ApiError extends Error {} export const viewer = () => 7, read = async (_, url, o) => o.parse(await globalThis.T.read(Number(url.match(/[0-9]+$/)[0])));",
  "core/lookups": "export const thumb = async () => null;",
  "ui": `${EL} export const mask = (e) => e, tip = () => {}, mount = (host) => ({ box: host }), button = (o) => { const b = { el: el(), state: { ...o }, set(s) { Object.assign(b.state, s); } }; T.buttons.push(b); return b; };`,
  "ui/flow.shared": `${EL} export const avatar = el, badge = (t) => { const e = el(); e.textContent = t; return e; }, emptyState = el, failed = (_, e) => { throw e; }, skeleton = el, reorder = (_, run) => run(), swap = (box, to) => box.replaceChildren(...[to].flat());`,
  "ui/forms.shared": `${EL} export const textField = (o) => T.field = { el: el(), input: { value: "" }, error: null, set(s) { if ("value" in s) this.input.value = s.value; if ("error" in s) this.error = s.error; } };`,
  "ui/icons": "export const iServer = '';",
  "features/servers/private/io": `import { changeServer } from "./features/servers/private/change"; 
    export const copyInvite = async (_, now) => { await now; }, change = (ctx, _, seen, c, as, now) => changeServer({ read: now, confirm: async () => { T.asked++; return T.yes; }, write: () => T.write(), allowed: () => !ctx.signal.aborted, alone: (_, run) => run(),
      gate: async () => ({ open: async () => null, paid: async () => false, proven: async () => {}, pay: () => { T.paid++; return T.pay(); } }) }, seen, c, as);`,
} });
await settingsReady();

const raw = (sub = {}, o = {}) => ({ id: 9, name: "Hangout", active: true, link: "L", game: { id: 1, name: "Obby", rootPlace: { id: 2 } }, permissions: { friendsAllowed: false, users: [] },
  subscription: { active: false, expired: true, expirationDate: "2026-01-01T00:00:00Z", price: 100, canRenew: true, ...sub }, ...o });
const live = raw({ active: true, expired: false, expirationDate: "2999-01-01T00:00:00Z" });
let next = 100; // a server of its own for each test: a paid renewal is remembered for the whole page
/** The feature on a page where `roblox` is what every reading gives. */
async function open(roblox) {
  const T = globalThis.T = { buttons: [], paid: 0, asked: 0, reads: 0, yes: true, roblox, read: async (id) => { T.reads++; return { ...T.roblox, id }; } }, timers = new Set();
  let host, back, click, url;
  const id = next += 2; location.href = PAGE + id;
  start({ signal: new AbortController().signal, get: () => true, place: (el) => { host = el; }, watch() {}, url(run) { url = run; }, back: (_, run) => { back = run; }, on: (_, __, run) => { click = run; },
    after: (ms, run) => { assert.ok(ms > 0); const one = () => { timers.delete(one); run(); }; timers.add(one); return () => timers.delete(one); } });
  await later(5);
  const button = (label) => T.buttons.find((b) => b.state.label === label && !b.el.hidden);
  return { T, button, go: async (step) => { T.buttons = []; url(new URL(PAGE + (id + step))); await later(5); }, back: () => back(), text: () => host.textContent, tick: async () => { for (const run of [...timers]) run(); await later(5); }, press: async (label) => { button(label).state.onPress(); await later(20); },
    theirs: () => { const target = document.createElement("a"); click({ isTrusted: true, target }); } };
}
const hold = () => { let go; const p = new Promise((ok) => { go = ok; }); return [p, async (v) => { go(v); await later(20); }]; };

test("a renewal was paid and Roblox still says expired: no second one is offered, whatever is read later", async () => { // breaks if: a reading right after, or a later one, brings "Expired" and Renew back
  for (const owed of ["back", "theirs"]) {
    const w = await open(raw()), [paying, answer] = hold();
    assert.match(w.text(), /Expired/);
    w.T.pay = () => paying;
    await w.press("Renew"); assert.equal(w.T.paid, 1);
    w[owed](); if (owed === "theirs") await w.tick();
    const reads = w.T.reads + 1; // the payment itself looks once more
    await answer({ kind: "bought" });
    const calm = () => { assert.match(w.text(), /Active/); assert.doesNotMatch(w.text(), /Expired/); assert.ok(!w.button("Renew") && w.button("Stop renewal")); };
    assert.equal(w.T.reads, reads, "the owed reading waits"); calm(); assert.match(w.text(), /Renewed\./);
    await w.tick(); assert.equal(w.T.reads, reads + 1, "and then it comes"); calm();
    w.back(); await later(5); calm();
    await w.press("Copy invite link"); calm();
  }
});

test("a renewal without a clear answer is not taken for a paid one", async () => {
  const w = await open(raw()); w.T.pay = async () => ({ kind: "unknown", message: "" });
  await w.press("Renew"); await w.tick();
  assert.match(w.text(), /Expired/); assert.ok(w.button("Renew"));
});

test("a rename is not undone by a reading in the same moment, nor by a Copy", async () => {
  const w = await open(live), [sending, answer] = hold();
  w.T.write = () => sending; w.T.field.input.value = "Castle";
  await w.press("Rename"); w.back(); await answer({ state: "done", value: {} });
  assert.match(w.text(), /Castle/);
  w.back(); await w.press("Copy invite link"); assert.match(w.text(), /Castle/);
  w.T.roblox = { ...live, name: "Tower" }; await w.tick(); assert.match(w.text(), /Tower/, "what is owed is read in the end");
});

test("a rename Roblox refuses is told at the field, which keeps what was typed", async () => {
  const w = await open(live), rest = /Every change asks you first/;
  w.T.write = async () => ({ state: "refused", why: "answer" }); w.T.field.input.value = "Bad word";
  await w.press("Rename");
  assert.match(w.T.field.error, /did not accept/); assert.equal(w.T.field.input.value, "Bad word"); assert.match(w.text(), rest);
  w.T.yes = false; w.T.field.error = null; await w.press("Rename"); assert.equal(w.T.field.error, null, "a No is not an error");
});

test("a rename Roblox takes in another form: the field follows, unless more was typed", async () => {
  for (const [sent, came, during, after] of [["My  new base", "My new base", null, "My new base"], ["Bad word", "####", null, "####"], ["Bad word", "####", "Bad words", "Bad words"]]) {
    const w = await open(live), [sending, answer] = hold();
    w.T.write = () => sending; w.T.field.input.value = sent; await w.press("Rename");
    if (during) w.T.field.input.value = during;
    await answer({ state: "done", value: { ...live, name: came } });
    assert.equal(w.T.field.input.value, after);
    if (!during) { await w.press("Rename"); assert.equal(w.T.asked, 1); assert.match(w.T.field.error, /already its name/); }
  }
  const w = await open(live); w.T.write = async () => { w.T.roblox = { ...live, name: "My new base" }; return { state: "unknown" }; };
  w.T.field.input.value = "My  new base"; await w.press("Rename"); assert.equal(w.T.field.input.value, "My  new base", "an unclear answer is no yes");
});

test("a paid renewal is remembered when the address goes to another server and back", async () => { // breaks if: the memory ends with the view
  const w = await open(raw()); w.T.pay = async () => ({ kind: "bought" });
  await w.press("Renew"); await w.go(1);
  assert.match(w.text(), /Expired/, "the other server was not paid"); assert.ok(w.button("Renew"));
  await w.go(0);
  assert.doesNotMatch(w.text(), /Expired/); assert.ok(!w.button("Renew") && w.button("Stop renewal")); assert.equal(w.T.paid, 1);
});

test("a renewal that ends after the page went on and came back is not paid twice", async () => {
  const w = await open(raw()), [paying, answer] = hold(); w.T.pay = () => paying;
  await w.press("Renew"); await w.go(1); await w.go(0);
  assert.ok(w.button("Renew"), "nothing is known yet");
  await answer({ kind: "bought" });
  assert.doesNotMatch(w.text(), /Expired/); assert.ok(!w.button("Renew")); assert.equal(w.T.paid, 1);
});

test("while Roblox is late with a paid renewal, neither Turn on nor a new Renew says expired, asks or pays", async () => {
  const w = await open(raw({}, { active: false })); w.T.pay = async () => ({ kind: "bought" }); w.T.write = async () => ({ state: "done", value: {} });
  await w.press("Renew"); assert.equal(w.T.asked, 1);
  await w.press("Turn on"); assert.match(w.text(), /doesn't show your renewal yet/); assert.doesNotMatch(w.text(), /expired|Renew it first/i); assert.equal(w.T.asked, 1);
  await w.press("Stop renewal"); assert.equal(w.T.asked, 2);
  await w.press("Renew"); assert.match(w.text(), /doesn't show your renewal yet/); assert.equal(w.T.asked, 2); assert.equal(w.T.paid, 1);
  w.T.roblox = { ...live, active: false }; await w.press("Turn on"); assert.match(w.text(), /Saved\./, "and then it works");
});
