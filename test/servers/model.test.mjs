import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load(null, { code: ["game/model.shared", "game/recent.model", "game/region.model", "private/saved", "private/details"].map((f) => `export * from "./features/servers/${f}";`).join("\n") });

const S = (id, playing, max = 35, fps = 60, ping = 50) => ({ id, playing, max, fps, ping });
const ids = (l) => l.map((s) => s.id);

// ── normalizing: bad rows must be dropped, nothing may throw ──
const raw = [
  { id: "a", playing: 3, maxPlayers: 10, fps: 59.9, ping: 80 },
  { id: "a", playing: 9, maxPlayers: 10 },                       // duplicate id: first wins
  { id: "b", playing: 2, maxPlayers: 0 },                         // max 0 would divide by zero
  { id: "c", playing: -1, maxPlayers: 10 },
  { id: "d", playing: "4", maxPlayers: 10 },
  { id: "e/../x", playing: 1, maxPlayers: 10 },                   // would break out of a URL
  { id: "f", playing: 5, maxPlayers: 10, fps: "fast", ping: NaN }, // junk numbers become null
  null, 7, { playing: 1, maxPlayers: 2 },
];
const norm = m.normalizeServers(raw);
assert.deepEqual(ids(norm), ["a", "f"]);
assert.equal(norm[0].playing, 3, "duplicate must not overwrite the first row");
assert.equal(norm[1].fps, null); assert.equal(norm[1].ping, null);
assert.deepEqual(m.normalizeServers("nope"), []); assert.deepEqual(m.normalizeServers(undefined), []);
assert.deepEqual(ids(m.mergeServers([S("a", 1), S("b", 2)], [S("b", 9), S("c", 3)])), ["a", "b", "c"]);
assert.equal(m.mergeServers([S("a", 1), S("b", 2)], [S("b", 9)]).find((s) => s.id === "b").playing, 9, "newer data replaces older");

// ── health: the borders are the model's own, and unknown values never look "good" ──
const H = (fps, ping) => m.health({ fps, ping }), { FPS_LAGGY, FPS_OK, PING_LAGGY, PING_OK } = m;
assert.ok(0 < FPS_LAGGY && FPS_LAGGY < FPS_OK && FPS_OK < 60 && 0 < PING_OK && PING_OK < PING_LAGGY, "the borders stand in order");
assert.deepEqual([H(60, 10), H(60, null), H(null, 10)].map((x) => x.level), ["good", "good", "good"]);
assert.deepEqual([H(FPS_OK, 10), H(60, PING_OK)].map((x) => x.level), ["ok", "ok"], "on the border still counts as OK");
assert.deepEqual([H(FPS_OK - 0.1, 10), H(60, PING_OK + 1), H(5, 900)].map((x) => x.level), ["poor", "poor", "poor"], "the worse of fps and ping");
assert.deepEqual([H(null, null).level, H(null, null).laggy], ["unknown", false], "no data is not 'laggy'");
assert.deepEqual([H(FPS_LAGGY - 0.1, 10), H(FPS_LAGGY, 10), H(60, PING_LAGGY + 1), H(60, PING_LAGGY)].map((x) => x.laggy), [true, false, true, false], "one very bad number is enough");
assert.deepEqual([H(FPS_OK - 0.1, PING_OK + 1), H(FPS_OK - 0.1, PING_OK), H(FPS_OK, PING_OK + 1)].map((x) => x.laggy), [true, false, false], "two weak numbers together are laggy");

// ── filters ──
const list = [S("empty", 1), S("small", 6), S("mid", 20), S("lag", 25, 35, 20, 100), S("almost", 33), S("full", 35)];
const f = (o, from = list) => ids(m.filterServers(from, { hideFull: false, hideNearEmpty: false, hideLaggy: false, min: null, max: null, ...o }));
assert.deepEqual(f({}), ["empty", "small", "mid", "lag", "almost", "full"]);
assert.deepEqual(f({ hideFull: true }), ["empty", "small", "mid", "lag", "almost"]);
assert.deepEqual(f({ hideNearEmpty: true }), ["small", "mid", "lag", "almost", "full"]);
assert.deepEqual(f({ hideLaggy: true }), ["empty", "small", "mid", "almost", "full"]);
assert.deepEqual(f({ min: 6, max: 25 }), ["small", "mid", "lag"], "min and max are inclusive");
assert.deepEqual(f({ min: 30, max: 10 }), [], "min above max matches nothing, it must not swap or crash");
assert.deepEqual(f({ friendIds: new Set(["mid", "full"]) }), ["mid", "full"]);
assert.deepEqual(f({ hideFull: true }, [S("over", 40), S("room", 34)]), ["room"], "over capacity still counts as full");
assert.deepEqual(f({ hideNearEmpty: true }, [S("one", 1), S("half", 18), S("tiny1", 1, 6), S("tiny3", 3, 6)]), ["half", "tiny3"], "one player is near-empty, also in a tiny server");
assert.deepEqual(f({ hideFull: true, hideNearEmpty: true, min: 7 }), ["mid", "lag", "almost"], "filters combine");
assert.equal(m.parseCount("12"), 12); assert.equal(m.parseCount(" 7 "), 7); assert.equal(m.parseCount(""), null);
assert.equal(m.parseCount("-3"), null); assert.equal(m.parseCount("1.5"), null); assert.equal(m.parseCount("abc"), null); assert.equal(m.parseCount(undefined), null);
assert.equal(m.parseCount("0"), 0, "0 is a valid minimum");

// ── sorting ──
const base = [S("a", 5, 35, 50, 100), S("b", 9, 35, 60, 40), S("c", 2, 35, null, null), S("d", 9, 35, 30, 200)];
const snap = JSON.stringify(base);
assert.deepEqual(ids(m.sortServers(base, "fewest")), ["c", "a", "b", "d"], "ties on players break on id");
assert.deepEqual(ids(m.sortServers(base, "most")), ["b", "d", "a", "c"]);
assert.deepEqual(ids(m.sortServers(base, "ping")), ["b", "a", "d", "c"], "unknown ping sorts last");
assert.deepEqual(ids(m.sortServers(base, "fps")), ["b", "a", "d", "c"], "highest fps first, unknown last");
assert.deepEqual(ids(m.sortServers(base, "health")), ["b", "a", "d", "c"]);
assert.equal(JSON.stringify(base), snap, "sort must not mutate its input");

// ── pickers ──
const pool = [S("e", 1), S("s3", 3), S("s3b", 3, 35, 20, 100), S("m", 20), S("f1", 34), S("fx", 35), S("lag", 30, 35, 10, 400)];
assert.equal(m.pickEmptiest(pool, 1).id, "e");
assert.equal(m.pickEmptiest([S("z", 0), S("o", 4)], 1).id, "o", "an empty (0) entry is dead, skip it");
assert.equal(m.pickEmptiest([S("fx", 35)], 1), null, "only full servers: nothing to join");
assert.equal(m.pickEmptiest([], 1), null);
assert.equal(m.pickEmptiest(pool, 3).id, "s3", "ties between equal counts go to the healthier server");
assert.equal(m.pickEmptiest(pool, 5).id, "m");
assert.equal(m.pickEmptiest(pool, 21).id, "lag", "lag server is the only one with 21+ players and room");
assert.equal(m.pickEmptiest(pool, 35), null, "35 players means full: not joinable");
assert.equal(m.pickEmptiest(pool, 0).id, "e", "N below 1 is treated as 1");
assert.equal(m.pickFullestWithRoom(pool).id, "f1");
for (const pick of [m.pickFullestWithRoom, m.pickClosest, m.pickRandom]) assert.equal(pick([S("dead", 0, 35, 60, 1)]), null, "nobody in it: dead, whichever pick");
assert.equal(m.pickFullestWithRoom([S("fx", 35)]), null);
// random: deterministic through the injected rnd, skips full and laggy
const rpool = [S("a", 5), S("lag", 6, 35, 10, 40), S("full", 35), S("b", 8)];
assert.equal(m.pickRandom(rpool, () => 0).id, "a");
assert.equal(m.pickRandom(rpool, () => 0.99).id, "b", "never lands on the full or laggy server while healthy ones exist");
assert.equal(m.pickRandom(rpool, () => 0.5).id, "b", "a roll that would hit the laggy server in the full list lands on a healthy one");
assert.equal(m.pickRandom(rpool, () => 1).id, "b", "rnd() = 1 must not index past the end");
assert.equal(m.pickRandom([S("lag", 6, 35, 10, 40), S("full", 35)], () => 0).id, "lag", "laggy is used only when it is all that is left");
assert.equal(m.pickRandom([S("full", 35)], () => 0), null);

// ── join links ──
assert.equal(m.joinUrl(920587237, "7c7cb83e-85cd-4ee3-be0d-6db18a025bd2"), "https://www.roblox.com/games/start?placeId=920587237&gameInstanceId=7c7cb83e-85cd-4ee3-be0d-6db18a025bd2");
assert.ok(!m.joinUrl(1, "a&b=c").includes("a&b"), "server ids are URL-encoded");
for (const [id, ok] of [["7c7cb83e-85cd-4ee3-be0d-6db18a025bd2", true], ["a&b", false], ["", false], [7, false]]) assert.equal(m.isServerId(id), ok, String(id));

// ── recent servers ──
let r = m.normalizeRecent(undefined);
assert.deepEqual(r, {});
r = m.addRecent(r, 100, "s1", 1000);
r = m.addRecent(r, 100, "s2", 2000);
r = m.addRecent(r, 100, "s1", 3000);
assert.deepEqual(r["100"], [{ id: "s1", t: 3000 }, { id: "s2", t: 2000 }], "rejoining moves it to the front, no duplicate");
assert.equal(m.addRecent(r, 0, "s", 1), r, "bad place id changes nothing"); assert.equal(m.addRecent(r, 5, "bad id!", 1), r, "bad server id changes nothing");
let many = {};
for (let i = 0; i < 25; i++) many = m.addRecent(many, 7, "x" + i, i);
assert.equal(many["7"].length, m.RECENT_PER_PLACE); assert.equal(many["7"][0].id, "x24", "newest kept, oldest dropped");
let places = {};
for (let i = 1; i <= m.RECENT_PLACES + 5; i++) places = m.addRecent(places, i, "s", i * 10);
assert.equal(Object.keys(places).length, m.RECENT_PLACES); assert.ok(!places["1"] && places[String(m.RECENT_PLACES + 5)], "oldest place evicted");
const dirty = m.normalizeRecent({ "100": [{ id: "ok", t: 5 }, { id: "ok", t: 9 }, { id: "bad id", t: 1 }, { id: "nan", t: NaN }, null], "abc": [{ id: "x", t: 1 }], "200": "x" });
assert.deepEqual(dirty, { "100": [{ id: "ok", t: 5 }] });
assert.deepEqual(m.addRecent(m.removeRecent(r, 100, "s2"), 100, "s2", 2000), r, "Undo after Forget: back at its old place");
assert.deepEqual(m.addRecent(m.addRecent(m.removeRecent(many, 7, "x12"), 7, "new", 99), 7, "x12", 12)["7"].map((e) => e.id), ["new", ...many["7"].map((e) => e.id).slice(0, -1)], "never more than the limit: the oldest goes");
assert.deepEqual(m.removeRecent(r, 100, "s1")["100"], [{ id: "s2", t: 2000 }]);
assert.equal(m.removeRecent(m.removeRecent(r, 100, "s1"), 100, "s2")["100"], undefined, "empty place is removed");
assert.deepEqual(m.removeRecent(r, 100), {}); assert.equal(m.removeRecent(r, 999), r);
const rows = m.recentRows(r["100"], [S("s2", 12)]);
assert.equal(rows[0].live, null, "a server that is not in the loaded lists gets NO rejoin offer");
assert.equal(rows[1].live.playing, 12);

// ── friends ──
const fr = m.normalizeFriendServers([
  { id: "s1", playing: 4, maxPlayers: 12, fps: 60, ping: 50, players: [{ id: 11, name: "ann", displayName: "Ann" }, { id: 12, name: "ben" }, { name: "" }, null] },
  { id: "s2", playing: 3, maxPlayers: 12, players: [{ name: "" }] }, // no friend readable: dropped
  { id: "s5", playing: 2, maxPlayers: 12, players: [{ id: 13, name: "", displayName: "" }] }, // Roblox sends empty names: known by id
  { id: "s3", playing: 3, maxPlayers: 12 },                      // no players field at all
  { id: "s4", playing: 3, maxPlayers: 0, players: [{ name: "x" }] }, // invalid server row
]);
assert.deepEqual(ids(fr), ["s1", "s5"]);
assert.deepEqual(fr[1].friends, [{ id: 13, name: "" }], "breaks if a friend's server is gone because Roblox left the name out");
assert.deepEqual(fr[0].friends, [{ id: 11, name: "Ann" }, { id: 12, name: "ben" }], "display name preferred, username as fallback, unreadable players skipped");
assert.deepEqual([...m.friendIdSet(fr)], ["s1", "s5"]);
assert.equal(m.friendLabel([]), ""); assert.match(m.friendLabel(["Ann", "ben"]), /^Ann, ben$/);
{ const all = Array.from({ length: 12 }, (_, i) => `name${i};`), said = m.friendLabel(all), n = all.filter((x) => said.includes(x)).length; assert.ok(n >= 2 && n < 12 && said.startsWith(all.slice(0, n).join(", ")) && new RegExp(`\\D${12 - n}\\D*$`).test(said), `the first names, and how many more: ${said}`); }
{ const [one, two, nobody] = [["Ann", ""], ["", ""], [""]].map((n) => m.friendLabel(n)); assert.ok(/^Ann\b.*1/.test(one) && /2/.test(two) && nobody && !/undefined|null/.test(one + two + nobody), "a name that is not there yet is still counted"); }
assert.deepEqual(m.normalizeFriendServers("x"), []);

// ── private servers: pin and hide ──
const priv = m.normalizePrivateRows([
  { vipServerId: 111, name: " Fam ", accessCode: "ac-111", owner: { id: 7, displayName: "Dee", name: "dee" }, playing: 2, maxPlayers: 10 },
  { vipServerId: "222", owner: { name: "eve" }, playing: 0, maxPlayers: 10 },
  { vipServerId: 111, name: "dupe" }, { name: "no id" }, { vipServerId: "bad id" }, null,
]);
assert.deepEqual(priv.map((p) => p.id), ["111", "222"]);
assert.equal(priv[0].name, "Fam"); assert.equal(priv[0].owner, "Dee"); assert.equal(priv[0].accessCode, "ac-111");
assert.equal(priv[0].ownerId, 7); assert.equal(priv[1].ownerId, null, "no owner id from Roblox = not treated as the viewer's server");
assert.equal(priv[1].name, "Private server"); assert.equal(priv[1].owner, "eve"); assert.equal(priv[1].accessCode, null);
assert.equal(m.privateJoinUrl(5, "ac 1"), "https://www.roblox.com/games/start?placeId=5&accessCode=ac%201");
let ps = m.normalizePrivate({ pinned: ["a", "a", "bad id"], hidden: ["a", "b"] });
assert.deepEqual(ps, { pinned: ["a"], hidden: ["b"], links: [] }, "an id cannot be pinned and hidden at once; junk dropped");
ps = m.togglePin(ps, "c"); assert.deepEqual(ps.pinned, ["c", "a"], "newest pin first");
ps = m.togglePin(ps, "b"); assert.deepEqual(ps, { pinned: ["b", "c", "a"], hidden: [], links: [] }, "pinning a hidden server unhides it");
ps = m.toggleHide(ps, "c"); assert.deepEqual(ps, { pinned: ["b", "a"], hidden: ["c"], links: [] }, "hiding a pinned server unpins it");
ps = m.toggleHide(ps, "c"); assert.deepEqual(ps.hidden, []);
ps = m.togglePin(ps, "b"); assert.deepEqual(ps.pinned, ["a"]);
assert.equal(m.togglePin(ps, "bad id"), ps); assert.equal(m.toggleHide(ps, ""), ps);
const arr = m.arrangePrivate([{ id: "x" }, { id: "a" }, { id: "y" }, { id: "h" }, { id: "b" }], { pinned: ["b", "a"], hidden: ["h"] });
assert.deepEqual(arr.shown.map((r) => r.id), ["b", "a", "x", "y"], "pinned first in pin order, others keep Roblox order");
assert.deepEqual(arr.hidden.map((r) => r.id), ["h"]);
assert.deepEqual(m.arrangePrivate([], { pinned: ["q"], hidden: ["z"] }), { shown: [], hidden: [] }, "ids for servers that are gone are ignored");
const capped = Array.from({ length: m.PRIVATE_CAP + 20 }, (_, i) => "p" + i).reduce((st, id) => m.togglePin(st, id), { pinned: [], hidden: [], links: [] });
assert.equal(capped.pinned.length, m.PRIVATE_CAP, "pin list is capped");

// ── Show region: join-script parsing, lookup, caching, once-per-server ──
assert.deepEqual(m.joinProbeBody(920587237, "abc"), { placeId: 920587237, gameId: "abc" }, "body is exactly placeId + gameId");
const ready = { jobId: "j", status: 2, message: "", joinScript: { DataCenterId: 17, MachineAddress: "128.116.115.40", UdmuxEndpoints: [{ Address: "128.116.5.9", Port: 1 }], ClientTicket: "SECRET", SessionId: "{}" }, queuePosition: 0 };
const pi = m.parseJoinInfo(ready);
assert.deepEqual([pi.status, pi.dataCenterId, pi.address, pi.udmuxAddress, pi.queuePosition], [2, 17, "128.116.115.40", "128.116.5.9", 0]);
assert.deepEqual(m.parseJoinInfo({ ...ready, joinScript: JSON.stringify(ready.joinScript) }).dataCenterId, 17, "joinScript as a JSON string is read too");
assert.deepEqual(m.parseJoinInfo({ status: 22, joinScript: null, queuePosition: 7, message: "queued" }), { status: 22, message: "queued", dataCenterId: null, address: null, udmuxAddress: null, queuePosition: 7 });
for (const bad of [null, undefined, 5, "x", [], { joinScript: "{broken" }, { joinScript: { DataCenterId: "17", MachineAddress: "<script>", UdmuxEndpoints: "no" }, queuePosition: -3, status: "2" }]) {
  const p = m.parseJoinInfo(bad);
  assert.equal(p.dataCenterId, null); assert.equal(p.address, null); assert.equal(p.queuePosition, 0); assert.equal(p.status, null, "junk never throws and never becomes data");
}
const ans = m.answerFromJoin(pi);
assert.equal(JSON.stringify(ans).includes("SECRET"), false, "the join ticket is never kept");
assert.equal(JSON.stringify(ans).includes("128.116.115.40"), false, "the server address is not kept, only the city it resolved to");
assert.equal(ans.place.city, "Seattle");
{ const u = m.answerFromJoin(m.parseJoinInfo({ status: 2, joinScript: { UdmuxEndpoints: [{ Address: "128.116.5.9" }] } })); assert.deepEqual([u.hasScript, u.place?.city], [true, "Frankfurt"], "the second address alone is an answer too"); }
let d = m.describeAnswer(ans);
assert.equal(d.kind, "region"); assert.equal(d.text, "Seattle, United States"); assert.equal(d.flag, "\u{1F1FA}\u{1F1F8}");
d = m.describeAnswer(m.answerFromJoin(m.parseJoinInfo({ status: 2, joinScript: { DataCenterId: 99, MachineAddress: "10.1.2.3" } })));
assert.equal(d.text, "Unknown (data center 99)", "an unmapped server is Unknown, never guessed"); assert.equal(d.flag, "");
d = m.describeAnswer(m.answerFromJoin(m.parseJoinInfo({ status: 22, queuePosition: 4 })));
assert.deepEqual([d.kind, d.queue], ["queue", 4]); assert.match(d.text, /\b4\b/);
assert.equal(m.describeAnswer(m.answerFromJoin(m.parseJoinInfo({ status: 12, message: "Private" }))).kind, "private");
assert.match(m.describeAnswer(m.answerFromJoin(m.parseJoinInfo({ status: 6, message: "Game is full" }))).text, /Game is full/, "other answers show what Roblox says");
d = m.describeAnswer(m.answerFromJoin(m.parseJoinInfo({}))); assert.equal(d.kind, "message"); assert.ok(d.text, "an empty answer still says something");
assert.match(m.joinErrorText(400, { errors: [{ message: "Bad thing" }] }), /Bad thing/);
assert.match(m.joinErrorText(401, undefined), /log(ged)? in/i);

// batch picking: skips full + answered + duplicates, honours the cap
const batchRows = [S("f", 35), S("a", 3), S("a", 3), S("b", 4), ...Array.from({ length: 20 }, (_, i) => S("r" + i, 5))];
const book = (has, asked = []) => ({ has: (id) => has.includes(id), asked: (id) => asked.includes(id) });
assert.deepEqual(m.pickRegionBatch(batchRows, book(["b"])), ["a", ...Array.from({ length: 20 }, (_, i) => "r" + i)].slice(0, m.REGION_BATCH_CAP), "never above the cap, no full, no answered, no duplicate");
assert.equal(m.pickRegionBatch(batchRows, book([]), 3).length, 3);
assert.deepEqual(m.pickRegionBatch(batchRows, book([], ["a", "r0"]), 3), ["b", "r1", "r2"], "never asked first, or the same few go round and round");
assert.deepEqual(m.pickRegionBatch([S("f", 35)], book([])), []);

// answer book: ONE request per server, concurrent clicks share it, 429 and network failures are not remembered, Roblox's own answers are
const mem = () => { let o = {}; return { load: () => o, save: (x) => { o = JSON.parse(JSON.stringify(x)); } }; };
{
  const st = mem(); const book = new m.RegionBook(st); let calls = 0;
  const ok = () => { calls++; return Promise.resolve(ready); };
  const [r1, r2] = await Promise.all([book.ask("s1", ok), book.ask("s1", ok)]);
  assert.equal(calls, 1, "two clicks at once = one request"); assert.equal(r1.ok && r2.ok, true);
  const r3 = await book.ask("s1", ok); assert.equal(calls, 1, "answered server is never asked again"); assert.equal(r3.cached, true);
  await book.ask("s2", ok); assert.equal(calls, 2);
  const again = new m.RegionBook(st); // a reload of the page: same tab storage
  assert.equal(again.has("s1"), true); await again.ask("s1", ok); assert.equal(calls, 2, "survives a reload through the store");
  assert.equal(again.get("s1").place.city, "Seattle");
  assert.equal(JSON.stringify(st.load()).includes("SECRET"), false);
  // failures
  const e429 = () => { calls++; return Promise.reject({ status: 429, retryAfter: 12 }); };
  const x = await book.ask("s3", e429); assert.deepEqual([x.ok, x.reason, x.retryAfter], [false, "rate-limit", 12]); assert.equal(book.has("s3"), false, "a 429 is not remembered");
  const n0 = calls; await book.ask("s3", e429); assert.equal(calls, n0 + 1, "after a 429 the next click may try again");
  const net = await book.ask("s4", () => Promise.reject(new TypeError("Failed to fetch"))); assert.equal(net.reason, "failed"); assert.equal(book.has("s4"), false);
  const auth = await book.ask("s5", () => Promise.reject({ status: 403 })); assert.equal(auth.ok, false); assert.equal(book.has("s5"), false, "401/403 are not remembered");
  const bad = await book.ask("s6", () => Promise.reject({ status: 400, body: { errors: [{ message: "Nope" }] } }));
  assert.equal(bad.ok, true); assert.match(m.describeAnswer(bad.answer).text, /Nope/); assert.equal(book.has("s6"), true, "Roblox's own error answer is kept (once per server)");
  const un = await book.ask("bad id!", ok); assert.equal(un.ok, false, "ids that are not server ids are never sent");
  { // a full server, a queue place or an empty answer says nothing about where it is: a minute, and never into the tab's storage
    const real = Date.now, st = mem(), b = new m.RegionBook(st); let t = real(), sent = 0; Date.now = () => t;
    try {
      const say = (v) => () => { sent++; return Promise.resolve(v); }, brief = { s7: { status: 22, queuePosition: 5 }, s8: { status: 6, message: "Game is full" }, s9: {} };
      for (const [id, v] of Object.entries(brief)) await b.ask(id, say(v));
      await b.ask("s10", say({ status: 12, message: "Private" })); await b.ask("s1", say(ready)); t += 59_000;
      for (const id of [...Object.keys(brief), "s10", "s1"]) await b.ask(id, say({}));
      assert.equal(sent, 5, "within the minute nothing is asked twice"); t += 2000;
      assert.deepEqual([...Object.keys(brief), "s10", "s1"].map((id) => b.has(id)), [false, false, false, true, true]);
      await b.ask("s8", say(ready)); assert.equal(b.get("s8").place.city, "Seattle", "a place has opened: the location comes");
      assert.deepEqual(Object.keys(st.load()).sort(), ["s1", "s10", "s8"]);
      assert.equal(new m.RegionBook({ load: () => ({ s7: m.answerFromJoin(m.parseJoinInfo(brief.s7)) }), save() {} }).size, 0, "nor taken from an older version's storage");
    } finally { Date.now = real; }
  }
  const cap = new m.RegionBook(null); for (let i = 0; i < m.REGION_STORE_CAP + 5; i++) await cap.ask("c" + i, () => Promise.resolve({})); assert.equal(cap.size, m.REGION_STORE_CAP, "book is capped");
  assert.equal(new m.RegionBook({ load: () => { throw new Error("boom"); }, save() {} }).size, 0, "a broken store starts empty");
}

// ── regions.ts: bundled city table ──
const rg = await load("features/servers/game/regionTable.ts");
const lk = (dc, ip) => rg.lookupRegion(dc, ip);
assert.equal(lk(1, "128.116.115.200").label, "Seattle, United States");
assert.equal(lk(1, "128.116.5.3").label, "Frankfurt, Germany");
assert.equal(lk(1, "128.116.120.1").label, "Tokyo, Japan");
assert.equal(lk(1, "209.206.43.9").label, "San Jose, United States");
assert.equal(lk(1, "128.116.51.77").flag, "\u{1F1E6}\u{1F1FA}");
assert.equal(lk(1, "128.116.115.200").known, true);
assert.equal(lk(42, "128.116.200.1").label, "Unknown (data center 42)", "unmapped prefix -> Unknown with the id");
assert.equal(lk(42, "128.116.115.200.1").known, false, "not an IPv4 address");
assert.equal(lk(42, "128.116.256.1").known, false);
assert.equal(lk(null, null).label, "Unknown");
assert.equal(lk(7, "128.116.95.1").known, false, "128.116.95 (Dallas) was deliberately left out");
assert.equal(lk(5, undefined).label, "Unknown (data center 5)");
assert.equal(rg.DATACENTER_TABLE.size, 0, "no sourced DataCenterId mapping exists; the table stays empty until one is documented");
assert.equal(rg.PREFIX_TABLE.size, 34, "table size is documented in docs/port/specs/server-region.md");
for (const [k, pl] of rg.PREFIX_TABLE) { assert.match(k, /^(128\.116|209\.206)\.\d{1,3}$/); assert.ok(pl.city && pl.country && /^[A-Z]{2}$/.test(pl.cc)); }
assert.equal(rg.flagEmoji("us"), "\u{1F1FA}\u{1F1F8}"); assert.equal(rg.flagEmoji("USA"), ""); assert.equal(rg.flagEmoji(""), "");
assert.equal(rg.prefix24("128.116.9.255"), "128.116.9"); assert.equal(rg.prefix24("::1"), null); assert.equal(rg.prefix24(5), null);

// ── private servers: saved links, and the viewer's own servers (renewal, invite link, regenerate) ──
// DATA: saved links share the pin/hide store. Fails if pinning, hiding or reading the store drops the links, or if a bad link is kept.
const L1 = "https://www.roblox.com/share?code=abcdef0123456789abcdef0123456789&type=Server";
const L2 = "https://www.roblox.com/games/920587237/Adopt-Me?privateServerLinkCode=1234567890";
assert.deepEqual(m.parsePrivateLink(` ${L1}&extra=1 `, 5), { ok: true, url: L1 }, "share link is cut down to code + type");
assert.deepEqual(m.parsePrivateLink("https://roblox.com/share?type=server&code=abcdef0123456789abcdef0123456789", 5), { ok: true, url: L1 }, "type is case-free, bare roblox.com host ok");
assert.deepEqual(m.parsePrivateLink(L2, 920587237), { ok: true, url: "https://www.roblox.com/games/920587237?privateServerLinkCode=1234567890" });
assert.equal(m.parsePrivateLink(L2, 111).ok, false, "a link of another game");
for (const bad of ["", "nope", "javascript:alert(1)", "http://www.roblox.com/share?code=abcdef0123456789&type=Server", "https://evil.example/share?code=abcdef0123456789&type=Server",
  "https://www.roblox.com.evil.example/share?code=abcdef0123456789&type=Server", "https://www.roblox.com/share?code=abcdef0123456789&type=ExperienceDetails", "https://www.roblox.com/share?code=<x>&type=Server",
  "https://www.roblox.com/games/920587237", "https://www.roblox.com/users/1/profile"]) assert.equal(m.parsePrivateLink(bad, 920587237).ok, false, bad);
// DATA: a cut code would be saved as a good link that leads nowhere.
const extras = "x=" + "1".repeat(900) + "&";
assert.deepEqual(m.parsePrivateLink(L2.replace("?", `?${extras}`), 920587237), { ok: true, url: "https://www.roblox.com/games/920587237?privateServerLinkCode=1234567890" }, "a long link is read to its end");
assert.equal(m.parsePrivateLink(L2.replace("?", `?${extras.repeat(50)}`), 920587237).ok, false, "no end of text is no link");
let ls = m.normalizePrivate({ pinned: ["a"], hidden: [] });
ls = m.addLink(ls, 920587237, L2, "  Dad's server  ", 10);
ls = m.addLink(ls, 920587237, L1, "", 20);
assert.deepEqual(ls.links.map((l) => [l.name, l.at]), [["", 20], ["Dad's server", 10]], "newest first");
assert.equal(m.addLink(ls, 920587237, L2, "again", 30), ls, "the same link twice is kept once");
assert.throws(() => m.addLink(ls, 920587237, "https://evil.example/", ""), /roblox\.com/);
const kept = m.togglePin(m.toggleHide(ls, "z"), "b");
assert.equal(kept.links.length, 2, "pinning or hiding a server keeps the saved links");
assert.deepEqual(m.normalizePrivate(JSON.parse(JSON.stringify(kept))).links, kept.links, "links survive storage");
assert.equal(m.normalizePrivate({ links: [{ placeId: 1, url: "https://evil.example/x", name: "x", at: 1 }, { placeId: 0, url: L1 }, null, { placeId: 111, url: L2 }] }).links.length, 0, "a stored link that is not roblox.com's, or not for its game, is dropped");
assert.deepEqual(m.linksFor(kept, 920587237).length, 2); assert.deepEqual(m.linksFor(kept, 5), [], "links belong to the game page they were saved on");
assert.deepEqual(m.removeLink(kept, L1).links.map((l) => l.url), ["https://www.roblox.com/games/920587237?privateServerLinkCode=1234567890"]);
assert.deepEqual(m.normalizePrivate({ pinned: ["a"], hidden: [] }).links, [], "an old stored value with no links gets an empty list");
let capLinks = m.normalizePrivate(undefined);
for (let i = 0; i < m.LINK_CAP; i++) capLinks = m.addLink(capLinks, 9, `https://www.roblox.com/games/9?privateServerLinkCode=c${i}`, "");
assert.throws(() => m.addLink(capLinks, 9, L2.replace("920587237", "9"), ""), new RegExp(String(m.LINK_CAP)));

const vipExp = Date.parse("2027-01-15T00:00:00Z");
const vd = m.normalizeVipDetails({ link: "https://www.roblox.com/games/920587237?privateServerLinkCode=123", active: true, subscription: { active: true, expired: false, expirationDate: "2027-01-15T00:00:00Z", price: 100, hasRecurringProfile: true } });
assert.equal(vd.expiresAt, vipExp); assert.equal(vd.price, 100); assert.equal(vd.renews, true); assert.equal(vd.expired, false); assert.equal(vd.active, true);
assert.equal(m.normalizeVipDetails(null), null);
assert.equal(m.normalizeVipDetails({ subscription: { expired: true } }).expired, true);
assert.equal(m.normalizeVipDetails({ active: false }).active, false);
assert.equal(m.normalizeVipDetails({}).active, null, "unknown stays unknown, not false");
for (const price of [undefined, null, "", "0", false, -5]) assert.ok(Number.isNaN(m.seenServer({ id: 9, subscription: { price } }, "9").ps.sub.price), `price ${JSON.stringify(price)} is unknown, not free`);
assert.deepEqual([{ subscription: { price: 0 } }, { priceInRobux: 25 }].map((r) => m.normalizeVipDetails(r).price), [0, 25]);

assert.equal(m.canRegenerate(vd), true);
assert.equal(m.canRegenerate({ ...vd, active: false }), false, "inactive server: regenerate disabled");
assert.equal(m.canRegenerate({ ...vd, expired: true }), false);
assert.equal(m.canRegenerate({ ...vd, active: null }), true);
assert.equal(m.canRegenerate(null), false);

// invite links: only roblox.com game links may reach the clipboard
assert.equal(m.safeInviteLink("https://www.roblox.com/games/920587237?privateServerLinkCode=123"), "https://www.roblox.com/games/920587237?privateServerLinkCode=123");
assert.equal(m.safeInviteLink("https://evil.example/games/1?privateServerLinkCode=1"), null);
assert.equal(m.safeInviteLink("https://www.roblox.com.evil.example/games/1"), null);
assert.equal(m.safeInviteLink("http://www.roblox.com/games/1"), null);
assert.equal(m.safeInviteLink("javascript:alert(1)"), null);
assert.equal(m.safeInviteLink(""), null);
assert.equal(m.safeInviteLink("https://www.roblox.com/users/1/profile"), null);
for (const bare of ["games/1", "games/1/Tower?privateServerLinkCode=", "share?code=&type=Server", "share?code=1&type=Other"]) assert.equal(m.safeInviteLink(`https://www.roblox.com/${bare}`), null, `${bare}: no code of a server, so there is no invite link to copy`);
// Roblox broken (5xx) or a lost connection: not remembered, asked again. Its own "no" is.
{
  const sid = "00000000-0000-4000-8000-000000000001", fail = (status) => () => Promise.reject(Object.assign(new Error("x"), { status, retryAfter: null, body: null }));
  for (const [status, asks] of [[500, 2], [503, 2], [0, 2], [404, 1]]) {
    const book = new m.RegionBook(); let sent = 0;
    const ask = () => book.ask(sid, () => { sent++; return fail(status)(); });
    await ask(); await ask();
    assert.equal(sent, asks, `status ${status}: asked ${sent} times`);
  }
}
assert.equal(m.pickRandom([S("dead", 0), S("live", 3)], () => 0).id, "live", "random never takes a server with nobody in it"); assert.equal(m.pickRandom([S("dead", 0)], () => 0), null);
console.log("servers.test.mjs: ALL PASS");
