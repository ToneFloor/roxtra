// Declining several trades while another tab changes this account. Breaks if both runs go on at once, or the window does not say why nothing happened.
// Leaving the page meanwhile: breaks if the window stays on the next page, or goes without a word about what was done.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

const STUB = {
    "ui": `export const button = () => ({ el: document.createElement("button"), set() {} });`,
    "ui/flow.shared": `export const progress = () => ({ el: document.createElement("i"), set() {} }), rollingNumber = progress, reorder = () => {};`,
    "ui/forms.shared": `export const checkbox = () => ({ el: document.createElement("i") });`,
    "ui/window.shared": `export const windows = []; export const openDialog = (o) => { windows.push(o); o.signal.addEventListener("abort", () => o.onClose()); queueMicrotask(() => windows.leave?.()); return { close() {} }; }; export const confirm = async () => true;`,
    "ui/toast.shared": `export const said = []; export const toast = (o) => { said.push(o.text); };`,
  };
test("another tab is changing this account: no trade is read or declined, and the window says so", async () => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const asked = fakeRoblox(() => ({ status: 500 }));
  const { declineFlagged, who, visit, windows, said, settingsReady } = await load(null, { code: `export { declineFlagged } from "./features/trades-money/trades/decline"; export { who, visit } from "./features/trades-money/trades/store.shared"; export { windows } from "./ui/window.shared"; export { said } from "./ui/toast.shared"; export { settingsReady } from "./core/settings/store";`, stub: STUB });
  await settingsReady(); await who({ signal: new AbortController().signal });
  const flagged = [{ seen: {}, decision: { tradeId: 5, userId: 2, userName: "Ann", reasons: [], notes: [] } }];
  const none = "Another list of changes is still running. Nothing was sent.", life = new AbortController(); visit(life);
  const go = () => navigator.locks.request("roxtra-account@10", async () => { await declineFlagged(life, flagged, "inbound", { addLog: async () => {} }, () => {}); await later(20); });
  await go();
  assert.equal(asked.length, 0);
  assert.equal(windows[0].body[0].textContent, none);
  assert.deepEqual(said, []);
  windows.leave = () => life.abort(); await go();
  assert.deepEqual(said, [none], "its window went with the page: a message says it");
});
// Breaks if it says "Roblox refused": Roblox was never asked.
test("Trade insights closed right after Block: nothing was sent, and it says so", async () => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const { blockTrader, who, visit, said, settingsReady } = await load(null, { code: `export { blockTrader } from "./features/trades-money/trades/decline"; export { who, visit } from "./features/trades-money/trades/store.shared"; export { said } from "./ui/toast.shared"; export { settingsReady } from "./core/settings/store";`, stub: STUB });
  await settingsReady(); const life = new AbortController(); let blocking = false;
  const asked = fakeRoblox((q) => { if (/batch-check/.test(q.url)) { blocking = true; return { json: { users: [] } }; } if (blocking && q.url.endsWith("/authenticated")) life.abort(); return { json: { id: 10, name: "me", displayName: "me" } }; });
  await who({ signal: new AbortController().signal }); visit(life);
  const side = (id, name) => ({ user: { id, name, displayName: name }, robux: 0, userAssets: [], bundles: [] });
  await blockTrader({ signal: life.signal, get: () => true }, { id: 5, list: "Inbound", user: { id: 20, name: "bob" }, detail: { id: 5, status: "Open", offers: [side(10, "me"), side(20, "bob")] } }, null, null, () => {});
  assert.deepEqual([said, asked.filter((q) => /block-user/.test(q.url)).length], [["Stopped. Nothing was sent."], 0]);
});
