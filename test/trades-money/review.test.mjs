// What the outside review of 2026-12-21 found in the parts that touch money and saved data. The review reproduced each of these on the old code.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
const F = "./features/trades-money/", life = () => ({ signal: new AbortController().signal });
const { mergeRules, normalizeRules } = await load("features/trades-money/trades/rules.ts");
const { assessTrade, RISK_LEVELS } = await load("features/trades-money/trades/risk.ts");
const { wholeNumber } = await load("features/trades-money/trades/reading.ts");
const P = await load("features/trades-money/transactions/parse.ts");
const locks = () => { let line = Promise.resolve(); Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request(_k, run) { const p = line.then(run); line = p.catch(() => {}); return p; } } } }); };

test("a form that is open in one tab keeps what another tab saved meanwhile", () => {
  const was = normalizeRules({ protectedAssetIds: [1, 2], maxLossPct: 5 }), now = normalizeRules({ protectedAssetIds: [1, 2, 3], whitelist: "bob", maxLossPct: 5 });
  const one = mergeRules(now, was, normalizeRules({ protectedAssetIds: "1, 2", maxLossPct: "9" }));
  assert.deepEqual([one.protectedAssetIds, one.whitelistNames, one.maxLossPct], [[1, 2, 3], ["bob"], 9]);
  const same = mergeRules(now, was, normalizeRules({ protectedAssetIds: "2, 4", maxLossPct: "" }));
  assert.deepEqual([same.protectedAssetIds, same.maxLossPct], [[2, 3, 4], null], "the same list changed in both: 1 removed here, 3 added there, 4 added here");
});
test("the move of 0.7's rules fails: nothing is written over them, and later they come along", async () => {
  locks();
  const c = fakeChrome({ local: { "roxtra.tradeRules": { rules: { maxLossPct: 3 }, evaluated: [], audit: [] } } }), area = c.storage.local, get = area.get, set = area.set, writes = [];
  area.set = async (o) => { writes.push(o); return set.call(area, o); };
  const m = await load("features/trades-money/trades/automation.shared.ts"), entry = { at: "x", tradeId: 5, userId: 1, userName: "p", mode: "live", outcome: "blocked", reasons: [] };
  area.get = async () => { throw new Error("read failed"); };
  await m.loadAutomation(life(), 10, () => {}); assert.ok(m.automation.error);
  await assert.rejects(m.addLog([entry])); assert.equal(writes.length, 0);
  area.get = get; await m.addLog([entry]);
  assert.equal(area.data["roxtra.tradeRules@10"].rules.maxLossPct, 3, "defaults were saved in their place"); assert.equal(area.data["roxtra.tradeRules@10"].audit.length, 1);
});
// Breaks if the rules of the last visit still flag trades (and a decline can be confirmed) when reading them fails, or when an old panel's answer comes late.
test("no rules until they are read, and none from a closed panel", async () => {
  locks();
  const c = fakeChrome({ local: { "roxtra.tradeRules": { rules: { maxLossPct: 3 }, evaluated: [], audit: [] } } }), area = c.storage.local, get = area.get;
  const m = await load("features/trades-money/trades/automation.shared.ts"), panel = () => { const a = new AbortController(); return { a, view: { signal: a.signal, get: () => true } }; };
  await m.loadAutomation(panel().view, 10, () => {}); assert.equal(m.automation.now.rules.maxLossPct, 3);
  area.get = async () => { throw new Error("read failed"); };
  await m.loadAutomation(panel().view, 10, () => {}); assert.equal(m.automation.now, null); assert.ok(m.automation.error);
  area.get = get; const old = panel(), late = m.loadAutomation(old.view, 10, () => {}); old.a.abort(); await late;
  assert.equal(m.automation.now, null);
});
test("items without any price: a calm rest never makes the trade the calmest level", () => {
  const a = (assetId, rap) => ({ id: assetId, assetId, name: `i${assetId}`, recentAveragePrice: rap }), side = (id, userAssets) => ({ user: { id, name: "u" }, robux: 0, userAssets, bundles: [] });
  const calm = { level: RISK_LEVELS[0], score: 0, reasons: [], insufficient: false, metrics: {} }, go = (...got) => assessTrade({ id: 1, offers: [side(10, [a(9, 100)]), side(20, got)] }, 10, new Map([[1, calm]])).level;
  assert.equal(go(a(1, 100), a(2, null), a(3, null), a(4, null)), "Not enough sales data"); assert.equal(go(a(1, 100)), RISK_LEVELS[0]);
});
test("three sales with id 0 are three sales, each with its own key; the same id twice is one", () => {
  const r = (o) => ({ id: 0, transactionType: "Sale", created: "2026-12-01T00:00:00Z", currency: { amount: 7, type: "Robux" }, ...o }), all = P.normaliseAll([r(), r(), r()]);
  assert.equal(all.length, 3); assert.equal(new Set(all.map((t) => t.key)).size, 3); assert.equal(P.normaliseAll([r({ id: 4 }), r({ id: 4 })]).length, 1);
});
test("Roblox's minus counts: a correction is not income", () => {
  assert.equal(P.signedAmount("CSAdjustment", -500), -500); assert.equal(P.signedAmount("CSAdjustment", 500), 500); assert.equal(P.signedAmount("CurrencyPurchase", -800), -800); assert.equal(P.signedAmount("Purchase", 25), -25);
});
test("amounts with spaces are read whole or not at all", () => {
  for (const sep of ["\u00a0", "\u202f", "\u2009", "\u2019"]) assert.equal(wholeNumber(`R$ 1${sep}234${sep}567`), 1234567, JSON.stringify(sep));
  assert.equal(wholeNumber("1 234 567"), null, "0.8.0 and we read 1"); assert.equal(wholeNumber("1.5"), null); assert.equal(wholeNumber(" 500 "), 500);
});
test("Limiteds one account may see are not shown to the next one in this tab", async () => {
  fakeChrome(); fakePage();
  const box = new Map(); Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: new Proxy({}, { get: (_, k) => ({ getItem: (x) => box.get(x) ?? null, setItem: (x, v) => void box.set(x, v), removeItem: (x) => void box.delete(x) })[k], ownKeys: () => [...box.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }) });
  const L = await load("features/trades-money/inventory/limiteds.ts"), row = { userAssetId: 1, assetId: 1, name: "L", serialNumber: null, recentAveragePrice: 100, assetStock: null };
  fakeRoblox(() => ({ json: { data: [row], nextPageCursor: null } })); await L.limiteds(life(), 50);
  const kept = JSON.parse(box.get("rx.lim.50")); assert.ok("by" in kept); box.set("rx.lim.50", JSON.stringify({ ...kept, by: 999 }));
  const M = await load("features/trades-money/inventory/limiteds.ts"); fakeRoblox(() => ({ status: 403 })); // a new page, another login
  const l = await M.limiteds(life(), 50); assert.deepEqual([l.private, l.rows.length], [true, 0]);
});
test("a badge scan without the games' names, or with an odd answer, is incomplete; a game that is gone is not", async () => {
  fakeChrome(); fakePage();
  const list = (data) => ({ json: { data, nextPageCursor: null } }), go = async (place, names) => {
    const M = await load("", { code: `export * from "${F}completion/run.ts";` });
    fakeRoblox(({ url }) => /users\/\d+\/badges\?/.test(url) ? list([{ id: 1, name: "b", enabled: true, statistics: { awardedCount: 1, winRatePercentage: 1 }, awarder: { id: 11 } }]) : /multiget/.test(url) ? { status: 401 } : /\/universe$/.test(url) ? place : /v1\/games\?/.test(url) ? names : list([]));
    return (await M.scan(life(), 5, () => {})).missed;
  }, ok = list([{ id: 7, name: "One" }]);
  assert.equal(await go({ json: { universeId: 7 } }, ok), false); assert.equal(await go({ json: { universeId: 7 } }, { status: 400 }), true); assert.equal(await go({ json: {} }, ok), true); assert.equal(await go({ json: { universeId: null } }, ok), false);
});
test("an inbox answer without its page count is an error, not the last page", async () => {
  fakeChrome(); fakePage();
  const { inboxPage } = await load("features/trades-money/trades/api.ts"); fakeRoblox(() => ({ json: { collection: [] } })); await assert.rejects(inboxPage(life(), 0));
});

// Breaks if Roblox's rows of partners nobody read yet are not counted: the results then stop after the first page of 25.
test("rows of unknown partners count, so the next page is read", async () => {
  const page = fakePage(), { rowCount, rowsIn } = await load("features/trades-money/trades/page.shared.ts"), row = (n) => page.el("li", {}, page.el("img"), page.el("span", {}, n), page.el("b", {}, "Pending"));
  const app = page.el("div", { id: "content" }, page.el("ul", {}, ...["ann", "ben", "new one", "new two"].map(row))); page.body.append(app);
  for (const e of app.querySelectorAll("span")) e.kids[0].textContent = e.kids[0].data;
  const rows = rowsIn(app, new Set(["ann", "ben"]), { els: [], open: null }, null);
  assert.deepEqual([rows.length, rowCount(rows)], [2, 4]);
});
// Breaks if the trade lists outlive a visit to the page: a trade that came in the meantime is then missing.
test("the trade lists are read again on the next visit, and only then", async () => {
  fakeChrome(); fakePage();
  const S = await load("features/trades-money/trades/store.shared.ts"), visit = () => { const c = new AbortController(); return { c, view: { signal: c.signal, get: () => false } }; }, a = visit(), b = visit();
  S.visit(a.view); S.visit(b.view); S.listing("Inbound").started = true;
  b.c.abort(); assert.equal(S.listing("Inbound").started, true, "one of two features stopped");
  a.c.abort(); assert.equal(S.listing("Inbound").started, false);
});
// Breaks if the next visit is given the answer of the last one, kept for a minute: a trade replaced by one with the same partner then gets the old result.
test("each visit asks for the first page itself, once", async () => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user); // signed in: only then an answer is kept
  const S = await load("features/trades-money/trades/store.shared.ts"), asked = fakeRoblox((q) => ({ json: q.url.endsWith("/authenticated") ? { id: 10, name: "me", displayName: "me" } : { data: [], nextPageCursor: null } })), pages = () => asked.filter((q) => /Inbound/.test(q.url)).length;
  for (const n of [1, 2]) {
    const c = new AbortController(), view = { signal: c.signal, get: () => false };
    await Promise.all([S.more(view, "Inbound"), S.more(view, "Inbound")]); await S.more(view, "Inbound");
    assert.equal(pages(), n); c.abort();
  }
});
// Breaks if a lost answer is kept: every part of the trades page then stays away until the page is loaded again.
test("who is logged in is asked again after no answer", async () => {
  fakeChrome(); fakePage(); let n = 0;
  const S = await load("features/trades-money/trades/store.shared.ts"), life = { signal: new AbortController().signal };
  fakeRoblox(() => n ? { json: { id: 10, name: "me", displayName: "me" } } : { status: 400 });
  await assert.rejects(S.who(life)); await later(); n = 1; assert.deepEqual([await S.who(life), S.myId()], [10, 10]);
});
// Breaks if a list is read once per visit: a new trade gets no result, or the result of an older one with the same partner.
test("a list read again shows what Roblox has now, and keeps what is known of a trade", async () => {
  fakeChrome(); fakePage();
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: () => false };
  let ids = [2, 1];
  const row = (id) => ({ id, user: { id: 20, name: "bob", displayName: "Bob" }, created: "2026-12-20T00:00:00Z", expiration: "2026-12-25T00:00:00Z", isActive: true, status: "Open" });
  const asked = fakeRoblox((q) => q.url.endsWith("/authenticated") ? { json: { id: 10, name: "me", displayName: "me" } } : { json: { data: ids.map(row), nextPageCursor: null } });
  await S.more(view, "Inbound"); assert.equal(S.listing("Inbound").error, ""); const two = S.listing("Inbound").rows[0];
  ids = [3, 2]; await S.more(view, "Inbound"); assert.deepEqual(S.listing("Inbound").rows.map((r) => r.id), [2, 1]);
  await S.more(view, "Inbound", true); assert.deepEqual(S.listing("Inbound").rows.map((r) => r.id), [3, 2]);
  assert.equal(S.listing("Inbound").rows[1], two, "the same trade, not a second copy"); assert.equal(asked.filter((q) => /Inbound/.test(q.url)).length, 2);
});

// Breaks if a lost answer about names is taken for one: the partner stays "User 21", no row of the page fits that name, and the row never gets its result. Also if
// the later tries end with the window that asked first, or go on when the page is left.
test("a partner's name that didn't come is asked for again, for the rows that are listed already", async (t) => {
  fakeChrome(); fakePage();
  const S = await load("features/trades-money/trades/store.shared.ts"), life = () => { const c = new AbortController(); return { c, view: { signal: c.signal, get: () => false } }; }, page = life(), panel = life(), row = () => S.listing("Inbound").rows[0];
  t.mock.timers.enable({ apis: ["setTimeout"] }); const pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); } };
  let up = false;
  const asked = fakeRoblox((q) => q.url.endsWith("/authenticated") ? { json: { id: 10, name: "me", displayName: "me" } } : q.url.endsWith("/v1/users") ? up ? { json: { data: [{ id: 21, name: "bob", displayName: "Bob" }] } } : { status: 503 }
    : { json: { data: [{ id: /Inbound/.test(q.url) ? 1 : 2, user: { id: /Inbound/.test(q.url) ? 21 : 22, name: "", displayName: "" }, created: "2026-12-20T00:00:00Z", expiration: "2026-12-25T00:00:00Z", isActive: true, status: "Open" }], nextPageCursor: null } }), names = () => asked.filter((q) => q.url.endsWith("/v1/users")).length;
  S.visit(page.view); const more = S.more(panel.view, "Inbound"); await pass(5000); await more; assert.equal(row().user.name, "User 21", "the list doesn't wait for it"); const first = names();
  panel.c.abort(); await pass(10_000); assert.equal(names(), first, "not in a circle");
  up = true; await pass(10_000); assert.deepEqual([row().user.name, row().user.displayName], ["bob", "Bob"]);
  const then = names(); await pass(200_000); assert.equal(names(), then, "it is known now");
  up = false; const other = S.more(page.view, "Outbound"); await pass(5000); await other; const last = names(); assert.ok(last > then); page.c.abort(); await pass(200_000); assert.equal(names(), last, "nobody is on the page any more");
});

// Breaks if a row's words are glued together: "LoserPending" matches no partner, and no row of Roblox's trade list gets its result.
test("rows whose spans touch still find their partner", async () => {
  const { rowText } = await load("features/trades-money/trades/page.shared.ts"), { matchRows } = await load("features/trades-money/trades/reading.ts");
  const word = (textContent) => ({ nodeType: 3, textContent, childNodes: [] }), box = (...childNodes) => ({ nodeType: 1, childNodes });
  const row = (name) => box(box(), box(box(word(name)), box(word("Pending"))), box(word("Dec 1, 2026")));
  assert.deepEqual([...matchRows([row("Loser"), row("Fair Pal")].map(rowText), [{ id: 1, user: { name: "loser" } }, { id: 2, user: { name: "fp", displayName: "Fair Pal" } }])], [[0, 1], [1, 2]]);
});
// Breaks if prices of two tables stand in one trade: a result, and a rule, would compare yesterday's price with today's.
test("a newer Rolimons table replaces every price at once", async () => {
  const c = fakeChrome(); fakePage();
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: () => true };
  let at = 1000, value = 100; const asked = [];
  c.runtime.sendMessage = async ({ data }) => { asked.push([...data.ids].sort()); return { ok: true, value: { ok: true, fetchedAt: at, stale: false, rows: Object.fromEntries(data.ids.map((id) => [id, ["n", "", value, value, value, 1, 1, -1, -1, -1, 1]])) } }; };
  await S.price(view, [1]); assert.equal(S.values.items.get(1).value, 100);
  at = 2000; value = 300; await S.price(view, [2]);
  assert.deepEqual([S.values.at, S.values.items.get(2).value, S.values.items.get(1).value], [2000, 300, 300]);
  await S.price(view, [3]); assert.deepEqual(asked, [[1], [2], [1, 2], [3]], "the same table: only what is new");
});
// Breaks if the state stays "waiting" when nothing has to be asked: no trade gets a result until an unknown item comes along.
test("Rolimons switched off and on again: the values we have count at once", async () => {
  const c = fakeChrome(); fakePage(); let on = true;
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: () => on };
  c.runtime.sendMessage = async ({ data }) => ({ ok: true, value: { ok: true, fetchedAt: 1000, stale: false, rows: Object.fromEntries(data.ids.map((id) => [id, ["n", "", 100, 100, 100, 1, 1, -1, -1, -1, 1]])) } });
  const states = []; for (on of [true, false, true]) { await S.price(view, [1]); states.push(S.values.state); } assert.deepEqual(states, ["ok", "off", "ok"]);
});
