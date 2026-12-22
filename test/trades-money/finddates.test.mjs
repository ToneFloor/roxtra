// Completed dates: stops reading early, and never says "not found" when it could not look.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const { dateFinder } = await load("features/trades-money/trades/finddates.ts");
const T = Date.UTC(2026, 11, 10), H = 3_600_000, iso = (ms) => new Date(ms).toISOString(), t = (name, at) => ({ user: { id: 7, name }, created: iso(at) });
const msg = (who, at) => ({ subject: `Trade with ${who} completed!`, created: iso(at), sender: { id: 1 } });

test("reads only as far back as the trade, and keeps what it read", async () => {
  const asked = [], f = dateFinder({ inbox: async (n) => { asked.push(n); return { pages: 9, list: [msg("bob", T - n * 48 * H), msg("x", T - n * 48 * H - H)] }; }, robux: async () => ({ list: [], next: null }) });
  assert.equal((await f(t("bob", T - 2 * H))).completed, iso(T)); assert.deepEqual(asked, [0, 1]);
  await f(t("bob", T - H)); assert.deepEqual(asked, [0, 1], "no page twice");
});
test("not found, unknown and rate limited are three different answers", async () => {
  const none = dateFinder({ inbox: async () => ({ pages: 1, list: [] }), robux: async () => ({ list: [], next: null }) }); assert.equal(await none(t("bob", T)), null);
  const long = dateFinder({ inbox: async () => ({ pages: 1, list: [] }), robux: async (c) => ({ list: [{ created: iso(T + 9 * H), agent: { id: 1 } }], next: `${c}n` }) }); assert.equal(await long(t("bob", T)), undefined, "ten pages did not reach the trade");
  const busy = dateFinder({ inbox: async () => { throw Object.assign(new Error("429"), { status: 429 }); }, robux: async () => ({ list: [], next: null }) }); await assert.rejects(busy(t("bob", T)), /429/);
  const robux = dateFinder({ inbox: async () => ({ pages: 0, list: [] }), robux: async () => { throw Object.assign(new Error("429"), { status: 429 }); } }); await assert.rejects(robux(t("bob", T)), /429/, "0.8.0 dropped this one and said not found");
});
