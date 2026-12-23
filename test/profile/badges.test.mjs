// Removing badges, which can't be undone.
// Breaks if: a badge nobody chose is sent, the run goes on after an answer that never came or after Stop, or an unclear one is counted as removed.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

const { removeBadges, summary } = await load("features/profile/badges/badgesWindow.ts");
const badge = (id) => ({ id, name: `Badge ${id}`, game: "" }), LIST = [1, 2, 3, 4].map(badge);
let R, at;
const sent = () => R.filter((q) => q.method === "DELETE").map((q) => q.url);
beforeEach(() => {
  mock.timers.reset();
  fakeChrome(); const page = fakePage("https://www.roblox.com/users/10/inventory/"), user = page.el("meta", { name: "user-data" });
  user.dataset = { userid: "10" }; page.head.append(user);
  at = {};
  R = fakeRoblox((q) => q.url.endsWith("/users/authenticated") ? { json: { id: 10 } } : at[q.url.split("/").at(-1)] ?? { json: {} });
});
const go = (life = new AbortController(), seen = []) => removeBadges(life, 10, LIST, (r, done) => { seen.push([r.item.id, r.outcome.state, done]); if (life.stopAt === done) life.abort(); });

test("one DELETE for each chosen badge, in order", async () => {
  const all = await go();
  assert.deepEqual(sent(), LIST.map((b) => `https://badges.roblox.com/v1/user/badges/${b.id}`));
  assert.equal(summary(all, 4), "Removed 4 of 4 badges.");
});
test("two tabs, the same badges: only one of them removes", async () => {
  const other = await load("features/profile/badges/badgesWindow.ts"), first = go();
  assert.equal(await other.removeBadges(new AbortController(), 10, LIST, () => {}), null);
  assert.equal((await first).length, 4); assert.equal(sent().length, 4);
});
test("no answer: the run ends there and says which one", async () => {
  at[2] = "lost";
  const all = await go();
  assert.equal(sent().length, 2);
  assert.match(summary(all, 4), /^Removed 1 of 4 badges\. Roblox did not answer for “Badge 2”.*2 badges not touched\.$/);
});
test("stopped before it left: not called refused by Roblox", async () => {
  // breaks when an outage reads as "Roblox refused 1 badge"
  for (const [who, why] of [[{ status: 500 }, "Roblox couldn't say who is logged in."], [{ json: { id: 11 } }, "Another account is logged in now."]]) {
    R = fakeRoblox(() => who);
    assert.equal(summary(await removeBadges(new AbortController(), 10, LIST.slice(0, 1), () => {}), 1), `Removed 0 of 1 badge. ${why} 1 badge not touched.`); assert.equal(sent().length, 0);
  }
});
test("a refusal is counted and the rest goes on", async () => {
  at[1] = { status: 404, json: {} };
  const all = await go();
  assert.equal(sent().length, 4); assert.equal(summary(all, 4), "Removed 3 of 4 badges. Roblox refused 1 badge.");
});
test("Stop: nothing more is sent", async () => {
  const life = new AbortController(); life.stopAt = 1;
  const all = await go(life);
  assert.equal(sent().length, 1); assert.equal(summary(all, 4), "Removed 1 of 4 badges. 3 badges not touched.");
});
test("Stop while Roblox is asked who is signed in: that badge is not sent either", async () => {
  const life = new AbortController(), asked = Promise.withResolvers(), held = Promise.withResolvers();
  R = fakeRoblox(async (q) => { if (q.url.endsWith("/users/authenticated")) { asked.resolve(); await held.promise; return { json: { id: 10 } }; } return { json: {} }; });
  const run = go(life); await asked.promise;
  life.abort(); held.resolve();
  assert.equal(summary(await run, 4), "Removed 0 of 4 badges. 4 badges not touched."); await later(20); assert.equal(sent().length, 0);
});
test("Stop while a removal is on its way: it still counts", async () => {
  const life = new AbortController();
  R = fakeRoblox(async (q) => { if (q.method === "DELETE") { life.abort(); await later(20); } return { json: q.url.endsWith("/users/authenticated") ? { id: 10 } : {} }; });
  assert.equal(summary(await go(life), 4), "Removed 1 of 4 badges. 3 badges not touched."); assert.equal(sent().length, 1);
});
