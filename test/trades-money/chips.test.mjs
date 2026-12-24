// The results on Roblox's trade rows and on the opened trade, and Trade insights after answers that were lost. The page is Roblox's (tradespage.mjs); the kit is a stand-in that only keeps the words.
// Breaks if: a row gets the result of another trade, a list, its next page or a trade that failed for a moment stays without results until a press on a tab or a reload, a clear no is asked
// again, or rows nobody can explain are asked about in a circle.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
import { DE, EN, nodePage } from "./tradespage.mjs";
import { v2 } from "./v2.mjs";

const KIT = `const el = (...kids) => { const e = document.createElement("div"); e.append(...kids.flat(9).filter((k) => k)); return e; }; export `;
const stub = { ui: `${KIT} const enter = () => {}, pageCss = () => {}, tip = (e) => e, icon = () => el(), mask = tip, real = () => true, button = (o) => ({ el: el(o.label), set() {} });`,
  "ui/flow.shared": `${KIT} const badge = el, failed = el, collapse = el, emptyState = () => el(), noMatch = emptyState, skeleton = emptyState, reorder = (_, go) => go(), tabs = (o) => ({ el: el(o.panel(o.value)) });`,
  "ui/float.shared": "export const openPopover = 0, select = 0;", "ui/forms.shared": `${KIT} const searchField = () => ({ el: el() });`, "ui/window.shared": `${KIT} const openDialog = (o) => el(o.body);`, ...Object.fromEntries(["completed", "decline", "peek", "rulesView"].map((f) => [`features/trades-money/trades/${f}`, ""])) /* loaded when they are first needed */ };
const me = { id: 10, name: "me", displayName: "me" }, item = (assetId, recentAveragePrice) => ({ id: assetId, assetId, name: "x", serialNumber: null, recentAveragePrice }), partner = {}, robux = {}, made = {}, who = (id, n = partner[id] ?? id) => ({ id: 20 + n, name: `bob${n}`, displayName: `Bob ${n}` });
const deal = (id) => ({ id, status: "Open", created: made[id] ?? "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: [item(1, 100)], bundles: [], robux: 0 }, { user: who(id), userAssets: [item(2, 200)], bundles: [], robux: robux[id] ?? 0 }] });


/** `pages`: the trades of each page of Roblox's answer for the first tab, `sent` for the second. `rows`: what the page shows, when that isn't the same. `lost(url)`: this answer doesn't come
 *  (`status`: or is a no). `age`: ms since the page was loaded. `panel`: Trade insights instead of the rows. */
async function open(t, { pages, sent = [], rows, lost = () => false, status = 503, panel, on = [], how = {}, age = 0 }) {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), { prototype: P } = Element; let life = new AbortController();
  Object.defineProperty(P, "dataset", { configurable: true, get() { return Object.fromEntries([...this.attrs].map(([k, v]) => [k.replace(/^data-/, ""), v])); } }); // enough to read a chip's
  P.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); }; P.insertBefore = function (k) { this.append(k); }; P.getBoundingClientRect = () => ({ bottom: 0 });
  globalThis.getComputedStyle = (e) => ({ display: "block", flexDirection: "row", flexWrap: "nowrap" }); t.after(() => { delete P.getBoundingClientRect; delete globalThis.getComputedStyle; });
  const { start, openInsights } = await load("", { code: `${panel ? "" : 'export { start } from "./features/trades-money/trades/native.feature";'} export { openInsights } from "./features/trades-money/trades/insights";`, stub });
  Object.defineProperty(performance, "timeOrigin", { configurable: true, value: Date.now() - age }); t.after(() => { delete performance.timeOrigin; });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() }); t.after(() => life.abort());
  const world = { get Inbound() { return (rows ?? pages.flat()).map(deal); }, get Outbound() { return sent.map(deal); } }, roblox = panel ? null : nodePage(page, world, { ...how, get wait() { return how.wait ?? 0; } });
  const asked = fakeRoblox(async (q) => { const no = await lost(q.url); if (no) return { status: no === true ? status : no };
    if (q.url.endsWith("/authenticated")) return { json: me };
    if (/catalog/.test(q.url)) return { json: { data: [{ id: 2, itemType: "Asset", collectibleItemId: "abcdefgh-2" }] } }; if (/resale-data/.test(q.url)) return { json: { priceDataPoints: [] } };
    const list = (ids, next = null) => ({ json: { data: ids.map((id) => ({ id, user: who(id), created: deal(id).created, status: "Open" })), nextPageCursor: next } });
    if (/Outbound/.test(q.url)) return list(sent);
    if (!/Inbound/.test(q.url)) return { json: v2(deal(Number(q.url.split("/").at(-1)))) };
    const n = Number(/cursor=(\d+)/.exec(q.url)?.[1] ?? 0); return list(pages[n], pages[n + 1] ? String(n + 1) : null); });
  chrome.runtime.sendMessage = async ({ data }) => ({ ok: true, value: { ok: true, fetchedAt: 1000, stale: false, rows: Object.fromEntries(data.ids.map((id) => [id, ["n", "", 100, 100, 100, 1, 1, -1, -1, -1, 1]])) } });
  const all = () => roblox?.rows() ?? [], pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); for (const r of all()) page.scrollTo(r); await new Promise(setImmediate); } };
  const ctx = { signal: life.signal, page: { name: "trades" }, hit: null, get: (id) => id === "trades.fairBand" ? 5 : id === "trades.level" ? "advanced" : on.includes(id), after: (ms, run) => { const id = setTimeout(run, ms); return () => clearTimeout(id); }, each: (sel, run) => { document.querySelectorAll(sel).forEach((e) => run(e)); }, on: (to, type, run) => { (to === globalThis ? document : to).addEventListener?.(type, run); }, watch() {}, undo(run) { life.signal.addEventListener("abort", run); } };
  const started = panel ? openInsights(ctx) : start(ctx); await pass(1000); await started;
  const chipIn = (r) => r.querySelector("[data-rx-tn=chip]");
  /** The setting goes off, and on again after `ms`. */
  const again = async (ms = 0) => { life.abort(); await pass(ms); life = new AbortController(); ctx.signal = life.signal; start(ctx); await pass(1000); };
  return { page, again, panel: started, roblox, pass, words: () => started.textContent, asked: (what) => asked.filter((q) => what.test(q.url)).length, press: (n) => roblox.chips()[n].dispatchEvent(new Event("click")),
    box: () => document.querySelector("[data-rx-tn=res]"), lines: () => document.querySelectorAll("[data-rx-tn=item]").length, of: () => all().map((r) => chipIn(r)?.getAttribute("data-trade") ?? null), chips: () => all().filter(chipIn).length, known: () => all().filter((r) => r.getAttribute("data-rx-trade")).length };
}
/** This trade is with the partner of that one: { 11: 1 }. */
const same = (t, o) => { Object.assign(partner, o); t.after(() => { for (const id of Object.keys(o)) delete partner[id]; }); };

test("a list that failed twice is asked for again when the user comes back to the tab", async (t) => {
  let up = false; const { page, pass, asked, chips } = await open(t, { pages: [[1]], lost: (url) => !up && /Inbound/.test(url) });
  await pass(100_000); const n = asked(/Inbound/); await pass(200_000); assert.equal(asked(/Inbound/), n, "it doesn't go on by itself"); assert.equal(chips(), 0);
  up = true; page.show(false); page.show(true); await pass(5000); assert.equal(chips(), 1);
});
test("so is one that fails again after that", async (t) => {
  let up = false; const { page, pass, chips } = await open(t, { pages: [[1]], lost: (url) => !up && /Inbound/.test(url) });
  await pass(100_000); page.show(false); page.show(true); await pass(100_000); up = true; page.show(false); page.show(true); await pass(5000); assert.equal(chips(), 1);
});
test("a next page that failed is asked for once more by itself", async (t) => {
  let up = false; const { pass, chips } = await open(t, { pages: [[1], [2]], lost: (url) => !up && /cursor=1/.test(url) });
  await pass(10_000); assert.equal(chips(), 1); up = true; await pass(90_000); assert.equal(chips(), 2);
});
// Breaks if a long list has results on its first pages only, or if the reading never ends. Where it ends is a free choice: a few hundred trades.
test("the list is read on as the user scrolls, but not for ever", async (t) => {
  const { pass, asked, known, roblox } = await open(t, { pages: Array.from({ length: 44 }, (_, p) => Array.from({ length: 25 }, (_, i) => p * 25 + i + 1)), lost: () => false });
  await pass(2000); assert.deepEqual([asked(/Inbound/), known()], [1, 25], "no page before the user scrolls to it"); for (let i = 0; i < 43; i++) { roblox.scroll(); await pass(1000); }
  const n = asked(/Inbound/); assert.ok(n >= 12 && n <= 40, `${n} pages`); assert.equal(known(), n * 25); await pass(100_000); assert.ok(asked(/Inbound/) <= n + 4, "it has ended");
});
test("a trade that couldn't be read for a moment gets its result by itself", async (t) => {
  let up = false; const { pass, chips } = await open(t, { pages: [[1]], lost: (url) => !up && /trades\/1$/.test(url) });
  await pass(13_000); assert.equal(chips(), 0); up = true; await pass(20_000); assert.equal(chips(), 1);
});
test("a clear no about a trade is asked once", async (t) => {
  const { pass, asked } = await open(t, { pages: [[1]], lost: (url) => /trades\/1$/.test(url), status: 400 }); await pass(120_000); assert.equal(asked(/trades\/1$/), 1);
});
test("one that stays lost is asked for a few times, then when the user is back", async (t) => {
  let up = false; const { page, pass, asked, chips } = await open(t, { pages: [[1]], lost: (url) => !up && /trades\/1$/.test(url) });
  await pass(120_000); const n = asked(/trades\/1$/); await pass(300_000); assert.equal(asked(/trades\/1$/), n); assert.ok(n <= 9, `${n} requests`); // three tries, each of three requests
  up = true; page.show(false); page.show(true); await pass(5000); assert.equal(chips(), 1);
});
// Breaks if a trade that got no answer stays "Unavailable" for as long as Trade insights is open, or one Roblox said no about is asked for at every return.
test("Trade insights: a trade that stayed lost is asked for again when the user is back, a clear no is not", async (t) => {
  let up = false; const { page, pass, asked, words } = await open(t, { panel: true, pages: [[1, 2, 3, 4, 5]], lost: (url) => /trades\/5$/.test(url) ? 400 : !up && /trades\/\d$/.test(url) }), count = (word) => words().split(word).length - 1;
  await pass(60_000); const n = asked(/trades\/\d$/); await pass(120_000); assert.deepEqual([count("Unavailable"), asked(/trades\/\d$/)], [5, n], "it doesn't go on by itself");
  up = true; page.leave(); page.come(); await pass(5000); assert.deepEqual([count("Win"), count("Unavailable"), asked(/trades\/5$/)], [4, 1, 1], words());
});
// Breaks if an open panel goes on calling an item safe that the newest Rolimons table calls projected, or if that costs the sales once more.
test("Trade insights: a newer table changes the warning and the risk of a scored trade", async (t) => {
  let flag = -1; globalThis.Node = Object; const { page, pass, asked, words, panel } = await open(t, { panel: true, on: ["trades.risk", "trades.rolimons", "trades.pills"], pages: [[1]], lost: () => false });
  chrome.runtime.sendMessage = async ({ data }) => ({ ok: true, value: { ok: true, fetchedAt: Date.now(), stale: false, rows: Object.fromEntries(data.ids.map((id) => [id, ["n", "", 100, 100, 100, 1, 1, id === 2 ? flag : -1, -1, -1, 1]])) } });
  await pass(3000); panel.querySelector("[data-trade]").querySelector("button").dispatchEvent(new Event("click")); await pass(5000);
  assert.match(words(), /Not enough sales data/); assert.doesNotMatch(words(), /rojected/); const n = asked(/resale-data/); assert.equal(n, 1);
  flag = 1; page.leave(); t.mock.timers.tick(700_000); page.come(); await pass(5000);
  assert.match(words(), /Projected item/); assert.match(words(), /Extreme/); assert.equal(asked(/resale-data/), n);
});
// Breaks if a row is found by its words, or if two trades with one partner change places.
for (const [lang, words] of [["English", EN], ["German", DE]]) test(`each row its own trade, also two with one partner: ${lang}`, async (t) => {
  same(t, { 3: 1 }); const { pass, of, asked } = await open(t, { pages: [[1, 2, 3]], how: { words } }); await pass(5000); assert.deepEqual([of(), asked(/Inbound/)], [["1", "2", "3"], 1]);
});
// Breaks if rows that no reading explains are asked about again and again: the trade was closed elsewhere right after Roblox had read its list.
test("a row that our list never has costs one more reading, for a visit and for each press", async (t) => {
  const { pass, asked, of, press } = await open(t, { pages: [[1, 2]], rows: [1, 7, 2] }), n = [];
  for (let i = 0; i < 4; i++) { if (i) press(0); await pass(700_000); n.push(asked(/Inbound/)); }
  assert.deepEqual([n, of()], [[2, 4, 6, 8], ["1", null, "2"]]);
});
test("new rows that nobody can explain, while the user scrolls: at most one reading in ten seconds", async (t) => {
  const rows = Array.from({ length: 25 }, (_, i) => i + 1), { pass, asked, roblox } = await open(t, { pages: [rows.slice()], rows }), n = asked(/Inbound/);
  for (let i = 0; i < 20; i++) { rows.push(100 + i); roblox.scroll(); await pass(1000); } const m = asked(/Inbound/) - n; assert.ok(m >= 1 && m <= 2, `${m} in 20 s`); // Roblox limits us
});
test("a trade that Roblox takes away costs no reading, and the others stay what they are", async (t) => {
  same(t, { 1: 3, 3: 3 }); const { pass, asked, of, roblox } = await open(t, { pages: [[1, 2, 3]] }); await pass(5000); const n = asked(/Inbound/);
  roblox.take(1); await pass(30_000); assert.deepEqual([of(), asked(/Inbound/)], [["2", "3"], n]);
});
// Breaks if our quiet read on the way back gives a row that still stands the result of a newer trade with the same partner, or takes the right one away.
for (const [what, then] of [["replaced", [11, 2]], ["joined", [11, 1, 2]]]) test(`a trade ${what} by one with the same partner while the user was away moves no result`, async (t) => {
  same(t, { 11: 1 }); const pages = [[1, 2]], { page, pass, of, asked, press } = await open(t, { pages }); await pass(5000); assert.deepEqual(of(), ["1", "2"]); const n = asked(/Inbound/);
  pages[0] = then; page.leave(); await pass(70_000); page.come(); await pass(40_000); assert.deepEqual([of(), asked(/Inbound/)], [["1", "2"], n + 1]);
  press(0); await pass(5000); assert.deepEqual([of(), asked(/Inbound/)], [then.map(String), n + 2]);
});
// Breaks if a list that came late gives an old row the trade that took the place of its own: same partner, same place, and nothing else to tell them apart.
test("a trade that was made after the rows were drawn is none of them", async (t) => {
  same(t, { 11: 1 }); let up = false; const pages = [[1, 2]], rows = [1, 2], { page, pass, of } = await open(t, { pages, rows, lost: (url) => !up && /Inbound/.test(url) });
  t.after(() => { delete made[11]; }); await pass(100_000); made[11] = new Date(Date.now()).toISOString(); pages[0] = [11, 2]; up = true; page.show(false); page.show(true); await pass(5000); assert.deepEqual(of(), [null, "2"]);
});
// The page was open for a while before we came: a background tab, or the setting was off until now.
test("nor one that was made before we came to an open page", async (t) => {
  same(t, { 11: 1 }); made[11] = new Date(Date.now() - 600_000).toISOString(); t.after(() => { delete made[11]; });
  const { pass, of } = await open(t, { pages: [[11, 2]], rows: [1, 2], age: 3_600_000 }); await pass(5000); assert.deepEqual(of(), [null, "2"]);
});
test("rows that come after us are from now, however long the page is open", async (t) => {
  made[1] = new Date(Date.now() - 600_000).toISOString(); t.after(() => { delete made[1]; });
  const { pass, of } = await open(t, { pages: [[1, 2]], how: { wait: 5000 }, age: 3_600_000, lost: (url) => /Inbound/.test(url) && new Promise((r) => setTimeout(r, 20_000, false)) }); await pass(40_000); assert.deepEqual(of(), ["1", "2"]);
});
// Breaks if switching off and on forgets when the rows were read: a wrong mark, or none on a row that a press brought.
test("off and on again: a trade made since the last press is no row, one from before it is", async (t) => {
  same(t, { 11: 1 }); t.after(() => { delete made[2]; delete made[11]; }); const pages = [[2]], rows = [2], { pass, of, press, again } = await open(t, { pages, rows, age: 3_600_000 });
  made[2] = new Date(Date.now()).toISOString(); await pass(1000); pages[0] = [1, 2]; rows.unshift(1); press(0); await pass(60_000); assert.deepEqual(of(), ["1", "2"]);
  await again(60_000); assert.deepEqual(of(), ["1", "2"]); made[11] = new Date(Date.now()).toISOString(); pages[0] = [11, 2]; await again(60_000); assert.deepEqual(of(), [null, "2"]);
});
// Breaks if an older trade with the same partner gets the place of one that has gone between Roblox's reading and ours.
for (const [what, last, partners, gone] of [["the last row", [26], { 26: 25 }, 1], ["the last two, both with one partner", [26, 27], { 25: 24, 26: 24, 27: 24 }, 2]]) for (const [from, more] of [[1, true], [1, false], [2, true]]) test(`a list read late, ${more ? "with" : "without"} a next page, ${26 - from} rows: ${what} can't be told`, async (t) => {
  same(t, partners); const rows = Array.from({ length: 26 - from }, (_, i) => i + from), sure = rows.length - gone, ours = [...rows.slice(0, sure), ...last], { pass, of, asked } = await open(t, { pages: more ? [ours, [30]] : [ours], rows, age: 3_600_000 });
  await pass(20_000); assert.deepEqual(of(), rows.map((id, i) => (i < sure ? String(id) : null))); assert.equal(asked(/Inbound/), 1, "another reading wouldn't tell either");
});
test("a list read late: the last row gets its result once the page has more, or has ended", async (t) => {
  const { pass, of, roblox } = await open(t, { pages: [Array.from({ length: 25 }, (_, i) => i + 1), [26, 27]], age: 3_600_000 }); assert.equal(of()[24], null);
  roblox.scroll(); await pass(30_000); assert.deepEqual(of().slice(23), ["24", "25", "26", "27"]);
});
// Breaks if the rows of a tab are matched with what we read of it before the press.
test("a press on a tab: its new rows wait for a new reading", async (t) => {
  same(t, { 11: 1, 12: 1 }); let go, hold = false; const gate = new Promise((r) => { go = r; }), sent = [11], { pass, of, press, asked } = await open(t, { pages: [[1]], sent, lost: (url) => hold && /Outbound/.test(url) && gate.then(() => false) });
  press(1); await pass(5000); assert.deepEqual(of(), ["11"]); press(0); await pass(5000); assert.deepEqual(of(), ["1"]);
  sent[0] = 12; hold = true; const n = asked(/Outbound/); press(1); for (let i = 0; i < 6; i++) { await pass(500); assert.deepEqual(of(), [null], "not the old copy's"); } go(); await pass(5000); assert.deepEqual([of(), asked(/Outbound/)], [["12"], n + 1]);
});
test("a press on a tab whose reading fails: no old results either", async (t) => {
  same(t, { 11: 1, 12: 1 }); let up = true; const sent = [11], { pass, of, press } = await open(t, { pages: [[1]], sent, lost: (url) => !up && /Outbound/.test(url) });
  press(1); await pass(5000); assert.deepEqual(of(), ["11"]); sent[0] = 12; up = false; press(1); for (let i = 0; i < 20; i++) { await pass(1000); assert.deepEqual(of(), [null]); } up = true; await pass(60_000); assert.deepEqual(of(), ["12"]);
});
test("a press while the list is being read has it read once more", async (t) => {
  same(t, { 11: 1 }); let go, hold = false; const gate = new Promise((r) => { go = r; }), sent = [], { pass, of, press } = await open(t, { pages: [[1]], sent, lost: (url) => hold && /Outbound/.test(url) && gate.then(() => false) });
  hold = true; press(1); await pass(1000); sent.push(11); press(1); hold = false; go(); await pass(20_000); assert.deepEqual(of(), ["11"]);
});

// ── the opened trade ──
const ROL = { on: ["trades.rolimons"] };
// Breaks if the page's own words get a result while nobody knows which trade it is, or a trade of ours with other items or Robux stands for it.
test("the opened trade has no marks before its record is here, and none when that says something else", async (t) => {
  let go; const gate = new Promise((r) => { go = r; }), { pass, box, lines, roblox } = await open(t, { ...ROL, pages: [[1, 2, 3]], lost: (url) => /trades\/1$/.test(url) && gate.then(() => false) });
  t.after(() => { delete robux[2]; }); await pass(3000); assert.deepEqual([!!box(), lines()], [false, 0]); go(); await pass(3000); assert.deepEqual([box()?.getAttribute("data-verdict"), lines()], ["fair", 2]);
  roblox.open(roblox.rows()[1]); await pass(1000); assert.ok(box()); robux[2] = 500; roblox.press(0); roblox.open(roblox.rows()[1]); await pass(3000); assert.deepEqual([!!box(), lines()], [false, 0], "350 on the page, none in our record");
});
test("a result that stands stays while the list is asked for again", async (t) => {
  let up = true; const { page, pass, box, asked } = await open(t, { ...ROL, pages: [[1]], lost: (url) => !up && /Inbound/.test(url) && new Promise((r) => setTimeout(r, 1500, true)) });
  await pass(3000); assert.ok(box()); up = false; const n = asked(/Inbound/); page.leave(); await pass(70_000); page.come();
  for (let i = 0; i < 40; i++) { await pass(500); assert.ok(box(), `gone after ${i / 2} s`); } assert.ok(asked(/Inbound/) > n);
});
// Breaks if the phone's page, which has no list beside the trade, has no result, or a guessed one.
for (const [what, third, says] of [["the partner's only trade like it", 0, true], ["two of the partner's trades are alike", 1, false]]) test(`on a phone: ${what}`, async (t) => {
  same(t, { 3: 1 }); if (!third) robux[3] = 500; t.after(() => { delete robux[3]; }); const { pass, box, roblox, of } = await open(t, { ...ROL, pages: [[1, 2, 3]], how: { phone: true } }); await pass(5000); assert.equal(box(), null);
  roblox.open(roblox.rows()[0]); await pass(5000); assert.equal(!!box(), says); roblox.back(); await pass(3000); assert.deepEqual([box(), of()], [null, ["1", "2", "3"]]);
});
// Breaks if the overview keeps the items of a trade that was replaced by one with the same partner and the same totals.
test("Completed: a replaced trade changes the recent items", async (t) => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), box = page.el("div"); page.body.append(box);
  Element.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); }; Element.prototype.insertBefore = function (k) { this.append(k); };
  const { paint } = await load("", { code: 'export { paint } from "./features/trades-money/trades/completed";', stub: { ui: stub.ui, "ui/flow.shared": `${KIT} const disclosure = (o) => ({ el: el(...o.body()) });`, "core/lookups": "export const thumb = async () => null;",
    "features/trades-money/trades/store.shared": 'export const myId = () => 10, verdict = () => ({ verdict: "unknown", diff: 0 }), prices = () => ({ basis: globalThis.basis }), countedBy = (b) => b, robux = String, signed = String, changed = 0, isAbort = 0, sorry = 0, who = 0;' } });
  const row = (id, name) => ({ id, created: "2026-12-01T00:00:00Z", user: who(1), shown: { offers: [{ user: me, userAssets: [{ ...item(id, 100), name }], bundles: [], robux: 0 }, { user: who(1), userAssets: [], bundles: [], robux: 0 }] } }), view = { get: () => true };
  paint(box, [row(1, "Old hat")], view); assert.match(box.textContent, /Old hat/); paint(box, [row(2, "New hat")], view); assert.match(box.textContent, /New hat/); assert.doesNotMatch(box.textContent, /Old hat/);
  t.after(() => { delete globalThis.basis; }); globalThis.basis = "value"; paint(box, [row(2, "New hat")], view); assert.match(box.textContent, /At today's value/, "the same tally on another basis");
});
