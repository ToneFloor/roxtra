// Breaks if: each tab asks Roblox by itself. Roblox answers one such question a second, so the others would wait and collide again, and nobody would see why.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, fakeRoblox, later, ROBLOX_TAB, startWorker } from "../kit.mjs";

test("names and dates of communities: the worker asks for all tabs, once a second; who comes early goes with the next", async () => {
  fakeChrome();
  const at = [], ids = (q) => q.url.split("groupIds=")[1];
  const asked = fakeRoblox((q) => { at.push(Date.now()); return { json: { data: ids(q).split(",").map((i) => ({ id: Number(i), name: `g${i}`, created: "2020-01-01", memberCount: 5 })) } }; });
  const w = await startWorker('export { worker } from "./features/communities/worker";'), ask = (tab, list) => w.send("rx-groups", list, { ...ROBLOX_TAB, tab: { id: tab } });
  const first = ask(1, [1]); await later(150);
  const second = ask(2, [2, 1]); await later(150);
  const third = ask(3, [3]);
  assert.deepEqual(await first, { ok: true, value: [{ id: 1, name: "g1", created: "2020-01-01" }] });
  assert.deepEqual((await second).value.map((g) => g.id), [2, 1]);
  assert.deepEqual((await third).value.map((g) => g.name), ["g3"]);
  assert.deepEqual(asked.map(ids), ["1", "2,3"]);
  assert.ok(at[1] - at[0] >= 1000, `${at[1] - at[0]} ms apart`);
  assert.equal((await ask(4, ["1"])).ok, false);
  assert.equal((await ask(5, [])).ok, false);
});
