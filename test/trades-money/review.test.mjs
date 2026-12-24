// What the outside review of 2026-12-21 found in the parts that touch money and saved data. The review reproduced each of these on the old code.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, later, load, startWorker } from "../kit.mjs";
import { v2 } from "./v2.mjs";
const F = "./features/trades-money/", life = () => ({ signal: new AbortController().signal });
const { mergeRules, normalizeRules } = await load("features/trades-money/trades/rules.ts");
const { assessTrade, RISK_LEVELS } = await load("features/trades-money/trades/risk.ts");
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
// Breaks if the pages behind the first one are thrown away with it, if a trade that has gone comes back with them, or if the next page is not the one behind the last.
test("the first page read again: 100 trades stay 100, a declined one is gone, and none is listed twice", async () => {
  fakeChrome(); fakePage();
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: () => false }, run = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => from - i), shown = () => S.listing("Inbound").rows.map((r) => r.id);
  let ids = run(1000, 876); // Roblox's list, and a cursor that says after which trade the page starts
  const asked = fakeRoblox((q) => { if (q.url.endsWith("/authenticated")) return { json: { id: 10, name: "me", displayName: "me" } };
    const left = ids.filter((id) => id < Number(/cursor=(\d+)/.exec(q.url)?.[1] ?? Infinity)), data = left.slice(0, 25).map((id) => ({ id, user: { id: 20, name: "bob", displayName: "Bob" }, created: "2026-12-20T00:00:00Z", status: "Open" })); return { json: { data, nextPageCursor: left[25] ? String(data.at(-1).id) : null } }; });
  for (let i = 0; i < 4; i++) await S.more(view, "Inbound");
  assert.deepEqual(shown(), run(1000, 901));
  ids = [1001, ...ids.filter((id) => id !== 990)]; await S.more(view, "Inbound", true); assert.deepEqual(shown(), [1001, ...run(1000, 991), ...run(989, 901)]);
  await S.more(view, "Inbound"); assert.match(asked.at(-1).url, /cursor=901$/); assert.deepEqual(shown(), ids); assert.equal(S.listing("Inbound").cursor, null);
  // more new ones than a page holds: those in between were never read, so the list starts anew
  ids = [...run(1040, 1002), ...ids]; await S.more(view, "Inbound", true); assert.deepEqual(shown(), run(1040, 1016)); await S.more(view, "Inbound"); assert.deepEqual(shown(), run(1040, 991));
});
// Breaks if a new trade stays unseen after the user comes back, if that costs the pages behind it, or if a lost answer nobody asked for takes the list or puts an error on it.
test("back on the tab: the first page of a list that was read is read again, once a minute at most", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() }); fakeChrome(); const page = fakePage(), life = new AbortController(); t.after(() => life.abort());
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: life.signal, get: () => false }, l = S.listing("Inbound"), shown = () => S.listing("Inbound").rows.map((r) => r.id);
  let ids = [5, 4, 3, 2, 1], down = false;
  const asked = fakeRoblox((q) => { if (q.url.endsWith("/authenticated")) return { json: { id: 10, name: "me", displayName: "me" } }; if (down) return { status: 400 };
    const left = ids.filter((id) => id < Number(/cursor=(\d+)/.exec(q.url)?.[1] ?? Infinity)), data = left.slice(0, 2).map((id) => ({ id, user: { id: 20, name: "bob", displayName: "Bob" }, created: "2026-12-20T00:00:00Z", status: "Open" })); return { json: { data, nextPageCursor: left[2] ? String(data.at(-1).id) : null } }; });
  const back = async (ms) => { page.leave(); t.mock.timers.tick(ms); const n = asked.length; page.come(); await later(30); return asked.length - n; };
  await S.more(view, "Inbound"); await S.more(view, "Inbound"); assert.deepEqual(shown(), [5, 4, 3, 2]);
  ids = [6, 4, 3, 2, 1]; assert.equal(await back(61_000), 1, "only the list that was read"); assert.deepEqual([shown(), l.cursor], [[6, 4, 3, 2], "2"]);
  assert.equal(await back(10_000), 0);
  down = true; await back(61_000); assert.deepEqual([shown(), l.error, l.busy], [[6, 4, 3, 2], "", false]);
  life.abort(); assert.equal(await back(61_000), 0, "the visit is over");
});

/** The trades 1 and 2 of one list. `list`: something to wait for before the list is given. */
async function two(list = () => {}) {
  const c = fakeChrome(); fakePage();
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: (id) => id !== "trades.fairBand" || 5 };
  const offer = (user, assetId) => ({ user: { id: user, name: `u${user}`, displayName: "" }, robux: 0, userAssets: [{ id: assetId, assetId, name: "x", recentAveragePrice: 100 }], bundles: [] });
  fakeRoblox(async (q) => {
    const id = Number(/v2\/trades\/(\d)$/.exec(q.url)?.[1]);
    if (q.url.endsWith("/authenticated")) return { json: { id: 10, name: "me", displayName: "me" } };
    if (id) return { json: v2({ id, offers: [offer(10, id), offer(20, 10 + id)] }) };
    await list(); return { json: { data: [1, 2].map((n) => ({ id: n, user: { id: 20, name: "u20", displayName: "U" }, created: "2026-12-20T00:00:00Z", status: "Open" })), nextPageCursor: null } };
  });
  c.runtime.sendMessage = async ({ data }) => ({ ok: true, value: { ok: true, fetchedAt: 1000, stale: false, rows: Object.fromEntries(data.ids.map((id) => [id, ["n", "", 100, 100, 100, 1, 1, -1, -1, -1, 1]])) } });
  await S.more(view, "Inbound"); await later(20);
  return { S, view, rows: S.listing("Inbound").rows, ids: () => S.listing("Inbound").rows.map((r) => r.id) };
}
// Breaks if every answer has every trade drawn anew (100 loaded trades: 30,000 rows), or if one whose values just came is left out.
test("an answer about one trade tells only that one, the first values tell all", async () => {
  const { S, view, rows } = await two(), heard = []; S.onTrades(view, (only) => heard.push(only && [...only]));
  for (const t of rows) { await S.detail(view, t); await later(20); assert.equal(S.verdict(view, t.shown).verdict, "fair"); }
  assert.deepEqual(heard, [null, [2]]);
});
// Breaks if a page that was asked for before a decline brings the declined trade back: it stands there as "Loading…", and nobody reads it any more.
test("a declined trade doesn't come back with a page that was under way", async () => {
  let go = () => {}, held; const { S, view, ids } = await two(() => held); assert.deepEqual(ids(), [1, 2]);
  held = new Promise((ok) => { go = ok; }); const page = S.more(view, "Inbound", true); await later(20); S.drop(2); go(); await page; assert.deepEqual(ids(), [1]);
});

// Breaks if a lost answer about names is taken for one: the partner stays "User 21", or a rule
// about names takes them for somebody else. Also if the later tries end with the window that asked first, or go on when the page is left.
test("a partner's name that didn't come is asked for again, for the rows that are listed already", async (t) => {
  fakeChrome(); fakePage();
  const S = await load("features/trades-money/trades/store.shared.ts"), life = () => { const c = new AbortController(); return { c, view: { signal: c.signal, get: () => false } }; }, page = life(), panel = life(), row = () => S.listing("Inbound").rows[0];
  t.mock.timers.enable({ apis: ["setTimeout"] }); const pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); } };
  let up = false;
  const asked = fakeRoblox((q) => q.url.endsWith("/authenticated") ? { json: { id: 10, name: "me", displayName: "me" } } : q.url.endsWith("/v1/users") ? up ? { json: { data: [{ id: 21, name: "bob", displayName: "Bob" }] } } : { status: 503 }
    : { json: { data: [{ id: /Inbound/.test(q.url) ? 1 : 2, user: { id: /Inbound/.test(q.url) ? 21 : 22, name: "", displayName: "" }, created: "2026-12-20T00:00:00Z", expiration: "2026-12-25T00:00:00Z", isActive: true, status: "Open" }], nextPageCursor: null } }), names = () => asked.filter((q) => q.url.endsWith("/v1/users")).length;
  S.visit(page.view); const more = S.more(panel.view, "Inbound"); await pass(5000); await more; assert.equal(row().user.name, "User 21", "the list doesn't wait for it"); const first = names();
  row().detail = { id: 1, offers: [{ user: { id: 10, name: "me" } }, { user: { id: 21, name: "" } }] }; // read before the name came
  panel.c.abort(); await pass(10_000); assert.equal(names(), first, "not in a circle");
  up = true; await pass(10_000); assert.deepEqual([row().user.name, row().user.displayName, row().detail.offers[1].user.name], ["bob", "Bob", "bob"]);
  const then = names(); await pass(200_000); assert.equal(names(), then, "it is known now");
  up = false; const other = S.more(page.view, "Outbound"); await pass(5000); await other; const last = names(); assert.ok(last > then); page.c.abort(); await pass(200_000); assert.equal(names(), last, "nobody is on the page any more");
});
// Breaks if a name that Roblox left out is taken for answered, is read from the copy of that answer, or is asked for in a circle.
for (const never of [false, true]) test(`a name that Roblox left out is asked for again by itself${never ? ", but not for ever" : ""}`, async (t) => {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user); // signed in: only then an answer is kept
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: () => false }, names = [];
  t.mock.timers.enable({ apis: ["setTimeout"] }); const pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); } };
  fakeRoblox((q) => { if (q.url.endsWith("/authenticated")) return { json: { id: 10, name: "me", displayName: "me" } }; if (q.url.endsWith("/v1/users")) { names.push(q.body.userIds); return { json: { data: names.length > 1 && !never ? [{ id: 21, name: "bob", displayName: "Bob" }] : [] } }; }
    const n = Number(/cursor=(\d)/.exec(q.url)?.[1] ?? 1); return { json: { data: [{ id: 9 - n, user: { id: 20 + n, ...(n > 1 ? { name: "ann", displayName: "Ann" } : { name: "", displayName: "" }) }, created: "2026-12-20T00:00:00Z", status: "Open" }], nextPageCursor: n < 3 ? String(n + 1) : null } }; });
  const next = async () => { const p = S.more(view, "Inbound"); await pass(5000); await p; }, name = () => S.listing("Inbound").rows[0].user.name;
  await next(); assert.deepEqual([name(), names], ["User 21", [[21]]]);
  await pass(100_000); const n = names.length; assert.deepEqual([name(), n], never ? ["User 21", 3] : ["bob", 2]);
  await pass(200_000); assert.equal(names.length, n); if (!never) { await next(); assert.equal(names.length, n, "it is known now"); }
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
// Breaks if the state stays "waiting" when nothing has to be asked: no trade gets a result until an unknown item comes along. Also if no view hears of the switch, or if they hear of it in a circle.
test("Rolimons switched off and on again: the values we have count at once", async () => {
  const c = fakeChrome(); fakePage(); let on = true;
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: () => on };
  c.runtime.sendMessage = async ({ data }) => ({ ok: true, value: { ok: true, fetchedAt: 1000, stale: false, rows: Object.fromEntries(data.ids.map((id) => [id, ["n", "", 100, 100, 100, 1, 1, -1, -1, -1, 1]])) } });
  let told = 0; const draw = () => { told++; return S.price(view, [1]); }, states = []; await draw(); await later(60); S.onTrades(view, () => void draw());
  for (on of [true, false, true]) { told = 0; await draw(); await later(60); states.push([S.values.state, told]); } assert.deepEqual(states, [["ok", 1], ["off", 2], ["ok", 2]]);
});
// Breaks if the prices grow old with an open tab, if the old table is all the user gets on the way back (the worker answers at once and looks behind that), or if anybody asks while the tab is hidden.
test("prices older than ten minutes are asked for again when the user is back, all at once", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() }); fakeChrome(); const page = fakePage(), MIN = 60_000, asks = []; let value = 100;
  const asked = fakeRoblox(async () => { await later(150); return { json: { success: true, items: Object.fromEntries([1, 2, 3].map((id) => [id, ["n", "", value, value, value, 1, 1, -1, -1, -1, 1]])) } }; });
  await startWorker(`export { worker } from "./features/trades-money/worker";`); const send = chrome.runtime.sendMessage; chrome.runtime.sendMessage = (m) => { asks.push(m.data.ids); return send(m); };
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: () => true }, seen = () => [1, 2, 3].map((id) => S.values.items.get(id)?.value);
  const back = async (ms) => { page.show(false); t.mock.timers.tick(ms); await later(100); const n = asked.length; page.show(true); await later(10); const at = seen(); await later(400); return [asked.length - n, at, seen()]; };
  await S.price(view, [1, 2, 3]); assert.deepEqual([seen(), asked.length], [[100, 100, 100], 1]); value = 300;
  assert.deepEqual(await back(5 * MIN), [0, [100, 100, 100], [100, 100, 100]]);
  assert.deepEqual(await back(6 * MIN), [1, [100, 100, 100], [300, 300, 300]]); assert.deepEqual(asks, [[1, 2, 3], [1], [1, 2, 3]]);
  value = 500; assert.deepEqual(await back(11 * MIN), [1, [300, 300, 300], [500, 500, 500]], "and the next time");
});
// Breaks if the panel says "Couldn't load trades." under a list that was read again since, or hides that a next page is still missing.
for (const [next, left] of [[null, false], ["2", true]]) test(`a list read again on the way back ${left ? "keeps the error of its missing next page" : "takes the old error away"}`, async (t) => {
  fakeChrome(); const page = fakePage(); t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const S = await load("features/trades-money/trades/store.shared.ts"), view = { signal: new AbortController().signal, get: () => false }, l = S.listing("Inbound"); let up = true, ids = [1];
  fakeRoblox((q) => q.url.endsWith("/authenticated") ? { json: { id: 10, name: "me", displayName: "me" } } : !up ? { status: 400 } : { json: { data: ids.map((id) => ({ id, user: { id: 21, name: "bob", displayName: "Bob" }, created: "2026-12-20T00:00:00Z", status: "Open" })), nextPageCursor: next } });
  const pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); } }, more = async (again) => { const p = S.more(view, "Inbound", again); await pass(5000); await p; };
  await more(); up = false; await more(!left); assert.ok(l.error); up = true; ids = [3, 1];
  page.leave(); await pass(61_000); page.come(); await pass(5000); assert.deepEqual([l.rows.map((r) => r.id), !!l.error], [[3, 1], left]);
});
