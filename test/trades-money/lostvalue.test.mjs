// A Limited's value row when Rolimons can't be reached at first. Breaks if "Unknown" stays for the whole visit, if the row is drawn again with every
// try that finds nothing, if "Try again" does nothing, or if the chart that was opened meanwhile never gets the value.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, later, load } from "../kit.mjs";

const EL = `const el = (t = "", tag = "div") => { const e = document.createElement(tag); e.textContent = t; return e; };`;
async function world() {
  const page = fakePage(), T = globalThis.T = { answers: [], tries: [], drawn: 0, asked: 0 }, host = page.el("div");
  page.body.append(host);
  const m = await load("features/trades-money/item/valueView.ts", { stub: {
    "ui": `${EL} export const mount = (host) => { const box = el(); host.append(box); return { box }; }, button = (o) => ({ el: Object.assign(el(o.label, "button"), { press: o.onPress }) });`,
    "ui/flow.shared": `${EL} export const badge = el, skeleton = () => el("…"), failed = el, swap = (box, next) => { T.drawn++; box.textContent = ""; box.append(next); }, disclosure = (o) => { T.open = () => box.append(o.body()); const box = el(); return { el: box }; };`,
    "ui/float.shared": "export const tooltip = () => {};",
    "features/trades-money/rolimons/client": "export const rolimonsValues = async () => { T.asked++; return T.answers.shift() ?? null; };",
    "features/trades-money/item/moreView": `${EL} export const moreView = (ctx, o, v) => el(v ? "chart with value" : "chart alone");` } });
  // as the core does it: what threw is run again later, here when the test says so
  const again = (go) => go().catch(() => { T.tries.push(() => again(go)); });
  m.drawValue({ signal: new AbortController().signal, get: (id) => id === "item.rolimons" || "off", again }, host, { assetId: 1, prices: [], volumes: [], rap: 1000, details: Promise.resolve(undefined) });
  await later(5);
  const retry = async () => { T.tries.shift()?.(); await later(5); };
  return { T, retry, text: () => host.textContent, press: async () => { host.querySelector("button").press(); await later(5); } };
}
const VALUES = { items: new Map([[1, { assetId: 1, value: 1500, demand: 3, trend: 2 }]]), at: Date.now(), stale: false };

test("the value comes by itself after a lost answer, also into the open chart", async () => {
  const { T, retry, text } = await world();
  assert.match(text(), /Unknown.*Try again.*Rolimons can't be reached right now/);
  T.open(); await later(5); assert.match(text(), /chart alone/);
  const drawn = T.drawn; await retry(); assert.equal(T.asked, 2); assert.equal(T.drawn, drawn, "the same miss is not drawn twice");
  T.answers = [VALUES]; await retry();
  assert.match(text(), /R\$ 1,500/); assert.match(text(), /chart with value/); assert.doesNotMatch(text(), /Try again|can't be reached/);
  assert.equal(T.tries.length, 0, "and nobody is asked any more");
});
test("\"Try again\" asks at once, and says so when there is still nothing", async () => {
  const { T, retry, text, press } = await world();
  await press(); assert.equal(T.asked, 2); assert.match(text(), /Unknown.*Try again/);
  T.answers = [VALUES]; await press(); assert.match(text(), /R\$ 1,500/);
  await retry(); assert.equal(T.asked, 3, "the core's later try has nothing left to do");
});
