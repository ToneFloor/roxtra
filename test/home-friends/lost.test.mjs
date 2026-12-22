// Lost answers and second visits on Home: what goes wrong here shows no error, only old or missing words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";

const life = () => ({ signal: new AbortController().signal });
const api = async (answer) => { fakePage(); fakeChrome(); globalThis.performance.getEntriesByType ??= () => []; fakeRoblox(answer); return load("features/home-friends/data/api.shared.ts"); };

test("names: a clear no is an empty map, somebody Roblox left out is only missing", async () => {
  const no = await api(() => ({ status: 400, json: {} }));
  assert.equal((await no.people(life(), [1, 2])).size, 0);
  const some = await api(() => ({ json: { data: [{ id: 1, name: "ann", displayName: "Ann" }] } }));
  assert.deepEqual([...(await some.people(life(), [1, 2])).keys()], [1], "who is left out is only missing");
  assert.equal((await some.people(life(), [])).size, 0);
});
test("names: when every question is lost it rejects, so the caller can ask again", async () => {
  const { people } = await load("", { stub: { "core/lookups": "export const person = () => Promise.reject(Object.assign(new Error('lost'), { status: 503 })), presence = person, experience = person, thumb = person;" }, code: 'export * from "./features/home-friends/data/api.shared";' });
  await assert.rejects(people(life(), [1, 2]), /lost/);
});
test("Continue: one address per visit, a new one for the next visit", async () => {
  const { recentUrl } = await load("features/home-friends/home/recent.shared.ts"), first = {}, second = {};
  assert.equal(recentUrl(first), recentUrl(first));
  assert.notEqual(recentUrl(first), recentUrl(second));
});
