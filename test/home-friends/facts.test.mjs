// Who is banned. Breaks if: "many" (age only) counts as knowing it, so a banned person never gets the badge that day, or only the first of several people is asked for.
// Staff and stars. Breaks if: closing the window in the middle or one lost page counts as a no, so nobody gets those tags for an hour.
import assert from "node:assert/strict";
import { fakeChrome, load } from "../kit.mjs";

const NOW = Date.now(), asked = [];
fakeChrome({ local: { "roxtra.tags.cache": { 1: { u: NOW - 1000, c: 5 }, 2: { u: NOW - 1000, c: 5, b: 0 } } } });
const { lookUp, factsOf, loadCache } = await load("", {
  code: 'export * from "./features/home-friends/data/facts.shared.ts";',
  stub: { "core/net": "export const read = (life, url, o) => globalThis.answer(url).then(o.parse), sleep = async () => {};" },
});
globalThis.answer = async (url) => { const id = Number(url.split("/").at(-1)); asked.push(id); return { id, created: "2015-01-01T00:00:00Z", isBanned: id !== 2 }; };
const got = await lookUp({ signal: new AbortController().signal }, [1, 2, 3], { account: "one" }, () => {}), cache = await loadCache();
assert.deepEqual([asked.sort(), got.failed], [[1, 3], false], "asked: whose age alone is known, and who is new. Not who is known");
assert.deepEqual([1, 2, 3].map((i) => factsOf(cache, i).banned), [true, false, true]);

// When an account was made. Breaks if: an answer without a date counts as known for a day, so New and Veteran miss that person, or if asking for the date makes an old ban look new.
const day = { id: 5, created: null, isBanned: true }, ages = []; let rows = [];
globalThis.answer = async (url) => { ages.push(url); return /profile-insights/.test(url) ? { userInsights: rows } : day; };
const people = { signal: new AbortController().signal }, age = () => lookUp(people, [5], { account: "many" }, () => {});
await lookUp(people, [5], { account: "one" }, () => {}); const at = cache[5].u = NOW - 1000;
assert.equal(factsOf(cache, 5).created, undefined);
assert.equal((await age()).failed, true, "an empty list is no answer");
rows = [{ targetUser: "5", profileInsights: [] }]; assert.equal((await age()).failed, false, "Roblox has no date");
rows = [{ targetUser: "5", profileInsights: [{ accountCreationDateInsight: { accountCreatedDateTime: { seconds: 1200000000 } } }] }]; await age(); await age();
assert.deepEqual([ages.length, factsOf(cache, 5), cache[5].u], [4, { id: 5, created: 1.2e12, banned: true }, at], "asked until there is a date, then no more");

const flags = {}, crowd = Array.from({ length: 41 }, (_, i) => 100 + i), closed = new AbortController(), staff = (life) => lookUp(life, crowd, { groups: true, everyone: true }, () => {});
globalThis.sessionStorage = { getItem: (k) => flags[k] ?? null, setItem(k, v) { flags[k] = v; } };
const asking = new Promise((ok) => { globalThis.answer = () => { ok(); return new Promise((_, no) => closed.signal.addEventListener("abort", () => no(new DOMException("Stopped", "AbortError")))); }; });
const left = staff(closed); await asking; closed.abort(); await left;
assert.deepEqual(flags, {}, "closed in the middle: the next press asks again");
const here = { signal: new AbortController().signal }, urls = [], say = (status, times) => { globalThis.answer = async (url) => { urls.push(url); if (times-- > 0) throw Object.assign(new Error("no"), { status }); return { data: [], nextPageCursor: null }; }; };
say(503, 9); assert.deepEqual([(await staff(here)).failed, urls.length, flags], [true, 2, {}], "lost twice: the next look asks again");
say(403, 1); assert.deepEqual([(await staff(here)).failed, urls.length, Object.keys(flags).length], [true, 3, 1], "a clear no waits an hour");
for (const k of Object.keys(flags)) delete flags[k];
say(503, 1); assert.deepEqual([(await staff(here)).failed, urls.length, flags], [false, 6, {}], "one lost page is asked for once more, and both lists are there");
