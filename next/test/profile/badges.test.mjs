// Removing badges, which can't be undone.
// Breaks if: a badge nobody chose is sent, the run goes on after an answer that never came or after Stop, or an unclear one is counted as removed.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";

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
  assert.equal(summary(all, 4), "Removed 4 of 4.");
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
  assert.match(summary(all, 4), /^Removed 1 of 4\. Roblox did not answer for “Badge 2”.*2 badges not touched\.$/);
});
test("a refusal is counted and the rest goes on", async () => {
  at[1] = { status: 404, json: {} };
  const all = await go();
  assert.equal(sent().length, 4); assert.equal(summary(all, 4), "Removed 3 of 4. Roblox refused 1 badge.");
});
test("Stop: nothing more is sent", async () => {
  const life = new AbortController(); life.stopAt = 1;
  const all = await go(life);
  assert.equal(sent().length, 1); assert.equal(summary(all, 4), "Removed 1 of 4. 3 badges not touched.");
});
