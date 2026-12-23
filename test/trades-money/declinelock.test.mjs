// Declining several trades while another tab changes this account. Breaks if both runs go on at once, or the window does not say why nothing happened.
// Leaving the page meanwhile: breaks if the window stays on the next page, or goes without a word about what was done.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
import { v2 } from "./v2.mjs";

const STUB = {
    "ui": `export const button = () => ({ el: document.createElement("button"), set() {} });`,
    "ui/flow.shared": `export const progress = () => ({ el: document.createElement("i"), set() {} }), rollingNumber = progress, reorder = () => {};`,
    "ui/forms.shared": `export const checkbox = () => ({ el: document.createElement("i") });`,
    "ui/window.shared": `export const windows = []; export const openDialog = (o) => { windows.push(o); o.signal.addEventListener("abort", () => o.onClose()); queueMicrotask(() => windows.leave?.()); return { close() {} }; }; export const confirm = async (o) => { windows.asked++; windows.question = o; await windows.yes?.(); return true; };`,
    "ui/toast.shared": `export const said = []; export const toast = (o) => { said.push(o.text); };`,
  };
test("another tab is changing this account: no trade is read or declined, and the window says so", async () => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const asked = fakeRoblox(() => ({ status: 500 }));
  const { declineFlagged, who, visit, windows, said, settingsReady } = await load(null, { code: `export { declineFlagged } from "./features/trades-money/trades/decline"; export { who, visit } from "./features/trades-money/trades/store.shared"; export { windows } from "./ui/window.shared"; export { said } from "./ui/toast.shared"; export { settingsReady } from "./core/settings/store";`, stub: STUB });
  await settingsReady(); await who({ signal: new AbortController().signal });
  const flagged = [{ seen: {}, decision: { tradeId: 5, userId: 2, userName: "Ann", reasons: [], notes: [] } }];
  const none = "Another list of changes is still running. Nothing was sent.", life = Object.assign(new AbortController(), { get: () => true }); visit(life);
  const go = () => navigator.locks.request("roxtra-account@10", async () => { await declineFlagged(life, flagged, "inbound", { addLog: async () => {} }, () => {}); await later(20); });
  await go();
  assert.equal(asked.length, 0);
  assert.equal(windows[0].body[0].textContent, none);
  assert.deepEqual(said, []);
  windows.leave = () => life.abort(); await go();
  assert.deepEqual(said, [none], "its window went with the page: a message says it");
});
// Breaks if a trade is declined after that was switched off in another tab, or if nothing says why the run ended.
test("declining is switched off: before the press, after the yes, between two trades, and while Roblox is asked who is logged in", async () => {
  const on = { "trades.rules": true, "trades.live": true }, c = fakeChrome({ local: { "roxtra.settings": on } }), page = fakePage("https://www.roblox.com/trades"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const { declineFlagged, who, visit, windows, setting, settingsReady } = await load(null, { code: `export { declineFlagged } from "./features/trades-money/trades/decline"; export { who, visit } from "./features/trades-money/trades/store.shared"; export { windows } from "./ui/window.shared"; export { setting, settingsReady } from "./core/settings/store";`, stub: STUB });
  const side = (id) => ({ user: { id, name: `p${id}`, displayName: "" }, robux: 0, userAssets: [{ id: `${id}`, assetId: 1, name: "A" }], bundles: [] }), trade = (id) => ({ id, status: "Open", offers: [side(10), side(20 + id)] });
  let login; const asked = fakeRoblox(async (q) => q.method === "POST" ? {} : q.url.endsWith("/authenticated") ? (await login?.(), { json: { id: 10, name: "me", displayName: "me" } }) : { json: v2(trade(Number(q.url.split("/").pop()))) });
  await settingsReady(); const life = new AbortController(); await who(life); visit(life);
  const set = (now) => c.storage.local.set({ "roxtra.settings": { ...on, ...now } }), agreed = (id) => ({ seen: trade(id), decision: { tradeId: id, userId: 20 + id, userName: "Ann", reasons: [], notes: [] } });
  /** [questions, declines sent, what the window says] */
  const run = async (o = {}) => {
    await set({}); asked.length = windows.length = windows.asked = 0; windows.yes = o.yes; login = o.login; await o.before?.();
    await declineFlagged({ signal: life.signal, get: setting }, [agreed(5), agreed(6)], "inbound", { addLog: async () => o.log?.() }, () => {});
    return [windows.asked, asked.filter((q) => q.method === "POST").length, [windows[0].body].flat()[0].textContent];
  };
  const off = "\"Decline or cancel flagged trades\" was switched off.", live = () => set({ "trades.live": false }), rules = () => set({ "trades.rules": false });
  assert.deepEqual(await run(), [1, 2, "Declined 2 trades."]);
  assert.deepEqual(await run({ before: live }), [0, 0, off]);
  assert.deepEqual(await run({ yes: rules }), [1, 0, off]);
  assert.deepEqual(await run({ log: live }), [1, 1, `Declined 1 trade. ${off} 1 trade not touched.`]);
  assert.deepEqual(await run({ login: rules }), [1, 0, `Declined 0 trades. ${off} 2 trades not touched.`]);
});
// Breaks if a trade that somebody took back stays on offer until the page is loaded again, if one that only couldn't be read is called closed or taken off the list, or
// if the question shows a result without what it is counted by and how old that is.
test("after a run the closed trade is off the list, the unread one stays; the question says by what it was judged", async () => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const { declineFlagged, who, visit, values, windows, settingsReady } = await load(null, { code: `export { declineFlagged } from "./features/trades-money/trades/decline"; export { who, visit, values } from "./features/trades-money/trades/store.shared"; export { windows } from "./ui/window.shared"; export { settingsReady } from "./core/settings/store";`, stub: STUB });
  const side = (id, robux = 0) => ({ user: { id, name: `p${id}`, displayName: "" }, robux, userAssets: [{ id: `${id}`, assetId: 1, name: "A" }], bundles: [] }), trade = (id, status = "Open") => ({ id, status, offers: [side(10), side(20 + id, 500)] });
  fakeRoblox((q) => { const id = Number(q.url.split("/").pop()); return q.method === "POST" ? {} : q.url.endsWith("/authenticated") ? { json: { id: 10, name: "me", displayName: "me" } } : id === 6 ? { status: 400 } : { json: v2(trade(id, id === 5 ? "Declined" : "Open")) }; });
  await settingsReady(); const life = Object.assign(new AbortController(), { get: (s) => s === "trades.valueBasis" ? "value" : true }), off = []; await who(life); visit(life);
  const agreed = (id, delta) => ({ seen: trade(id), decision: { tradeId: id, userId: 20 + id, userName: "Ann", reasons: [], notes: [], delta, percent: null } });
  const go = async (...list) => { windows.length = off.length = 0; await declineFlagged(life, list, "inbound", { addLog: async () => {} }, (id) => off.push(id)); return windows.question.body.flat().map((x) => x?.textContent ?? "").join(" "); };
  Object.assign(values, { state: "ok", at: Date.now() - 5 * 60_000 }); const said = await go(agreed(5, -600), agreed(6, null), agreed(7, null));
  assert.deepEqual(off, [5, 7]); assert.equal(windows[0].body[0].textContent, "Declined 1 trade. 1 trade left alone because it changed or closed. 1 trade couldn't be read again, so it was left alone.");
  assert.match(said, /Judged on Rolimons Value, or RAP where there is none, Robux after Roblox's 30% fee\. Values from Rolimons, updated 5m ago\./);
  assert.doesNotMatch(await go(agreed(7, null)), /Judged|Rolimons/, "flagged by a list of people: no value had a say");
  values.state = "failed"; assert.match(await go(agreed(7, -600)), /Judged on RAP, Robux/);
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
