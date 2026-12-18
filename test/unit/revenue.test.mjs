// Revenue analytics maths (src/shared/revenue.ts): period buckets, compare, top items, shares, CSV. UTC everywhere so the machine time zone does not matter.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const m = await load("src/shared/revenue.ts");
const tx = await load("src/shared/transactions.ts");

const D = 86400000;
const T0 = Date.UTC(2026, 11, 14, 12); // Monday 2026-12-14 12:00 UTC
const sale = (i, daysAgo, amount, o = {}) => ({ id: i, idHash: "s" + i, transactionType: "Sale", created: new Date(T0 - daysAgo * D).toISOString(), isPending: !!o.pending,
  agent: { id: 1, type: "User", name: "Buyer" }, details: { id: o.item ?? 1, name: o.name ?? "Sword", type: o.type ?? "GamePass" }, currency: { amount, type: "Robux" } });
const rows = tx.normaliseAll([sale(1, 0, 100), sale(2, 0, 50, { pending: true }), sale(3, 1, 30, { item: 2, name: "Shield", type: "DeveloperProduct" }), sale(4, 3, 20),
  sale(5, 9, 70, { item: 2, name: "Shield", type: "DeveloperProduct" }), sale(6, 12, 10), sale(7, 40, 999)]);

// ── day / week starts ──
assert.equal(m.startOfDay(T0, true), Date.UTC(2026, 11, 14));
assert.equal(m.startOfWeek(T0, true), Date.UTC(2026, 11, 14), "Monday is its own week start");
assert.equal(m.startOfWeek(T0 + 6 * D, true), Date.UTC(2026, 11, 14), "Sunday belongs to the week that started on Monday");
assert.equal(m.startOfWeek(T0 + 7 * D, true), Date.UTC(2026, 11, 21));

// ── daily buckets: gaps filled, range bounds respected ──
const days = m.buckets(rows, { from: T0 - 6 * D, to: T0, grain: "day", utc: true });
assert.equal(days.length, 7, "7 days, gaps included");
assert.deepEqual(days.map((p) => p.key), ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"]);
assert.equal(days[6].total, 150); assert.equal(days[6].count, 2); assert.equal(days[6].pending, 50);
assert.equal(days[5].total, 30); assert.equal(days[3].total, 20); assert.equal(days[0].total, 0);
assert.equal(days.reduce((a, p) => a + p.total, 0), 200, "rows older than the range are left out");

// ── weekly buckets ──
const weeks = m.buckets(rows, { from: T0 - 13 * D, to: T0, grain: "week", utc: true });
assert.deepEqual(weeks.map((p) => p.key), ["2026-11-30", "2026-12-07", "2026-12-14"]);
assert.deepEqual(weeks.map((p) => p.total), [70 + 10, 30 + 20, 150]);
assert.equal(m.buckets([], { from: T0 - 1000 * D, to: T0, grain: "day", utc: true, max: 30 }).length, 30, "bucket count is capped");

// ── compare: last 7 days vs the 7 before ──
const c = m.compare(rows, T0, 7, rows[rows.length - 1].at, false);
assert.equal(c.cur.total, 200); assert.equal(c.cur.count, 4); assert.equal(c.cur.avg, 50); assert.equal(c.cur.pending, 50);
assert.equal(c.prev.total, 80); assert.equal(c.prev.count, 2);
assert.equal(Math.round(c.change * 1000) / 1000, 1.5);
assert.equal(c.complete, true, "rows reach back 40 days");
const c2 = m.compare(rows.slice(0, 3), T0, 7, rows[2].at, false);
assert.equal(c2.complete, false, "loaded rows stop inside the previous window");
assert.equal(c2.change, null, "no previous revenue -> no % change");
assert.equal(m.compare(rows.slice(0, 3), T0, 7, rows[2].at, true).complete, true, "Roblox had no older rows");

// ── top items ──
const top = m.topItems(rows, 5);
assert.equal(top[0].name, "Sword"); assert.equal(top[0].total, 100 + 50 + 20 + 10 + 999); assert.equal(top[0].count, 5); assert.equal(top[0].type, "Game pass");
assert.equal(top[1].name, "Shield"); assert.equal(top[1].type, "Developer product"); assert.equal(top[1].count, 2);
assert.ok(Math.abs(top[0].share + top[1].share - 1) < 1e-9);
assert.equal(m.topItems(rows, 1).length, 1);

// ── shares and user income ──
const sh = m.shares([{ key: "a", label: "A", value: 50 }, { key: "b", label: "B", value: -200 }, { key: "z", label: "Z", value: 0 }]);
assert.deepEqual(sh.map((l) => [l.key, l.share]), [["b", 1], ["a", 0.25]], "zero lines dropped, biggest absolute first");
const inc = m.userIncomeLines({ salesTotal: 500, purchasesTotal: -40, premiumPayoutsTotal: 20, groupPayoutsTotal: 0, weird: 3, devexTotal: 10 });
assert.deepEqual(inc.map((l) => l.key).sort(), ["premiumPayoutsTotal", "salesTotal"]);
assert.equal(m.userIncomeLines(null).length, 0);

// ── axis ──
assert.equal(m.niceMax(0), 1); assert.equal(m.niceMax(7), 10); assert.equal(m.niceMax(180), 200); assert.equal(m.niceMax(230), 250); assert.equal(m.niceMax(4100), 5000);
assert.equal(m.loadFrom(T0, 30), T0 - 60 * D);

// ── CSV ──
const csv1 = m.bucketsCsv(days.slice(-2), "day");
assert.equal(csv1, "Day,Robux,Pending Robux,Transactions\r\n2026-12-13,30,0,1\r\n2026-12-14,150,50,2\r\n");
assert.ok(m.bucketsCsv([], "week").startsWith("Week starting,"));
const csv2 = m.itemsCsv([{ id: null, name: "=cmd()", type: "Item", count: 1, total: 5, share: 0.123456 }]);
assert.equal(csv2.split("\r\n")[1], ",'=cmd(),Item,1,5,0.1235", "formula text is neutralised, share rounded");
assert.equal(m.linesCsv([{ label: "Sales, all", value: 3 }]).split("\r\n")[1], '"Sales, all",3');
console.log("revenue.test ok");
