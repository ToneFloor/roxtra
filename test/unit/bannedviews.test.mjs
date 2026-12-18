// Banned profile tabs (src/shared/bannedViews.ts): paging, late answers, lazy loads, blocked vs empty, friend names by id.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/bannedViews.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const tick = () => new Promise((r) => setTimeout(r, 0));
const defer = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); return { p, res, rej }; };
const last = (views) => views[views.length - 1];

// row width -> cards per page (2..8)
assert.equal(m.perPage(906), 6);
assert.equal(m.perPage(0), 2);
assert.equal(m.perPage(5000), 8);

// page labels and end states
assert.deepEqual(m.pageState(0, 6, 21, true), { label: "1–6 of 21", prev: false, next: true });
assert.deepEqual(m.pageState(18, 6, 21, true), { label: "19–21 of 21", prev: true, next: false });
assert.deepEqual(m.pageState(0, 6, 7, false), { label: "1–6 of 7+", prev: false, next: true });
assert.deepEqual(m.pageState(0, 6, 0, true), { label: "", prev: false, next: false });

// keyboard on the tab list
assert.equal(m.tabKey("ArrowRight", 3, 4), 0);
assert.equal(m.tabKey("ArrowLeft", 0, 4), 3);
assert.equal(m.tabKey("End", 0, 4), 3);
assert.equal(m.tabKey("Home", 2, 4), 0);
assert.equal(m.tabKey("Enter", 2, 4), -1);

// why a list is missing
assert.equal(m.blockedKind({ status: 400 }), "unavailable");
assert.equal(m.blockedKind({ status: 403 }), "denied");
assert.equal(m.blockedKind({ status: 429 }), "busy");
assert.equal(m.blockedKind({ kind: "private" }), "private");
assert.equal(m.blockedKind(new Error("x")), "error");

// Feed: pages by cursor past 100 rows; a repeated cursor ends instead of looping
{
  const calls = [];
  const f = new m.Feed(async (c) => { calls.push(c); const i = calls.length; return { rows: Array.from({ length: i < 3 ? 100 : 52 }, (_, k) => i * 1000 + k), next: i < 3 ? "c" + i : null }; });
  await f.fill(101);
  assert.deepEqual(calls, ["", "c1"]); assert.equal(f.rows.length, 200); assert.equal(f.done, false);
  await f.fill(1000);
  assert.equal(f.rows.length, 252); assert.equal(f.done, true); assert.equal(calls.length, 3);
  let n = 0; const g = new m.Feed(async () => ({ rows: [n++], next: "same" }));
  await g.fill(10);
  assert.equal(g.rows.length, 2, "same cursor twice stops"); assert.equal(g.done, true);
}

// friends: ids with blank names, names filled by id from an unordered answer that misses one id
{
  const rows = m.friendRows([{ id: 3, name: "", displayName: "" }, { id: 1, name: "" }, { id: 3 }, { id: -1 }, { id: "9" }, { id: 2 }]);
  assert.deepEqual(rows.map((r) => r.id), [3, 1, 2]);
  assert.equal(m.mergeNames(rows, [{ id: 2, name: "bee", displayName: "Bee" }, { id: 3, name: "cee", displayName: "" }, { id: 77, name: "x" }]), 2);
  assert.deepEqual(rows.map((r) => [r.id, r.name, r.displayName]), [[3, "cee", ""], [1, "", ""], [2, "bee", "Bee"]]);
}

// controller: Wearing paging, filter and back to All, resize keeps the first card visible
const wearing = (rows, by = {}) => ({ id: "wearing", label: "Wearing", empty: "none", filters: [{ id: "All" }, ...Object.keys(by).map((id) => ({ id }))], open: (f) => m.Feed.of(f === "All" ? rows : by[f]) });
{
  const views = []; const items = Array.from({ length: 21 }, (_, i) => i);
  const p = m.createPanel([wearing(items, { Gear: [20] })], (v) => views.push(v));
  await p.show();
  assert.deepEqual([last(views).label, last(views).items.length, last(views).prev, last(views).next], ["1–6 of 21", 6, false, true]);
  for (let i = 0; i < 5; i++) await p.page(1);
  assert.deepEqual([last(views).label, last(views).items, last(views).next], ["19–21 of 21", [18, 19, 20], false], "next stops at the end");
  await p.resize(4);
  assert.equal(last(views).items[0], 16, "resize keeps the page holding card 19");
  await p.filter("Gear");
  assert.deepEqual([last(views).label, last(views).items], ["1–1 of 1", [20]]);
  await p.filter("All");
  assert.deepEqual([last(views).label, last(views).prev], ["1–4 of 21", false], "back to All starts at the first card");
  await p.page(-1);
  assert.equal(last(views).items[0], 0, "prev at the start stays put");
}

// controller: lazy loads, stale answers dropped, blocked vs empty, retry only on reopen
{
  const views = []; const opened = []; const late = defer(); let outfitsLoads = 0, friendsLoads = 0, invLoads = 0;
  const tabs = [
    wearing([]),
    { id: "outfits", empty: "No saved outfits.", msgs: { unavailable: "Outfits unavailable." },
      open: () => { opened.push("outfits"); return new m.Feed(async () => { outfitsLoads++; throw { status: 400 }; }); } },
    { id: "friends", empty: "No friends.", explain: async (k) => (k === "denied" ? "152 friends. Not shared." : null),
      open: () => { opened.push("friends"); return new m.Feed(async () => { friendsLoads++; if (friendsLoads === 1) return late.p; throw { status: 403 }; }); } },
    { id: "inv", empty: "Nothing.", open: () => new m.Feed(async () => { invLoads++; throw { status: 429 }; }) },
  ];
  const p = m.createPanel(tabs, (v) => views.push(v));
  await p.show();
  assert.deepEqual(opened, [], "no tab loads before it is selected");
  assert.equal(last(views).msg, "none", "Wearing with no items shows its own empty text");
  const slow = p.select("friends");
  assert.equal(last(views).msg, "Loading…");
  await p.select("outfits");
  assert.equal(last(views).msg, "Outfits unavailable.", "blocked text, not the empty text");
  late.res({ rows: [{ id: 1 }], next: null }); await slow; await tick();
  assert.deepEqual([last(views).tab, last(views).msg, last(views).items], ["outfits", "Outfits unavailable.", []], "a late Friends answer does not replace Outfits");
  await p.select("friends");
  assert.deepEqual([last(views).tab, last(views).items.length, friendsLoads], ["friends", 1, 1], "Friends kept its loaded rows");
  await p.select("outfits"); await p.select("wearing"); await p.select("outfits");
  assert.equal(outfitsLoads, 1, "a blocked list is not asked again");
  await p.select("inv");
  assert.match(last(views).msg, /limiting/);
  await p.select("outfits"); await p.select("inv");
  assert.equal(invLoads, 2, "rate-limited: reopening the tab asks again (and only then)");
}

// friends denied -> public count text; empty list -> empty text (different messages)
{
  const views = [];
  const p = m.createPanel([wearing([1]),
    { id: "f", empty: "No friends.", explain: async () => "152 friends. Not shared.", open: () => new m.Feed(async () => { throw { status: 403 }; }) },
    { id: "g", empty: "No friends.", open: () => new m.Feed(async () => ({ rows: [], next: null })) }], (v) => views.push(v));
  await p.select("f"); assert.equal(last(views).msg, "152 friends. Not shared.");
  await p.select("g"); assert.equal(last(views).msg, "No friends.");
}

// inventory gate: a denied flag means no list request at all; allowed pages past 100
{
  const views = []; let listCalls = 0;
  const gated = (ok) => ({ id: "inv" + ok, empty: "Nothing.", msgs: { private: "This inventory is private." },
    open: () => new m.Feed(async (c) => { if (!ok) throw { kind: "private" }; listCalls++; return { rows: Array.from({ length: c ? 30 : 100 }, (_, i) => (c ? 100 : 0) + i), next: c ? null : "p2" }; }) });
  const p = m.createPanel([wearing([1]), gated(false), gated(true)], (v) => views.push(v));
  await p.resize(8);
  await p.select("invfalse");
  assert.deepEqual([last(views).msg, listCalls], ["This inventory is private.", 0]);
  await p.select("invtrue");
  assert.equal(last(views).label, "1–8 of 100+");
  for (let i = 0; i < 12; i++) await p.page(1);
  assert.deepEqual([last(views).label, last(views).next, listCalls], ["97–104 of 130", true, 2]);
  for (let i = 0; i < 9; i++) await p.page(1);
  assert.deepEqual([last(views).label, last(views).next], ["129–130 of 130", false]);
}

// decorate (names / prices) redraws only while the same view is showing
{
  const views = []; const d = defer();
  const p = m.createPanel([wearing([1]), { id: "f", empty: "-", open: () => m.Feed.of([{ id: 1, name: "" }]), decorate: () => d.p },
    { id: "o", empty: "-", open: () => m.Feed.of([9]) }], (v) => views.push(v));
  const going = p.select("f"); await tick();
  await p.select("o"); const before = views.length;
  d.res(true); await going;
  assert.equal(views.length, before, "late names never redraw another tab");
}
// friend names: the latest view repaints when a lookup started by an older view lands (Next, resize, leave + return)
const friendsTab = (lookup) => ({ id: "f", empty: "-", open: () => m.Feed.of(m.friendRows(Array.from({ length: 152 }, (_, i) => ({ id: i + 1, name: "" })))), decorate: m.nameFiller(lookup) });
const snap = (views) => (v) => views.push({ ...v, items: v.items.map((x) => ({ ...x })) }); // names as painted, not as mutated later
const named = (ids) => ids.map((id) => ({ id, name: "u" + id, displayName: "" })).reverse(); // unordered answer
{
  const views = []; const calls = []; const lookup = (ids) => { const d = defer(); calls.push({ ids, d }); return d.p; };
  const p = m.createPanel([wearing([1]), friendsTab(lookup), { id: "o", empty: "-", open: () => m.Feed.of([9]) }], snap(views));
  p.select("f"); await tick();
  p.page(1); await tick();           // page 2: ids 7-12, already in the first batch
  p.resize(4); await tick();
  p.select("o"); await tick(); p.select("f"); await tick(); p.page(1); await tick();
  assert.equal(calls.length, 1, "one lookup for the first 100, none repeated");
  calls[0].d.res(named(calls[0].ids)); await tick(); await tick();
  const v = last(views);
  assert.deepEqual([v.tab, v.items.map((f) => f.name)], ["f", ["u5", "u6", "u7", "u8"]], "latest view shows names from the older view's lookup");
}
// a page straddling 100 waits on both batches, whichever finishes last
for (const order of [[1, 0], [0, 1]]) {
  const views = []; const calls = []; const lookup = (ids) => { const d = defer(); calls.push({ ids, d }); return d.p; };
  const p = m.createPanel([wearing([1]), friendsTab(lookup)], snap(views));
  p.resize(8); await tick(); p.select("f"); await tick();
  for (let i = 0; i < 12; i++) { p.page(1); await tick(); }
  assert.deepEqual([calls.length, calls[1].ids[0], calls[1].ids.length], [2, 101, 52]);
  const [x, y] = order;
  calls[x].d.res(named(calls[x].ids)); await tick(); await tick();
  assert.ok(last(views).items.some((f) => !f.name), "one batch still pending");
  calls[y].d.res(named(calls[y].ids)); await tick(); await tick();
  assert.deepEqual(last(views).items.map((f) => f.id + ":" + f.name), [97, 98, 99, 100, 101, 102, 103, 104].map((id) => id + ":u" + id));
  assert.equal(last(views).label, "97–104 of 152");
}
console.log("bannedviews: ok");
