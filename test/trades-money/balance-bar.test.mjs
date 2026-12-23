// The number in the top bar is money of the viewer: never someone else's, never a guess, never shown in streamer mode, not asked again and again,
// and not gone for the visit after one lost answer.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
import { old } from "./old.mjs";

const P = "./features/trades-money/page/balance.ts";
async function world({ text = "12K+", uid = 7, preset = "off", precision = "2", answer = () => ({ json: { robux: 12345 } }) } = {}) {
  fakeChrome({ local: { "roxtra.settings": { "streamer.preset": preset, "ui.robuxPrecision": precision } } });
  const page = fakePage(), El = page.body.constructor, kept = new Map(), asked = fakeRoblox(answer);
  Object.defineProperties(El.prototype, { className: { get() { return this.getAttribute("class") ?? ""; }, set(v) { this.setAttribute("class", v); }, configurable: true }, hasAttribute: { value(k) { return this.attrs.has(k); }, configurable: true }, after: { value(e) { this.insertAdjacentElement("afterend", e); }, configurable: true },
    previousElementSibling: { get() { const l = this.parentElement?.children ?? []; return l[l.indexOf(this) - 1] ?? null; }, configurable: true } });
  Object.defineProperty(globalThis, "sessionStorage", { value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) }, configurable: true });
  const meta = page.el("meta", { name: "user-data", "data-userid": uid }), own = page.el("span", { id: "nav-robux-amount", class: "rbx" }, text);
  Object.defineProperty(meta, "dataset", { get() { return { userid: this.getAttribute("data-userid") }; } });
  page.head.append(meta); page.body.append(page.el("li", { id: "navbar-robux" }, own));
  const m = await load("", { code: `export { barBalance as start } from "${P}"; export { settingsReady, setting } from "./core"; export { passes } from "./core/again";` });
  await m.settingsReady();
  let end; const watch = [], tries = [], ctx = { get: m.setting, style() {}, watch: (_, f) => watch.push(f), on: (t, k, f) => t.addEventListener(k, f), each: (_, run) => { end = run(own); }, again: (go) => go().catch((e) => { if (m.passes(e)) tries.push(go); }) }; // tries: what the core runs again 15 s later
  m.start(ctx); await later(30);
  return { page, own, asked, kept, meta, tries, shown: () => page.body.querySelector("#rx-navbal")?.textContent ?? null, end: () => end(), again: async () => { watch.forEach((f) => f()); await later(20); } };
}
test("rounded by Roblox: the exact number, asked once", async () => { const w = await world(); assert.equal(w.shown(), "12.34K"); await w.again(); await w.again(); assert.equal(w.asked.length, 1); w.end(); assert.equal(w.shown(), null); assert.ok(!w.own.hasAttribute("data-rx-navbal")); });
test("already exact: nothing is asked", async () => { const w = await world({ text: "1,234" }); assert.equal(w.asked.length, 0); assert.equal(w.shown(), null); });
test("streamer mode: not asked, not shown", async () => { const w = await world({ preset: "streaming" }); assert.equal(w.asked.length, 0); assert.equal(w.shown(), null); });
test("no answer: Roblox's own number stays", async () => { for (const answer of [() => ({ status: 400 }), () => ({ json: { robux: "many" } })]) { const w = await world({ answer }); assert.equal(w.shown(), null); assert.ok(!w.own.hasAttribute("data-rx-navbal")); } });
test("a lost answer is asked for again, once however often the page looked", async () => {
  let robux; const w = await world({ answer: () => ({ json: { robux } }) }); // no number in it
  await w.again(); assert.equal(w.shown(), null); assert.deepEqual([w.asked.length, w.tries.length], [2, 2]);
  robux = 12345; for (const go of w.tries.splice(0)) await go();
  assert.equal(w.shown(), "12.34K"); assert.deepEqual([w.asked.length, w.tries.length], [3, 0]);
});
test("a kept number that no longer fits is asked again", async () => {
  let n = 12345; const w = await world({ answer: () => ({ json: { robux: n } }) }); n = 11000; w.own.textContent = "11K+"; await later(20); await w.again();
  assert.equal(w.asked.length, 2); assert.equal(w.shown(), "11K");
});
test("another account signed in while we asked: nothing is shown", async () => {
  let go; const wait = new Promise((r) => { go = r; }), w = await world({ answer: async () => { await wait; return { json: { robux: 12345 } }; } });
  w.meta.setAttribute("data-userid", 8); go(); await later(20); assert.equal(w.shown(), null);
});
test("a reseller's price gets no Plus price", async () => {
  const { isResale } = await old("plus"), d = (marks, o = {}) => ({ itemRestrictions: marks, price: 100, unitsAvailableForConsumption: 5, ...o });
  assert.equal(isResale(d(["Limited"]), 100), true); assert.equal(isResale(d(["LimitedUnique"]), 100), true); assert.equal(isResale(d([]), 100), false);
  assert.equal(isResale(d(["Collectible"]), 100), false, "still sold by its maker"); assert.equal(isResale(d(["Collectible"]), 250), true); assert.equal(isResale(d(["Collectible"], { unitsAvailableForConsumption: 0 }), 100), true, "sold out: what is shown is a reseller's");
});
