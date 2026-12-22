// Banned players: which visit counts, who is banned, the lists and their words, the search lookup. Ported from test/unit/banned.test.mjs and bannedviews.test.mjs.
// Gone on purpose: Feed, createRow, perPage, pageState and the two fillers. The kit's list draws the rows on screen and core/lookups asks for names and
// pictures a hundred at a time, each with their own tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { event, fakeChrome, later, load, startWorker } from "../kit.mjs";
const b = await load("features/communities/banned.ts"), p = await load("features/communities/public.ts"), f = await load("core/format.ts"), v = await load("features/communities/visit.ts");
const m = { ...p, ...b, ...v };

test("addresses", () => {
  assert.equal(m.profileUserId("/users/83410246/profile"), 83410246); assert.equal(m.profileUserId("/en/users/5/profile/"), 5); assert.equal(m.profileUserId("/users/friends"), 0); assert.equal(m.profileUserId("/users/abc/profile"), 0);
  assert.equal(m.profileUserId("/banned-users/5/profile"), 0, "own route must not parse as a normal profile");
  assert.equal(m.bannedPathUserId("/banned-users/83410246/profile"), 83410246); assert.equal(m.bannedPathUserId("/pt-br/banned-users/7/profile"), 7); assert.equal(m.bannedPathUserId("/users/7/profile"), 0); assert.equal(m.bannedPathUserId("/banned-users/7/profile/extra"), 0);
  assert.equal(m.bannedProfilePath(9), "/banned-users/9/profile");
});

test("freshness window: stale, future-dated, malformed and missing records never redirect", () => {
  assert.equal(m.freshVisit({ uid: 5, t: 1000 }, 1000 + 19_999), 5); assert.equal(m.freshVisit({ uid: 5, t: 1000 }, 1000 + 20_001), 0); assert.equal(m.freshVisit({ uid: 5, t: 5000 }, 1000), 0);
  assert.equal(m.freshVisit({ uid: 0, t: 1000 }, 1000), 0); assert.equal(m.freshVisit(null, 1000), 0); assert.equal(m.freshVisit({ uid: NaN, t: 1000 }, 1000), 0);
  assert.equal(m.freshVisit({ uid: "5", t: 1000 }, 1000), 0); assert.equal(m.freshVisit({ uid: 5 }, 1000), 0);
});

test("banned decision is strict", () => {
  assert.equal(m.isBannedUser({ isBanned: true }), true); assert.equal(m.isBannedUser({ isBanned: false }), false); assert.equal(m.isBannedUser({ isBanned: "true" }), false); assert.equal(m.isBannedUser({}), false); assert.equal(m.isBannedUser(null), false);
  assert.equal(m.parseAccount({ id: 6, name: "x", isBanned: true }, 5), null, "an answer about someone else");
  assert.equal(m.parseAccount({ id: 5, isBanned: true }, 5), null);
  assert.deepEqual(m.parseAccount({ id: 5, name: "x", displayName: " ", isBanned: "yes" }, 5), { id: 5, name: "x", displayName: "x", about: "", created: "", banned: false });
});

test("joined date is UTC-stable", async () => {
  fakeChrome();
  const m = await load(null, { code: `export * from "./features/communities/public"; export * from "./features/communities/banned"; export { settingsReady } from "./core/settings/store";` });
  await m.settingsReady();
  assert.equal(m.joinedLabel("2015-04-22T22:38:02.363Z"), "Joined Apr 22, 2015"); assert.equal(m.joinedLabel("2015-01-01T00:00:00Z"), "Joined Jan 1, 2015"); assert.equal(m.joinedLabel("nope"), ""); assert.equal(m.joinedLabel(undefined), "");
});

test("counts", () => {
  assert.equal(f.short(801), "801"); assert.equal(f.short(1500), "1.5K"); assert.equal(f.short(250_000), "250K"); assert.equal(f.short(2_340_000), "2.3M");
  assert.equal(m.visitsText(1_250_000), "1.2M visits"); assert.equal(m.visitsText(0), "0 visits"); assert.equal(m.visitsText(null), "", "unknown is not 0");
});

test("game cards: drop unlinkable entries, sort by visits, default name", () => {
  const cards = m.gameCards({ data: [{ id: 1, name: "small", rootPlace: { id: 11 }, placeVisits: 5 }, { id: 2, name: " big ", rootPlace: { id: 22 }, placeVisits: 900 }, { id: 3, name: "no root", rootPlace: null, placeVisits: 99999 }, { id: 4, name: "", rootPlace: { id: 44 } }] });
  assert.deepEqual(cards.map((c) => c.universeId), [2, 1, 4]); assert.equal(cards[0].name, "big"); assert.equal(cards[2].name, "Untitled game");
  assert.equal(cards[2].visits, null, "was 0 (plan, decision 15)"); assert.deepEqual(m.gameCards(undefined), []);
});

test("friends and groups: valid ids once, in Roblox's order; what is missing is empty, never 'undefined'", () => {
  assert.deepEqual(m.friendRows({ data: [{ id: 3, name: "", displayName: "" }, { id: 1, name: "" }, { id: 3 }, { id: -1 }, { id: "9" }, null, { id: 2 }] }).map((r) => r.id), [3, 1, 2]);
  const G = (id, name, role) => ({ group: { id, name, memberCount: 5 }, ...(role ? { role: { name: role, rank: 1 } } : {}) });
  assert.deepEqual(m.groupRows({ data: [null, { group: null }, { group: { name: "no id" } }, G(7, " Seven ", "Owner"), G(7, "dup", "x"), { group: { id: -5, name: "neg" } }, { group: { id: "8", name: "string id" } }, G(9, "", null), G(2 ** 60, "unsafe", "x"), G(3, "Three", "Member")] }),
    [{ id: 7, name: "Seven", role: "Owner" }, { id: 9, name: "Group 9", role: "" }, { id: 3, name: "Three", role: "Member" }]);
  assert.deepEqual(m.groupRows({ data: {} }), [], "not an array");
});

test("why a list is missing", () => {
  assert.equal(m.blockedKind(400), "unavailable"); assert.equal(m.blockedKind(404), "unavailable"); assert.equal(m.blockedKind(403), "denied"); assert.equal(m.blockedKind(429), "busy"); assert.equal(m.blockedKind(0), "error"); assert.equal(m.blockedKind(500), "error");
  const said = ["unavailable", "denied", "busy", "error"].map((k) => m.blockedText(k, "friends"));
  assert.equal(new Set(said).size, 4); for (const t of said) assert.ok(!/no friends/i.test(t), t);
  assert.equal(m.blockedText("denied", "friends", 152), "152 friends. Roblox did not share the list with you.");
  assert.ok(!/\b0\b/.test(m.blockedText("denied", "friends", 0)), "a 0 may only mean hidden");
  assert.deepEqual(["unavailable", "denied", "busy", "error"].map(m.mayRetry), [false, false, true, true]);
});

test("People search: only an exact username or id", () => {
  assert.deepEqual(m.lookupPlan(" @Builder_Man "), { username: "Builder_Man", id: null }); assert.deepEqual(m.lookupPlan("12345"), { username: "12345", id: 12345 }); assert.deepEqual(m.lookupPlan("17"), { username: null, id: 17 });
  for (const t of ["two words", "_a_b", "a_b_c", "abc_", "ab", "x".repeat(21), "é"]) assert.deepEqual(m.lookupPlan(t), { username: null, id: null }, t);
  assert.equal(m.keywordOf("?keyword=%20Bad%20Guy"), "Bad Guy"); assert.equal(m.keywordOf(""), "");
  assert.equal(m.accountNamed({ data: [{ id: 1, name: "BadGuy2" }, { id: 2, name: "badguy" }] }, "BadGuy"), 2); assert.equal(m.accountNamed({ data: [{ id: 1, name: "BadGuy2" }] }, "BadGuy"), null); assert.equal(m.accountNamed(null, "x"), null);
});

// ── the worker's part ──
const TAB = 7, go = (chrome, url, o = {}) => chrome.nav.fire({ frameId: 0, tabId: TAB, url, ...o });
async function worker(settings = {}) {
  const chrome = fakeChrome({ local: { "roxtra.settings": settings } });
  chrome.nav = event(); chrome.webNavigation = { onBeforeNavigate: chrome.nav };
  const w = await startWorker('export { worker } from "./features/communities/worker";');
  return { chrome, take: async () => { const a = await w.send("rx-take-profile-visit"); assert.equal(a.ok, true); return a.value; } };
}
const calm = () => later(20);

test("a profile visit is told once, to the tab it happened in", async () => {
  const { chrome, take } = await worker();
  go(chrome, "https://www.roblox.com/users/66/profile"); await calm();
  assert.equal(chrome.storage.session.data["rx.bp.7"].uid, 66);
  assert.equal(await take(), 66); assert.equal(await take(), 0, "a later error must not use it again");
  go(chrome, "https://www.roblox.com/users/66/profile", { tabId: 8 }); await calm();
  assert.equal(await take(), 0, "another tab's visit");
});

test("frames, other pages, and the setting being off leave no record", async () => {
  const { chrome } = await worker();
  go(chrome, "https://www.roblox.com/users/66/profile", { frameId: 3 }); go(chrome, "https://www.roblox.com/banned-users/66/profile"); go(chrome, "https://www.roblox.com/users/x/profile"); go(chrome, "junk"); await calm();
  assert.deepEqual(Object.keys(chrome.storage.session.data), []);
  const off = await worker({ "banned.profile": false });
  go(off.chrome, "https://www.roblox.com/users/66/profile"); await calm();
  assert.deepEqual(Object.keys(off.chrome.storage.session.data), []);
});

test("an old visit is not used", async () => {
  const { chrome, take } = await worker();
  chrome.storage.session.data["rx.bp.7"] = { uid: 66, t: Date.now() - 21_000 };
  assert.equal(await take(), 0); assert.deepEqual(Object.keys(chrome.storage.session.data), []);
});
