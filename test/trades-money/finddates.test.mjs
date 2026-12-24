// Completed dates: stops reading early, and never says "not found" when it could not look.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const { dateFinder, inTurn } = await load("features/trades-money/trades/finddates.ts");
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
test("two trades with one person get their own dates (breaks if the younger one takes the older one's end, or an end is used twice)", async () => {
  const inbox = async () => ({ pages: 1, list: [msg("bob", T), msg("bob", T - 10 * H)] }), nothing = async () => ({ list: [], next: null }), old = t("bob", T - 13 * H), young = t("bob", T - 11 * H); // both were open at the first message
  assert.deepEqual(inTurn([young, { user: { id: 8 } }, old]).map((x) => x.created), [undefined, old.created, young.created], "and nobody waits for a read far back that they don't need");
  const f = dateFinder({ inbox, robux: nothing }), got = []; for (const x of inTurn([young, old])) got.push((await f(x)).completed); assert.deepEqual(got, [iso(T - 10 * H), iso(T)]);
  assert.equal(await f(t("bob", T - 10.5 * H)), null, "a third one has no message of its own");
  const g = dateFinder({ inbox, robux: nothing }, [{ user: 7, sent: T - 11 * H, completed: iso(T - 10 * H) }]); assert.equal((await g(old)).completed, iso(T - 10 * H), "a date saved for the younger one does not push the older one to a wrong day");
  const h = dateFinder({ inbox, robux: async () => ({ list: [{ created: iso(T - 10 * H + 1000), agent: { id: 7 } }], next: null }) }, [{ user: 7, sent: T - 13 * H, completed: iso(T - 10 * H) }, { user: 7, sent: T - 12 * H, completed: iso(T) }]);
  assert.equal(await h(young), null, "taken, also as the Robux record of the same moment");
});
test("a request seconds after the last trade's end still says who sent it (breaks if only the end's own message isn't what is taken out)", async () => {
  const sent = T - 5 * H, f = dateFinder({ inbox: async () => ({ pages: 1, list: [msg("bob", T), { ...msg("bob", sent), subject: "You have a Trade request from bob." }, msg("bob", sent - 3000)] }), robux: async () => ({ list: [], next: null }) }, [{ user: 7, sent: T - 20 * H, completed: iso(sent - 3000) }]);
  assert.deepEqual(await f(t("bob", sent)), { completed: iso(T), direction: "received" });
});
