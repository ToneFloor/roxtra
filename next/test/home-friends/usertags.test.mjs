// Ported from test/unit/usertags.test.mjs, assertions unchanged.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("", { code: "export * from \"./features/home-friends/data/cats.ts\";export * from \"./features/home-friends/data/tags.ts\";export * from \"./features/home-friends/data/read.ts\";" });

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 15);
const kinds = (tags) => tags.map((t) => t.kind);
const tags = (f, o = {}) => m.computeTags({ id: 1, ...f }, { now: NOW, ...o });

// ── real ids are the ones verified live (guard against a typo in the constants) ──
assert.equal(m.STAFF_GROUP_ID, 1200769); assert.equal(m.VIDEO_STAR_GROUP_ID, 4199740);

// ── computeTags ──
assert.deepEqual(tags({}), [], "nothing known = no tags (unknown is not 'false')");
assert.deepEqual(kinds(tags({ verified: true, staffRole: "Team Member", starRole: "Video Star", banned: true })),
  ["staff", "star", "verified", "banned"], "fixed display order");
assert.deepEqual(kinds(tags({ verified: false, staffRole: null, starRole: null, banned: false })), [], "known-false gives no tag");
assert.match(tags({ staffRole: "Intern" })[0].tooltip, /Intern/, "tooltip names the role");
assert.match(tags({ staffRole: "Intern" })[0].tooltip, /not proof/i, "staff tooltip does not overclaim");
assert.equal(tags({ staffRole: "" })[0]?.kind, "staff", "empty role name is still a member (only null/undefined means no)");
// account age boundaries
assert.deepEqual(kinds(tags({ created: NOW - 29.9 * DAY })), ["new"]);
assert.deepEqual(kinds(tags({ created: NOW - 30 * DAY })), [], "exactly 30 days is no longer new");
assert.deepEqual(kinds(tags({ created: NOW - 5 * DAY })), ["new"]); assert.match(tags({ created: NOW - 5 * DAY })[0].tooltip, /5 days/);
assert.match(tags({ created: NOW - 0.2 * DAY })[0].tooltip, /today/);
assert.match(tags({ created: NOW - 1.5 * DAY })[0].tooltip, /1 day ago/);
assert.deepEqual(kinds(tags({ created: NOW - 9.99 * 365.25 * DAY })), []);
assert.deepEqual(kinds(tags({ created: NOW - 10 * 365.25 * DAY })), ["veteran"], "10 years exactly is a veteran");
assert.deepEqual(kinds(tags({ created: NOW + DAY })), [], "future date ignored");
assert.deepEqual(kinds(tags({ created: 0 })), [], "zero date ignored");
assert.deepEqual(kinds(tags({ created: NaN })), []);
assert.equal(m.accountAgeDays(undefined, NOW), null);
// mutual / friend
assert.equal(tags({ mutual: 3 })[0].label, "3 mutual"); assert.deepEqual(kinds(tags({ mutual: 0 })), []);
assert.match(tags({ mutual: 1 })[0].tooltip, /1 friend\./); assert.match(tags({ mutual: 2 })[0].tooltip, /2 friends\./);
// B5: "You are friends" is no tag any more (Roblox's own button says it). The friend flag only decides the Best friend / Title buttons on a profile.
assert.deepEqual(kinds(tags({ friend: true })), [], "friend fact makes no chip"); assert.ok(!m.TAG_KINDS.some((t) => t.kind === "friend" || t.setting === "tags.friend"));
// toggles
assert.deepEqual(kinds(tags({ verified: true, banned: true }, { on: { verified: false } })), ["banned"], "toggle off removes only that tag");
assert.deepEqual(kinds(tags({ verified: true }, { on: {} })), ["verified"], "missing toggle = on");
assert.deepEqual(kinds(tags({ staffRole: "Core" }, { on: { staff: false } })), []);

// ── parseProfiles ──
const prof = m.parseProfiles({ profileDetails: [
  { userId: 1, isVerified: true },
  { userId: 156, isVerified: true },
  { userId: 26542, isVerified: false },                      // flag missing -> skipped
  { userId: "9", isVerified: true },                          // bad id type
  { userId: 7 },                                              // no verified info: unknown, not false
  null, "x"] });
assert.deepEqual([...prof.keys()], [1, 156, 26542]);
assert.deepEqual(prof.get(156), { verified: true }); assert.deepEqual(prof.get(26542), { verified: false });
assert.equal(m.parseProfiles({ profileDetails: [] }).size, 0, "Roblox's silent empty answer for oversized batches = nothing known");
assert.equal(m.parseProfiles(null).size, 0); assert.equal(m.parseProfiles({ profileDetails: 5 }).size, 0);
assert.equal(m.PROFILE_BATCH <= 200, true, "batch must stay under Roblox's real limit (200; above it the reply is silently empty)");

// ── parseGroupRoles (shapes copied from the real groups.roblox.com/v2 reply) ──
const row = (gid, role, rank = 20) => ({ group: { id: gid, name: "g" }, role: { id: 5, name: role, rank } });
assert.deepEqual(m.parseGroupRoles({ data: [row(127081, "Wiki System Operator", 254), row(1200769, "Team Member")] }), { staff: "Team Member", star: null });
assert.deepEqual(m.parseGroupRoles({ data: [row(4199740, "Video Star", 1)] }), { staff: null, star: "Video Star" });
assert.deepEqual(m.parseGroupRoles({ data: [row(1200769, "Core", 255), row(4199740, "Owner", 255)] }), { staff: "Core", star: "Owner" });
assert.deepEqual(m.parseGroupRoles({ data: [row(1200769, "Guest", 0)] }), { staff: null, star: null }, "Guest (rank 0) is not membership");
assert.deepEqual(m.parseGroupRoles({ data: [row(1200770, "Team Member"), row(4199741, "Video Star")] }), { staff: null, star: null }, "near-miss group ids do not count");
assert.deepEqual(m.parseGroupRoles({ data: [] }), { staff: null, star: null }, "known user in no groups");
assert.equal(m.parseGroupRoles({ errors: [{}] }), null, "error body = unknown, NOT 'not staff'");
assert.equal(m.parseGroupRoles(undefined), null);

// ── parseRosterPage ──
const page = m.parseRosterPage({ nextPageCursor: "abc", data: [
  { user: { userId: 26542 }, role: { name: "Team Member", rank: 20 } },
  { user: { userId: 5 }, role: { name: "Guest", rank: 0 } },
  { user: { userId: -1 }, role: { name: "x", rank: 1 } }, { user: {}, role: {} }] });
assert.deepEqual(page, { rows: [[26542, "Team Member"]], next: "abc" });
assert.equal(m.parseRosterPage({ data: [], nextPageCursor: null }).next, null);
assert.equal(m.parseRosterPage({ errors: [] }), null, "bad page = null so the caller never stores a half roster");

// ── parseUserRow / header relation ──
assert.deepEqual(m.parseUserRow({ id: 26542, created: "2007-05-25T12:55:19.753Z", isBanned: false }), { created: Date.parse("2007-05-25T12:55:19.753Z"), banned: false });
assert.deepEqual(m.parseUserRow({ id: 3, isBanned: true, created: "garbage" }), { created: null, banned: true });
assert.equal(m.parseUserRow({ errors: [] }), null);
assert.deepEqual(m.parseHeaderRelation({ viewerRelationship: { friendshipStatus: "Friends" }, counts: { isMutualFriendsCountEnabled: true, mutualFriendsCount: 4 } }), { friend: true, mutual: 4 });
assert.deepEqual(m.parseHeaderRelation({ viewerRelationship: { friendshipStatus: "None" }, counts: { isMutualFriendsCountEnabled: false, mutualFriendsCount: 9 } }), { friend: false, mutual: null }, "mutual count ignored while Roblox says it is disabled");
assert.deepEqual(m.parseHeaderRelation({}), { friend: null, mutual: null }); assert.deepEqual(m.parseHeaderRelation(null), { friend: null, mutual: null });

// ── chunk ──
assert.deepEqual(m.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]); assert.deepEqual(m.chunk([], 3), []);
assert.equal(m.chunk(Array.from({ length: 250 }, (_, i) => i), m.PROFILE_BATCH).length, 3);

// ── cache: freshness, facts, prune, stale ──
const H = 3_600_000;
assert.equal(m.fresh(NOW - 23 * H, NOW), true); assert.equal(m.fresh(NOW - 24 * H, NOW), false, "a day is the limit"); assert.equal(m.fresh(undefined, NOW), false);
assert.equal(m.fresh(NOW + 10 * 60_000, NOW), false, "a stamp from the future (clock change) is not trusted");
const e = { a: NOW - H, v: 1, p: 0, g: NOW - H, s: "Intern", u: NOW - H, c: NOW - 3 * DAY, b: 0 };
assert.deepEqual(m.factsFromEntry(7, e, NOW), { id: 7, verified: true, staffRole: "Intern", starRole: null, created: NOW - 3 * DAY, banned: false });
assert.deepEqual(m.factsFromEntry(7, { ...e, a: NOW - 25 * H }, NOW).verified, undefined, "expired profile fields become unknown again");
assert.equal("staffRole" in m.factsFromEntry(7, { a: NOW - H, v: 0, p: 0 }, NOW), false, "groups never fetched = staff unknown");
assert.deepEqual(m.factsFromEntry(7, undefined, NOW), { id: 7 });
const big = {}; for (let i = 1; i <= 10; i++) big[i] = { a: NOW - i * 1000 };
big[99] = { a: NOW - 30 * H };
const pr = m.pruneCache(big, NOW, m.TTL_MS, 5);
assert.deepEqual(Object.keys(pr).map(Number).sort((a, b) => a - b), [1, 2, 3, 4, 5], "keeps the newest `max`, drops expired");
assert.equal(Object.keys(m.pruneCache({ 1: { a: NOW }, 2: { g: NOW - 25 * H } }, NOW)).length, 1);
assert.notStrictEqual(m.pruneCache(big, NOW), big, "returns a new object");
assert.equal(m.CACHE_MAX >= 1000 && m.CACHE_MAX <= 10000, true);
assert.deepEqual(m.stale({ 1: { a: NOW }, 2: { a: NOW - 30 * H } }, [1, 2, 3, 3, 2], "a", NOW), [2, 3], "fresh skipped, duplicates dropped, order kept");
assert.deepEqual(m.stale({ 1: { a: NOW } }, [1], "g", NOW), [1], "groups stamp is separate from profile stamp");
assert.equal(m.rosterFresh({ t: NOW - H, staff: {}, star: {} }, NOW), true); assert.equal(m.rosterFresh({ t: NOW - 25 * H, staff: {}, star: {} }, NOW), false); assert.equal(m.rosterFresh(null, NOW), false);
assert.equal(m.ROSTER_BREAKEVEN > 10 && m.ROSTER_BREAKEVEN < 100, true);

// ── categories ──
let cs = m.EMPTY_CATS;
let r = m.addCategory(cs, "  Family  ", "#FF0000", "c1"); assert.equal(r.id, "c1"); cs = r.state;
assert.deepEqual(cs.defs, [{ id: "c1", name: "Family", color: "#ff0000" }], "trimmed, colour lower-cased");
assert.equal(m.addCategory(cs, "family", "#000000", "c2").id, null, "duplicate name (any case) refused");
assert.equal(m.addCategory(cs, "   ", "#000000", "c3").id, null, "blank refused");
assert.equal(m.addCategory(cs, "Close friend", "red", "c4").state.defs[1].color, m.DEFAULT_CATEGORY_COLOR, "bad colour falls back");
assert.equal(m.addCategory(cs, "x".repeat(60), "#000000", "c5").state.defs[1].name.length, m.MAX_CAT_NAME);
cs = m.addCategory(cs, "Close friend", "#00ff00", "c6").state;
cs = m.toggleAssign(cs, 42, "c1"); cs = m.toggleAssign(cs, 42, "c6");
assert.deepEqual(m.categoriesOf(cs, 42).map((c) => c.name), ["Family", "Close friend"]);
assert.deepEqual(m.categoriesOf(cs, 43), []);
assert.deepEqual(m.computeTags({ id: 42 }, { now: NOW, cats: cs }).map((t) => [t.key, t.kind, t.label, t.color]), [["cat:c1", "custom", "Family", "#ff0000"], ["cat:c6", "custom", "Close friend", "#00ff00"]]);
assert.deepEqual(m.computeTags({ id: 42 }, { now: NOW, cats: cs, on: { custom: false } }), [], "custom toggle");
assert.strictEqual(m.toggleAssign(cs, 42, "nope"), cs, "unknown category ignored");
assert.strictEqual(m.toggleAssign(cs, -5, "c1"), cs, "bad user id ignored");
const t2 = m.toggleAssign(cs, 42, "c1"); assert.deepEqual(t2.assign[42], ["c6"], "toggle removes");
assert.equal(42 in m.toggleAssign(t2, 42, "c6").assign, false, "empty list removes the user entry");
assert.deepEqual(cs.assign[42], ["c1", "c6"], "input not mutated");
cs = m.editCategory(cs, "c1", { name: "Relatives", color: "#123456" });
assert.deepEqual(m.categoriesOf(cs, 42).map((c) => c.name), ["Relatives", "Close friend"], "rename keeps assignments");
assert.equal(m.editCategory(cs, "c1", { name: "close friend" }).defs[0].name, "Relatives", "rename onto an existing name refused");
assert.equal(m.editCategory(cs, "c1", { name: "  " }).defs[0].name, "Relatives", "blank rename ignored");
const del = m.deleteCategory(cs, "c1"); assert.deepEqual(del.defs.map((d) => d.id), ["c6"]); assert.deepEqual(del.assign[42], ["c6"], "delete strips the category from users");
assert.equal(42 in m.deleteCategory(del, "c6").assign, false);
// normalize hostile stored data
const n = m.normalizeCats({ defs: [{ id: "a", name: "A", color: "#abcdef" }, { id: "a", name: "dup" }, { id: "b c", name: "badid" }, { id: "z", name: "" }, null, { id: "ok", name: "Ok", color: 5 }],
  assign: { "10": ["a", "ghost", "a"], "x": ["a"], "11": [], "12": "a" } });
assert.deepEqual(n.defs.map((d) => d.id), ["a", "ok"]); assert.equal(n.defs[1].color, m.DEFAULT_CATEGORY_COLOR);
assert.deepEqual(n.assign, { 10: ["a"] }, "ghost categories, duplicates, non-numeric users and empties dropped");
assert.deepEqual(m.normalizeCats(null), { defs: [], assign: {} }); assert.deepEqual(m.normalizeCats("x"), { defs: [], assign: {} });
{ let s = m.EMPTY_CATS; for (let i = 0; i < 40; i++) s = m.addCategory(s, "c" + i, "#000000", "id" + i).state; assert.equal(s.defs.length, m.MAX_CATS, "category count capped"); }
console.log("usertags.test ok");
