// Who is banned. Breaks if: "many" (age only) counts as knowing it, so a banned person never gets the badge that day, or only the first of several people is asked for.
import assert from "node:assert/strict";
import { fakeChrome, load } from "../kit.mjs";

const NOW = Date.now(), asked = [];
fakeChrome({ local: { "roxtra.tags.cache": { 1: { u: NOW - 1000, c: 5 }, 2: { u: NOW - 1000, c: 5, b: 0 } } } });
const { lookUp, factsOf, loadCache } = await load("", {
  code: 'export * from "./features/home-friends/data/facts.shared.ts";',
  stub: { "core/net": "export const read = (life, url, o) => globalThis.answer(url).then(o.parse);" },
});
globalThis.answer = async (url) => { const id = Number(url.split("/").at(-1)); asked.push(id); return { id, created: "2015-01-01T00:00:00Z", isBanned: id !== 2 }; };
const got = await lookUp({ signal: new AbortController().signal }, [1, 2, 3], { account: "one" }, () => {}), cache = await loadCache();
assert.deepEqual([asked.sort(), got.failed], [[1, 3], false], "asked: whose age alone is known, and who is new. Not who is known");
assert.deepEqual([1, 2, 3].map((i) => factsOf(cache, i).banned), [true, false, true]);
