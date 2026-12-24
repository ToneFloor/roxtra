// The inventory panel, without layout. Breaks if a favorite goes without a yes, twice or for somebody else, if "I don't know" keeps quiet, or if
// a price Roblox left out passes for an answer.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
fakeChrome(); fakePage();
const T = globalThis.T = { yes: true, asks: 0 }, El = globalThis.Node = document.body.constructor;
El.prototype.replaceChildren = function (...kids) { this.textContent = ""; this.append(...kids); };
const meta = document.createElement("meta"); meta.setAttribute("name", "user-data"); meta.dataset = { userid: "10" }; document.head.append(meta);
const EL = `const el = (t = "") => { const e = document.createElement("div"); e.textContent = t; return e; };`, SET = "set() {}", stub = {
  "ui": `${EL} const it = (o) => { T[o.label] = o.onPress; return { el: el(), ${SET} }; }; export const button = it, iconButton = it, mask = (e) => e, icon = () => el(), mount = (host) => ({ box: host });`,
  "ui/flow.shared": `${EL} const o = () => el(); export const badge = el, collapse = () => {}, shelf = o, emptyState = o, failed = o, noMatch = o, skeleton = o, swap = () => {}, rollingNumber = () => ({ el: el(), ${SET} });`,
  "ui/float.shared": `${EL} export const tooltip = () => {}, select = () => ({ el: el(), ${SET} });`, "ui/forms.shared": `${EL} const o = () => ({ el: el(), ${SET} }); export const checkbox = o, searchField = o;`,
  "ui/list.shared": `${EL} export const list = (o) => ({ el: el(), items(l) { T.cards = l.map((x) => o.row(x).textContent); }, refresh() {} });`, "ui/toast.shared": "export const undoable = () => {};",
  "ui/window.shared": `${EL} export const confirm = async () => { T.asks++; return T.yes; }, openDialog = (o) => { T.body = o.body; return { body: el(), close: () => o.onClose() }; };`,
  "features/trades-money/rolimons/client": "export const rolimonsValues = async () => null;" };
const { openInventory } = await load("features/trades-money/inventory/panel.ts", { stub });
const open = (mode, on) => openInventory({ signal: new AbortController().signal, get: (id) => id === on, undo() {}, again: (go) => go() }, { uid: 10, mode, title: "x" });
const until = async (ok) => { for (let i = 0; i < 300 && !ok(); i++) await later(10); return ok(); }, says = () => T.body.textContent;

test("removing a favorite: nothing without a yes or for another account, one DELETE with it, and no answer keeps the card", async () => {
  let me = 10, reply = { json: {} };
  const asked = fakeRoblox((q) => (q.method === "DELETE" ? reply : q.url.endsWith("/authenticated") ? { json: { id: me } } : { json: { data: [{ id: 301, name: "Fav Hat", price: 30 }], nextPageCursor: null } })), sent = () => asked.filter((q) => q.method === "DELETE").map((q) => q.url);
  const run = async (yes, who, answer) => {
    T.yes = yes; me = who; reply = answer; asked.length = 0; T.cards = []; const w = open("favorites", "inventory.unfavorite");
    await until(() => T.cards.length === 1); T.asks = 0; await Promise.all([T["Remove from favorites"](), T["Remove from favorites"]()]); const out = [T.asks, sent().length, T.body.textContent]; w.close(); return out;
  };
  assert.deepEqual((await run(false, 10, {})).slice(0, 2), [1, 0], "Cancel");
  const other = await run(true, 99, {}); assert.deepEqual(other.slice(0, 2), [1, 0]); assert.match(other[2], /1 of 1 loaded.*|Nothing changed/); assert.match(other[2], /Another account.*Nothing changed/);
  const lost = await run(true, 10, { status: 500 }); assert.deepEqual(lost.slice(0, 2), [1, 1]); assert.match(lost[2], /may be removed already.*1 of 1 loaded/);
  const done = await run(true, 10, { json: {} }); assert.deepEqual(done.slice(0, 2), [1, 1]); assert.match(done[2], /removed from your favorites/); assert.doesNotMatch(done[2], /1 of 1/);
  assert.equal(asked.filter((q) => /favorites\/8\/assets/.test(q.url)).length, 1, "after a try the kept page is too old");
});
test("a favorite that comes without a price: unknown is said, and can be asked for", async () => {
  fakeRoblox((q) => ({ json: /details/.test(q.url) ? { data: [{ id: 401, itemType: "Asset", price: 25 }] } : { data: [{ id: 401, name: "Odd Hat" }, { id: 402, name: "Gone Hat", priceStatus: "Off Sale" }], nextPageCursor: null } }));
  T.cards = []; const w = open("favorites", ""); await until(() => T.cards.length === 2);
  assert.match(T.cards[0], /Price unknown/); assert.doesNotMatch(T.cards[0], /Off sale/); assert.match(T.cards[1], /Off sale/); assert.match(says(), /price of 1 item/);
  await T["Try prices again"](); assert.match(T.cards[0], /R\$ 25/); assert.doesNotMatch(says(), /price of/); w.close();
});
test("a price the catalog leaves out: said, asked again, and never Off sale or Free", async () => {
  let full = false;
  fakeRoblox((q) => ({ json: /can-view/.test(q.url) ? { canView: true } : /details/.test(q.url) ? { data: q.body.items.filter((x) => full || x.id === 1).map(({ id }) => ({ id, itemType: "Asset", price: 0, lowestResalePrice: 950 })) }
    : { data: [1, 2].map((n) => ({ assetId: n, userAssetId: n, name: `L${n}`, recentAveragePrice: 1000 })), nextPageCursor: null } }));
  const w = open("inventory", ""); assert.ok(await until(() => /price of 1 item/.test(says())), says());
  assert.match(T.cards[0], /R\$ 950 · RAP R\$ 1,000/); assert.match(T.cards[1], /Price unknown/); assert.doesNotMatch(T.cards[1], /Off sale|Free/);
  await T["Try prices again"](); assert.match(says(), /Roblox gives no price for 1 item/);
  full = true; await T["Try prices again"](); assert.doesNotMatch(says(), /price/i); assert.match(T.cards[1], /R\$ 950/); w.close();
});
