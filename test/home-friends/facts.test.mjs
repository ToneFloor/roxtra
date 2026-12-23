// Who is banned. Breaks if: "many" (age only) counts as knowing it, so a banned person never gets the badge that day, or only the first of several people is asked for.
// Staff and stars. Breaks if: closing the window in the middle counts as a failure, so nobody gets those tags for an hour.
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

const flags = {}, crowd = Array.from({ length: 41 }, (_, i) => 100 + i), closed = new AbortController(), staff = (life) => lookUp(life, crowd, { groups: true, everyone: true }, () => {});
globalThis.sessionStorage = { getItem: (k) => flags[k] ?? null, setItem(k, v) { flags[k] = v; } };
const asking = new Promise((ok) => { globalThis.answer = () => { ok(); return new Promise((_, no) => closed.signal.addEventListener("abort", () => no(new DOMException("Stopped", "AbortError")))); }; });
const left = staff(closed); await asking; closed.abort(); await left;
assert.deepEqual(flags, {}, "closed in the middle: the next press asks again");
globalThis.answer = async () => { throw Object.assign(new Error("lost"), { status: 503 }); };
assert.equal((await staff({ signal: new AbortController().signal })).failed, true); assert.equal(Object.keys(flags).length, 1, "a real failure waits an hour");
