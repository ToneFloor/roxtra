// A row of your own private server while two readings of it run at once: the page and Roblox are stand-ins, the row is the real one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, later, load } from "../kit.mjs";
fakeChrome(); fakePage("https://www.roblox.com/games/5/x");
Object.defineProperties(HTMLElement.prototype, {
  id: { set(v) { this.setAttribute("id", v); } },
  classList: { get: () => ({ toggle() {}, add() {} }) },
  replaceChildren: { value(...l) { for (const k of [...this.children]) k.remove(); this.kids = []; this.append(...l); } },
});
const EL = "const el = (...kids) => { const e = document.createElement('div'); e.append(...kids); return e; };", control = "{ el: el(), input: el(), set() {} }";
const { block, settingsReady } = await load(null, { code: `export { block } from "./features/servers/private/block"; export { settingsReady } from "./core/settings/store";`, stub: {
  "core/net": "export const viewer = () => 7, batch = () => async () => null, sleep = async () => {}, whoIs = sleep, read = (_, url, o) => new Promise((ok, no) => T.reads.push({ good: (raw) => ok(o.parse(raw)), lost: () => no(Object.assign(new Error('busy'), { status: 429 })) }));",
  "ui": `${EL} export const mask = (e) => e, use = () => {}, button = (o) => { T.links?.push(o); return ${control}; }, iconButton = (o) => { T.buttons.push(o); return ${control}; };`,
  "ui/flow.shared": `${EL} export const avatar = () => el(), skeleton = avatar, emptyState = avatar, failed = avatar, badge = (t) => el(t), disclosure = () => { const e = el(); e.querySelector = () => el(); return { el: e }; };`,
  "ui/float.shared": "export const openMenu = (_, o) => { T.menu = o.items; };",
  "ui/forms.shared": `${EL} export const textField = () => (${control}), toggle = (o) => { T.toggles.push(o); return ${control}; };`,
  "ui/toast.shared": "export const toast = () => {}, copy = toast, undoable = toast;",
  "features/servers/public": "export const join = () => {};",
  "features/servers/game/card": "export const plain = () => true, arrange = (box, next) => box.replaceChildren(...next);",
  "features/servers/game/store.shared": "export const SAVED = { private: 'p' }, watchSaved = () => () => {}, readSaved = async (_, __, open) => open(globalThis.T.saved), changeSaved = async () => {}, gameName = () => '';",
  "features/servers/private/lists": "export const serversOf = async () => ({ complete: true, error: null, rows: [{ id: '9', ownerId: 7, name: 'Hangout', owner: 'me', playing: 0, max: 10, accessCode: globalThis.T.code ?? '' }] });",
  "features/servers/private/io": "export const change = async () => ({ state: 'done', text: '', server: null }), copyInvite = (_, now) => now.catch(() => {});",
} });
await settingsReady();
const raw = (active) => ({ id: 9, name: "Hangout", active, link: "L", game: { id: 1, name: "Obby", rootPlace: { id: 5 } }, permissions: { friendsAllowed: false }, subscription: { active: false, expired: false, price: 0 } });

// Breaks if: only the newest reading may write. The row then keeps what it knew from before, and nothing asks again.
test("after a change, Copy invite link starts a reading that fails: the row still ends with what Roblox says now, and once is enough", async () => {
  for (const order of ["row first", "copy first", "both good"]) {
    const T = globalThis.T = { reads: [], buttons: [], toggles: [], menu: [] }, owed = [];
    let near;
    const { el } = block({ signal: new AbortController().signal, get: (id) => id !== "servers.psFriends", again: (go) => go().catch(() => { owed.push(go); }), near: (_, run) => { near = run; return () => {}; }, watch() {}, undo() {} }, { placeId: 5, limited: async () => {} });
    const step = async (run) => { run(); await later(5); };
    await later(5); await step(near); await step(() => T.reads[0].good(raw(true)));
    assert.doesNotMatch(el.textContent, /Inactive/);
    await step(() => { void T.toggles[1].onChange(true); }); await step(() => T.reads[1].good(raw(true))); // read before the change
    T.buttons.find((b) => b.label === "More for this server").onPress();
    await step(() => T.menu.find((i) => i.label === "Copy invite link").onPress());
    assert.equal(T.reads.length, 4);
    const [row, copy] = T.reads.slice(2), now = () => row.good(raw(order === "both good")); // turned off elsewhere in between
    if (order === "row first") { await step(now); await step(copy.lost); }
    else { await step(order === "both good" ? () => copy.good(raw(false)) : copy.lost); await step(now); }
    assert.match(el.textContent, /Inactive/, order);
    assert.deepEqual([owed.length, T.reads.length], [0, 4], `${order}: nothing more is asked`);
  }
});

test("streamer mode covers servers: Join and Open are no links, which would show the private code while the pointer is on them", async () => { // breaks if: a row that is already drawn keeps its link
  const T = globalThis.T = { reads: [], buttons: [], toggles: [], links: [], code: "CODE-1", saved: { links: [{ placeId: 5, url: "https://www.roblox.com/games/5/x?privateServerLinkCode=CODE-2", name: "", at: 1 }] } };
  let draw;
  block({ signal: new AbortController().signal, get: () => true, again: async () => {}, near: () => () => {}, watch(_, run) { draw = run; }, undo() {} }, { placeId: 5, limited: async () => {} });
  await later(5);
  const last = (label) => T.links.filter((o) => o.label === label).at(-1);
  assert.match(last("Join").href, /CODE-1/); assert.match(last("Open").href, /CODE-2/);
  await chrome.storage.local.set({ "roxtra.settings": { "streamer.preset": "streaming" } }); await later(5); T.links = []; draw();
  for (const label of ["Join", "Open"]) { assert.equal(last(label).href, undefined, label); assert.equal(typeof last(label).onPress, "function", label); }
});
