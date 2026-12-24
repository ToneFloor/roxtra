// The result inside Roblox's "are you sure?" while nothing else of ours has read the page. The look and the real window: window.browser.mjs.
// Breaks if a trade that Roblox shows ends as "Not checked" though a reading of the list would have found it, or if the list is read in a circle.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
import { nodePage } from "./tradespage.mjs";
import { v2 } from "./v2.mjs";

const me = { id: 10, name: "me", displayName: "me" }, item = (assetId, recentAveragePrice) => ({ id: assetId, assetId, name: "x", serialNumber: null, recentAveragePrice });
const deal = (id) => ({ id, status: "Open", created: "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: [item(1, 1000)], bundles: [], robux: 0 }, { user: { id: 20 + id, name: `bob${id}`, displayName: `Bob ${id}` }, userAssets: [item(2, 1000)], bundles: [], robux: 0 }] });
const upTo = (n, from = 1) => Array.from({ length: n - from + 1 }, (_, i) => from + i);

/** `pages`: our answers for Inbound, page by page. `rows`: what Roblox shows. The feature starts when the first trade stands there. */
async function open({ pages, rows, how }) {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), { prototype: P } = Element;
  Object.defineProperty(P, "dataset", { configurable: true, get: () => ({}) }); P.replaceChildren = function (...k) { this.textContent = ""; this.append(...k.filter(Boolean)); }; P.before = function (k) { this.insertAdjacentElement("beforebegin", k); };
  const roblox = nodePage(page, { get Inbound() { return rows.map(deal); } }, how), asked = fakeRoblox((q) => {
    if (q.url.endsWith("/authenticated")) return { json: me };
    if (!/v1\/trades/.test(q.url)) return { json: v2(deal(Number(q.url.split("/").at(-1)))) };
    const n = Number(/cursor=(\d+)/.exec(q.url)?.[1] ?? 0); return { json: { data: pages[n].map((id) => ({ id, user: deal(id).offers[1].user, created: deal(id).created, status: "Open" })), nextPageCursor: pages[n + 1] ? String(n + 1) : null } }; });
  const { start } = await load("features/trades-money/trades/confirm.feature.ts", { stub: { ui: `export const enter = () => {}, mask = (e) => e, mount = (host) => ({ box: host });` } });
  let box; const signal = new AbortController().signal, begin = () => start({ signal, page: { name: "trades" }, get: (id) => (id === "trades.fairBand" ? 5 : false), after: (ms, run) => { const id = setTimeout(run, ms); return () => clearTimeout(id); }, each: (_, run) => { box = run; }, on: (to, type, run) => to.addEventListener(type, run), watch() {}, undo() {} });
  /** Accept on the open trade: what the box ends with. */
  const accept = async () => {
    document.querySelector(".trade-buttons").children[0].dispatchEvent(new Event("click")); const d = document.querySelector(".foundation-web-dialog-content"); box(d.querySelector(".gap-x-small").children[1]);
    for (let i = 0; i < 100 && /Checking/.test(d.textContent); i++) await later(20); const words = /This trade is fair|Not checked/.exec(d.textContent)?.[0]; d.remove(); return words;
  };
  return { roblox, begin, accept, lists: () => asked.filter((q) => /v1\/trades\/Inbound/.test(q.url)).length };
}

test("on a phone, where the tabs are gone before we start", async () => {
  const { roblox, begin, accept } = await open({ pages: [[1]], rows: [1], how: { phone: true } }); roblox.open(roblox.rows()[0]); begin(); assert.equal(await accept(), "This trade is fair");
});
test("a trade that came after our reading", async () => {
  const pages = [[1]], rows = [1], { roblox, begin, accept, lists } = await open({ pages, rows }); begin(); assert.deepEqual([await accept(), await accept(), lists()], ["This trade is fair", "This trade is fair", 1]);
  pages[0] = [3, 1]; rows.unshift(3); roblox.press(0); assert.deepEqual([await accept(), lists()], ["This trade is fair", 2]);
});
test("a trade on the list's next page; one that is nowhere ends the search", async () => {
  const pages = [upTo(25), upTo(50, 26), upTo(75, 51), upTo(100, 76), upTo(125, 101)], rows = [30], { roblox, begin, accept, lists } = await open({ pages, rows }); begin(); assert.deepEqual([await accept(), lists()], ["This trade is fair", 2]);
  rows[0] = 200; roblox.press(0); assert.equal(await accept(), "Not checked"); assert.ok(lists() <= 5, `${lists()} readings`);
});
