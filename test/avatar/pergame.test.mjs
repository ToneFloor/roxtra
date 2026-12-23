// "Outfit for this game", closed while the outfit is on its way. Breaks if the game still starts after the user closed the question, or nothing says what the avatar wears now.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, later, load } from "../kit.mjs";

async function press({ close, state = "done" }) {
  fakeChrome();
  const page = fakePage("https://www.roblox.com/games/5/x"), said = globalThis.toasts = [], kit = globalThis.kit = { buttons: [] };
  let finish; globalThis.changing = new Promise((done) => { finish = done; });
  const m = await load(null, { code: `export * from "./features/avatar/timed/perGame.feature";`, stub: {
    "ui": `export const button = (o) => { kit.buttons.push(o); return { el: document.createElement("button"), set() {} }; };`,
    "ui/flow.shared": "export const skeleton = () => null;",
    "ui/toast.shared": "export const toast = (o) => toasts.push(o.text);",
    "ui/window.shared": "export const openDialog = (o) => { const d = { close: () => o.onClose() }; kit.close = d.close; return d; };",
    "features/games/public": `export const gameMeta = () => "nothing";`,
    "features/avatar/net": "export const whoIs = async () => 10, read = null;",
    "features/avatar/timed/store.shared": "export const readGames = async () => ({ 5: { default: 7 } }), watchGames = () => {};",
    "features/avatar/api/wearable.shared": `export const wearable = async () => ({ name: "Knight", note: "", look: {} });`,
    "features/avatar/api/avatar.shared": "export const preview = async () => ({ diff: { noop: false }, lines: [] }), change = (_c, _u, _e, o) => { kit.still = o.still; return changing; };",
  } });
  globalThis.HTMLElement.prototype.replaceChildren = function (...kids) { this.textContent = ""; this.append(...kids); };
  let clicked; const starts = [];
  await m.start({ signal: new AbortController().signal, undo() {}, on: (_t, _n, run) => { clicked = run; } });
  const play = page.el("button", {}); play.closest = (q) => (q.startsWith("[id") ? null : play); play.click = () => starts.push(1); page.body.append(play);
  clicked({ target: play, preventDefault() {}, stopImmediatePropagation() {} }); await later(20);
  kit.buttons.find((b) => b.label === "Wear it and play").onPress();
  if (close) kit.close();
  const goes = await kit.still?.();
  finish({ state, why: "The rest was refused." }); await later(20);
  return { starts: starts.length, said, goes };
}
test("closed while the outfit is on its way: the game does not start, and it says so", async () => {
  assert.deepEqual(await press({ close: true }), { starts: 0, said: [`You're wearing "Knight" now. The game was not started.`], goes: false });
  assert.deepEqual((await press({ close: true, state: "partly" })).said, ["Only part of the outfit is on. The rest was refused."]);
});
test("left open: the game starts", async () => assert.deepEqual(await press({ close: false }), { starts: 1, said: [], goes: true }));
