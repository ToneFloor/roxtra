// What Roblox answers about my transactions: a wrong shape or half a list must never look like "nothing there".
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
fakeChrome(); fakePage();
const { parseTxPage, myServers, balance, totals } = await load("features/trades-money/transactions/api.ts"), life = () => ({ signal: new AbortController().signal });

test("no list is an error", () => { for (const bad of [null, {}, { data: null }, []]) assert.throws(() => parseTxPage(bad)); assert.deepEqual(parseTxPage({ data: [], nextPageCursor: "" }), { data: [], next: null }); });
test("a balance that can't be read is not zero", async () => { fakeRoblox(() => ({ json: { robux: null } })); await assert.rejects(balance(life(), 1)); });
test("totals keep numbers only", async () => { fakeRoblox(() => ({ json: { salesTotal: 5, x: null, y: "7" } })); assert.deepEqual(await totals(life(), 1, "Day"), { salesTotal: 5 }); });
test("private servers: one tab failed is said, both failed is an error, other people's are left out", async () => {
  const s = (id, o = {}) => ({ privateServerId: id, name: `s${id}`, ownerId: 1, priceInRobux: 10, willRenew: true, ...o });
  fakeRoblox((q) => /Tab=0/.test(q.url) ? { json: { data: [s(1), s(2, { ownerId: 9 }), s(3, { active: false })], nextPageCursor: null } } : { status: 500 });
  const r = await myServers(life(), 1); assert.deepEqual([r.list.map((x) => x.id), r.complete], [[1], false]);
  fakeRoblox(() => ({ status: 500 })); await assert.rejects(myServers(life(), 2));
});
test("a trade's record right before the confirm: a rate limit or silence is given up on (breaks if the verdict waits it out)", async () => {
  const { tradeSoon } = await load("features/trades-money/trades/api.ts"); const hold = setTimeout(() => {}, 5000);
  fakeRoblox(() => new Promise(() => {})); assert.equal(await tradeSoon(life(), 6, 100), null);
  let asked = 0; const from = Date.now();
  fakeRoblox(() => { asked++; return { status: 429, headers: { "retry-after": "20" } }; }); assert.equal(await tradeSoon(life(), 5, 3000), null); assert.ok(asked === 1 && Date.now() - from < 2500, `${asked} times, ${Date.now() - from} ms`);
  clearTimeout(hold);
});
