// Roblox doesn't answer, or the user is faster. Breaks if: one Limited without an answer hides the value of all, or counts at the wrong price; in an outage every press on an item card starts
// questions of its own that go on for minutes; or "View outfits" lands in another menu than the profile's.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";

const AV = "features/avatar", EL = `const el = () => document.createElement("div"); export `, page = fakePage("https://www.roblox.com/my/avatar"), { el } = page, all = globalThis.all = { reads: 0, rules: 0, down: false, touched: [] };
page.body.constructor.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); };
const lost = () => Promise.reject(Object.assign(new Error("No answer"), { status: 0 }));
/** Like Ctx.again, but the test says when the 15 s are over. */
const waiting = [], again = async (go) => { try { await go(); } catch { waiting.push(go); } }, goOn = async () => { for (const go of waiting.splice(0)) await again(go); };

test("my avatar: the value counts the Limiteds with an answer, names the others, and asks again for those only", async () => {
  const answers = globalThis.answers = { 1: () => ({ recentAveragePrice: 100 }), 2: lost, 3: () => ({ recentAveragePrice: 0 }) }, asked = globalThis.asked = [], hat = (id) => ({ id, name: `Hat ${id}`, assetType: { id: 8, name: "Hat" } });
  const { pane } = await load(`${AV}/tools/pane-summary.ts`, { stub: {
    "ui": `${EL} const button = () => ({ el: el() }), mask = (x) => x, tip = (_, __, text) => { all.tip = text; };`, "ui/forms.shared": `${EL} const textField = () => ({ el: el(), input: el(), set() {} });`, [`${AV}/tools/preview`]: "export const preview = () => null;",
    [`${AV}/view.shared`]: `${EL} const copyButton = el, costBox = (_, __, o) => { all.prices = o.onPrices; return el(); }, itemGroups = () => ({ el: el(), price() {} });`,
    [`${AV}/net`]: `const had = new Map(); export const read = async (_, url, o) => { const id = Number(/assets\\/(\\d+)/.exec(url)[1]); if (!had.has(id)) { asked.push(id); had.set(id, o.parse(await answers[id]())); } return had.get(id); };`, // answers are kept, as in the core
  } });
  const box = pane({ signal: new AbortController().signal, get: () => false, again }, { look: { type: "R15", assets: [1, 2, 3].map(hat) }, watch: (_, run) => run() }), text = () => box.textContent.replaceAll("\u00a0", " ");
  all.prices(new Map([[1, 90], [2, 500], [3, 0]].map(([id, lowestResalePrice]) => [id, { itemRestrictions: ["Limited"], lowestResalePrice }]))); await later(20);
  assert.match(text(), /Value of your 3 Limiteds: R\$ 100\+ \(1 without a price, 1 not loaded yet\)/); assert.match(all.tip, /^Hat 1: R\$ 100 average price\nHat 3: no price\nHat 2: not loaded yet$/); assert.deepEqual(asked, [1, 2, 3]);
  answers[2] = () => ({ recentAveragePrice: 700 }); await goOn();
  assert.match(text(), /Value of your 3 Limiteds: R\$ 800\+ \(1 without a price\)/); assert.deepEqual(asked, [1, 2, 3, 2]); assert.equal(waiting.length, 0);
});

const api = `export const viewer = () => 5, onWorn = () => {}, change = 0, applyOrders = 0, buildPlan = 0, capsFrom = 0, getOutfit = 0, outfitPage = 0, wornNow = async () => { all.reads++; if (all.down) throw new Error("No answer"); return { n: all.reads }; }, getRules = async () => { all.rules++; if (all.down) throw new Error("No answer"); return {}; };`;
const touch = `export const ITEMS = ".items", onTouched = (_, run) => { all.touched.push(run); }, assetOf = 0, redraw = 0, staged = {};`;
/** Three presses in an outage, then the first wait is over twice, then Roblox is back. How often the avatar and the rules were read each time. */
async function outage() {
  const [press] = all.touched.splice(0), steps = [], count = async (run) => { const { reads, rules } = all; await run(); await later(5); steps.push([all.reads - reads, all.rules - rules]); };
  all.down = true; await count(() => { press(); press(); press(); }); await count(goOn); await count(goOn); all.down = false; await count(goOn); await count(goOn); return steps;
}
test("avatar tools: in an outage only the newest press goes on asking, and the rules are asked for in one line", async () => {
  const { makeDesk } = await load(`${AV}/tools/desk.ts`, { stub: { [`${AV}/api/avatar.shared`]: api, [`${AV}/classic/page.shared`]: touch } }), desk = makeDesk({ watch() {}, again }, 5, () => {});
  await desk.load(); assert.deepEqual(await outage(), [[3, 4], [1, 2], [1, 2], [1, 2], [0, 0]], "the rules are read with the avatar, and once more in a line of their own"); assert.equal(desk.look.n, all.reads);
});
test("staged editor: in an outage only the newest press goes on asking", async () => {
  const part = `${EL} const`, box = (cls, ...kids) => Object.assign(el("div", { class: cls }, ...kids), { classList: { contains: (c) => c === cls }, getBoundingClientRect: () => ({ height: 200 }) }), line = box("redraw-avatar"), slot = el("div"), taken = globalThis.taken = [];
  page.body.append(box("left-wrapper", box("avatar-thumbnail", box("thumbnail-holder")), line), box("right-wrapper", el("ul", { id: "horizontal-tabs" })), box("items"));
  const { open } = await load(`${AV}/staged/editor.ts`, { stub: { [`${AV}/api/avatar.shared`]: api, [`${AV}/classic/page.shared`]: touch, "ui": `${part} mount = () => ({ box: el() });`, [`${AV}/api/items.shared`]: "export const findItems = 0;", [`${AV}/classic/advancedPanel.shared`]: `${part} reporter = () => ({ el: el(), say() {} });`,
    [`${AV}/look/recent`]: "export const tabIcon = 0;", [`${AV}/view.shared`]: `export const VIEW_CSS = "";`, [`${AV}/staged/tabicons`]: `export const TAB_CSS = "";`, [`${AV}/staged/state`]: "export const makeStage = () => ({ draft: [], watch() {}, take: (l) => { taken.push(l.n); }, dirty: () => false });",
    [`${AV}/staged/model`]: `${part} MODEL_CSS = "", makeModel = () => ({ el: el() });`, [`${AV}/staged/bar`]: `${part} makeBar = el, keys = () => {};`, ...Object.fromEntries(["adjust:makeAdjust", "recent:makeRecent", "wearing:makeWearing"].map((x) => x.split(":")).map(([f, name]) => [`${AV}/staged/${f}`, `${part} ${name} = el;`])) } });
  assert.equal(await open({ signal: new AbortController().signal, slot, get: () => false, find: async () => line, undo() {}, watch() {}, style() {}, place() {}, each() {}, on() {}, after: () => () => {}, again }), true);
  assert.deepEqual(await outage(), [[3, 0], [1, 0], [1, 0], [1, 0], [0, 0]]); assert.deepEqual(taken, [all.reads]);
});

test("avatar tools: what is changed while a plan or a body is saved is not sent, and stays for the next time", async () => {
  const hat = (id) => ({ id, name: `Hat ${id}`, assetType: { id: 8, name: "Hat" } }), look = globalThis.look = { type: "R15", assets: [hat(1)], colors: null, scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 } }, press = globalThis.press = {}, life = { signal: new AbortController().signal, get: () => 20, watch() {}, again };
  const { makeDesk, plan, body } = await load(null, { code: `export { makeDesk } from "./${AV}/tools/desk"; export { pane as plan } from "./${AV}/tools/pane-plan"; export { pane as body } from "./${AV}/tools/pane-body";`, stub: {
    [`${AV}/api/avatar.shared`]: `export * from "./${AV}/look/plan"; export const COLOR_LABEL = {}, onWorn = () => {}, getOutfit = 0, outfitPage = 0, wornNow = async () => look, getRules = async () => ({});`, [`${AV}/classic/page.shared`]: "export const onTouched = () => {}, redraw = () => {};", [`${AV}/view.shared`]: "export const failed = 0;", [`${AV}/tools/preview`]: "export const preview = () => null;",
    [`${AV}/ask.shared`]: `export const toneOf = () => "good", askAndWear = (_, o) => new Promise((ok) => { all.edit = o.edit; all.done = () => ok({ state: "done", text: "Done" }); });`, "ui/toast.shared": "export const undoable = 0;", "ui/list.shared": "export const sortable = () => {};",
    "ui": `${EL} const button = (o) => { press[o.label] = o.onPress; return { el: el(), set() {} }; }, iconButton = button, icon = el;`, "ui/flow.shared": `${EL} const emptyState = el, skeleton = el, segments = () => ({ el: el() });`, "ui/forms.shared": `${EL} const checkbox = () => ({ el: el(), set() {} }), slider = checkbox, textField = checkbox;` } });
  const desk = makeDesk(life, 5, () => {}), put = (id) => desk.addToDraft({ id, name: `Hat ${id}`, typeId: 8, typeName: "Hat" }); await desk.load(); plan(life, desk); body(life, desk);
  put(2); press["Review and wear"](); put(3); assert.deepEqual(all.edit(look).assets.map((a) => a.id).sort(), [1, 2]); all.done(); await later(); assert.deepEqual([...desk.draft.add.keys()], [3]);
  const draft = desk.keep("body"); draft.scales = { height: "1.02", head: "0.97" }; press["Review and change"](); draft.scales.height = "1.04"; draft.colors.head = "#FF0000";
  const sent = all.edit(look); assert.deepEqual([sent.scales.height, sent.scales.head, sent.colors], [1.02, 0.97, null]); all.done(); await later(); assert.deepEqual([draft.scales, draft.colors], [{ height: "1.04" }, { head: "#FF0000" }]);
});

test("owned items: what the plan leaves out is named with the reason; the way out only when there is no room", async () => {
  const hat = (id, typeId = 8) => ({ id, name: `Hat ${id}`, typeId, typeName: "Hat" }), it = globalThis.it = { chips: {}, worn: { assets: [{ id: 1, name: "Hat 1", assetType: { id: 8, name: "Hat" } }] } }, life = { signal: new AbortController().signal, get: (k) => k === "avatar.accessoryCap" ? 2 : true, watch() {}, again }, said = [];
  const { makeDesk, pane } = await load(null, { code: `export { makeDesk } from "./${AV}/tools/desk"; export { pane } from "./${AV}/tools/pane-items";`, stub: {
    [`${AV}/api/avatar.shared`]: `export * from "./${AV}/look/plan"; export const onWorn = () => {}, getOutfit = 0, outfitPage = 0, wornNow = async () => it.worn, getRules = async () => ({ wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 3 }] });`, [`${AV}/classic/page.shared`]: "export const onTouched = () => {};", [`${AV}/view.shared`]: "export const failed = 0, picture = 0, toPrice = 0;", [`${AV}/tools/preview`]: "export const preview = () => null;", [`${AV}/tools/ownedPage`]: "export const ownedPage = 0;",
    "ui": `${EL} const button = () => ({ el: el(), set() {} });`, "ui/flow.shared": `${EL} const chip = (o) => { it.chips[o.label] = o.onPress; return { el: el() }; }, noMatch = el, skeleton = el;`, "ui/forms.shared": `${EL} const searchField = () => ({ el: el() });`, "ui/float.shared": `${EL} const select = () => ({ el: el() });`, "ui/list.shared": `${EL} const list = () => ({ el: el(), items() {}, refresh() {} });` } });
  const desk = makeDesk(life, 5, (text) => said.push(text)); await desk.load(); desk.recent.push(hat(2), hat(3), hat(4, 99)); pane(life, desk);
  for (const id of [2, 3, 4]) it.chips[`Hat ${id}`]();
  assert.equal(said[0], ""); assert.match(said[1], /Hat 3: .+Take something off/); assert.match(said[2], /Hat 4: /); assert.doesNotMatch(said[2], /Take something off/);
  desk.recent.push({ ...hat(6, 99), name: "Hat 3" }); desk.changed(); it.chips["Hat 3"](); assert.match(said[3], /Hat 3: this kind/, "another item of the same name was left out for want of room");
});

test("Advanced: a press while another one is saved waits its turn, and a layer moved twice ends where it was put", async () => {
  const item = (id, type = 8, order) => ({ id, name: `n${id}`, assetType: { id: type, name: "x" }, ...(order ? { meta: { version: 1, order } } : {}) }), adv = globalThis.adv = { now: { type: "R15", assets: [item(1), item(2), item(3, 65, 10), item(4, 65, 11), item(5, 65, 12)], colors: null, scales: null }, press: {}, running: 0, most: 0, did: 0 };
  const { advanced } = await load(`${AV}/classic/advancedPanel.shared.ts`, { stub: { [`${AV}/api/avatar.shared`]: `export * from "./${AV}/look/plan"; export * from "./${AV}/look/diff"; export const onWorn = () => {}, wornNow = async () => adv.now, getRules = async () => ({});`, [`${AV}/api/items.shared`]: "export const findPasted = 0;", [`${AV}/classic/page.shared`]: "export const onTouched = () => {}, redraw = () => {};", [`${AV}/view.shared`]: "export const failed = 0;",
    [`${AV}/ask.shared`]: `export const askAndWear = 0, toneOf = () => "bad", wearNow = async (_, edit) => { adv.most = Math.max(adv.most, ++adv.running); await new Promise((go) => setTimeout(go, 5)); const look = edit(adv.now); adv.running--; adv.did++; if (look.error) return { state: "refused", text: look.error, look: null }; adv.now = look; return { state: "done", text: "Done", look }; };`,
    "ui": `${EL} const button = (o) => { adv.press[o.label] = o.onPress; return { el: el(), set() {} }; }, iconButton = button;`, "ui/flow.shared": `${EL} const collapse = 0, emptyState = el, segments = 0, skeleton = el, swap = async (box, next) => { box.replaceChildren(next); };`, "ui/forms.shared": `${EL} const slider = 0, textField = () => ({ el: el() });`, "ui/list.shared": "export const sortable = (_, o) => { adv.move = o.onMove; };", "ui/toast.shared": "export const toast = 0;" } });
  advanced({ signal: new AbortController().signal }, () => {}); await later(5);
  adv.press["Take off n1"](); adv.press["Take off n2"](); adv.move(0, 1); adv.move(1, 2); for (let i = 0; i < 400 && adv.did < 4; i++) await later(5); // the outermost one stands first: two places further in
  assert.deepEqual(adv.now.assets.sort((a, b) => a.meta.order - b.meta.order).map((a) => a.id), [5, 3, 4]); assert.equal(adv.most, 1);
});

test("the press that closes the profile's menu does not wait for the next menu", async (t) => {
  const m = await load(null, { code: `export { start } from "./${AV}/profile/viewOutfits.feature"; export { find } from "./core/dom";`, stub: { "ui": `${EL} const button = () => ({ el: el() }), mount = () => ({ box: el() }), enter = async () => {}, oops = () => {}, real = () => true;`, "ui/window.shared": "export const openDialog = 0;", [`${AV}/public`]: "export const outfitsPanel = 0;", "features/profile/public": "export const openCopy = 0;" } });
  const dots = el("button", { id: "user-profile-header-contextual-menu-button" }), life = new AbortController(), on = {}; page.body.append(dots); t.after(() => life.abort());
  void m.start({ page: { id: 42 }, signal: life.signal, get: () => false, on: (_, type, run) => { on[type] = run; }, undo() {}, watch() {}, find: (sel, ms = 1e5) => m.find(sel, ms / 50, life.signal) }); // fifty times as fast
  const press = (target) => { on.pointerdown?.({ target }); on.click({ target }); }, lines = async () => { const menu = el("div", { role: "menu" }, el("div", {}, el("a", { role: "menuitem" }))); page.body.append(menu); await later(60); menu.remove(); return menu.querySelectorAll("[data-rx=vo-item]").length; };
  press(dots); await later(100); assert.equal(await lines(), 1, "five seconds late");
  press(dots); press(page.body); assert.equal(await lines(), 0, "another menu");
});
