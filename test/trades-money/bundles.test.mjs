// A trade with a bundle in it, from Roblox's answer to every place that judges it. Rolimons lists no bundles, so one has a RAP and no Value.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
import { v2 } from "./v2.mjs";

const { parseTrade, summarize, gapsOf, gapWords, known, evaluateTrade, emptyRules, assessTrade, rowMatches, emptyFilter, recentItems, sameTrade } = await load("", { code: `export { parseTrade } from "./features/trades-money/trades/api";
  export { summarize, gapsOf, gapWords, known } from "./features/trades-money/money/sum"; export { evaluateTrade, emptyRules } from "./features/trades-money/trades/rules"; export { assessTrade } from "./features/trades-money/trades/risk";
  export { rowMatches, emptyFilter, recentItems } from "./features/trades-money/trades/filter"; export { sameTrade } from "./features/trades-money/trades/act";` });
const me = { id: 10, name: "me", displayName: "me" }, bob = { id: 20, name: "bob", displayName: "Bob" };
const thing = (assetId, rap, id = `c${assetId}`) => ({ id, assetId, name: `Thing ${assetId}`, recentAveragePrice: rap });
/** I give the items and bundles of `mine`, and get those of `theirs`. */
const deal = (mine, theirs, id = 1) => ({ id, offers: [{ user: me, robux: 0, userAssets: mine[0], bundles: mine[1] }, { user: bob, robux: 0, userAssets: theirs[0], bundles: theirs[1] }] });
const read = (...a) => parseTrade(v2(deal(...a))), byValue = { basis: "value", worthOf: (a) => a.recentAveragePrice };
const given = () => read([[thing(2, 900)], [thing(555, 5000)]], [[thing(4, 1900)], []]), got = () => read([[thing(2, 900)], []], [[thing(4, 100)], [thing(555, 5000)]]);

// Breaks if a bundle is left out: this one is then "a win for you: +R$ 1,000 (+111%)" while a bundle of R$ 5,000 is given away.
test("a bundle in the trade: no verdict by Value and at least the rest, judged with its RAP by RAP", () => {
  const v = summarize(given(), 10, 5, byValue), r = summarize(given(), 10, 5, {});
  assert.deepEqual([v.verdict, known(v.giveTotal, gapsOf(v.give, "value")), gapWords([v.give, v.get], "value")], ["unknown", "at least R$ 900", "1 bundle not on Rolimons"]);
  assert.deepEqual([r.verdict, r.giveTotal, r.getTotal, r.diff], ["loss", 5900, 1900, -4000]);
});
// Breaks if something nobody knows is skipped: the trade would pass for a whole one without it.
test("a trade with something unreadable in it is no trade we can read", () => {
  const raw = (change) => { const t = v2(deal([[thing(2, 900)], []], [[thing(4, 1000)], []])); change(t.participantBOffer, t); return () => parseTrade(t); };
  assert.equal(raw(() => {})().offers[1].userAssets[0].id, "c4", "the copy's id is a text");
  for (const change of [(o) => { o.items[0].itemTarget.itemType = "Look"; }, (o) => { o.items[0].itemTarget.targetId = ""; }, (o) => { delete o.items[0].itemTarget; }, (o) => { o.items = null; }, (_, t) => { delete t.participantBOffer; }, (_, t) => { delete t.tradeId; }]) assert.throws(raw(change), String(change));
  const robux = (n) => { const t = v2(deal([[thing(2, 900)], []], [[thing(4, 1000)], []])); if (n === undefined) delete t.participantAOffer.robux; else t.participantAOffer.robux = n; return parseTrade(t).offers[0].robux; };
  assert.deepEqual([undefined, null, 0, 50, "many", -5, NaN].map(robux), [0, 0, 0, 50, null, null, null], "Roblox leaves it out when there are none; Robux nobody can read are not 0");
});
// Breaks if a rule judges the rest of the trade: without the bundle this is a loss of 89%, and it would be declined.
test("rules about value leave a trade with a bundle alone, other rules don't, and by RAP it is judged", () => {
  const rules = { ...emptyRules(), minGainPct: 0, maxLossPct: 5, minRap: 1000 }, by = (price, more = {}, t = got()) => evaluateTrade(t, 10, { ...rules, ...more }, { price });
  const d = by(byValue); assert.deepEqual([d.decline, d.delta, d.percent, d.notes], [false, null, null, ["Value rules skipped: 1 bundle not on Rolimons."]]);
  assert.deepEqual(by(byValue, { blockedUserIds: [20] }).reasons, ["Bob is on your blocked list"]);
  assert.deepEqual([by({ basis: "rap" }).decline, by({ basis: "rap" }).delta, by({ basis: "rap" }, {}, given()).decline], [false, 4200, true]);
});
// Breaks if "The items you receive have stable prices." stands there while nobody judged the bundle.
test("the risk of what you get: a bundle counts as something nobody can score", () => {
  const calm = { score: 0, level: "", insufficient: false, reasons: [] }, r = assessTrade(got(), 10, new Map([[4, calm]])), small = assessTrade(read([[thing(2, 900)], []], [[thing(4, 5000)], [thing(555, 100)]]), 10, new Map([[4, calm]]));
  assert.deepEqual([r.level, r.unscored, r.reasons], ["Not enough sales data", 1, ["The items that could be scored have stable prices.", "1 bundle you receive can't be scored and is not counted."]]);
  assert.deepEqual([small.score, small.unscored], [0, 1]);
  const low = given(); low.offers[0].bundles[0].serialNumber = 3; assert.match(assessTrade(low, 10, new Map([[4, calm]])).reasons.join(), /You give a low serial \(Thing 555 #3\)/);
});
test("search and the recent items know a bundle, also beside an asset with the same number", () => {
  const t = read([[thing(555, 900)], [thing(555, 5000)]], [[thing(4, 1000)], []]); t.offers[0].bundles[0].name = "Knight";
  for (const query of ["knight", "555"]) assert.ok(rowMatches({ tradeId: 1, userName: "bob", detail: t, verdict: null, riskRank: null }, { ...emptyFilter(), query }), query);
  assert.deepEqual(recentItems([{ detail: t, created: "2026-12-01T00:00:00Z" }], 10).gave.map((i) => [i.assetId, i.name, i.bundle]), [[555, "Thing 555", undefined], [555, "Knight", true]]);
});
// Breaks if the last look before a decline sees no difference between two bundles, or two copies of one.
test("the last look before a decline compares bundles and their copies", () => {
  const with_ = (...bundles) => read([[thing(2, 900)], bundles], [[thing(4, 1000)], []]), a = with_(thing(555, 5000, "x"));
  assert.deepEqual([sameTrade(a, with_(thing(555, 5000, "x")), 10), sameTrade(a, with_(thing(555, 5000, "y")), 10), sameTrade(a, with_(thing(556, 5000, "x")), 10), sameTrade(a, with_(), 10)], [true, false, false, false]);
  assert.ok(!sameTrade(read([[thing(2, 900, "x")], []], [[thing(4, 1000)], []]), read([[thing(2, 900, "y")], []], [[thing(4, 1000)], []]), 10), "another copy of the item");
});

const SETTINGS = { "trades.rolimons": true, "trades.valueBasis": "value", "trades.fairBand": 5, "trades.robuxAfterTax": true };
/** The trades page's store over made-up trades. `asked`: the ids Rolimons is asked for. `reads`: the trades Roblox is asked for. */
async function store(deals, { saved = {}, answer, down = false } = {}) {
  const c = fakeChrome(), asked = [], reads = [], kept = { "rx.tn.d.10": JSON.stringify(saved) }; fakePage("https://www.roblox.com/trades");
  globalThis.sessionStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  c.runtime.sendMessage = async ({ data }) => { asked.push([...data.ids].sort((a, b) => a - b)); if (down) throw new Error("down"); return { ok: true, value: { ok: true, fetchedAt: 1000, stale: false, rows: Object.fromEntries(data.ids.map((id) => [id, ["n", "", 100, 100, 100, 1, 1, -1, -1, -1, 1]])) } }; };
  fakeRoblox(async (q) => {
    const id = Number(/\/v2\/trades\/(\d+)$/.exec(q.url)?.[1]);
    if (id) { reads.push(id); await answer?.(id); return { json: v2(deals.find((d) => d.id === id)) }; }
    return { json: q.url.endsWith("/authenticated") ? me : { data: deals.map((d) => ({ id: d.id, user: bob, created: "2026-12-01T00:00:00Z", status: "Open" })), nextPageCursor: null } };
  });
  const S = await load("features/trades-money/trades/store.shared.ts"), life = () => { const l = new AbortController(); return { l, signal: l.signal, get: (id) => SETTINGS[id] }; }, page = life();
  await S.more(page, "Inbound");
  return { S, page, life, asked, reads, kept, rows: S.listing("Inbound").rows };
}
// Breaks if something without an asset id gets among the ids asked for: no answer then passes for an outage, and other trades wait 15 s and longer.
test("Rolimons is asked for the next trade's items after a trade with a bundle", async () => {
  const { S, page, asked, rows } = await store([deal([[thing(2, 900)], [thing(555, 5000)]], [[thing(4, 1000)], []], 1), deal([[thing(1, 100)], []], [[thing(7, 100)], []], 2)]);
  await S.price(page, [2, 4]); await S.detail(page, rows[0]); assert.deepEqual(asked, [[2, 4]], "nothing new in it");
  await S.price(page, [0]); await S.detail(page, rows[1]); assert.deepEqual(asked, [[2, 4], [1, 7]]);
  assert.deepEqual([S.verdict(page, rows[0].shown).verdict, S.verdict(page, rows[1].shown).verdict], ["unknown", "fair"]);
});
// Breaks if it waits for values nobody asks for ("Loading…" for good, and rules that say nothing), or is judged by RAP until some other trade brings the values.
test("a trade of nothing but bundles has its answer at once", async () => {
  const { S, page, asked, rows } = await store([deal([[], [thing(555, 5000)]], [[], [thing(556, 100)]])]);
  await S.detail(page, rows[0]); assert.deepEqual([asked, S.verdict(page, rows[0].shown)?.verdict, S.judging(page, rows[0].detail)], [[], "unknown", true]);
  const off = await store([deal([[], [thing(555, 5000)]], [[], [thing(556, 100)]])], { down: true }); await off.S.price(off.page, [2]); await off.S.detail(off.page, off.rows[0]);
  assert.equal(off.S.judging(off.page, off.rows[0].detail), false, "Rolimons is down: no rule judges it by RAP");
});
/** Stand-ins: Roblox's page is given, not found, and our UI is plain elements. */
const PAGE = { "ui": `const el = (t) => Object.assign(document.createElement("button"), { textContent: t }); export const enter = () => {}, pageCss = enter, tip = (e) => e, mask = tip, mount = (box) => ({ box }), button = ({ label }) => ({ el: el(label), set() {} });`, "ui/icons": "export const iDownload = 0;", "ui/flow.shared": "export const failed = 0;", "ui/toast.shared": "export const toast = 0;",
  "features/trades-money/trades/page.shared": `export const MARK = "data-rx-tn", ROW = "data-rx-trade", tabsIn = () => ({ els: [], open: "Completed" }), appOf = () => document.body, openedTrade = () => globalThis.opened, rowsIn = () => [], rowCount = () => 0, rowText = () => "", chipPlace = () => null, under = () => ({ at: document.body, where: "last" });` };
/** A page where a trade of R$ 5,000 for R$ 6,000 is open, bundle for bundle. `box`: what stands in Roblox's box after a press on Accept. */
async function onlyBundles(t, basis) {
  const asked = [], page = fakePage("https://www.roblox.com/trades"), life = new AbortController(), { el } = page, { prototype: P } = Element; t.after(() => life.abort());
  fakeChrome().runtime.sendMessage = async ({ data }) => { asked.push(data.ids); return { ok: true, value: { ok: true, fetchedAt: 1000, stale: false, rows: {} } }; }; globalThis.sessionStorage = { getItem: () => null, setItem() {} };
  fakeRoblox(({ url }) => ({ json: url.endsWith("/authenticated") ? me : /\/v2\/trades\/1$/.test(url) ? v2(deal([[], [thing(555, 5000)]], [[], [thing(556, 6000)]])) : { data: /Completed/.test(url) ? [{ id: 1, user: bob, created: "2026-12-01T00:00:00Z", status: "Completed" }] : [], nextPageCursor: null } }));
  Object.defineProperty(P, "dataset", { configurable: true, get: () => ({}) }); // what our parts ask of an element beyond the kit's
  Object.assign(P, { getBoundingClientRect: () => ({ top: 0, bottom: 0 }), before(x) { this.insertAdjacentElement("beforebegin", x); }, replaceChildren(...kids) { this.textContent = ""; this.append(...kids); } });
  const make = document.createElement; document.createElement = (tag) => { const e = make(tag); e.style.setProperty = () => {}; return e; };
  const side = (id) => { const a = el("a", { href: `https://www.roblox.com/bundles/${id}/x` }); return { box: el("section", {}, a), cards: [], bundles: [{ el: a, id }], robux: 0, says: "" }; }, accept = el("button", {}, "Accept");
  globalThis.opened = { who: "Bob", give: side(555), get: side(556) }; page.body.append(el("div", { id: "content" }, opened.give.box, opened.get.box, accept));
  const M = await load("", { stub: PAGE, code: `${["confirm", "proof", "native", "card"].map((f) => `export * as ${f} from "./features/trades-money/trades/${f}.feature";`).join("")} export { detail, listing, price, verdict, values } from "./features/trades-money/trades/store.shared";` });
  const until = async (ok) => { for (let i = 0; i < 500 && !ok(); i++) await later(20); }; let filled;
  const get = (id) => ({ ...SETTINGS, "trades.valueBasis": basis, "trades.level": "beginner", "limiteds.usd": "off" })[id];
  const ctx = { signal: life.signal, page: { name: "trades" }, hit: null, get, after: (ms, run) => { const n = setTimeout(() => life.signal.aborted || run(), ms); return () => clearTimeout(n); }, on: (to, type, run) => to.addEventListener(type, run), watch() {}, undo() {}, each: (sel, run) => { if (sel[0] === ":") filled = run; else document.querySelectorAll(sel).forEach((e) => run(e)); } };
  return { M, ctx, asked, until, starts: (f) => !!document.querySelector(M[f].feature.when.near), says: () => document.body.textContent, card: () => document.querySelector("[data-rx-tn=res]")?.textContent,
    async box() { const dialog = el("div", { role: "dialog" }, el("button", {}, "Accept")); accept.dispatchEvent(new Event("click")); page.body.append(dialog); filled(dialog.children[0]); await until(() => /You get/.test(dialog.textContent)); dialog.remove(); return dialog.textContent; } };
}
// Breaks if the box or the card waits for values nobody asks for: the box then said "a win for you: +R$ 1,000 (+20%)" where the list can't tell, and the card never came. Or if
// Rolimons is credited, as of 1970 or when another trade brought its values, for numbers that are Roblox's.
for (const [basis, says] of [["value", "Can't tell"], ["rap", "+R$ 1,000 (+20%)"]]) test(`bundle for bundle, by ${basis}: the box, the card and the list say the same`, async (t) => {
  const { M, ctx, asked, until, card, box } = await onlyBundles(t, basis), row = () => M.listing("Completed").rows[0];
  M.card.start(ctx); await M.native.start(ctx); M.confirm.start(ctx); await until(row); await M.detail(ctx, row());
  for (const state of ["waiting", "ok"]) {
    if (state === "ok") { await M.price(ctx, [2]); await later(200); } // another trade's item
    const inBox = await box(); await until(() => card()?.includes(says));
    assert.deepEqual([M.verdict(ctx, row().shown).verdict, M.values.state, asked], [basis === "value" ? "unknown" : "win", state, state === "ok" ? [[2]] : []]);
    for (const [where, text] of [["box", inBox], ["card", card() ?? ""]]) { assert.ok(text.includes(says), `${state}, ${where}: ${text}`); assert.doesNotMatch(text, /updated|Values from/, `${state}, ${where}`); }
  }
});
// Breaks if they wait for a link to an asset: a trade of nothing but bundles then had no verdict in Roblox's box and no proof picture.
test("nothing but bundles: the box's part and the proof button start too", async (t) => {
  const { M, ctx, until, starts, says } = await onlyBundles(t, "value"); assert.deepEqual([starts("confirm"), starts("proof")], [true, true]);
  M.proof.start(ctx); await until(() => /Save proof/.test(says())); assert.match(says(), /Save proof picture/);
});
// Breaks if a copy this tab kept from before bundles were read passes for a trade without any.
test("a short copy without a list of bundles is read again, a new one keeps them", async () => {
  await later(600); // the store of the test before saves half a second after its read, into the storage of whoever runs then
  const slim = (id) => [id, 1000, null, `Thing ${id}`], saved = { 1: { g: [slim(2)], gr: 0, t: [slim(4)], tr: 0 }, 2: { g: [slim(2)], gb: [slim(555)], gr: 0, t: [slim(4)], tb: [], tr: 0 } };
  const { S, page, reads, kept, rows } = await store([deal([[thing(2, 900)], [thing(555, 5000)]], [[thing(4, 1000)], []], 1), deal([[thing(2, 900)], [thing(555, 5000)]], [[thing(4, 1000)], []], 2)], { saved });
  assert.deepEqual([rows[0].shown, rows[1].shown.offers[0].bundles.map((b) => [b.id, b.recentAveragePrice])], [null, [[555, 1000]]]);
  await S.detail(page, rows[0]); assert.deepEqual(reads, [1]); await later(600);
  assert.deepEqual(JSON.parse(kept["rx.tn.d.10"])[1].gb, [[555, 5000, null, "Thing 555"]]);
});
// Breaks if closing Trade insights ends the read that the row's result waits for too: that came 15 s later.
test("two parts share one read, and it outlives the one that asked first", async () => {
  let go; const wait = new Promise((r) => { go = r; }), { S, page, life, reads, rows } = await store([deal([[thing(2, 900)], []], [[thing(4, 1000)], []])], { answer: () => wait }), panel = life();
  S.visit(panel); const first = S.detail(panel, rows[0]), second = S.detail(page, rows[0]); await later(20);
  panel.l.abort(); await later(20); go(); await Promise.all([first, second]);
  assert.deepEqual([reads, !!rows[0].detail, rows[0].failed], [[1], true, false]);
});
