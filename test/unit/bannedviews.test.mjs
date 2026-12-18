// Banned profile rows (src/shared/bannedViews.ts): paging, late answers, lazy loads, blocked vs empty, friend names and group icons by id.
// Last block: the shipped page code has no tabs and never asks the removed Outfits / Inventory services.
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
// Friends use the production minimum: 8 portraits in the measured 882px row (946px page - 2x12 page - 2x20 card padding), 6 for Wearing/Groups
const ROW = 946 - 2 * 12 - 2 * 20;
assert.equal(m.perPage(ROW, m.FRIEND_CARD), 8, "8 friends fit the full-width row");
assert.ok(8 * m.FRIEND_CARD + 7 * 12 <= ROW, "8 cards + 7 gaps fit");
assert.ok(m.FRIEND_CARD >= 92, "the 92px circle fits a card");
assert.equal(m.perPage(ROW), 6, "Wearing and Groups stay at 6");
assert.equal(m.perPage(500, m.FRIEND_CARD), 4);
assert.equal(m.perPage(150, m.FRIEND_CARD), 2);

// picture fallback letter: from the known name only (an id-only friend shows none until its name lands)
assert.equal(m.initialOf("synth_3"), "S");
assert.equal(m.initialOf("  pal"), "P");
assert.equal(m.initialOf(""), "");
assert.equal(m.initialOf("シドコロ"), "シ");
assert.equal(m.initialOf("😀 Fan club"), "😀", "whole emoji, not half a surrogate pair");

// page labels and end states
assert.deepEqual(m.pageState(0, 6, 21, true), { label: "1–6 of 21", prev: false, next: true });
assert.deepEqual(m.pageState(18, 6, 21, true), { label: "19–21 of 21", prev: true, next: false });
assert.deepEqual(m.pageState(0, 6, 7, false), { label: "1–6 of 7+", prev: false, next: true });
assert.deepEqual(m.pageState(0, 6, 0, true), { label: "", prev: false, next: false });

// why a list is missing
assert.equal(m.blockedKind({ status: 400 }), "unavailable");
assert.equal(m.blockedKind({ status: 403 }), "denied");
assert.equal(m.blockedKind({ status: 429 }), "busy");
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
  const rows = m.friendRows([{ id: 3, name: "", displayName: "" }, { id: 1, name: "" }, { id: 3 }, { id: -1 }, { id: "9" }, null, { id: 2 }]);
  assert.deepEqual(rows.map((r) => r.id), [3, 1, 2]);
  assert.equal(m.mergeNames(rows, [{ id: 2, name: "bee", displayName: "Bee" }, { id: 3, name: "cee", displayName: "" }, { id: 77, name: "x" }]), 2);
  assert.deepEqual(rows.map((r) => [r.id, r.name, r.displayName]), [[3, "cee", ""], [1, "", ""], [2, "bee", "Bee"]]);
}

// groups: groups/roles answer -> valid ids once, in Roblox's order; a missing role is "", never "undefined"
{
  const G = (id, name, role) => ({ group: { id, name, memberCount: 5 }, ...(role ? { role: { name: role, rank: 1 } } : {}) });
  const rows = m.groupRows([null, { group: null }, { group: { name: "no id" } }, G(7, " Seven ", "Owner"), G(7, "dup", "x"), { group: { id: -5, name: "neg" } },
    { group: { id: "8", name: "string id" } }, G(9, "", null), G(2 ** 60, "unsafe", "x"), G(3, "Three", "Member")]);
  assert.deepEqual(rows, [{ id: 7, name: "Seven", role: "Owner" }, { id: 9, name: "Group 9", role: "" }, { id: 3, name: "Three", role: "Member" }]);
  assert.deepEqual(m.groupRows({ data: [] }), [], "not an array");
  const icons = m.iconMap({ data: [{ targetId: 3, state: "Completed", imageUrl: "https://tr.rbxcdn.com/a.png" }, { targetId: 7, state: "Pending", imageUrl: "https://tr.rbxcdn.com/b.png" },
    { targetId: 9, state: "Completed", imageUrl: "https://evil.example/x.png" }, { targetId: 9, state: "Completed", imageUrl: "javascript:alert(1)" }, null] });
  assert.deepEqual([...icons], [[3, "https://tr.rbxcdn.com/a.png"]]);
}

// controller: Wearing paging, filter and back to All, resize keeps the first card visible
const wearing = (rows, by = {}) => ({ empty: "none", filters: [{ id: "All" }, ...Object.keys(by).map((id) => ({ id }))], open: (f) => m.Feed.of(f === "All" ? rows : by[f]) });
{
  const views = []; const items = Array.from({ length: 21 }, (_, i) => i);
  const p = m.createRow(wearing(items, { Gear: [20] }), (v) => views.push(v));
  await p.show();
  assert.deepEqual([last(views).label, last(views).items.length, last(views).prev, last(views).next, last(views).count], ["1–6 of 21", 6, false, true, 21]);
  for (let i = 0; i < 5; i++) await p.page(1);
  assert.deepEqual([last(views).label, last(views).items, last(views).next], ["19–21 of 21", [18, 19, 20], false], "next stops at the end");
  await p.resize(4);
  assert.equal(last(views).items[0], 16, "resize keeps the page holding card 19");
  await p.filter("Gear");
  assert.deepEqual([last(views).label, last(views).items, last(views).filter], ["1–1 of 1", [20], "Gear"]);
  await p.filter("All");
  assert.deepEqual([last(views).label, last(views).prev], ["1–4 of 21", false], "back to All starts at the first card");
  await p.page(-1);
  assert.equal(last(views).items[0], 0, "prev at the start stays put");
}

// lazy: nothing loads before show(); a resize before it only sets the page size. Errors are shown, kept and never retried on their own.
{
  const views = []; let opens = 0, loads = 0;
  const p = m.createRow({ empty: "No friends.", explain: async (k) => (k === "denied" ? "152 friends. Not shared." : null),
    open: () => { opens++; return new m.Feed(async () => { loads++; throw { status: 403 }; }); } }, (v) => views.push(v));
  await p.resize(8); await tick();
  assert.deepEqual([opens, loads, views.length], [0, 0, 0], "no request before the section is shown");
  await p.show();
  assert.deepEqual([last(views).msg, last(views).count, last(views).prev, last(views).next], ["152 friends. Not shared.", null, false, false], "blocked: count text, no zero, no arrows");
  await p.resize(4); await p.page(1); await p.show();
  assert.deepEqual([opens, loads], [1, 1], "a blocked list is never asked again");
  for (const [status, want] of [[400, "Groups unavailable."], [429, /limiting.*Reload/], [500, /Couldn't load.*Reload/]]) {
    const vs = []; let n = 0;
    const r = m.createRow({ empty: "No groups.", msgs: { unavailable: "Groups unavailable." }, open: () => new m.Feed(async () => { n++; throw { status }; }) }, (v) => vs.push(v));
    await r.show(); await r.resize(3); await r.show();
    assert.match(last(vs).msg, want instanceof RegExp ? want : new RegExp(want));
    assert.equal(n, 1, `status ${status}: no automatic retry`);
  }
  const vs = [];
  await m.createRow({ empty: "No groups.", open: () => new m.Feed(async () => ({ rows: [], next: null })) }, (v) => vs.push(v)).show();
  assert.deepEqual([last(vs).msg, last(vs).count], ["No groups.", null], "empty: its own text, distinct from blocked, no count");
}

// a late answer never paints over a newer view; decorate (names / prices / icons) redraws only the view it was asked for
{
  const views = []; const ds = [];
  const p = m.createRow({ empty: "-", open: () => m.Feed.of(Array.from({ length: 12 }, (_, i) => i)), decorate: () => { const d = defer(); ds.push(d); return d.p; } }, (v) => views.push(v));
  const going = p.show(); await tick();
  p.page(1); await tick();
  const before = views.length;
  ds[0].res(true); await going; await tick();
  assert.equal(views.length, before, "page 1's late decorate does not redraw page 2");
  ds[1].res(true); await tick(); await tick();
  assert.equal(views.length, before + 1); assert.equal(last(views).items[0], 6);
}

// friend names: the latest view repaints when a lookup started by an older view lands (Next, resize, back)
const friendsRow = (lookup) => ({ empty: "-", open: () => m.Feed.of(m.friendRows(Array.from({ length: 152 }, (_, i) => ({ id: i + 1, name: "" })))), decorate: m.nameFiller(lookup) });
const snap = (views) => (v) => views.push({ ...v, items: v.items.map((x) => ({ ...x })) }); // rows as painted, not as mutated later
const named = (ids) => ids.map((id) => ({ id, name: "u" + id, displayName: "" })).reverse(); // unordered answer
{
  const views = []; const calls = []; const lookup = (ids) => { const d = defer(); calls.push({ ids, d }); return d.p; };
  const p = m.createRow(friendsRow(lookup), snap(views));
  p.show(); await tick();
  p.page(1); await tick();           // page 2: ids 7-12, already in the first batch
  p.resize(4); await tick();
  p.page(-1); await tick(); p.page(1); await tick();
  assert.equal(calls.length, 1, "one lookup for the first 100, none repeated");
  calls[0].d.res(named(calls[0].ids)); await tick(); await tick();
  assert.deepEqual(last(views).items.map((f) => f.name), ["u5", "u6", "u7", "u8"], "latest view shows names from the older view's lookup");
  assert.equal(last(views).count, 152);
}
// a page straddling 100 waits on both batches, whichever finishes last
for (const order of [[1, 0], [0, 1]]) {
  const views = []; const calls = []; const lookup = (ids) => { const d = defer(); calls.push({ ids, d }); return d.p; };
  const p = m.createRow(friendsRow(lookup), snap(views));
  p.resize(8); await tick(); p.show(); await tick();
  for (let i = 0; i < 12; i++) { p.page(1); await tick(); }
  assert.deepEqual([calls.length, calls[1].ids[0], calls[1].ids.length], [2, 101, 52]);
  const [x, y] = order;
  calls[x].d.res(named(calls[x].ids)); await tick(); await tick();
  assert.ok(last(views).items.some((f) => !f.name), "one batch still pending");
  calls[y].d.res(named(calls[y].ids)); await tick(); await tick();
  assert.deepEqual(last(views).items.map((f) => f.id + ":" + f.name), [97, 98, 99, 100, 101, 102, 103, 104].map((id) => id + ":u" + id));
  assert.equal(last(views).label, "97–104 of 152");
}

// group icons: one batched lookup, a late unordered answer lands on the right groups, a failed lookup leaves placeholders and is not repeated
{
  const views = []; const calls = []; const lookup = (ids) => { const d = defer(); calls.push({ ids, d }); return d.p; };
  const rows = m.groupRows(Array.from({ length: 14 }, (_, i) => ({ group: { id: 100 + i, name: "G" + i } })));
  const p = m.createRow({ empty: "-", open: () => m.Feed.of(rows), decorate: m.iconFiller(lookup) }, snap(views));
  p.show(); await tick(); p.page(1); await tick();
  assert.deepEqual([calls.length, calls[0].ids.length], [1, 14], "one request for every icon");
  calls[0].d.res({ data: calls[0].ids.filter((id) => id !== 107).reverse().map((id) => ({ targetId: id, state: "Completed", imageUrl: `https://tr.rbxcdn.com/${id}.png` })) });
  await tick(); await tick();
  assert.deepEqual(last(views).items.map((g) => g.id + ":" + g.icon), [106, 107, 108, 109, 110, 111].map((id) => id + ":" + (id === 107 ? "" : `https://tr.rbxcdn.com/${id}.png`)));
  const failing = m.groupRows([{ group: { id: 1, name: "a" } }]); let n = 0;
  const q = m.createRow({ empty: "-", open: () => m.Feed.of(failing), decorate: m.iconFiller(async () => { n++; throw { status: 500 }; }) }, () => {});
  await q.show(); await q.resize(3); await q.show();
  assert.deepEqual([n, failing[0].icon], [1, ""], "failed icons: placeholder, asked once");
}

// shipped code: no tab bar, no Outfits / Inventory calls (red against the old tabbed build, green now)
const removedServices = (code) => [/\/outfits\?|v2\/avatar\/users\/\$\{[^}]+\}\/outfits/, /can-view-inventory|canViewUrl/, /inventory\.roblox\.com/, /role:\s*"tab(list|panel)?"/]
  .filter((re) => re.test(code)).map(String);
for (const entry of ["src/content/banned.ts", "src/content/bannedPanel.ts"]) {
  const b = await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", write: false, logLevel: "silent" });
  assert.deepEqual(removedServices(b.outputFiles[0].text), [], entry + " ships no tabs or removed services");
}
console.log("bannedviews: ok");
