// Ported from test/unit/trade.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
const m = await old("trade");

const a = (rap, name = "x") => ({ id: 1, assetId: 1, name, recentAveragePrice: rap });
const me = { id: 10, name: "me" }, them = { id: 20, name: "them" };
const trade = (mine, theirs) => ({ id: 1, offers: [{ user: me, bundles: [], ...mine }, { user: them, bundles: [], ...theirs }] });

test("tax: floor(70%)", () => {
  assert.equal(m.robuxAfterTax(100), 70);
  assert.equal(m.robuxAfterTax(10), 7);
  assert.equal(m.robuxAfterTax(1), 0);
  assert.equal(m.robuxAfterTax(-5), 0);
});
test("even items, but they add Robux: only 70% counts for me", () => {
  const s = m.summarize(trade({ userAssets: [a(1000)], robux: 0 }, { userAssets: [a(800)], robux: 300 }), 10);
  assert.equal(s.giveTotal, 1000);
  assert.equal(s.getTotal, 800 + 210);
  assert.equal(s.verdict, "fair"); // +1%
});
test("I add Robux: I lose the full amount", () => {
  const s = m.summarize(trade({ userAssets: [a(500)], robux: 100 }, { userAssets: [a(600)], robux: 0 }), 10);
  assert.equal(s.giveTotal, 600);
  assert.equal(s.getTotal, 600);
});
test("win and loss thresholds", () => {
  assert.equal(m.summarize(trade({ userAssets: [a(1000)], robux: 0 }, { userAssets: [a(1200)], robux: 0 }), 10).verdict, "win");
  assert.equal(m.summarize(trade({ userAssets: [a(1000)], robux: 0 }, { userAssets: [a(900)], robux: 0 }), 10).verdict, "loss");
  assert.equal(m.summarize(trade({ userAssets: [a(1000)], robux: 0 }, { userAssets: [a(1049)], robux: 0 }), 10).verdict, "fair");
});
test("my side is found by id even when listed second", () => {
  const flipped = { id: 2, offers: [{ user: them, bundles: [], userAssets: [a(1200)], robux: 0 }, { user: me, bundles: [], userAssets: [a(1000)], robux: 0 }] };
  const s = m.summarize(flipped, 10);
  assert.equal(s.giveTotal, 1000); assert.equal(s.getTotal, 1200); assert.equal(s.partner.id, 20);
});
test("no RAP data is counted, not guessed", () => {
  const s = m.summarize(trade({ userAssets: [a(null)], robux: 0 }, { userAssets: [a(null)], robux: 0 }), 10);
  assert.equal(s.verdict, "unknown"); assert.equal(s.give.unknownRap, 1);
});
// changed (was: a gift is a win, nothing is fair): Roblox takes no trade with an empty side. Breaks if one shows "+R$ 300" or "-100%"
test("a side without items is one that couldn't be read", () => {
  assert.equal(m.summarize(trade({ userAssets: [], robux: 0 }, { userAssets: [a(300)], robux: 0 }), 10).verdict, "unknown");
  assert.equal(m.summarize(trade({ userAssets: [a(300)], robux: 0 }, { userAssets: [], robux: 1000 }), 10).verdict, "unknown");
  assert.equal(m.summarize(trade({ userAssets: [], robux: 0 }, { userAssets: [], robux: 0 }), 10).verdict, "unknown");
  assert.equal(m.summarize({ id: 3, offers: [] }, 10), null);
});

test("profit and loss over completed trades", () => {
  const sum = (mine, theirs) => m.summarize(trade(mine, theirs), 10, 5);
  const wins = sum({ userAssets: [a(1000)], robux: 0 }, { userAssets: [a(1500)], robux: 0 });          // +500
  const loss = sum({ userAssets: [a(1000)], robux: 0 }, { userAssets: [a(700)], robux: 0 });           // -300
  const fair = sum({ userAssets: [a(1000)], robux: 0 }, { userAssets: [a(1020)], robux: 0 });          // +20 fair
  const taxed = sum({ userAssets: [a(1000)], robux: 0 }, { userAssets: [a(500)], robux: 1000 });       // get 500+700, +200 win
  const none = sum({ userAssets: [a(null)], robux: 0 }, { userAssets: [a(null)], robux: 0 });          // unknown
  const t = m.tally([wins, loss, fair, taxed, none, null]);
  assert.equal(t.count, 5);                       // null (failed to load) is not counted
  assert.equal(t.wins, 2); assert.equal(t.losses, 1); assert.equal(t.fair, 1); assert.equal(t.unknown, 1);
  assert.equal(t.total, 500 - 300 + 20 + 200);    // unknown trade adds nothing
  assert.equal(t.best, 500); assert.equal(t.worst, -300);
  // failing-case guard: a naive total that ignores the 30% tax would give +700 for `taxed`
  assert.notEqual(m.tally([taxed]).total, 1000 + 500 - 1000);
  assert.equal(m.tally([taxed]).total, 200);
  const e = m.tally([]); assert.equal(e.count, 0); assert.equal(e.total, 0); assert.equal(e.best, 0);
});

// ═══ Trade search / filter, risk score, completed dates, recent items (trade extras) ═══
const risk = await old("tradeRisk");
const dates = await old("tradeDates");
const near = (x, y, msg) => assert.ok(Math.abs(x - y) < 1e-9, `${msg ?? ""} expected ${y}, got ${x}`);

test("whose side is mine", () => {
  const t = { id: 1, offers: [{ user: them, bundles: [], userAssets: [], robux: 0 }, { user: me, bundles: [], userAssets: [], robux: 0 }] };
  assert.equal(m.sidesOf(t, 10).mine.user.id, 10);
  assert.equal(m.sidesOf(t, 10).theirs.user.id, 20);
  assert.equal(m.sidesOf(t, null), null);
  assert.equal(m.summarize(t, 88), null, "never assume which side belongs to an unrelated viewer");
  assert.equal(m.sidesOf({ id: 2, offers: [] }, 10), null);
});

test("search and filter", () => {
  const item = (id, name, rap = 100) => ({ id, assetId: id, name, recentAveragePrice: rap });
  const det = (id, mine, theirs) => ({ id, offers: [{ user: me, bundles: [], userAssets: mine, robux: 0 }, { user: { id: 20, name: "bobby", displayName: "Bob Builder" }, bundles: [], userAssets: theirs, robux: 0 }] });
  const d1 = det(555, [item(1, "Dominus Empyreus")], [item(2, "Valkyrie Helm")]);
  const row = (over = {}) => ({ tradeId: 555, userName: "bobby", displayName: "Bob Builder", detail: d1, verdict: "fair", riskRank: null, ...over });
  const f = (over = {}) => ({ ...m.emptyFilter(), ...over });
  assert.equal(m.isFiltering(m.emptyFilter()), false);
  assert.equal(m.isFiltering(f({ query: " " })), false);
  assert.equal(m.rowMatches(row(), f()), true);
  assert.equal(m.rowMatches(row(), f({ query: "valkyrie" })), true);           // item they give, case-insensitive
  assert.equal(m.rowMatches(row(), f({ query: "DOMINUS" })), true);            // item I give
  assert.equal(m.rowMatches(row(), f({ query: "builder" })), true);            // display name
  assert.equal(m.rowMatches(row(), f({ query: "bobby" })), true);              // user name
  assert.equal(m.rowMatches(row(), f({ query: "555" })), true);                // trade number
  assert.equal(m.rowMatches(row(), f({ query: "2" })), true);                  // asset id (also trade id contains no 2, so this is the item)
  assert.equal(m.rowMatches(row(), f({ query: "dominus valkyrie" })), true);   // every word, any order, across both sides
  assert.equal(m.rowMatches(row(), f({ query: "dominus korblox" })), false);   // one word missing -> no match
  assert.equal(m.rowMatches(row({ detail: null }), f({ query: "valkyrie" })), false); // not loaded: items unknown
  assert.equal(m.rowMatches(row({ detail: null }), f({ query: "bobby" })), true);     // ...but the name still matches
  // verdict
  assert.equal(m.rowMatches(row(), f({ verdict: "fair" })), true);
  assert.equal(m.rowMatches(row(), f({ verdict: "loss" })), false);
  assert.equal(m.rowMatches(row({ verdict: null }), f({ verdict: "fair" })), false);
  assert.equal(m.rowMatches(row({ verdict: "loss" }), f({ verdict: "loss", query: "valkyrie" })), true); // both must hold
  assert.equal(m.rowMatches(row({ verdict: "win" }), f({ verdict: "loss", query: "valkyrie" })), false);
  // risk: unscored rows are hidden while a risk filter is on; rank is a minimum
  assert.equal(m.rowMatches(row({ riskRank: null }), f({ minRisk: 2 })), false);
  assert.equal(m.rowMatches(row({ riskRank: 1 }), f({ minRisk: 2 })), false);
  assert.equal(m.rowMatches(row({ riskRank: 2 }), f({ minRisk: 2 })), true);
  assert.equal(m.rowMatches(row({ riskRank: 4 }), f({ minRisk: 2 })), true);
  assert.equal(m.rowMatches(row({ riskRank: null }), f({ minRisk: 0 })), true);
});

test("recent trade items", () => {
  const it = (id, name, rap) => ({ id, assetId: id, name, recentAveragePrice: rap });
  const tr = (id, created, mine, theirs) => ({ created, detail: { id, offers: [{ user: me, bundles: [], userAssets: mine, robux: 0 }, { user: them, bundles: [], userAssets: theirs, robux: 0 }] } });
  const trades = [
    tr(1, "2026-12-01T00:00:00Z", [it(1, "Old Gave", 10)], [it(9, "Shared", 50)]),
    tr(3, "2026-12-03T00:00:00Z", [it(2, "New Gave", 20), it(1, "Old Gave", 10)], [it(8, "Newest Got", 70)]),
    tr(2, "2026-12-02T00:00:00Z", [it(3, "Mid Gave", 30)], [it(9, "Shared", 50)]),
  ];
  const r = m.recentItems(trades, 10);
  assert.deepEqual(r.gave.map((x) => x.name), ["New Gave", "Old Gave", "Mid Gave"]);   // newest trade first, order of input does not matter
  assert.equal(r.gave.find((x) => x.assetId === 1).count, 2);                          // seen in two trades, listed once
  assert.deepEqual(r.got.map((x) => x.name), ["Newest Got", "Shared"]);
  assert.equal(r.got[1].count, 2); assert.equal(r.got[1].lastAt, "2026-12-02T00:00:00Z");
  assert.equal(m.recentItems(trades, 10, 1).gave.length, 1);                           // cap
  assert.deepEqual(m.recentItems([], 10), { gave: [], got: [] });
  // viewer on the second offer: the lists swap
  const flip = m.recentItems([{ created: "2026-12-01T00:00:00Z", detail: { id: 9, offers: [{ user: them, bundles: [], userAssets: [it(5, "Theirs", 1)], robux: 0 }, { user: me, bundles: [], userAssets: [it(6, "Mine", 1)], robux: 0 }] } }], 10);
  assert.equal(flip.gave[0].name, "Mine"); assert.equal(flip.got[0].name, "Theirs");
});

const NOW = Date.UTC(2026, 11, 15, 12);
const DAY = 86400000;
/** One point per day, d = 59..0 days ago, at the same time of day as NOW. */
const series = (f) => Array.from({ length: 60 }, (_, i) => { const d = 59 - i; return { date: new Date(NOW - d * DAY).toISOString(), value: f(d) }; });
test("item risk: what must hold for any score table", () => {
  const L = risk.RISK_LEVELS, of = (points, ctx = null, volumes = null) => risk.calculateItemRisk(points, ctx, volumes, NOW), bad = (r) => r.reasons.filter((x) => x.type === "bad").length;
  // levels: five, from the calmest to the worst, and a higher score never gives a lower one
  assert.equal(L.length, 5); assert.equal(new Set(L).size, 5);
  assert.equal(risk.levelOf(0), L[0]); assert.equal(risk.levelOf(1), L[4]);
  const ranks = Array.from({ length: 101 }, (_, i) => L.indexOf(risk.levelOf(i / 100)));
  assert.ok(ranks.every((r, i) => r >= (ranks[i - 1] ?? 0)), "levels only rise with the score"); assert.equal(new Set(ranks).size, 5, "every level can be reached");

  // a steady price is no risk, and says so in one good reason
  const calm = of(series(() => 100));
  assert.deepEqual([calm.score, calm.level, calm.insufficient, calm.reasons.map((x) => x.type)], [0, L[0], false, ["good"]]);
  // a sudden jump scores higher than a steady price, and the reason is a warning; so does a sudden fall
  const jump = of(series((d) => (d <= 2 ? 200 : 100))), fall = of(series((d) => (d <= 2 ? 50 : 100)));
  assert.ok(jump.score > calm.score && bad(jump) >= 1 && jump.reasons[0].type === "bad", "jump");
  assert.ok(fall.score > calm.score && bad(fall) >= 1, "fall");
  for (const r of [jump, fall]) assert.equal(r.level, risk.levelOf(r.score));
  // sales that dry up add risk; the same number of sales as always adds nothing
  assert.ok(of(series(() => 100), null, series((d) => (d > 30 ? (d % 2 ? 10 : 12) : 2))).score > 0, "volume drop");
  assert.equal(of(series(() => 100), null, series((d) => (d % 2 ? 10 : 12))).score, 0);
  // a burst of dear sales that lifted RAP far above the older prices is worse than the same burst with an honest RAP
  const pv = series((d) => (d === 10 ? 40 : 1)), pp = series((d) => (d === 10 ? 200 : 100)), pushed = of(pp, { rap: 300 }, pv), honest = of(pp, { rap: 100 }, pv);
  assert.ok(pushed.score > honest.score && bad(pushed) > bad(honest), "a lifted RAP");
  for (const r of [jump, fall, pushed]) assert.ok(r.score >= 0 && r.score <= 1);
});

test("the risk of a whole trade", () => {
  const asset = (id, name, rap, serial) => ({ id, assetId: id, name, recentAveragePrice: rap, ...(serial ? { serialNumber: serial } : {}) });
  const trade2 = (mine, theirs, robux = 0) => ({ id: 77, offers: [{ user: me, bundles: [], userAssets: mine, robux: 0 }, { user: them, bundles: [], userAssets: theirs, robux }] });
  const L = risk.RISK_LEVELS, item = (score, text, type) => ({ level: risk.levelOf(score), score, reasons: [{ text, type }], insufficient: false, metrics: {} });
  const spike = item(0.6, "The price jumped.", "bad");
  const calm = item(0, "Steady.", "good");
  const items = new Map([[1, spike], [2, calm]]);

  // R$ 900 spiking + R$ 100 calm: RAP-weighted 0.54. An unweighted mean would be 0.30.
  let a = risk.assessTrade(trade2([asset(9, "Mine", 1000)], [asset(1, "Hot", 900), asset(2, "Calm", 100)]), 10, items);
  near(a.score, 0.54, "weighted"); assert.equal(a.level, risk.levelOf(a.score)); assert.equal(a.rank, L.indexOf(a.level));
  assert.match(a.reasons[0], /Hot \(R\$ 900, 90% of what you receive\): The price jumped\./);
  assert.equal(a.scored, 2); assert.equal(a.unscored, 0);
  // same items, the risky one is only 10% of the value: 0.06
  a = risk.assessTrade(trade2([asset(9, "Mine", 1000)], [asset(1, "Hot", 100), asset(2, "Calm", 900)]), 10, items);
  near(a.score, 0.06, "weighted small");
  // risky item GIVEN away is not a risk to me
  a = risk.assessTrade(trade2([asset(1, "Hot", 900)], [asset(2, "Calm", 900)]), 10, items);
  assert.equal(a.score, 0); assert.equal(a.level, L[0]); assert.match(a.reasons[0], /stable prices/);
  // viewer listed second: sides still right
  const flipped = { id: 78, offers: [{ user: them, bundles: [], userAssets: [asset(2, "Calm", 900)], robux: 0 }, { user: me, bundles: [], userAssets: [asset(1, "Hot", 900)], robux: 0 }] };
  assert.equal(risk.assessTrade(flipped, 10, items).score, 0);
  assert.equal(risk.assessTrade({ id: 1, offers: [] }, 10, items), null);

  // low serial given away: one is enough for the third level, two add more, a third adds nothing; serial 11 is not low
  const calmOnly = [asset(2, "Calm", 500)];
  a = risk.assessTrade(trade2([asset(9, "Rare", 500, 3)], calmOnly), 10, items);
  const one = a.score; assert.equal(a.rank, 2, "serial"); assert.match(a.reasons.join("|"), /low serial \(Rare #3\)/);
  a = risk.assessTrade(trade2([asset(9, "Rare", 500, 10), asset(8, "Rare2", 500, 1), asset(7, "Rare3", 500, 2)], calmOnly), 10, items);
  near(a.score, 2 * one, "serial cap: two count, not three");
  a = risk.assessTrade(trade2([asset(9, "Common", 500, 11)], calmOnly), 10, items);
  assert.equal(a.score, 0);
  a = risk.assessTrade(trade2([asset(9, "Rare", 500, 3)], [asset(2, "Calm", 500, 3)]), 10, items);   // a low serial I RECEIVE is not penalised
  near(a.score, one, "only the given serial counts");

  // items we could not score (no sales history / lookup failed): not "safe"
  const thin = new Map([[1, risk.calculateItemRisk([], null, null, NOW)]]);
  a = risk.assessTrade(trade2([asset(9, "Mine", 1000)], [asset(1, "Thin", 1000)]), 10, thin);
  near(a.score, 0.1, "unscored penalty"); assert.equal(a.level, "Not enough sales data"); assert.equal(a.unscored, 1); assert.match(a.reasons.join("|"), /too little sales history/);
  a = risk.assessTrade(trade2([asset(9, "Mine", 1000)], [asset(3, "Missing", 1000)]), 10, new Map());
  near(a.score, 0.1, "missing lookup");
  // one thin item of 10% of the value: noted, no penalty
  a = risk.assessTrade(trade2([asset(9, "Mine", 1000)], [asset(2, "Calm", 900), asset(3, "Thin", 100)]), 10, items);
  assert.equal(a.score, 0); assert.equal(a.unscored, 1);
  // no RAP at all counts as unscored; a side without items is no calm one (changed: Roblox takes no such trade)
  a = risk.assessTrade(trade2([asset(9, "Mine", 1000)], [asset(2, "NoRap", null)]), 10, items);
  assert.equal(a.unscored, 1);
  a = risk.assessTrade(trade2([asset(9, "Mine", 1000)], [], 500), 10, items);
  assert.equal(a.level, "Not enough sales data"); assert.match(a.reasons[0], /shows no items/);
});

test("completed dates", () => {
  const created = Date.UTC(2026, 11, 1, 10, 0, 0);
  const iso = (ms) => new Date(ms).toISOString();
  const sys = (subject, ms, id = 1) => ({ subject, created: iso(ms), sender: { id } });
  const msgs = [   // inbox order: newest first
    sys("Trade with bob completed!", created + 6 * DAY),                    // a LATER trade with bob: outside the 5 day window
    sys("Trade with bob completed!", created + 3600e3, 5),                  // not sent by Roblox (id 5): spoof, ignored
    sys("Trade with bobby completed!", created + 3600e3),                   // other player
    sys("Trade with bob completed!", created + 2 * 3600e3),                 // the one
    sys("You have a Trade request from bob.", created + 30e3),
  ];
  let r = dates.matchMessage(msgs, "bob", created);
  assert.equal(r.completed, iso(created + 2 * 3600e3)); assert.equal(r.direction, "received");
  // no request message near the creation time -> I sent it
  r = dates.matchMessage(msgs.slice(0, 4), "bob", created);
  assert.equal(r.direction, "sent");
  assert.equal(dates.matchMessage(msgs, "alice", created), null);
  assert.equal(dates.matchMessage([sys("Trade with bob completed!", created - 1000)], "bob", created), null);   // before it was created
  // two completions inside the window: the oldest one (end of the newest-first list) wins
  r = dates.matchMessage([sys("Trade with bob completed!", created + 4 * 3600e3), sys("Trade with bob completed!", created + 3600e3)], "bob", created);
  assert.equal(r.completed, iso(created + 3600e3));

  const txs = [{ created: iso(created + 9 * DAY), agent: { id: 20 } }, { created: iso(created + 5000), agent: { id: 99 } }, { created: iso(created + 7000), agent: { id: "20" } }];
  assert.equal(dates.matchRobux(txs, 20, created).completed, iso(created + 7000));   // id compared as string, window respected
  assert.equal(dates.matchRobux(txs, 77, created), null);

  // the trade's life, from both sides, in both searches (breaks if an end before the trade or after its five days is taken for its own)
  const END = created + 5 * DAY + 2 * 60e3;
  for (const [when, fits] of [[iso(created - 1000), false], [iso(created), true], [iso(created + 5 * DAY), true], [iso(END), true], [iso(END + 1), false], ["someday", false]]) {
    assert.equal(dates.matchMessage([{ ...sys("Trade with bob completed!", created), created: when }], "bob", created)?.completed, fits ? when : undefined, when);
    assert.equal(dates.matchRobux([{ created: when, agent: { id: 20 } }], 20, created)?.completed, fits ? when : undefined, when);
  }

  const big = {}; for (let i = 1; i <= 12; i++) big[i] = { completed: "x" + i };
  const capped = dates.capDates(big, 10);
  assert.deepEqual(Object.keys(capped).map(Number), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);   // oldest trade ids dropped
  assert.equal(dates.capDates({ 1: { completed: "a" } }, 10)[1].completed, "a");
});

test("an unpriced item is not a total loss", () => {
  const partial = m.summarize(trade({ userAssets: [a(200)] }, { userAssets: [a(null)] }), 10);
  assert.equal(partial.verdict, "unknown");
  assert.equal(m.tally([partial]).total, 0, "an unpriced item is not a total loss");
});
