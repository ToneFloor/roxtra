// The shared lookups, the bulk runner, links and formats.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

let life;
beforeEach(() => { fakePage(); fakeChrome(); globalThis.performance.getEntriesByType ??= () => []; life = new AbortController(); });
const lookups = () => load("core/lookups.ts");

test("people: a blank or missing name is null, never an empty string or 'gone'", async () => {
  const { person } = await lookups(), asked = fakeRoblox(() => ({ json: { data: [{ id: 1, name: "ann", displayName: "Ann" }, { id: 2, name: "", displayName: "" }, { id: 3, name: "cy", displayName: " " }] } }));
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map((n) => person(life, n))), [{ id: 1, name: "ann", displayName: "Ann", verified: false }, null, { id: 3, name: "cy", displayName: "cy", verified: false }, null]);
  assert.deepEqual(asked.map((q) => q.body), [{ userIds: [1, 2, 3, 4], excludeBannedUsers: false }]);
});

test("a failed lookup rejects: it does not look like 'nobody'", async () => {
  const { person, item } = await lookups();
  fakeRoblox(() => ({ status: 500 }));
  await assert.rejects(person(life, 1), { status: 500 });
  fakeRoblox(() => ({ json: { oops: 1 } }));
  await assert.rejects(person(life, 1), /No data/); await assert.rejects(item(life, "Asset:1"), /No data/);
});

test("items: an asset and a bundle with one number stay apart", async () => {
  const { item } = await lookups(), asked = fakeRoblox((q) => ({ json: { data: q.body.items.map((i) => ({ ...i, name: i.itemType + i.id })) } }));
  assert.deepEqual((await Promise.all([item(life, "Asset:5"), item(life, "Bundle:5")])).map((r) => r.name), ["Asset5", "Bundle5"]);
  assert.equal(asked.length, 1);
});

test("pictures: one still being drawn is asked again, alone; other hosts are refused", async () => {
  const { thumb } = await lookups();
  let round = 0;
  const asked = fakeRoblox(() => ({ json: { data: round++ ? [{ targetId: 2, state: "Completed", imageUrl: "https://tr.rbxcdn.com/2" }] : [{ targetId: 1, state: "Completed", imageUrl: "https://tr.rbxcdn.com/1" }, { targetId: 2, state: "Pending" }, { targetId: 3, state: "Blocked" }, { targetId: 4, state: "Completed", imageUrl: "https://evil.test/x.rbxcdn.com/" }] } }));
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map((n) => thumb(life, "assets", n))), ["https://tr.rbxcdn.com/1", "https://tr.rbxcdn.com/2", null, null]);
  assert.deepEqual(asked.map((q) => new URL(q.url).searchParams.get("assetIds")), ["1,2,3,4", "2"]);
  const long = "9007199254740993", looks = fakeRoblox(() => ({ json: { data: [{ requestId: long, targetId: 0, state: "Completed", imageUrl: "https://tr.rbxcdn.com/look" }] } }));
  assert.equal(await thumb(life, "looks", long), "https://tr.rbxcdn.com/look", "a published look, whose id is too long for a number");
  assert.deepEqual([looks[0].body[0].targetId, looks[0].body[0].type], [long, "Look"]);
});

// Fails if one picture that Roblox is still drawing keeps the others waiting, or if an old picture can't be forgotten.
test("pictures: a ready one does not wait for one that is being drawn; a forgotten one is asked again", async () => {
  const { thumb, forgetPictures } = await lookups(), stop = new AbortController();
  const asked = fakeRoblox((q) => ({ json: { data: new URL(q.url).searchParams.get("assetIds").split(",").map((i) => i === "1" ? { targetId: 1, state: "Completed", imageUrl: `https://tr.rbxcdn.com/${asked.length}` } : { targetId: 2, state: "Pending" }) } }));
  const slow = thumb({ signal: stop.signal }, "assets", 2).catch((e) => e.name), t = Date.now(), first = await thumb(life, "assets", 1);
  assert.ok(first && Date.now() - t < 500); assert.equal(await thumb(life, "assets", 1), first);
  forgetPictures("assets"); assert.notEqual(await thumb(life, "assets", 1), first);
  stop.abort(); assert.equal(await slow, "AbortError");
});

const wait = { state: "refused", why: "rate", status: 429, retryAfter: 0.01 }, done = { state: "done", value: 1 }, no = { state: "refused", why: "answer", status: 400, retryAfter: null };
test("a bulk run: the list can't change, only one at a time, a rate limit waits, an unknown outcome is not repeated", async () => {
  const { bulk } = await load("core/bulk.ts"), list = [1, 2, 3, 4], sent = [], waits = [];
  const answers = { 1: [done], 2: [wait, wait, done], 3: [{ state: "unknown", status: 0 }], 4: [no] };
  const p = bulk(life, list, async (n) => { sent.push(n); return answers[n].shift(); }, { as: 10, gap: 1, onWait: (s) => waits.push(s) });
  list.push(5);
  assert.equal(await bulk(life, [9], async () => { sent.push("second run"); return done; }, { as: 10, gap: 1 }), null);
  assert.deepEqual((await p).map((r) => [r.item, r.outcome.state]), [[1, "done"], [2, "done"], [3, "unknown"], [4, "refused"]]);
  assert.deepEqual([sent, waits], [[1, 2, 2, 2, 3, 4], [0.01, 0.01]]);
});
test("one bulk run for an account over all tabs; another account is free, and so is the next run after it", async () => {
  const tabs = await Promise.all([load("core/bulk.ts"), load("core/bulk.ts")]), sent = [], held = Promise.withResolvers(), begun = Promise.withResolvers();
  const run = (tab, as, name, wait) => tabs[tab].bulk(life, [name], async (n) => { sent.push(n); begun.resolve(); await wait; return done; }, { as, gap: 1 });
  const first = run(0, 10, "first", held.promise); await begun.promise;
  assert.equal(await run(1, 10, "same account"), null);
  assert.equal((await run(1, 20, "other account")).length, 1);
  held.resolve(); assert.equal((await first).length, 1);
  assert.equal((await run(1, 10, "after")).length, 1);
  assert.deepEqual(sent, ["first", "other account", "after"]);
});

test("Stop is checked before every request, also while waiting for a rate limit; a wrong account ends the run", async () => {
  const { bulk } = await load("core/bulk.ts"), sent = [];
  let r = await bulk(life, [1, 2, 3], async (n) => { sent.push(n); if (n === 2) life.abort(); return done; }, { as: 10, gap: 1 });
  assert.deepEqual([r.map((x) => x.item), sent], [[1, 2], [1, 2]]);
  life = new AbortController(); setTimeout(() => life.abort(), 15); const t = Date.now();
  r = await bulk(life, [1, 2], async () => ({ ...wait, retryAfter: 60 }), { as: 10, gap: 1 });
  assert.ok(Date.now() - t < 500); assert.deepEqual(r, []);
  life = new AbortController(); sent.length = 0;
  r = await bulk(life, [1, 2], async (n) => { sent.push(n); return { state: "refused", why: "account", status: 0, retryAfter: null }; }, { as: 10, gap: 1 });
  assert.deepEqual([r.length, sent], [1, [1]]);
});

test("links: only Roblox, only the id", async () => {
  const { linkTarget } = await load("core/links.ts"), at = (u, b) => { const t = linkTarget(u, b); return t && `${t.kind} ${t.id} ${t.url}`; };
  assert.equal(at("https://www.roblox.com/pt-br/catalog/12/Name?rbxp=3"), "item 12 https://www.roblox.com/catalog/12");
  assert.equal(at("/groups/5/x", "https://www.roblox.com"), "group 5 https://www.roblox.com/communities/5");
  assert.equal(at("https://create.roblox.com/store/asset/9"), "asset 9 https://create.roblox.com/store/asset/9");
  for (const bad of ["", null, undefined, "/games/1", "https://www.roblox.com.evil.test/games/1", "http://www.roblox.com/games/1", "https://www.roblox.com/games/0", "https://www.roblox.com/games/99999999999999999999", "https://www.roblox.com/home", "javascript:alert(1)"]) assert.equal(at(bad), null, String(bad));
});

test("dates, numbers and CSV", async () => {
  const f = await load("core/format.ts"), day = new Date(2026, 11, 3, 15, 4);
  const old = await import("../fixtures/old-0.8.0.mjs");
  for (const s of ["default", "mm/dd/yyyy", "dd/mm/yyyy", "dd.mm.yyyy", "yyyy-mm-dd", "mmm d, yyyy", "d mmm yyyy", "mmmm d, yyyy", "d. mmmm yyyy"]) assert.equal(f.date(day, s), old.formatDate(day, s), s);
  assert.deepEqual([f.date("junk", "yyyy-mm-dd"), f.date(null, "yyyy-mm-dd")], ["", ""]);
  assert.match(f.date(0, "yyyy-mm-dd"), /^19(70-01-01|69-12-31)$/, "0 is a day, not a missing one");
  assert.deepEqual([999, 1000, 999_999, 1_250_000, 2e9, -1500, null, NaN].map(f.short), ["999", "1K", "999.9K", "1.2M", "2B", "-1.5K", "?", "?"]);
  assert.deepEqual([7, 999, 1374, 4484, 4992, 47961, 57274, 72386, 769869, 1e6, 2.5e9].map(f.players), ["7", "999", "1.4K", "4.5K", "5K", "48K", "57.3K", "72.4K", "769.9K", "1M", "2.5B"], "pairs of number and text from roblox.com/charts and /discover, December 2026");
  assert.deepEqual([f.robux(1234567), f.robux(null), f.robux(0), f.robux(-1234.4), f.robux(-0.4)], ["R$ 1,234,567", "R$ ?", "R$ 0", "-R$ 1,234", "R$ 0"]);
  assert.equal(f.csv([["=1+1", " =cmd", "-5", -5, 'a"b', "x,y", null, true, NaN]]), `'=1+1,' =cmd,'-5,-5,"a""b","x,y",,true,\r\n`);
});

// Breaks if an amount reads differently than the browser would write it.
test("grouped: the same text as the browser's, for whole, negative and broken numbers", async () => {
  const { grouped } = await load("core/whole.ts");
  for (const n of [0, 7, 999, 1000, -1000, 12345, 999999, 1e6, 1234567890, 2 ** 53 - 1, 2 ** 60, 0.5, 1234.5678, -98765.4, NaN, Infinity]) assert.equal(grouped(n), n.toLocaleString("en-US"));
});
