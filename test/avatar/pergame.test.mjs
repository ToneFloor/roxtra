// The question about the outfit for a game, closed while the outfit is on its way, and without an answer about the game. Breaks if the game still starts after the user closed the question, nothing says
// what the avatar wears now, or a lost answer starts the game in the wrong outfit or in none.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, later, load } from "../kit.mjs";

async function press({ close, state = "done", games = { default: 7 }, type = null, unseen }) {
  fakeChrome();
  const page = fakePage("https://www.roblox.com/games/5/x"), said = globalThis.toasts = [], kit = globalThis.kit = { buttons: [], games, type };
  let finish; globalThis.changing = new Promise((done) => { finish = done; });
  const m = await load(null, { code: `export * from "./features/avatar/timed/perGame.feature";`, stub: {
    "ui": `export const button = (o) => { kit.buttons.push(o); return { el: document.createElement("button"), set(v) { Object.assign(o, v); } }; };`,
    "ui/flow.shared": "export const skeleton = () => null;",
    "ui/toast.shared": "export const toast = (o) => toasts.push(o.text);",
    "ui/window.shared": "export const openDialog = (o) => { const d = { close: () => o.onClose() }; kit.close = d.close; return d; };",
    "features/games/public": `export const gameMeta = () => "#meta";`,
    "features/avatar/net": "export const whoIs = async () => 10, read = () => kit.type();",
    "features/avatar/timed/store.shared": "export const readGames = async () => ({ 5: kit.games }), watchGames = () => {};",
    "features/avatar/api/wearable.shared": `export const wearable = async () => ({ name: "Knight", note: "", look: {} });`,
    "features/avatar/api/avatar.shared": "export const preview = async () => ({ diff: { noop: false }, lines: [] }), change = (_c, _u, _e, o) => { kit.still = o.still; return changing; };",
  } });
  globalThis.HTMLElement.prototype.replaceChildren = function (...kids) { this.textContent = ""; this.append(...kids); };
  let clicked; const starts = [], meta = page.el("div", { id: "meta" }); meta.dataset = { universeId: "9" }; page.body.append(meta);
  await m.start({ signal: new AbortController().signal, undo() {}, on: (_t, _n, run) => { clicked = run; } });
  const play = page.el("button", {}); play.closest = (q) => (q.startsWith("[id") ? null : play); play.click = () => starts.push(1); page.body.append(play);
  clicked({ target: play, preventDefault() {}, stopImmediatePropagation() {} }); await later(20);
  kit.buttons.find((b) => b.kind === "primary").onPress();
  if (close) kit.close();
  const goes = await kit.still?.();
  finish({ state, why: "The rest was refused.", unseen }); await later(20);
  return { starts: starts.length, said, goes, ...(kit.still ? {} : { free: !kit.buttons.find((b) => b.kind !== "primary").disabled }) };
}
test("closed while the outfit is on its way: the game does not start, and it says so", async () => {
  const { said, ...rest } = await press({ close: true }); assert.deepEqual(rest, { starts: 0, goes: false }); assert.equal(said.length, 1); assert.match(said[0], /Knight/);
  const half = (await press({ close: true, state: "partly" })).said; assert.equal(half.length, 1); assert.match(half[0], /^Only part of "Knight" is on\. The rest was refused\./);
  assert.deepEqual((await press({ close: true, state: "partly", unseen: true })).said, ['"Knight": The rest was refused.'], "nobody could look: maybe all of it is on");
});
test("left open: the game starts", async () => assert.deepEqual(await press({ close: false }), { starts: 1, said: [], goes: true }));
test("Roblox does not say which body the game wants: the game does not start by itself, the user hears why and can play anyway", async () => {
  const no = (status) => async () => { throw Object.assign(new Error("no"), { status }); }, waits = { starts: 0, said: [], goes: undefined, free: true };
  assert.deepEqual(await press({ games: { R6: 7 }, type: no(429) }), waits); assert.deepEqual(await press({ games: { R6: 7, default: 8 }, type: no(0) }), waits, "not the outfit for any body either");
  assert.equal((await press({ games: { R6: 7 }, type: no(404) })).starts, 1, "a clear no: there is nothing to wear"); assert.equal((await press({ games: { R6: 7, default: 8 }, type: async () => "R6" })).starts, 1);
});
