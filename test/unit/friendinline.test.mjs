// WP3 friends + notifications: the pieces that moved onto Roblox's own Friends grid and profile, plus the shared bots helper.
// Pure logic only (no DOM, no network). The one data-safety block fails if pins or categories change after the floating panel's tabs went.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const F = await load("src/shared/friendcat.ts");
const FR = await load("src/shared/friends.ts");
const N = await load("src/shared/notify.ts");
const A = await load("src/shared/friendactions.ts");
const B = await load("src/shared/bots.ts");
const GX = await load("src/shared/gameextras.ts");
const T = await load("src/shared/usertags.ts");

// ── pins and categories: the shared stores did not change when the panel's Friends / Categories tabs were removed ──
{
  // keys: renaming one would orphan every saved pin / category (BREAKS: a changed literal fails here)
  const lit = (file, name) => { const m = new RegExp(`${name}\\s*=\\s*"([^"]+)"`).exec(fs.readFileSync(file, "utf8")); assert.ok(m, `${name} in ${file}`); return m[1]; };
  assert.equal(lit("src/shared/friendcatUi.ts", "KEY_PINS"), "roxtra.friends.pins");
  assert.equal(lit("src/shared/usertagsApi.ts", "KEY_CATS"), "roxtra.tags.cats");
  assert.equal(lit("src/shared/friendcatUi.ts", "KEY_TRACK"), "roxtra.friends.track");
  assert.equal(lit("src/shared/notify.ts", "K_PINS"), "roxtra.friends.pins");
  // a real-looking account: pins in pinned order, categories with colours, a Best friend and a Title
  const cats = T.normalizeCats({
    defs: [{ id: "c1", name: "Family", color: "#2e7d32" }, { id: "c2", name: "School", color: "#1565c0" }],
    assign: { "101": ["c1", T.BEST_ID], "102": ["c2"], "103": ["c1", "c2"] },
    titles: { "101": "big sis" },
  });
  const pins = [103, 101, 250];
  const all = { "roxtra.friends.pins@7": pins, "roxtra.tags.cats@7": cats, "roxtra.settings": { x: 1 } };
  const exp = F.collectFriendData(all);
  assert.deepEqual(exp.accounts["7"].pins, pins, "pins keep their order");
  assert.deepEqual(exp.accounts["7"].cats, cats, "categories, assignments, Best friend and Titles all survive");
  // putting the file back onto the same device changes nothing (no loss, no duplicate)
  const back = F.mergeFriendData(all, JSON.parse(JSON.stringify(exp)));
  assert.deepEqual(back.set, {}, "merging your own data into itself writes nothing");
  // onto an empty device: exactly the same data comes back
  const fresh = F.mergeFriendData({}, exp);
  assert.deepEqual(fresh.set["roxtra.friends.pins@7"], pins);
  assert.deepEqual(T.normalizeCats(fresh.set["roxtra.tags.cats@7"]), cats);
  // the content script no longer carries the removed tabs, and nothing in it writes the pins or the categories any more
  const src = fs.readFileSync("src/content/friends.ts", "utf8");
  assert.ok(!/KEY_PINS|togglePin|orderFriends|addCategory|deleteCategory|editCategory|renderCategories/.test(src), "the panel code that edited pins and categories is gone");
  assert.ok(!/tags\.panel/.test(src), "tags.panel is gone");
}

// ── Trusted friends filter ──
{
  assert.deepEqual([...F.parseTrusted({ data: [{ id: 5 }, { userId: 6 }, { targetId: 7 }, { id: -1 }, { id: "x" }, null] })], [5, 6, 7]);
  assert.deepEqual([...F.parseTrusted([8, { id: 9 }])], [8, 9], "a bare array works too");
  assert.equal(F.parseTrusted({ error: 1 }), null, "not a list: null, so the UI says 'could not load' and never shows an empty, wrong filter");
  assert.equal(F.parseTrusted(null), null);
  const cards = [1, 2, 3].map((id, idx) => ({ id, name: "n" + id, idx, banned: false }));
  const base = { pins: [], cats: T.normalizeCats(null), presence: null };
  assert.equal(F.matches(cards[0], "trusted", { ...base, trusted: null }), false, "not loaded yet: nobody passes (never a guess)");
  const d = { ...base, trusted: new Set([2]) };
  assert.deepEqual(cards.filter((c) => F.matches(c, "trusted", d)).map((c) => c.id), [2]);
  assert.equal(F.countAll(cards, d).trusted, 1);
  assert.equal(F.countAll(cards, base).trusted, undefined, "no count until the list is known");
  assert.equal(F.validKey("trusted", d.cats), "trusted");
  assert.deepEqual([...F.plan(cards, d, "trusted", "pinned").hidden].sort(), [1, 3]);
}

// ── request sent date ──
{
  const now = Date.UTC(2026, 11, 16, 12);
  const day = 86_400_000;
  assert.equal(FR.requestSentText(0, now), "", "no date from Roblox: nothing shown");
  assert.equal(FR.requestSentText(now - 3_600_000, now), "Sent today");
  assert.equal(FR.requestSentText(now - 1.2 * day, now), "Sent yesterday");
  assert.equal(FR.requestSentText(now - 5 * day, now), "Sent 5 days ago");
  assert.match(FR.requestSentText(now - 90 * day, now), /^Sent .*2026$/);
  assert.equal(FR.requestSentText(now + 10 * day, now), "", "a date in the future is not shown");
}

// ── last seen (recorded from the presence answer) ──
{
  const now = 1_800_000_000_000;
  const pres = (...rows) => ({ userPresences: rows.map(([userId, userPresenceType]) => ({ userId, userPresenceType })) });
  let s = N.recordLastSeen(undefined, pres([1, 1], [2, 0], [3, 2], [4, 3], [5, 4], [99, 1]), [1, 2, 3, 4, 5], now);
  assert.deepEqual(s, { "1": now, "3": now, "4": now }, "online, in game and Studio count; offline and invisible do not; unwatched ids are ignored");
  s = N.recordLastSeen(s, pres([1, 0], [3, 2]), [1, 3, 4], now + 60_000);
  assert.deepEqual(s, { "1": now, "3": now + 60_000, "4": now }, "going offline keeps the old time, still online moves forward");
  assert.deepEqual(N.recordLastSeen(s, {}, [1, 3, 4], now + 1), s, "a broken answer erases nothing");
  assert.deepEqual(N.recordLastSeen(s, pres([1, 1]), [3], now + 1), { "3": now + 60_000 }, "people no longer watched are dropped");
  assert.deepEqual(N.cleanLastSeen({ "1": 5, "x": 5, "2": "no", "3": -1, "4": NaN }), { "1": 5 }, "bad stored values are dropped");
  assert.deepEqual(N.cleanLastSeen([1, 2]), {}); assert.deepEqual(N.cleanLastSeen(null), {});
  const many = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [String(i + 1), i + 1]));
  assert.equal(Object.keys(N.recordLastSeen(many, {}, Array.from({ length: 250 }, (_, i) => i + 1), now)).length, N.MAX_LAST_SEEN, "capped, oldest dropped first");
  const m = 60_000;
  assert.equal(N.lastSeenText(now - m, now), "Seen just now");
  assert.equal(N.lastSeenText(now - 10 * m, now), "Seen 10 min ago");
  assert.equal(N.lastSeenText(now - 5 * 60 * m, now), "Seen 5 h ago");
  assert.equal(N.lastSeenText(now - 3 * 24 * 60 * m, now), "Seen 3 days ago");
  assert.equal(N.lastSeenText(undefined, now), ""); assert.equal(N.lastSeenText(now + 10 * 60 * m, now), "");
  assert.ok(N.NT_USER_BASES.includes(N.K_LASTSEEN), "last seen is per account, so it migrates and scopes like the other notification keys");
}

// ── profile button labels ──
{
  for (const x of ["Unfriend", "  unfriend ", "Remove Friend", "Remove\n connection"]) assert.ok(A.isUnfriendLabel(A.normalizeLabel(x)), x);
  for (const x of ["Unfriend and block", "Friends", "Add Friend", "Unfollow", ""]) assert.ok(!A.isUnfriendLabel(A.normalizeLabel(x)), x);
  for (const x of ["Pending", "Request Sent", " Friend request sent "]) assert.ok(A.isCancelLabel(A.normalizeLabel(x)), x);
  for (const x of ["Add Friend", "Pending trades", "Cancel request"]) assert.ok(!A.isCancelLabel(A.normalizeLabel(x)), x);
  assert.equal(A.normalizeLabel("x".repeat(41)), "", "a long text is never a button label");
}

// ── bots: moved to shared/bots.ts with no behaviour change ──
{
  for (const k of ["BOT_SIMILARITY", "BOT_WINDOW", "BOT_SOME_PCT", "BOT_LOTS_PCT", "BOT_MIN_SAMPLE"]) assert.equal(GX[k], B[k], `${k} is the same value through gameextras.ts`);
  const rnd = (seed) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const r = rnd(7);
  const hash = () => Array.from({ length: 64 }, () => (r() > 0.5 ? "1" : "0")).join("");
  const organic = Array.from({ length: 100 }, hash);
  const bot = hash();
  const mixed = organic.map((h, i) => (i % 5 < 2 ? bot : h));
  assert.deepEqual(B.scoreBots(mixed), GX.scoreBots(mixed), "same answer from both import paths");
  assert.deepEqual(B.scoreBots(mixed), { sampled: 100, bots: 40, pct: 40, level: "lots" });
  assert.equal(B.scoreBots(organic).level, "none");
  assert.equal(B.scoreBots(organic.slice(0, 30)).level, "unknown");
  assert.equal(B.hashDistance("0000", "0110"), 2);
  assert.equal(B.aHash([0, 0, 9, 9]), "0011");
  // the games page still uses the same function the Communities check will move to later
  assert.ok(!/function scoreBots|function aHash|function hashDistance/.test(fs.readFileSync("src/shared/gameextras.ts", "utf8")), "the heuristic lives in bots.ts only");
}
// ── Cancel request: never unfriends someone who already accepted ──
{
  const st = (status) => ({ data: [{ id: 7, status }] });
  assert.equal(A.isRequestSent(st("RequestSent"), 7), true);
  for (const s of ["Friends", "NotFriends", "RequestReceived", "Unknown", undefined]) assert.equal(A.isRequestSent(st(s), 7), false, String(s));
  assert.equal(A.isRequestSent({ data: [{ id: 8, status: "RequestSent" }] }, 7), false, "a row for somebody else does not count");
  assert.equal(A.isRequestSent({ data: [] }, 7), false); assert.equal(A.isRequestSent(null, 7), false); assert.equal(A.isRequestSent({ error: 1 }, 7), false);
  const run = async (status) => { let sends = 0; const r = await A.cancelIfPending(7, typeof status === "function" ? status : async () => status, async () => { sends++; }); return { r, sends }; };
  // BREAKS if the live status check is dropped: they accepted while the page still said Pending -> status Friends -> must send ZERO unfriend calls
  assert.deepEqual(await run(st("Friends")), { r: "answered", sends: 0 });
  assert.deepEqual(await run(st("NotFriends")), { r: "answered", sends: 0 });
  assert.deepEqual(await run(st("RequestReceived")), { r: "answered", sends: 0 });
  assert.deepEqual(await run(async () => { throw new Error("500"); }), { r: "answered", sends: 0 }, "status check failed: nothing is sent");
  assert.deepEqual(await run({}), { r: "answered", sends: 0 }, "odd answer: nothing is sent");
  assert.deepEqual(await run(st("RequestSent")), { r: "sent", sends: 1 }, "a still-pending request is withdrawn exactly once");
  // Cancel request moved into the lazy content/friendextras-ui.js (src/content/friendExtras.ts)
  const src = fs.readFileSync("src/content/friendExtras.ts", "utf8");
  assert.ok(/cancelIfPending\(/.test(src) && !/await cancelFriendRequest\(/.test(src), "the button goes through the guard, never straight to the unfriend call");
}
console.log("friendinline.test ok");
