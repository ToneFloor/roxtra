import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/transactions.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const raw = (o = {}) => ({
  id: 1, idHash: "h1", transactionType: "Purchase", created: "2026-12-01T10:00:00Z", isPending: false,
  agent: { id: 5, type: "User", name: "Builder" },
  details: { id: 100, name: "Cool Hat", type: "Asset", place: null },
  currency: { amount: -50, type: "Robux" }, ...o,
});

// ── normalise ──
let t = m.normalise(raw());
assert.equal(t.amount, -50); assert.equal(t.name, "Cool Hat"); assert.equal(t.counterparty, "Builder"); assert.equal(t.itemId, 100);
assert.equal(m.normalise(raw({ currency: { amount: 50, type: "Robux" } })).amount, -50, "Purchase is always spend, even if API sends +");
assert.equal(m.normalise(raw({ transactionType: "Sale", currency: { amount: -30, type: "Robux" } })).amount, 30, "Sale is always income");
assert.equal(m.normalise(raw({ transactionType: "CurrencyTransfer", currency: { amount: -7, type: "Robux" } })).amount, -7, "mixed type keeps its sign");
assert.equal(m.normalise(raw({ transactionType: "CurrencyTransfer", currency: { amount: 7, type: "Robux" } })).amount, 7);
assert.equal(m.normalise(raw({ created: "garbage" })), null);
assert.equal(m.normalise(raw({ currency: null })), null);
assert.equal(m.normalise(raw({ currency: { type: "Robux" } })), null);
assert.equal(m.normalise({ created: "2026-01-01T00:00:00Z", currency: { amount: 1 } }), null, "no type");
t = m.normalise(raw({ details: null, agent: null, idHash: null, id: null }));
assert.equal(t.name, ""); assert.equal(t.itemId, null); assert.ok(t.key.length > 0);

const list = [
  raw({ idHash: "a", created: "2026-12-01T23:30:00Z", details: { id: 1, name: "Red Hat" }, currency: { amount: -100, type: "Robux" } }),
  raw({ idHash: "b", created: "2026-12-02T00:30:00Z", details: { id: 2, name: "Blue Hat" }, currency: { amount: -40, type: "Robux" } }),
  raw({ idHash: "c", created: "2026-12-02T12:00:00Z", details: { id: 1, name: "Red Hat" }, currency: { amount: -100, type: "Robux" } }),
  raw({ idHash: "d", created: "2026-11-15T12:00:00Z", transactionType: "Sale", details: { id: 9, name: "My Shirt" }, agent: { name: "Buyer, Inc" }, currency: { amount: 70, type: "Robux" } }),
  raw({ idHash: "a", created: "2026-12-01T23:30:00Z", details: { id: 1, name: "Red Hat" }, currency: { amount: -100, type: "Robux" } }), // duplicate of a
  raw({ idHash: "z", created: "bad" }),
];
const all = m.normaliseAll(list);
assert.equal(all.length, 4, "duplicate and bad rows dropped");
assert.deepEqual(all.map((x) => x.key), ["c", "b", "a", "d"], "newest first");

// ── filter ── (utc:true so the test does not depend on the machine time zone)
const U = { utc: true };
assert.equal(m.filterTx(all, { ...U }).length, 4);
assert.deepEqual(m.filterTx(all, { ...U, from: "2026-12-02" }).map((x) => x.key), ["c", "b"], "from is inclusive");
assert.deepEqual(m.filterTx(all, { ...U, to: "2026-12-01" }).map((x) => x.key), ["a", "d"], "to is inclusive");
assert.deepEqual(m.filterTx(all, { ...U, from: "2026-12-01", to: "2026-12-01" }).map((x) => x.key), ["a"], "single day");
assert.deepEqual(m.filterTx(all, { ...U, text: "RED" }).map((x) => x.key), ["c", "a"], "case-insensitive text");
assert.deepEqual(m.filterTx(all, { ...U, text: "hat red" }).map((x) => x.key), ["c", "a"], "all words must match, any order");
assert.deepEqual(m.filterTx(all, { ...U, text: "buyer" }).map((x) => x.key), ["d"], "matches counterparty");
assert.equal(m.filterTx(all, { ...U, text: "nonexistent" }).length, 0);
assert.deepEqual(m.filterTx(all, { ...U, type: "Sale" }).map((x) => x.key), ["d"]);
assert.equal(m.filterTx(all, { ...U, type: "all" }).length, 4);
assert.deepEqual(m.filterTx(all, { ...U, type: "Purchase", from: "2026-12-02", text: "blue" }).map((x) => x.key), ["b"], "filters combine");

// ── totals ──
const g = m.grandTotals(all);
assert.deepEqual(g, { count: 4, spent: 240, earned: 70, net: -170, pending: 0 });
assert.equal(m.grandTotals([]).count, 0);
const days = m.totalsByDay(all, true);
assert.deepEqual(days.map((d) => [d.key, d.spent, d.earned, d.count]), [["2026-11-15", 0, 70, 1], ["2026-12-01", 100, 0, 1], ["2026-12-02", 140, 0, 2]]);
const months = m.totalsByMonth(all, true);
assert.deepEqual(months.map((d) => [d.key, d.spent, d.earned]), [["2026-11", 0, 70], ["2026-12", 240, 0]]);
const items = m.totalsByItem(all);
assert.equal(items[0].name, "Red Hat"); assert.equal(items[0].spent, 200); assert.equal(items[0].count, 2);
assert.equal(items[1].name, "Blue Hat"); assert.equal(items.length, 3);
// unnamed items group together instead of crashing
const unk = m.totalsByItem(m.normaliseAll([raw({ idHash: "u1", details: null }), raw({ idHash: "u2", details: null })]));
assert.equal(unk.length, 1); assert.equal(unk[0].name, "(unknown)"); assert.equal(unk[0].count, 2);

// ── CSV ──
assert.equal(m.csvCell("plain"), "plain");
assert.equal(m.csvCell("a,b"), '"a,b"', "comma quoted");
assert.equal(m.csvCell('say "hi"'), '"say ""hi"""', "quotes doubled");
assert.equal(m.csvCell("line1\nline2"), '"line1\nline2"', "newline quoted");
assert.equal(m.csvCell("a\r\nb"), '"a\r\nb"');
assert.equal(m.csvCell("=1+1"), "'=1+1");
assert.equal(m.csvCell("+SUM(A1)"), "'+SUM(A1)");
assert.equal(m.csvCell("-2+3"), "'-2+3");
assert.equal(m.csvCell("@cmd"), "'@cmd");
assert.equal(m.csvCell('=HYPERLINK("http://x","y"),z'), `"'=HYPERLINK(""http://x"",""y""),z"`, "formula guard and quoting combine");
assert.equal(m.csvCell("\t=1"), "'\t=1");
assert.equal(m.csvCell("safe=1"), "safe=1", "only a leading char triggers the guard");
assert.equal(m.csvCell(-25), "-25", "negative numbers are data, not formulas");
assert.equal(m.csvCell(null), ""); assert.equal(m.csvCell(undefined), ""); assert.equal(m.csvCell(true), "true");
assert.equal(m.csvCell(NaN), "");

const evil = m.normaliseAll([raw({ idHash: "e1", details: { id: 7, name: '=cmd|"/c calc"!A1,\nx' }, agent: { name: "@evil" }, currency: { amount: -5, type: "Robux" } })]);
const csv = m.toCsv(evil);
const lines = csv.split("\r\n");
assert.equal(lines[0], m.CSV_HEADER.join(","));
assert.ok(csv.endsWith("\r\n"));
assert.ok(csv.includes(`"'=cmd|""/c calc""!A1,\nx"`), "name cell guarded + quoted: " + JSON.stringify(csv));
assert.ok(csv.includes(",'@evil,"), "counterparty guarded");
assert.ok(csv.includes(",-5,Robux,false,e1"), "amount stays a bare negative number");
// round trip with a tiny RFC4180 parser: cell count per record stays constant
function parse(s) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\r") { /* skip */ }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  return rows;
}
const parsed = parse(m.toCsv(m.normaliseAll([...list.slice(0, 4), ...evil.map((e) => raw({ idHash: "e1", details: { id: 7, name: '=x,"y"\nz' }, agent: { name: "a,b" } }))])));
assert.ok(parsed.every((r) => r.length === m.CSV_HEADER.length), "every record has " + m.CSV_HEADER.length + " cells: " + parsed.map((r) => r.length));
assert.equal(parsed.length, 1 + 5);
assert.equal(parsed.find((r) => r[11] === "e1")[3], `'=x,"y"\nz`, "round trips with guard prefix");
assert.equal(m.toCsv([]), m.CSV_HEADER.join(",") + "\r\n");
console.log("transactions.test ok");

const anonymous = raw({ idHash: null, id: null });
assert.equal(m.normaliseAll([anonymous, anonymous]).length, 2, "same time and price do not establish identity");
