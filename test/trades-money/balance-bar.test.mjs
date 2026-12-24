// The number in the top bar is money of the viewer: never someone else's, never a guess, never shown in streamer mode, not asked again and again,
// and not gone for the visit after one lost answer.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
import { old } from "./old.mjs";

const P = "./features/trades-money/page/balance.ts";
async function world({ text = "12K+", uid = 7, preset = "off", precision = "2", answer = () => ({ json: { robux: 12345 } }), seed = [] } = {}) {
  fakeChrome({ local: { "roxtra.settings": { "streamer.preset": preset, "ui.robuxPrecision": precision } } });
  const page = fakePage(), El = page.body.constructor, kept = new Map(seed), asked = fakeRoblox(answer);
  Object.defineProperties(El.prototype, { className: { get() { return this.getAttribute("class") ?? ""; }, set(v) { this.setAttribute("class", v); }, configurable: true }, hasAttribute: { value(k) { return this.attrs.has(k); }, configurable: true }, after: { value(e) { this.insertAdjacentElement("afterend", e); }, configurable: true },
    previousElementSibling: { get() { const l = this.parentElement?.children ?? []; return l[l.indexOf(this) - 1] ?? null; }, configurable: true } });
  Object.defineProperty(globalThis, "sessionStorage", { value: new Proxy({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) }, { ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }), configurable: true });
  const meta = page.el("meta", { name: "user-data", "data-userid": uid }), own = page.el("span", { id: "nav-robux-amount", class: "rbx" }, text);
  Object.defineProperty(meta, "dataset", { get() { return { userid: this.getAttribute("data-userid") }; } });
  page.head.append(meta); page.body.append(page.el("li", { id: "navbar-robux" }, own));
  const m = await load("", { code: `export { barBalance as start } from "${P}"; export { settingsReady, setting } from "./core"; export { passes } from "./core/again";` });
  await m.settingsReady();
  let end; const watch = [], tries = [], ctx = { get: m.setting, signal: new AbortController().signal, on: (at, type, run) => at.addEventListener(type, run), style() {}, watch: (_, f) => watch.push(f), back() {}, each: (_, run) => { end = run(own); }, again: (go) => go().catch((e) => { if (m.passes(e)) tries.push(go); }) }; // tries: what the core runs again 15 s later
  m.start(ctx); await later(30);
  return { page, own, asked, kept, meta, tries, shown: () => page.body.querySelector("#rx-navbal")?.textContent ?? null, end: () => end(), again: async () => { watch.forEach((f) => f()); await later(20); } };
}
test("rounded by Roblox: the exact number, asked once", async () => { const w = await world(); assert.equal(w.shown(), "12.34K"); await w.again(); await w.again(); assert.equal(w.asked.length, 1); w.end(); assert.equal(w.shown(), null); assert.ok(!w.own.hasAttribute("data-rx-navbal")); });
test("already exact: nothing is asked", async () => { const w = await world({ text: "1,234" }); assert.equal(w.asked.length, 0); assert.equal(w.shown(), null); });
test("streamer mode: not asked, not shown", async () => { const w = await world({ preset: "streaming" }); assert.equal(w.asked.length, 0); assert.equal(w.shown(), null); });
// Up here: a failed request of a test below may still be tried again while this one counts
test("paid while streamer mode hides it: nothing is asked, and the number from before is not shown afterwards", async () => {
  let n = 12345; const w = await world({ answer: () => ({ json: { robux: n } }) }), mode = async (preset) => { await chrome.storage.local.set({ "roxtra.settings": { "streamer.preset": preset, "ui.robuxPrecision": "2" } }); await w.again(); };
  await mode("streaming"); assert.equal(w.shown(), null); n = 12100; dispatchEvent(new Event("navigation-update-user-currency")); await later(30);
  assert.deepEqual([w.shown(), w.asked.length], [null, 1]); await mode("off"); await later(30); assert.deepEqual([w.shown(), w.asked.length], ["12.1K", 2]);
});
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
test("Roblox's text spoke against a balance: never shown again, also when the text returns", async () => {
  const say = async (w, text) => { w.own.textContent = text; await w.again(); await later(30); };
  let n = 12900, status; const w = await world({ answer: () => status ? { status } : { json: { robux: n } } });
  await say(w, ""); await say(w, "12K+"); assert.deepEqual([w.shown(), w.asked.length], ["12.9K", 1], "an empty text says nothing");
  status = 500; await say(w, "13K+"); assert.equal(w.shown(), null); assert.equal(w.kept.size, 0);
  status = 0; n = 12100; await say(w, "12K+"); assert.deepEqual([w.shown(), w.asked.length], ["12.1K", 3]);
  n = 13100; dispatchEvent(new Event("navigation-update-user-currency")); await later(30); assert.equal(w.shown(), "13.1K", "Roblox's text lags behind");
  await say(w, "13K+"); assert.equal(w.asked.length, 4); n = 12050; await say(w, "12K+"); assert.deepEqual([w.shown(), w.asked.length], ["12.05K", 5]);
});
test("a balance kept from the page before is forgotten too, also where nothing of ours shows", async () => {
  for (const set of [{ text: "9,500" }, { text: "13K+", answer: () => ({ status: 500 }) }, { text: "13K+", preset: "streaming" }]) {
    const w = await world({ ...set, seed: [["roxtra.navbal.7", JSON.stringify({ n: 12900, t: Date.now() })]] }); assert.equal(w.kept.size, 0, set.text);
  }
});
test("something was paid: asked once more though the short text is the same", async () => {
  let n = 12345; const w = await world({ answer: () => ({ json: { robux: n } }) }); n = 12100;
  dispatchEvent(new Event("navigation-update-user-currency")); await later(30);
  assert.equal(w.asked.length, 2); assert.equal(w.shown(), "12.1K"); assert.equal(JSON.parse(w.kept.get("roxtra.navbal.7")).n, 12100);
});
test("paid while nothing of ours shows: the kept balance is gone at once, also where the page doesn't say whose it is", async () => {
  for (const [set, named] of [[{ preset: "streaming" }, true], [{ precision: "default" }, true], [{ text: "1,234" }, true], [{ preset: "streaming" }, false]]) {
    const w = await world(set); w.kept.set("roxtra.navbal.7", JSON.stringify({ n: 12345, t: Date.now() })); w.kept.set("other", "stays");
    if (!named) w.meta.remove();
    dispatchEvent(new Event("navigation-update-user-currency")); assert.deepEqual([...w.kept.keys()], ["other"]);
  }
});
const back = async (w) => { for (let i = 0; i < 30 && !w.shown(); i++) await later(5); return w.shown(); }; // a busy computer needs more than one moment
test("60 payments on one page: ours is still there", async () => {
  const w = await world(); for (let i = 0; i < 60; i++) { dispatchEvent(new Event("navigation-update-user-currency")); await later(0); assert.equal(await back(w), "12.34K", `payment ${i + 1}`); }
});
test("thrown out again and again: we stop, and after a calm moment ours may come back", async (c) => {
  const w = await world(); let n = 0, now = Date.now(); assert.ok(await back(w)); c.mock.method(Date, "now", () => now); // our clock: a busy computer makes calm moments of its own
  for (; n < 80 && await back(w); n++) w.page.body.querySelector("#rx-navbal").remove();
  assert.ok(n < 80); assert.ok(!w.own.hasAttribute("data-rx-navbal")); await w.again(); assert.equal(w.shown(), null);
  now += 2100; await w.again(); assert.equal(await back(w), "12.34K"); w.page.body.querySelector("#rx-navbal").remove(); assert.equal(await back(w), "12.34K", "counted from the start");
});
test("paid while we asked: the answer from before is not shown", async () => {
  const go = [], w = await world({ answer: () => new Promise((r) => go.push((n) => r({ json: { robux: n } }))) });
  dispatchEvent(new Event("navigation-update-user-currency")); await later(20); assert.equal(go.length, 2);
  go[0](12999); await later(20); assert.equal(w.shown(), null); go[1](12100); await later(20); assert.equal(w.shown(), "12.1K");
});
test("a clear no is not repeated", async () => { const w = await world({ answer: () => ({ status: 403 }) }); await w.again(); assert.deepEqual([w.asked.length, w.tries.length, w.shown()], [1, 0, null]); });
test("our number thrown out: Roblox's is never left hidden, and ours comes back", async () => {
  const w = await world(); w.page.body.querySelector("#rx-navbal").remove(); await later(20);
  assert.equal(w.shown(), "12.34K"); assert.ok(w.own.hasAttribute("data-rx-navbal")); assert.equal(w.asked.length, 1);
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
