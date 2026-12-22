// Declining several trades while another tab changes this account. Breaks if both runs go on at once, or the window does not say why nothing happened.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

test("another tab is changing this account: no trade is read or declined, and the window says so", async () => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const asked = fakeRoblox(() => ({ status: 500 }));
  const { declineFlagged, who, windows, settingsReady } = await load(null, { code: `export { declineFlagged } from "./features/trades-money/trades/decline"; export { who } from "./features/trades-money/trades/store.shared"; export { windows } from "./ui/window.shared"; export { settingsReady } from "./core/settings/store";`, stub: {
    "ui": `export const button = () => ({ el: document.createElement("button"), set() {} });`,
    "ui/flow.shared": `export const progress = () => ({ el: document.createElement("i"), set() {} }), rollingNumber = progress, reorder = () => {};`,
    "ui/window.shared": `export const windows = []; export const openDialog = (o) => { windows.push(o); return { close() {} }; }; export const confirm = async () => true;`,
  } });
  await settingsReady(); await who({ signal: new AbortController().signal });
  const flagged = [{ seen: {}, decision: { tradeId: 5, userId: 2, userName: "Ann", reasons: [], notes: [] } }];
  await navigator.locks.request("roxtra-account@10", async () => {
    await declineFlagged({ signal: new AbortController().signal }, flagged, "inbound", { addLog: async () => {} }, () => {});
    await later(20);
  });
  assert.equal(asked.length, 0);
  assert.equal(windows[0].body[0].textContent, "Another list of changes is still running. Nothing was sent.");
});
