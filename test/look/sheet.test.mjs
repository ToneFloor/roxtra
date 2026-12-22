// The order of our style elements. Breaks if: a worn pack beats the user's own CSS, or the settings beat the pack, only because of what loaded first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";

/** A page's top level as one list: just enough for style elements that move. */
function page() {
  const list = [];
  class El {
    constructor() { this.id = ""; this.textContent = ""; }
    setAttribute(k, v) { this[k] = v; }
    get isConnected() { return list.includes(this); }
    remove() { const i = list.indexOf(this); if (i >= 0) list.splice(i, 1); }
    before(x) { x.remove(); list.splice(list.indexOf(this), 0, x); }
    after(x) { x.remove(); list.splice(list.indexOf(this) + 1, 0, x); }
    append(x) { x.remove(); list.push(x); }
  }
  const head = new El();
  Object.assign(globalThis, { Node: El, Element: El, HTMLElement: El, document: { head, documentElement: head, createElement: () => new El(), getElementById: (id) => list.find((e) => e.id === id) ?? null } });
  return { list, El, order: () => list.map((e) => e.id.replace("roxtra-", "")).join() };
}
const IDS = ["page", "global", "pack", "custom"];
const orders = (l) => l.length < 2 ? [l] : l.flatMap((x, i) => orders([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r]));

test("always page, settings, pack, own CSS, whichever is written first and with an early pack anywhere", async () => {
  for (const ids of orders(IDS)) for (const early of [false, true]) {
    const p = page(), { sheet } = await loaded;
    if (early) { const e = new p.El(); e.id = "roxtra-pack"; e.textContent = "early"; p.list.push(e); }
    const put = Object.fromEntries(IDS.map((id) => [id, sheet({ undo() {} }, `roxtra-${id}`)]));
    for (const id of ids) put[id](`${id}{}`);
    assert.equal(p.order(), IDS.join(), `${ids} early=${early}`);
    assert.equal(p.list[2].textContent, "pack{}", "the early one is taken over");
    put.pack(""); put.global(""); assert.equal(p.order(), "page,custom");
    put.pack("again"); put.global("again"); assert.equal(p.order(), IDS.join(), "a pack put on later");
  }
});
const loaded = load("features/look/sheet.ts");
