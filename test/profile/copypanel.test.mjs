// Copy outfit, what the window lets you press and what it hands to the gate. The kit, Roblox and the gate are stand-ins here; looks and real presses: copy.browser.mjs.
// Breaks if: something can be bought before earlier payments were read, the gate gets another list than the confirm, an unclear end can be bought again,
// or the end of a run is not told after the window was closed.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";

const stub = {
  ui: `const make = (o) => { const b = { ...o, el: document.createElement("button"), set(p) { Object.assign(b, p); } }; T.controls.push(b); return b; };
    export const button = make, checkbox = make, enter = async () => true, icon = () => document.createElement("svg"), mask = (e) => e;`,
  "ui/flow.shared": `const box = () => document.createElement("div"); export const skeleton = box, failed = (t) => { const e = box(); e.textContent = t; return e; };
    export const rollingNumber = (v, f) => { const el = box(); el.textContent = f(v); return { el, set(p) { el.textContent = f(p.value); } }; };`,
  "ui/forms.shared": `export { checkbox } from "./ui"; export const textField = () => ({ el: document.createElement("div"), input: document.createElement("input"), set(p) { if (p.value) this.input.value = p.value; } });`,
  "ui/toast.shared": `export const toast = (o) => { const t = { ...o, up: true, close() { t.up = false; }, set() {} }; T.toasts.push(t); return t; };`,
  "ui/window.shared": `export const openDialog = (o) => { const el = document.createElement("div"); el.append(o.body, ...o.actions); document.body.append(el); let up = true; const d = { el, close() { if (up) { up = false; el.remove(); o.onClose(); } } }; T.win = d; return d; };
    export const confirm = async (o) => { T.asked.push(o); return T.yes(o); };`,
  "features/avatar/public": `export const colorList = () => [], offerLook = async (l, look) => { T.worn.push(look.assets.map((a) => a.id)); return { state: "done", text: "Done." }; };
    export const classify = (d) => d.price ? { kind: "onsale", price: d.price } : { kind: "offsale", price: null };`,
  "features/catalog-buying/public": `export const payments = async () => ({ open: (v, kind, key) => T.open(key), paid: async (v, kind, key) => !!T.paid?.includes(key) });`,
  "features/trades-money/public": `export const plusTier = async () => null, plusQuote = () => null;`,
  "features/profile/copy/run": `export const buyRun = (ctx, lines, o) => { T.runs.push(lines); return T.run(lines, o); };`,
  "features/profile/copy/load": `export const wanted = async () => ({ title: "What Ann wears now", look: T.look, items: T.items, picture: Promise.resolve(null) }), balance = async () => T.cash, wearing = async () => ({ assets: [] });
    export const lines = async (ctx, items, me, show, had) => { T.reads++; if (T.first) show(T.first, true); const l = await T.lines(had); show(l, true); show(l, false); };`,
  "core/net": `export class ApiError extends Error { constructor(s, m) { super(m); this.status = s; } } export const whoIs = async () => T.me, freshViewer = async () => 5, read = async () => {};`,
  "core/lookups": `export const thumb = async () => null;`,
};
const line = (id, o = {}) => ({ key: `Asset:${id}`, kind: "Asset", id, name: `Item ${id}`, typeId: 8, group: "Accessories", status: "onsale", price: 5, owned: false, ...o });
const ended = (o) => ({ bought: [], skipped: [], failed: null, unknown: null, notSent: [], reason: null, stoppedByUser: false, text: "", bad: false, ...o });

async function world(over = {}) {
  const page = fakePage(), El = page.body.constructor, P = El.prototype;
  // what the window uses and the small page of the kit does not have
  if (!P.replaceChildren) {
    Object.defineProperty(P, "dataset", { get() { return new Proxy({}, { get: (_, k) => this.getAttribute(`data-${k}`) ?? undefined, set: (_, k, v) => { this.setAttribute(`data-${k}`, v); return true; } }); } });
    Object.defineProperty(P, "classList", { get() { return { toggle: (c, on) => { this[`is-${c}`] = on; } }; } });
    P.replaceChildren = function (...k) { this.textContent = ""; this.append(...k); };
    P.insertBefore = function (k, at) { if (at) at.insertAdjacentElement("beforebegin", k); else this.append(k); };
  }
  const T = globalThis.T = { me: 5, controls: [], toasts: [], asked: [], runs: [], worn: [], reads: 0, cash: 100, look: { assets: [] }, items: [{}], yes: () => true, open: async () => null, lines: async () => [line(1), line(2)], run: async (l) => ended({ bought: l.map((x) => x.key), text: "Bought." }), ...over };
  const M = await load("features/profile/copy/panel.ts", { stub }), stop = new AbortController();
  const ctx = { signal: stop.signal, get: (id) => id === "profile.copyOutfitCap" ? T.cap ?? 1000 : true };
  M.openCopy(ctx, { uid: 9 }); await later(20);
  const by = (mark) => T.controls.find((c) => c.el.getAttribute("data-rx") === mark);
  return { T, stop, open: () => M.openCopy(ctx, { uid: 9 }), can: (mark) => !by(mark).disabled && !by(mark).busy && !by(mark).el.hidden, press: async (mark) => { by(mark).onPress(); await later(20); },
    text: (sel) => T.win.el.querySelectorAll(sel).map((e) => e.textContent).join("|"), chip: (key) => T.win.el.querySelector(`[data-key="${key}"] .rx-co-st`).textContent, tick: (name) => T.controls.findLast((c) => c.label === `Buy ${name}`) };
}

test("nothing is for sale before earlier payments were read, and an open one stays out", async () => {
  let answer; const wait = new Promise((r) => { answer = r; });
  const w = await world({ open: async (key) => { await wait; return key === "Asset:1" ? {} : null; } });
  assert.equal(w.can("co-buy"), false); answer(); await later(20);
  assert.deepEqual([w.can("co-buy"), w.chip("Asset:1")], [true, "Check your inventory"]);
  await w.press("co-buy"); assert.deepEqual(w.T.runs.map((r) => r.map((l) => l.key)), [["Asset:2"]]);
  const dark = await world({ open: async () => { throw new Error("no"); } });
  assert.equal(dark.can("co-buy"), false); assert.match(dark.text(".cp-hint"), /Buying is off/); dark.T.win.close();
});
test("a no to either question buys nothing; the list of the confirm is what is bought", async () => {
  for (const [cap, no, asked] of [[1000, 1, 1], [5, 2, 2]]) {
    const w = await world({ cap, yes: () => globalThis.T.asked.length < no });
    await w.press("co-buy"); assert.deepEqual([w.T.asked.length, w.T.runs.length, w.can("co-buy")], [asked, 0, true]); assert.equal(!!w.T.asked.at(-1).danger, no === 2);
  }
  const w = await world({ yes: () => { globalThis.box = globalThis.T.controls.find((c) => c.label === "Buy Item 1").onChange(false).then(() => "changed", () => "jumps back"); return true; } });
  await w.press("co-buy"); assert.equal(await globalThis.box, "jumps back", "the list is fixed while the question is open");
  assert.deepEqual(w.T.runs[0].map((l) => [l.key, l.expected]), [["Asset:1", 5], ["Asset:2", 5]]);
});
test("not enough or unknown Robux: no buying", async () => {
  for (const cash of [9, null]) { const w = await world({ cash }); assert.equal(w.can("co-buy"), false); w.T.win.close(); }
});
test("after a run: bought is yours with the parts of its bundle, unclear is locked, whatever Roblox still says", async () => {
  const look = [line(1), line(7, { typeId: 27, group: "Body", status: "inbundle", price: null, via: "Bundle:3" }), { ...line(3), key: "Bundle:3", kind: "Bundle", group: "Bundles", typeId: 0 }];
  const w = await world({ lines: async () => look, run: async () => ended({ bought: ["Bundle:3"], unknown: "Asset:1", bad: true, text: "Unclear." }) });
  await w.press("co-buy");
  assert.deepEqual([w.chip("Asset:7"), w.chip("Asset:1"), w.can("co-buy")], ["Owned", "Check your inventory", false]);
});
test("a run that failed: the next yes is about the new price", async () => {
  let price = 5, n = 0; const w = await world({ lines: async (had) => { if (!had.has("prices")) { const p = price; if (n++) await later(30); had.set("prices", p); } return [line(1, { price: had.get("prices") })]; }, run: async () => { price = 50; return ended({ failed: "Asset:1", bad: true, text: "New price." }); } });
  await w.press("co-buy"); assert.equal(w.can("co-buy"), false, "not with the old price"); await later(50);
  await w.press("co-buy"); assert.deepEqual(w.T.runs.map((r) => r[0].expected), [5, 50]);
});
test("closed during a run: it is stopped, the message stays until the end, also when the end is an error", async () => {
  for (const [end, said] of [[(ok) => ok(ended({ text: "Bought 1 of 2. Stopped.", stoppedByUser: true })), /^Bought 1 of 2.*Your avatar stays/], [(ok, no) => no(new Error("x")), /inventory.*Your avatar stays/]]) {
    let ok, no, signal; const w = await world({ run: (l, o) => { signal = o.signal; o.say("Asset:1", "buying", "Buying"); return new Promise((a, b) => { ok = a; no = b; }); } });
    await w.press("co-buywear"); w.T.win.close();
    assert.equal(signal.aborted, true); const [first] = w.T.toasts; assert.match(first.text, /stopping/); assert.equal(first.ms, 0);
    const was = w.T.win; w.open(); assert.equal(w.T.win, was, "no new window before it ended"); assert.match(w.T.toasts.at(-1).text, /Wait/);
    end(ok, no); await later(20);
    assert.equal(first.up, false); assert.match(w.T.toasts.at(-1).text, said); assert.deepEqual(w.T.worn, []);
  }
});
test("wearing: an emote is no reason for it and none against it", async () => {
  const hat = (owned) => line(1, { owned, status: owned ? "owned" : "onsale" }), dance = (owned) => line(2, { typeId: 61, group: "Emotes", owned, status: owned ? "owned" : "onsale" });
  for (const [list, can] of [[[hat(false), dance(true)], false], [[hat(true), dance(null)], true], [[hat(true), line(3, { owned: null })], false]]) {
    const w = await world({ lines: async () => list, look: { assets: [{ id: 1, name: "Hat", assetType: { id: 8 } }] } }); assert.equal(w.can("co-wear"), can);
    if (can) { await w.press("co-wear"); assert.deepEqual(w.T.worn, [[1]]); }
    w.T.win.close();
  }
});
// Roblox's answers go through the real buildLines and attachBundles; only the way they are asked is a stand-in.
const L = await load("features/profile/copy/lines.ts");
const body = (had, o) => {
  const has = (k, v) => had.has(k) ? had.get(k) : v, parts = [{ id: 21, name: "Torso", typeId: 27 }, { id: 22, name: "Arm", typeId: 28 }];
  const all = L.buildLines(parts, new Map([[21, { id: 21, price: 50 }], [22, { id: 22, price: o.alone }]]), new Map([[21, has("Asset:21", false)], [22, has("Asset:22", o.arm)]]));
  return L.bundleCandidates(all).length ? L.attachBundles(all, [{ id: 100, name: "Pack", row: o.row === undefined ? { id: 100, price: 90 } : o.row, owned: has("Bundle:100", o.yours === undefined ? false : o.yours), assetIds: [21, 22] }]) : all;
};
test("a bundle's parts are never offered again after it, whatever later lines say (break: the torso is paid for twice)", async () => {
  for (const [how, first, then] of [
    ["bought", {}, { arm: true }], ["bought, a later item failed", {}, { arm: false, alone: 40 }], ["unclear", {}, { arm: true }], ["unclear", {}, { arm: false, alone: 40 }], ["yours already", { yours: true }, { arm: false, alone: 40, yours: true }],
  ]) {
    const o = { arm: false, ...first }, dark = how === "unclear";
    const w = await world({ cash: 500, lines: async (had) => [...body(had, o), line(1)], run: async () => { Object.assign(o, then); return dark ? ended({ unknown: "Bundle:100", bad: true }) : ended({ bought: how.startsWith("bought") ? ["Bundle:100"] : [], ...(how === "bought" ? {} : { failed: "Asset:1", bad: true }) }); } });
    await w.press("co-buy"); assert.equal(w.T.runs[0].some((l) => l.key === "Bundle:100"), how !== "yours already"); await later(20);
    assert.equal(w.chip("Bundle:100"), dark ? "Check your inventory" : "Owned", how);
    assert.equal(w.chip("Asset:21"), how.startsWith("bought") ? "Owned" : "In a bundle below", how);
    await w.press("co-buy"); assert.deepEqual(w.T.runs[1]?.map((l) => l.key), ["Asset:1"], how);
    w.T.win.close();
  }
});
test("a bundle Roblox says is yours: a part it says no to is not counted and not worn, one it says nothing about holds wearing back; a fresh payment counts for all", async () => {
  for (const [arm, paid, own, can, worn] of [[false, [], "1 of 3", true, [1]], [null, [], "1+ of 3", false], [false, ["Bundle:100"], "3 of 3", true, [1, 21, 22]]]) {
    const look = { assets: [[1, 8], [21, 27], [22, 28]].map(([id, t]) => ({ id, name: `Part ${id}`, assetType: { id: t } })) };
    const w = await world({ look, paid, lines: async (had) => [line(1, { owned: true, status: "owned" }), ...body(had, { arm, yours: true })] });
    assert.deepEqual([w.text('[data-sum="own"]'), w.can("co-wear"), w.can("co-buy")], [own, can, false]);
    assert.equal(/Torso, Arm/.test(w.text(".cp-hint")), can && !paid.length, "what stays off is named");
    if (can) { await w.press("co-wear"); assert.deepEqual(w.T.worn, [worn]); }
    w.T.win.close();
  }
});
test("a just bought bundle whose own answer or price got lost: its payment record still counts (break: put on without the parts just paid for)", async () => {
  const look = { assets: [[1, 8], [21, 27], [22, 28]].map(([id, t]) => ({ id, name: `Part ${id}`, assetType: { id: t } })) };
  for (const o of [{ yours: null }, { row: null }, { yours: null, row: null }]) {
    let on; const wait = new Promise((r) => { on = r; });
    const w = await world({ look, paid: ["Bundle:100"], open: () => wait, lines: async (had) => [line(1, { owned: true, status: "owned" }), ...body(had, { arm: false, ...o })] });
    assert.equal(w.can("co-wear"), false); assert.doesNotMatch(w.text(".cp-hint"), /Not yours/); on(null); await later(20);
    await w.press("co-wear"); assert.deepEqual(w.T.worn, [[1, 21, 22]]); assert.equal(w.can("co-buy"), false); w.T.win.close();
  }
});
test("no wearing without the just bought parts while the payment record can't be read, and it says so", async () => {
  const w = await world({ open: async () => { throw new Error("no"); }, lines: async (had) => [line(1, { owned: true, status: "owned" }), ...body(had, { arm: false, yours: true })] });
  assert.equal(w.can("co-wear"), false); assert.match(w.text(".cp-hint"), /Wearing is off/); assert.doesNotMatch(w.text(".cp-hint"), /Not yours/); w.T.win.close();
});
test("Limiteds are counted only once it is known what is yours", async () => {
  let on; const wait = new Promise((r) => { on = r; }), valk = line(1, { status: "limited", price: 70, owned: null });
  const out = await world({ me: null, lines: async () => [valk] }); assert.equal(out.text('[data-sum="resale"]'), ""); out.T.win.close();
  const w = await world({ first: [valk], lines: async () => { await wait; return [{ ...valk, owned: false }]; } });
  assert.equal(w.text('[data-sum="resale"]'), ""); on(); await later(20); assert.equal(w.text('[data-sum="resale"]'), "1"); w.T.win.close();
});
test("another bundle does not bring a part whose payment is unclear", async () => {
  const part = line(21, { typeId: 27, group: "Body", status: "inbundle", price: null }), pack = (id) => line(id, { key: `Bundle:${id}`, kind: "Bundle", group: "Bundles", typeId: 0 });
  let via = "Bundle:3"; const w = await world({ lines: async () => [{ ...part, via }, pack(+via.slice(7))], run: async () => { via = "Bundle:4"; return ended({ unknown: "Bundle:3", bad: true }); } });
  await w.press("co-buy"); assert.deepEqual([w.chip("Bundle:3"), w.can("co-buy")], ["Check your inventory", false]); assert.match(w.chip("Bundle:4"), /can't tell/); w.T.win.close();
});
test("a shop item that became a Limited is not for sale before its resale record was read", async () => {
  let sale = {}; const asked = [];
  const w = await world({ open: async (key) => { asked.push(key); return key === "cc-1" ? {} : null; }, lines: async () => [line(1, sale)], run: async () => { sale = { status: "limited", price: 70, item: "cc-1" }; return ended({ failed: "Asset:1", bad: true }); } });
  await w.press("co-buy"); assert.ok(asked.includes("cc-1")); assert.equal(w.chip("Asset:1"), "Check your inventory"); assert.equal(w.can("co-buy"), false); w.T.win.close();
});
test("what can't be bought is said only once ownership and bundles are known; a row gives its whole name", async () => {
  let on; const wait = new Promise((r) => { on = r; }), gone = line(1, { status: "offsale", price: null });
  const w = await world({ lines: async () => [gone], open: () => wait }); assert.match(w.text('[data-rx="co-cant"]'), /Item 1/);
  assert.equal(w.T.win.el.querySelector("[data-key] a").title, "Item 1"); w.T.win.close(); on();
  const out = await world({ me: null, lines: async () => [gone] }); assert.equal(out.text('[data-rx="co-cant"]'), ""); assert.equal(out.chip("Asset:1"), "Off sale"); out.T.win.close();
});
