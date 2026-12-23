// Quota, permission, ALT and compact badge text.
// Then restarting and shutting down servers. Breaks if: the target comes from the page, another universe's row counts as permission,
// anything is sent after a switch of accounts, or "no answer" is told as "it failed" or sent twice.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const G = await load("", { code: 'export * from "./features/games/logic/manage"; export { usefulAlt } from "./features/games/logic/places"; export { compactBadgeStat } from "./features/games/logic/badges";' });
const b = G;


test("free badge quota", () => {
  assert.equal(G.parseQuota(5), 5);
  assert.equal(G.parseQuota(0), 0);
  for (const v of [-1, 1.5, "5", null, {}, 1e9]) assert.equal(G.parseQuota(v), null);
});

test("canManage: only an explicit true for that universe", () => {
  assert.equal(G.canManage({ data: [{ universeId: 9, canManage: true }] }, 9), true);
  assert.equal(G.canManage({ data: [{ universeId: 9, canManage: false }] }, 9), false);
  assert.equal(G.canManage({ data: [{ universeId: 8, canManage: true }, { universeId: 9 }] }, 9), false);
  assert.equal(G.canManage({ data: [] }, 9), false);
  assert.equal(G.canManage(null, 9), false);
});

test("server action requests: restart closes old versions only, shutdown closes all", () => {
  assert.deepEqual(G.serverActionRequest("restart", 77), { url: "https://apis.roblox.com/matchmaking-api/v1/game-instances/launch-update", body: { universeId: 77, closeOldVersionsOnly: true } });
  assert.deepEqual(G.serverActionRequest("shutdown", 77).body, { universeId: 77, closeOldVersionsOnly: false });
  for (const bad of [0, -1, 1.5, NaN]) assert.throws(() => G.serverActionRequest("restart", bad));
  assert.equal(G.SERVER_ACTIONS.shutdown.danger, true);
  assert.equal(G.SERVER_ACTIONS.restart.danger, false);
});
test("the words of both server actions", () => {
  // Breaks if: the two buttons, or the two yes buttons, can be taken for each other.
  const { restart, shutdown } = G.SERVER_ACTIONS;
  assert.deepEqual([restart.label, restart.go, shutdown.label, shutdown.go], ["Restart old servers", "Restart servers", "Shut down all servers", "Shut down servers"]);
});

test("usefulAlt skips empty text and the game's own name", () => {
  assert.equal(G.usefulAlt("  A castle\n at night ", "Castle Game"), "A castle at night");
  assert.equal(G.usefulAlt("Castle Game", " castle  game "), "");
  assert.equal(G.usefulAlt("", "x"), "");
  assert.equal(G.usefulAlt(null, "x"), "");
  assert.equal(G.usefulAlt("x".repeat(2000), "").length, 1000);
});
test("compact badge text", () => {
  assert.deepEqual(b.compactBadgeStat("0.0% (Impossible)", "en-US"), { text: "0.0%", title: "Impossible (0.0%)" });
  assert.deepEqual(b.compactBadgeStat(" 12.5% (Hard) ", "en-US"), { text: "12.5%", title: "Hard (12.5%)" });
  assert.deepEqual(b.compactBadgeStat("1569583", "en-US"), { text: "1,569,583", title: "1569583" });
  assert.equal(b.compactBadgeStat("92", "en-US"), null, "short numbers stay");
  assert.equal(b.compactBadgeStat("1,569,583", "en-US"), null, "already grouped");
  assert.equal(b.compactBadgeStat("12.5%", "en-US"), null);
});

/** A page at /games/500 of universe 7. `over` changes one answer; `sent` is what reached Roblox. */
function world(over = {}) {
  const w = { sent: [], asked: [], as: 1, place: 500 };
  w.deps = {
    placeId: () => w.place, viewer: () => w.as,
    universeOf: async (p) => { assert.equal(p, 500, "the universe is looked up from the address"); return 7; },
    mayManage: async (u) => G.canManage({ data: [{ universeId: 7, canManage: true }] }, u),
    nameOf: async () => "Real name",
    ask: async (action, name, universe) => { w.asked.push([action, name, universe]); return true; },
    send: async (url, body, as) => { w.sent.push({ url, body, as }); return { state: "done", value: {} }; }, ...over,
  };
  return w;
}

test("shut down: names what Roblox names, sends once for the account that saw it", async () => {
  const w = world(), r = await G.runServerAction("shutdown", w.deps);
  assert.equal(r.kind, "done");
  assert.deepEqual(w.asked, [["shutdown", "Real name", 7]]);
  assert.deepEqual(w.sent, [{ url: "https://apis.roblox.com/matchmaking-api/v1/game-instances/launch-update", body: { universeId: 7, closeOldVersionsOnly: false }, as: 1 }]);
});

test("nothing is asked or sent without a clear yes", async () => {
  const cases = {
    "another universe's row": { mayManage: async (u) => G.canManage({ data: [{ universeId: 8, canManage: true }] }, u) },
    "a row without a universe": { mayManage: async (u) => G.canManage({ data: [{ canManage: true }] }, u) },
    "permission unreadable": { mayManage: async () => { throw new Error("x"); } },
    "no universe": { universeOf: async () => G.parseUniverse({ universeId: null }) },
    "no name": { nameOf: async () => null },
    "signed out": { viewer: () => null },
    "no place in the address": { placeId: () => null },
  };
  for (const [name, over] of Object.entries(cases)) {
    const w = world(over), r = await G.runServerAction("shutdown", w.deps);
    assert.equal(r.kind, "refused", name); assert.match(r.text, /Nothing was sent/, name);
    assert.deepEqual([w.asked, w.sent], [[], []], name);
  }
});

test("cancel, another account or another page after the dialog: nothing is sent", async () => {
  const no = world({ ask: async () => false });
  assert.equal((await G.runServerAction("restart", no.deps)).kind, "cancelled"); assert.deepEqual(no.sent, []);
  const other = world({ ask: async () => { other.as = 2; return true; } });
  assert.equal((await G.runServerAction("restart", other.deps)).kind, "refused"); assert.deepEqual(other.sent, []);
  const left = world({ ask: async () => { left.place = 501; return true; } });
  assert.equal((await G.runServerAction("restart", left.deps)).kind, "refused"); assert.deepEqual(left.sent, []);
});

test("no answer is not a failure and is never sent again; a refusal says so", async () => {
  for (const answer of [{ state: "unknown", status: 0 }, { state: "unknown", status: 503 }, null]) {
    let n = 0;
    const r = await G.runServerAction("shutdown", world({ send: async () => { n++; if (!answer) throw new Error("x"); return answer; } }).deps);
    assert.deepEqual([n, r.kind, r.text], [1, "unknown", "Roblox didn't answer. Check your servers before trying again."]);
  }
  const r = await G.runServerAction("shutdown", world({ send: async () => ({ state: "refused", why: "answer", status: 403, retryAfter: null }) }).deps);
  assert.equal(r.kind, "refused"); assert.match(r.text, /403.*not changed/);
  for (const why of ["cancelled", "account", "unchecked", "rate", "challenge"]) {
    const x = await G.runServerAction("shutdown", world({ send: async () => ({ state: "refused", why, status: 0, retryAfter: null }) }).deps);
    assert.equal(x.kind, "refused", why); assert.match(x.text, /Nothing was sent|not changed/, why);
  }
});

test("all-ages: only a clear yes for this universe", () => {
  assert.equal(G.underReview({ universeEligibilities: { 7: { underReview: true } } }, 7), true);
  for (const bad of [{ universeEligibilities: { 8: { underReview: true } } }, { universeEligibilities: { 7: { underReview: "yes" } } }, {}, null]) assert.equal(G.underReview(bad, 7), false);
});
